import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// 注册 PWA Service Worker，使手机浏览器（安卓 Chrome / Edge）识别为可安装的桌面 App
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // 非 HTTPS 局域网测试环境可能跳过注册，不影响页面正常使用
    });
  });
}
