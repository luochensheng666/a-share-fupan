import { useEffect, useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'a-share-fupan:pwa-banner-dismissed:v1';

export function PwaInstallBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISS_KEY) === '1');
  const [showGuideModal, setShowGuideModal] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
    setIsStandalone(standalone);

    const ua = navigator.userAgent;
    setIsIos(/iPad|iPhone|iPod/.test(ua));
    setIsMobile(/Android|iPhone|iPad|iPod|Mobile/i.test(ua));

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  // 已作为桌面独立 App 运行，或已被用户手动关闭，或既非手机又无原生安装事件 -> 不展示
  if (isStandalone || dismissed || (!isMobile && !deferredPrompt)) {
    return null;
  }

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setDeferredPrompt(null);
        setIsStandalone(true);
      }
    } else {
      setShowGuideModal(true);
    }
  };

  const handleDismiss = () => {
    setDismissed(true);
    localStorage.setItem(DISMISS_KEY, '1');
  };

  return (
    <>
      <div className="terminal-card flex items-center justify-between gap-2.5 rounded-xl border-sky-500/35 bg-gradient-to-r from-sky-500/12 via-slate-900/90 to-rose-500/10 px-3.5 py-2.5 text-xs">
        <div className="flex min-w-0 items-center gap-2.5">
          <img src="./icon-192.png" alt="大A复盘" className="h-8 w-8 shrink-0 rounded-lg border border-slate-700" />
          <div className="min-w-0">
            <div className="truncate font-semibold text-slate-100">把「大A复盘」装到手机桌面</div>
            <div className="truncate text-[11px] text-slate-400">全屏无地址栏，单手切换大盘 / 快讯 / 持仓</div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={handleInstallClick}
            className="inline-flex items-center gap-1 rounded-lg bg-sky-500 px-3 py-1.5 text-[11px] font-semibold text-slate-950 hover:bg-sky-400"
          >
            {deferredPrompt ? <Download className="h-3.5 w-3.5" /> : <Smartphone className="h-3.5 w-3.5" />}
            {deferredPrompt ? '立即安装' : '添加到桌面'}
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="关闭安装提示"
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 手动添加到主屏幕 2 步指引弹窗 */}
      {showGuideModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center">
          <div className="terminal-card w-full max-w-sm rounded-2xl p-5 text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <img src="./icon-192.png" alt="图标" className="h-6 w-6 rounded-md" />
                <h3 className="text-sm font-semibold text-slate-100">添加到手机主屏幕</h3>
              </div>
              <button type="button" onClick={() => setShowGuideModal(false)} className="rounded p-1 text-slate-400 hover:bg-slate-800">
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIos ? (
              <ol className="mt-3.5 space-y-2.5 leading-relaxed text-slate-300">
                <li className="flex items-start gap-2">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sky-500/20 font-bold text-sky-300">1</span>
                  <span>
                    使用系统自带 <b>Safari 浏览器</b> 打开本网址，点击底部工具栏中间的 <Share className="inline h-3.5 w-3.5 text-sky-400" /> <b>「分享」</b> 按钮。
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sky-500/20 font-bold text-sky-300">2</span>
                  <span>
                    向下滑动菜单，点击 <b>「添加到主屏幕」</b> → 右上角点击 <b>「添加」</b>，桌面即出现独立「大A复盘」App 图标。
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-3.5 space-y-2.5 leading-relaxed text-slate-300">
                <li className="flex items-start gap-2">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sky-500/20 font-bold text-sky-300">1</span>
                  <span>
                    使用 <b>Chrome / Edge / 系统浏览器</b> 打开本网址，点击右上角或底部的 <b>「菜单（⋮ / ≡）」</b>。
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sky-500/20 font-bold text-sky-300">2</span>
                  <span>
                    点击 <b>「安装应用」</b> 或 <b>「添加到主屏幕」</b>，即可生成全屏独立的「大A复盘」桌面 App。
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="mt-4 w-full rounded-lg bg-sky-500 py-2 font-semibold text-slate-950 hover:bg-sky-400"
            >
              知道了
            </button>
          </div>
        </div>
      )}
    </>
  );
}
