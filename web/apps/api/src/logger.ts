import { createWriteStream, mkdirSync, readdirSync, rmSync, type WriteStream } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { Writable } from 'node:stream';
import { DateTime } from 'luxon';
import pino from 'pino';
import { env } from './env.js';

type LogKind = 'app' | 'error';

const logRoot = isAbsolute(env.LOG_DIR) ? env.LOG_DIR : resolve(process.cwd(), env.LOG_DIR);
const retentionDays = env.LOG_RETENTION_DAYS;
const timeZone = env.TZ;
const dayFormat = 'yyyy/MM/dd';

function localNow(): DateTime {
  const zoned = DateTime.now().setZone(timeZone);
  return zoned.isValid ? zoned : DateTime.now();
}

function currentDayKey(): string {
  return localNow().toFormat(dayFormat);
}

/** 按 TZ 本地日期把日志写入 <root>/<年>/<月>/<日>/app.log 与 error.log。 */
class DailyLogFiles {
  private dayKey = '';
  private appStream: WriteStream | null = null;
  private errorStream: WriteStream | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private degraded = false;

  constructor(private readonly root: string) {}

  start(): void {
    this.rotate();
    this.scheduleNextDay();
  }

  write(kind: LogKind, chunk: Buffer | string): void {
    if (this.degraded) return;
    try {
      this.ensureCurrentDay();
      const stream = kind === 'app' ? this.appStream : this.errorStream;
      stream?.write(chunk);
    } catch (error) {
      this.degrade(error);
    }
  }

  async close(): Promise<void> {
    this.stopTimer();
    const streams = [this.appStream, this.errorStream].filter(
      (stream): stream is WriteStream => stream !== null,
    );
    this.appStream = null;
    this.errorStream = null;
    await Promise.all(
      streams.map(
        (stream) =>
          new Promise<void>((done) => {
            let settled = false;
            const finish = () => {
              if (settled) return;
              settled = true;
              done();
            };
            stream.once('close', finish);
            stream.once('error', finish);
            stream.end(finish);
          }),
      ),
    );
  }

  private ensureCurrentDay(): void {
    const key = currentDayKey();
    if (key === this.dayKey && this.appStream && this.errorStream) return;
    this.rotate(key);
  }

  private rotate(key = currentDayKey()): void {
    if (this.degraded) return;
    this.closeStreams();
    try {
      const dir = join(this.root, ...key.split('/'));
      mkdirSync(dir, { recursive: true });
      this.appStream = this.openStream(join(dir, 'app.log'));
      this.errorStream = this.openStream(join(dir, 'error.log'));
      this.dayKey = key;
      this.cleanupExpired();
    } catch (error) {
      this.degrade(error);
    }
  }

  private openStream(file: string): WriteStream {
    const stream = createWriteStream(file, { flags: 'a' });
    stream.on('error', (error) => this.degrade(error));
    return stream;
  }

  private closeStreams(): void {
    this.appStream?.end();
    this.errorStream?.end();
    this.appStream = null;
    this.errorStream = null;
  }

  private scheduleNextDay(): void {
    this.stopTimer();
    if (this.degraded) return;
    const now = localNow();
    // 本地零点后 1 秒切换，避免边界抖动；跨天写入时 ensureCurrentDay 还会兜底
    const nextCheck = now.plus({ days: 1 }).startOf('day').plus({ seconds: 1 });
    const delay = Math.max(1000, nextCheck.toMillis() - now.toMillis());
    this.timer = setTimeout(() => {
      this.ensureCurrentDay();
      this.scheduleNextDay();
    }, delay);
    this.timer.unref?.();
  }

  private stopTimer(): void {
    if (!this.timer) return;
    clearTimeout(this.timer);
    this.timer = null;
  }

  /** 删除早于保留天数的日期目录；当天目录始终保留。 */
  private cleanupExpired(): void {
    if (retentionDays <= 0) return;
    const cutoffKey = localNow().startOf('day').minus({ days: retentionDays - 1 }).toFormat(dayFormat);
    let years: string[];
    try {
      years = readdirSync(this.root);
    } catch {
      return;
    }
    for (const year of years) {
      if (!/^\d{4}$/.test(year)) continue;
      const yearDir = join(this.root, year);
      let months: string[];
      try {
        months = readdirSync(yearDir);
      } catch {
        continue;
      }
      for (const month of months) {
        if (!/^\d{2}$/.test(month)) continue;
        const monthDir = join(yearDir, month);
        let days: string[];
        try {
          days = readdirSync(monthDir);
        } catch {
          continue;
        }
        for (const day of days) {
          if (!/^\d{2}$/.test(day)) continue;
          const key = `${year}/${month}/${day}`;
          if (!DateTime.fromFormat(key, dayFormat).isValid) continue;
          if (key < cutoffKey) {
            try {
              rmSync(join(monthDir, day), { recursive: true, force: true });
            } catch {
              // 清理失败不影响写入
            }
          }
        }
        this.removeIfEmpty(monthDir);
      }
      this.removeIfEmpty(yearDir);
    }
  }

  private removeIfEmpty(dir: string): void {
    try {
      if (readdirSync(dir).length === 0) rmSync(dir, { recursive: false, force: true });
    } catch {
      // 忽略
    }
  }

  private degrade(error: unknown): void {
    if (this.degraded) return;
    this.degraded = true;
    this.stopTimer();
    this.closeStreams();
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`[logger] 日志文件写入失败，已降级为仅输出控制台：${message}\n`);
  }
}

class FileSink extends Writable {
  constructor(
    private readonly kind: LogKind,
    private readonly files: DailyLogFiles,
  ) {
    super();
  }

  override _write(
    chunk: Buffer,
    _encoding: BufferEncoding,
    callback: (error?: Error | null) => void,
  ): void {
    this.files.write(this.kind, chunk);
    callback();
  }
}

const files = new DailyLogFiles(logRoot);
files.start();

/**
 * pino 多路输出：控制台、app.log（全部级别）、error.log（error 及以上）。
 * 交给 Fastify 的 pino 实例使用，保证文件与控制台内容完全一致。
 */
export const logDestination = pino.multistream([
  { level: 'trace', stream: process.stdout },
  { level: 'trace', stream: new FileSink('app', files) },
  { level: 'error', stream: new FileSink('error', files) },
]);

/** 进程退出前调用，确保文件流写入并关闭句柄。 */
export async function closeLogger(): Promise<void> {
  await files.close();
}
