import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { Toaster, toast } from 'sonner';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { ErrorBoundary, reloadForUpdatedAssets } from './components/ErrorBoundary';
import './features/settings/pwa';
import './fonts.css';
import './index.css';

// 发版后旧 chunk 已被删除时，Vite 会触发该事件；自动刷新一次以加载新资源
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  reloadForUpdatedAssets();
});

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    toast('发现新版本', {
      description: '刷新后即可使用最新版本',
      duration: Infinity,
      action: {
        label: '立即刷新',
        onClick: () => void updateSW(true),
      },
    });
  },
});

// 回到页面时主动检查更新，避免长时间打开后一直停留在旧版本
if ('serviceWorker' in navigator) {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    void navigator.serviceWorker.ready.then((registration) => registration.update());
  });
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
        <Toaster richColors position="top-center" />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);
