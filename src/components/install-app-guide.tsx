'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import QRCode from 'qrcode';
import { BRAND_NAME } from '@/lib/brand';
import { useHydrated } from '@/lib/use-hydrated';
import type { BeforeInstallPromptEvent } from '@/components/pwa-register';

type device = 'ios' | 'android' | 'desktop';

type step = {
  kicker: string;
  title: string;
  visual: React.ReactNode;
};

const ICON = '/icons/icon-192.png';

function detect_device(): device {
  const ua = navigator.userAgent || '';
  const is_ios =
    /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (is_ios) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

function is_standalone() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  );
}

function is_ios_in_app_browser() {
  return /Telegram|VKClient|Instagram|FBAN|FBAV|WhatsApp/i.test(navigator.userAgent);
}

function is_ios_chrome() {
  return /CriOS/i.test(navigator.userAgent);
}

function AppIcon({ size = 72 }: { size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={ICON}
      alt={BRAND_NAME}
      width={size}
      height={size}
      className="rounded-[22%] shadow-[0_8px_24px_rgba(255,107,107,0.35)]"
    />
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto mt-10 w-full max-w-[280px] rounded-[28px] border border-[rgba(32,24,27,0.1)] bg-white p-4 shadow-[0_10px_40px_rgba(32,24,27,0.06)]">
      {children}
    </div>
  );
}

function Hit({ children }: { children: React.ReactNode }) {
  return (
    <span className="relative inline-flex">
      <span className="absolute -inset-1.5 animate-ping rounded-2xl bg-[#ff6b6b]/25" />
      <span className="relative inline-flex">{children}</span>
    </span>
  );
}

function ShareIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3v12M8 7l4-4 4 4" />
      <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
    </svg>
  );
}

const ios_safari_step1: step = {
  kicker: 'шаг 1',
  title: 'нажми ••• и «поделиться»',
  visual: (
    <Frame>
      <div className="space-y-2.5">
        <div className="flex items-center justify-between rounded-2xl bg-[#20181b]/5 px-3.5 py-2.5 text-xs font-semibold text-[#20181b]/45">
          <span>yomoyo.su</span>
          <Hit>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#20181b] text-sm tracking-tighter text-white">
              •••
            </span>
          </Hit>
        </div>
        <div className="flex items-center justify-between rounded-2xl bg-[#20181b] px-4 py-2.5 text-sm font-semibold text-white">
          <span>поделиться</span>
          <ShareIcon />
        </div>
      </div>
    </Frame>
  ),
};

const ios_chrome_step1: step = {
  kicker: 'шаг 1',
  title: 'нажми «поделиться» справа',
  visual: (
    <Frame>
      <div className="flex items-center justify-between rounded-2xl bg-[#20181b]/5 px-3.5 py-2.5 text-xs font-semibold text-[#20181b]/45">
        <span>yomoyo.su</span>
        <Hit>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#20181b] text-white">
            <ShareIcon />
          </span>
        </Hit>
      </div>
    </Frame>
  ),
};

const ios_common_steps: step[] = [
  {
    kicker: 'шаг 2',
    title: '«на экран домой»',
    visual: (
      <Frame>
        <div className="space-y-2 text-left text-sm font-semibold">
          <div className="rounded-2xl px-4 py-3 text-[#20181b]/30">скопировать</div>
          <Hit>
            <div className="flex w-[248px] items-center justify-between rounded-2xl bg-[#20181b] px-4 py-3 text-white">
              <span>на экран «домой»</span>
              <span className="flex h-5 w-5 items-center justify-center rounded-md border-2 border-white text-xs leading-none">+</span>
            </div>
          </Hit>
          <div className="rounded-2xl px-4 py-3 text-[#20181b]/30">в избранное</div>
        </div>
      </Frame>
    ),
  },
  {
    kicker: 'шаг 3',
    title: 'нажми «добавить»',
    visual: (
      <Frame>
        <div className="flex items-center justify-between text-sm font-semibold">
          <span className="text-[#20181b]/30">отмена</span>
          <Hit>
            <span className="rounded-full bg-[#20181b] px-4 py-1.5 text-white">добавить</span>
          </Hit>
        </div>
        <div className="mt-6 flex flex-col items-center gap-2 pb-2">
          <AppIcon size={64} />
          <span className="text-sm font-semibold">{BRAND_NAME}</span>
        </div>
      </Frame>
    ),
  },
];

const android_steps: step[] = [
  {
    kicker: 'шаг 1',
    title: 'открой меню ⋮',
    visual: (
      <Frame>
        <div className="flex items-center gap-3">
          <div className="flex-1 rounded-full bg-[#20181b]/5 px-4 py-2.5 text-left text-xs font-semibold text-[#20181b]/40">
            yomoyo
          </div>
          <Hit>
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#20181b] text-lg font-bold text-white">⋮</span>
          </Hit>
        </div>
      </Frame>
    ),
  },
  {
    kicker: 'шаг 2',
    title: '«установить приложение»',
    visual: (
      <Frame>
        <div className="space-y-2 text-left text-sm font-semibold">
          <div className="rounded-2xl px-4 py-3 text-[#20181b]/30">новая вкладка</div>
          <Hit>
            <div className="flex w-[248px] items-center justify-between rounded-2xl bg-[#20181b] px-4 py-3 text-white">
              <span>установить приложение</span>
              <span>↓</span>
            </div>
          </Hit>
          <div className="rounded-2xl px-4 py-3 text-[#20181b]/30">поделиться</div>
        </div>
      </Frame>
    ),
  },
];

export default function InstallAppGuide() {
  const [ready, set_ready] = useState(false);
  const [dev, set_dev] = useState<device>('ios');
  const [installed, set_installed] = useState(false);
  const [in_app, set_in_app] = useState(false);
  const [ios_chrome, set_ios_chrome] = useState(false);
  const [prompt, set_prompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [qr, set_qr] = useState('');
  const [copied, set_copied] = useState(false);
  const [i, set_i] = useState(0);

  const hydrated = useHydrated();
  if (hydrated && !ready) {
    const d = detect_device();
    set_ready(true);
    set_dev(d);
    set_installed(is_standalone());
    set_in_app(d === 'ios' && is_ios_in_app_browser());
    set_ios_chrome(d === 'ios' && is_ios_chrome());
    set_prompt(window.__yoboba_install_prompt ?? null);
  }

  useEffect(() => {
    if (dev !== 'desktop' || !ready) return;
    QRCode.toDataURL(`${window.location.origin}/install`, { margin: 1, width: 360 })
      .then(set_qr)
      .catch(() => {});
  }, [dev, ready]);

  useEffect(() => {
    const on_ready = () => set_prompt(window.__yoboba_install_prompt ?? null);
    const on_installed = () => {
      set_prompt(null);
      set_installed(true);
    };
    window.addEventListener('yoboba-install-prompt-ready', on_ready);
    window.addEventListener('yoboba-app-installed', on_installed);
    return () => {
      window.removeEventListener('yoboba-install-prompt-ready', on_ready);
      window.removeEventListener('yoboba-app-installed', on_installed);
    };
  }, []);

  async function install_now() {
    if (!prompt) return;
    await prompt.prompt();
    const choice = await prompt.userChoice;
    window.__yoboba_install_prompt = null;
    set_prompt(null);
    if (choice.outcome === 'accepted') set_installed(true);
  }

  async function copy_link() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/install`);
      set_copied(true);
    } catch {}
  }

  function switch_device() {
    set_dev(dev === 'ios' ? 'android' : 'ios');
    set_in_app(false);
    set_i(0);
  }

  const ios_steps = [ios_chrome ? ios_chrome_step1 : ios_safari_step1, ...ios_common_steps];
  const steps = dev === 'ios' ? ios_steps : dev === 'android' && !prompt ? android_steps : [];
  const is_stepper = ready && !installed && !in_app && steps.length > 0;
  const step = steps[i];
  const last = i >= steps.length - 1;

  return (
    <div className="study-app">
      <div className="shell">
        <header className="topbar">
          <Link href="/" className="font-logo text-lg text-accent">
            {BRAND_NAME}
          </Link>
          <span className="text-sm font-medium text-mute">приложение</span>
        </header>
        {is_stepper ? (
          <div className="progress">
            <span style={{ width: `${((i + 1) / steps.length) * 100}%` }} />
          </div>
        ) : null}

        <main className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
          <div className="w-full max-w-md">
            {!ready ? null : installed ? (
              <>
                <div className="flex justify-center">
                  <AppIcon size={88} />
                </div>
                <h1 className="font-heading-soft mt-8 text-3xl leading-tight sm:text-5xl">уже на экране</h1>
              </>
            ) : in_app ? (
              <>
                <p className="text-xs font-bold uppercase tracking-[0.25em] text-accent">сначала</p>
                <h1 className="font-heading-soft mt-4 text-3xl leading-tight sm:text-5xl">открой в safari</h1>
                <button type="button" className="option mx-auto mt-10 max-w-xs" onClick={copy_link}>
                  {copied ? 'ссылка скопирована' : 'скопировать ссылку'}
                </button>
              </>
            ) : dev === 'desktop' ? (
              <>
                <p className="text-xs font-bold uppercase tracking-[0.25em] text-accent">с телефона</p>
                <h1 className="font-heading-soft mt-4 text-3xl leading-tight sm:text-5xl">наведи камеру</h1>
                {qr ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={qr} alt="QR" width={200} height={200} className="mx-auto mt-10 rounded-2xl" />
                ) : null}
              </>
            ) : dev === 'android' && prompt ? (
              <>
                <div className="flex justify-center">
                  <AppIcon size={88} />
                </div>
                <h1 className="font-heading-soft mt-8 text-3xl leading-tight sm:text-5xl">теперь в приложении</h1>
              </>
            ) : step ? (
              <>
                <p className="text-xs font-bold uppercase tracking-[0.25em] text-accent">{step.kicker}</p>
                <h1 className="font-heading-soft mt-4 text-3xl leading-tight sm:text-5xl">{step.title}</h1>
                {step.visual}
              </>
            ) : null}
          </div>
        </main>

        <footer className="flex flex-col items-center gap-3 px-6 pb-8">
          {!ready ? null : installed || in_app || dev === 'desktop' ? (
            <Link href="/" className="btn btn-primary min-w-40">
              в меню
            </Link>
          ) : dev === 'android' && prompt ? (
            <button type="button" className="btn btn-primary min-w-40" onClick={install_now}>
              установить
            </button>
          ) : (
            <div className="flex items-center justify-center gap-4">
              <button type="button" className="btn btn-ghost" onClick={() => set_i(i - 1)} disabled={i === 0}>
                назад
              </button>
              {last ? (
                <Link href="/" className="btn btn-primary min-w-40">
                  готово
                </Link>
              ) : (
                <button type="button" className="btn btn-primary min-w-40" onClick={() => set_i(i + 1)}>
                  дальше
                </button>
              )}
            </div>
          )}
          {ready && !installed && dev !== 'desktop' ? (
            <button type="button" onClick={switch_device} className="text-xs font-medium text-mute">
              {dev === 'ios' ? 'у меня android' : 'у меня iphone'}
            </button>
          ) : null}
        </footer>
      </div>
    </div>
  );
}
