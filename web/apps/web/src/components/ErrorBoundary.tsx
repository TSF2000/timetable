import { Component, type ErrorInfo, type ReactNode } from 'react';

const CHUNK_ERROR_PATTERN =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|ChunkLoadError/i;
const RELOAD_GUARD_KEY = 'app:last-chunk-reload';
const RELOAD_GUARD_MS = 10_000;

function errorText(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

export function isChunkLoadError(error: unknown): boolean {
  return CHUNK_ERROR_PATTERN.test(errorText(error));
}

/**
 * 发版后旧 chunk 已被删除时，最多每 10 秒自动刷新一次，
 * 既能让用户拿到新资源，也避免刷新死循环。
 */
export function reloadForUpdatedAssets(): boolean {
  const now = Date.now();
  const last = Number(window.sessionStorage.getItem(RELOAD_GUARD_KEY) ?? 0);
  if (Number.isFinite(last) && now - last < RELOAD_GUARD_MS) return false;
  window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
  window.location.reload();
  return true;
}

type Props = { children: ReactNode };
type State = { error: unknown };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: unknown): State {
    return { error };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
    if (isChunkLoadError(error)) reloadForUpdatedAssets();
  }

  render() {
    if (this.state.error == null) return this.props.children;

    return (
      <div className="flex min-h-dvh items-center justify-center bg-slate-50 p-6">
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-sm">
          <h1 className="text-base font-semibold text-slate-900">页面加载出错</h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-500">
            如果刚发布了新版本，刷新页面通常即可恢复。数据已保存在服务器上，不会丢失。
          </p>
          <pre className="mt-3 max-h-24 overflow-auto rounded-lg bg-slate-50 p-2 text-left text-[11px] whitespace-pre-wrap text-slate-500">
            {errorText(this.state.error)}
          </pre>
          <div className="mt-4 flex justify-center gap-2">
            <button
              type="button"
              className="h-9 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50"
              onClick={() => window.location.reload()}
            >
              刷新页面
            </button>
            <a
              className="inline-flex h-9 items-center rounded-xl bg-brand-fill px-3 text-sm font-medium text-slate-900 shadow-sm ring-1 ring-inset ring-slate-900/5 hover:bg-brand-fill-hover active:bg-brand-fill-active"
              href="/schedule"
            >
              返回首页
            </a>
          </div>
        </div>
      </div>
    );
  }
}
