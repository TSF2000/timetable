import { createWriteStream, mkdirSync, readdirSync, rmSync, type WriteStream } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { Writable } from 'node:stream';
import { DateTime } from 'luxon';
import pino from 'pino';
import { env } from './env.js';

type FileKind = 'app' | 'error';
type SinkKind = 'stdout' | FileKind;

const logRoot = isAbsolute(env.LOG_DIR) ? env.LOG_DIR : resolve(process.cwd(), env.LOG_DIR);
const retentionDays = env.LOG_RETENTION_DAYS;
const timeZone = env.TZ;
const dayFormat = 'yyyy/MM/dd';

const levelLabels: Record<number, string> = {
  10: 'TRACE',
  20: 'DEBUG',
  30: 'INFO',
  40: 'WARN',
  50: 'ERROR',
  60: 'FATAL',
};
const preferredKeys = [
  'user',
  'admin',
  'ip',
  'method',
  'path',
  'status',
  'ms',
  'students',
  'lessons',
  'payments',
  'result',
];
const skippedKeys = new Set([
  'level',
  'time',
  'pid',
  'hostname',
  'msg',
  'err',
  'reqId',
  'req',
  'res',
  'responseTime',
  'v',
  'stack',
]);

function localNow(): DateTime {
  const zoned = DateTime.now().setZone(timeZone);
  return zoned.isValid ? zoned : DateTime.now();
}

function currentDayKey(): string {
  return localNow().toFormat(dayFormat);
}

function formatTime(value: unknown): string {
  let dateTime: DateTime;
  if (typeof value === 'number') {
    dateTime = DateTime.fromMillis(value);
  } else if (typeof value === 'string') {
    dateTime = DateTime.fromISO(value);
  } else {
    dateTime = DateTime.now();
  }
  const zoned = dateTime.setZone(timeZone);
  return (zoned.isValid ? zoned : DateTime.now()).toFormat('yyyy-MM-dd HH:mm:ss');
}

function formatValue(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return /\s/.test(value) ? JSON.stringify(value) : value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return null;
}

/** 把 pino 的 JSON 记录转成一行中文可读日志；服务监听的重复行直接丢弃。 */
function formatRecord(chunk: Buffer | string): string {
  const raw = chunk.toString().trim();
  if (!raw) return '';
  let record: Record<string, unknown>;
  try {
    record = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return `${raw}\n`;
  }

  const message = typeof record.msg === 'string' ? record.msg : '';
  if (message.startsWith('Server listening at')) return '';

  const level = levelLabels[Number(record.level)] ?? String(record.level ?? 'INFO');
  const parts: string[] = [];

  const error = record.err;
  if (error && typeof error === 'object') {
    const detail = error as { message?: unknown; code?: unknown };
    const errorMessage = formatValue(detail.message);
    if (errorMessage) parts.push(`err=${errorMessage.replace(/\s+/g, ' ')}`);
    const errorCode = formatValue(detail.code);
    if (errorCode !== null) parts.push(`code=${errorCode}`);
  }

  for (const key of preferredKeys) {
    if (!(key in record)) continue;
    const value = formatValue(record[key]);
    if (value !== null) parts.push(`${key}=${value}`);
  }

  for (const [key, value] of Object.entries(record)) {
    if (skippedKeys.has(key) || preferredKeys.includes(key)) continue;
    const formatted = formatValue(value);
    if (formatted !== null) parts.push(`${key}=${formatted}`);
  }

  const suffix = parts.length > 0 ? ` ${parts.join(' ')}` : '';
  return `${formatTime(record.time)} ${level.padEnd(5)} ${message}${suffix}\n`;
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

  write(kind: FileKind, text: string): void {
    if (this.degraded) return;
    try {
      this.ensureCurrentDay();
      const stream = kind === 'app' ? this.appStream : this.errorStream;
      stream?.write(text);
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

class HumanSink extends Writable {
  constructor(
    private readonly kind: SinkKind,
    private readonly files: DailyLogFiles,
  ) {
    super();
  }

  override _write(
    chunk: Buffer,
    _encoding: BufferEncoding,
    callback: (error?: Error | null) => void,
  ): void {
    const line = formatRecord(chunk);
    if (line) {
      if (this.kind === 'stdout') process.stdout.write(line);
      else this.files.write(this.kind, line);
    }
    callback();
  }
}

const files = new DailyLogFiles(logRoot);
files.start();

/**
 * pino 多路输出：控制台、app.log（全部级别）、error.log（error 及以上）。
 * 三个出口共用同一个格式化函数，保证控制台与文件内容完全一致。
 */
export const logDestination = pino.multistream([
  { level: 'trace', stream: new HumanSink('stdout', files) },
  { level: 'trace', stream: new HumanSink('app', files) },
  { level: 'error', stream: new HumanSink('error', files) },
]);

/** 供没有 request 上下文的位置（如 Fastify 的 onBadUrl）使用。 */
export const logger = pino({ level: env.LOG_LEVEL }, logDestination);

/** 进程退出前调用，确保文件流写入并关闭句柄。 */
export async function closeLogger(): Promise<void> {
  await files.close();
}
