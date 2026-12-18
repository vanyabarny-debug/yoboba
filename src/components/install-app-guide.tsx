'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BRAND_NAME } from '@/lib/brand';
import type { BeforeInstallPromptEvent } from '@/components/pwa-register';

type platform_kind = 'ios' | 'android';

function detect_platform(): {
  platform: platform_kind;
  is_standalone: boolean;
  is_ios_non_safari: boolean;
} {
  if (typeof window === 'undefined') {
    return { platform: 'ios', is_standalone: false, is_ios_non_safari: false };
  }
  const ua = navigator.userAgent || '';
  const is_ios =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const is_standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  const is_ios_non_safari =
    is_ios && /CriOS|FxiOS|EdgiOS|OPiOS|YaBrowser|Telegram|VKClient|Instagram/i.test(ua);

  return {
    platform: is_ios ? 'ios' : 'android',
    is_standalone,
    is_ios_non_safari,
  };
}

/** Визуальный скриншот-макет шага 1 на iOS: кнопка «Поделиться» в нижней панели Safari */
function IosStep1Visual() {
  return (
    <div className="mt-4 overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-50 p-3">
      <div className="mx-auto max-w-[260px] rounded-xl bg-white p-2.5 shadow-sm border border-neutral-100">
        <div className="mb-2.5 flex items-center justify-center rounded-lg bg-neutral-100 py-1.5 text-[11px] font-medium text-neutral-500">
          yomoyo.ru
        </div>
        <div className="flex items-center justify-between px-3 py-1 text-neutral-400">
          <span className="text-base">‹</span>
          <span className="text-base opacity-40">›</span>
          <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-accent/12 text-accent ring-2 ring-accent">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3v12" />
              <path d="M8 7l4-4 4 4" />
              <path d="M4 13v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6" />
            </svg>
          </span>
          <span className="text-sm">📖</span>
          <span className="text-sm">❐</span>
        </div>
      </div>
    </div>
  );
}

/** Визуальный скриншот-макет шага 2 на iOS: пункт «На экран «Домой»» */
function IosStep2Visual() {
  return (
    <div className="mt-4 overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-50 p-3">
      <div className="mx-auto max-w-[260px] space-y-1.5 rounded-xl bg-white p-2.5 shadow-sm border border-neutral-100 text-left">
        <div className="flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-neutral-400">
          <span>Скопировать</span>
          <span>❐</span>
        </div>
        <div className="flex items-center justify-between rounded-lg bg-accent/10 px-2.5 py-2 text-xs font-semibold text-neutral-900 ring-2 ring-accent">
          <span>На экран «Домой»</span>
          <span className="flex h-5 w-5 items-center justify-center rounded border border-accent text-accent text-sm leading-none">
            +
          </span>
        </div>
        <div className="flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-neutral-400">
          <span>Добавить закладку</span>
          <span>☆</span>
        </div>
      </div>
    </div>
  );
}

/** Визуальный скриншот-макет шага 3 на iOS: кнопка «Добавить» */
function IosStep3Visual() {
  return (
    <div className="mt-4 overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-50 p-3">
      <div className="mx-auto max-w-[260px] rounded-xl bg-white p-3 shadow-sm border border-neutral-100">
        <div className="flex items-center justify-between text-xs pb-2.5 border-b border-neutral-100">
          <span className="text-neutral-400">Отмена</span>
          <span className="font-semibold text-neutral-800">На экран «Домой»</span>
          <span className="rounded-md bg-accent px-2 py-0.5 font-semibold text-white">
            Добавить
          </span>
        </div>
        <div className="mt-2.5 flex items-center gap-2.5 text-left">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-xs font-extrabold text-white">
            yo
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-neutral-900">{BRAND_NAME}</p>
            <p className="truncate text-[10px] text-neutral-400">быстрый заказ без браузера</p>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Визуальный скриншот-макет шага 1 на Android: меню Chrome ⋮ */
function AndroidStep1Visual() {
  return (
    <div className="mt-4 overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-50 p-3">
      <div className="mx-auto max-w-[260px] rounded-xl bg-white p-2.5 shadow-sm border border-neutral-100">
        <div className="flex items-center justify-between gap-2">
          <div className="flex-1 rounded-full bg-neutral-100 px-3 py-1.5 text-left text-[11px] font-medium text-neutral-500">
            yomoyo.ru
          </div>
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent/12 text-accent font-bold ring-2 ring-accent">
            ⋮
          </span>
        </div>
      </div>
    </div>
  );
}

/** Визуальный скриншот-макет шага 2 на Android: «Установить приложение» */
function AndroidStep2Visual() {
  return (
    <div className="mt-4 overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-50 p-3">
      <div className="mx-auto max-w-[260px] space-y-1.5 rounded-xl bg-white p-2.5 shadow-sm border border-neutral-100 text-left">
        <div className="rounded-lg px-2.5 py-1.5 text-xs text-neutral-400">Новая вкладка</div>
        <div className="flex items-center justify-between rounded-lg bg-accent/10 px-2.5 py-2 text-xs font-semibold text-neutral-900 ring-2 ring-accent">
          <span>Установить приложение</span>
          <span className="text-accent">↓</span>
        </div>
        <div className="rounded-lg px-2.5 py-1.5 text-xs text-neutral-400">Поделиться</div>
      </div>
    </div>
  );
}

export default function InstallAppGuide() {
  const [platform, set_platform] = useState<platform_kind>('ios');
  const [is_standalone, set_is_standalone] = useState(false);
  const [is_ios_non_safari, set_is_ios_non_safari] = useState(false);
  const [prompt_event, set_prompt_event] = useState<BeforeInstallPromptEvent | null>(null);
  const [installing, set_installing] = useState(false);
  const [installed_now, set_installed_now] = useState(false);
  const [copied, set_copied] = useState(false);

  useEffect(() => {
    const info = detect_platform();
    set_platform(info.platform);
    set_is_standalone(info.is_standalone);
    set_is_ios_non_safari(info.is_ios_non_safari);

    if (window.__yoboba_install_prompt) {
      set_prompt_event(window.__yoboba_install_prompt);
    }

    const on_ready = () => {
      if (window.__yoboba_install_prompt) {
        set_prompt_event(window.__yoboba_install_prompt);
      }
    };
    const on_installed = () => {
      set_prompt_event(null);
      set_installed_now(true);
      set_is_standalone(true);
    };

    window.addEventListener('yoboba-install-prompt-ready', on_ready);
    window.addEventListener('yoboba-app-installed', on_installed);
    return () => {
      window.removeEventListener('yoboba-install-prompt-ready', on_ready);
      window.removeEventListener('yoboba-app-installed', on_installed);
    };
  }, []);

  async function handle_native_install() {
    if (!prompt_event) return;
    set_installing(true);
    try {
      await prompt_event.prompt();
      const choice = await prompt_event.userChoice;
      if (choice.outcome === 'accepted') {
        set_installed_now(true);
        set_prompt_event(null);
        window.__yoboba_install_prompt = null;
      }
    } finally {
      set_installing(false);
    }
  }

  async function handle_copy_link() {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      set_copied(true);
      setTimeout(() => set_copied(false), 2000);
    } catch {
      // ignore
    }
  }

  return (
    <div className="shell">
      <header className="topbar">
        <Link href="/" className="font-logo text-lg text-accent">
          {BRAND_NAME}
        </Link>
        <span className="text-sm font-medium text-mute">приложение</span>
      </header>

      <main className="flex flex-1 flex-col items-center px-6 py-8 sm:py-12">
        <div className="w-full max-w-md">
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-accent">
            на экран телефона
          </p>
          <h1 className="font-heading-soft mt-3 text-3xl leading-tight sm:text-4xl">
            установи {BRAND_NAME}
          </h1>
          <p className="mt-2 text-sm font-medium text-neutral-500">
            открывается как обычное приложение, без поиска в браузере и с уведомлениями о заказе
          </p>

          {(is_standalone || installed_now) && (
            <div className="mt-6 rounded-3xl border border-neutral-200 bg-cream/60 p-5">
              <p className="text-base font-semibold text-neutral-900">
                приложение уже установлено
              </p>
              <p className="mt-1 text-sm text-neutral-500">
                иконка {BRAND_NAME} уже на экране твоего телефона
              </p>
              <Link
                href="/"
                className="mt-4 inline-flex w-full items-center justify-center rounded-pill bg-accent py-3 text-sm font-semibold text-accent-foreground"
              >
                перейти в меню
              </Link>
            </div>
          )}

          {/* Переключатель iPhone / Android */}
          <div className="mt-6 inline-flex rounded-pill border border-neutral-200 bg-white p-1">
            <button
              type="button"
              onClick={() => set_platform('ios')}
              className={`rounded-pill px-4 py-1.5 text-sm font-semibold transition-colors ${
                platform === 'ios'
                  ? 'bg-neutral-900 text-white'
                  : 'text-neutral-500 hover:text-neutral-900'
              }`}
            >
              iPhone
            </button>
            <button
              type="button"
              onClick={() => set_platform('android')}
              className={`rounded-pill px-4 py-1.5 text-sm font-semibold transition-colors ${
                platform === 'android'
                  ? 'bg-neutral-900 text-white'
                  : 'text-neutral-500 hover:text-neutral-900'
              }`}
            >
              Android
            </button>
          </div>

          {platform === 'android' && (
            <div className="mt-6 space-y-4">
              {prompt_event && !installed_now ? (
                <div className="rounded-3xl border border-neutral-200 bg-white p-5">
                  <p className="text-xs font-bold uppercase tracking-[0.2em] text-accent">
                    автоматически
                  </p>
                  <p className="mt-2 text-lg font-semibold text-neutral-900">
                    установить в один тап
                  </p>
                  <p className="mt-1 text-sm text-neutral-500">
                    браузер сам добавит иконку на главный экран
                  </p>
                  <button
                    type="button"
                    onClick={handle_native_install}
                    disabled={installing}
                    className="mt-4 w-full rounded-pill bg-accent py-3.5 text-sm font-semibold text-accent-foreground disabled:opacity-50"
                  >
                    {installing ? 'устанавливаем...' : 'установить приложение'}
                  </button>
                </div>
              ) : (
                <>
                  <div className="rounded-3xl border border-neutral-200 bg-white p-5">
                    <span className="text-xs font-bold uppercase tracking-[0.2em] text-accent">
                      шаг 1 из 2
                    </span>
                    <p className="mt-1.5 text-lg font-semibold text-neutral-900">
                      нажми меню ⋮ в правом верхнем углу
                    </p>
                    <p className="mt-1 text-sm text-neutral-500">
                      в Chrome или Яндекс Браузере
                    </p>
                    <AndroidStep1Visual />
                  </div>

                  <div className="rounded-3xl border border-neutral-200 bg-white p-5">
                    <span className="text-xs font-bold uppercase tracking-[0.2em] text-accent">
                      шаг 2 из 2
                    </span>
                    <p className="mt-1.5 text-lg font-semibold text-neutral-900">
                      выбери «Установить приложение»
                    </p>
                    <p className="mt-1 text-sm text-neutral-500">
                      подтверди установку — иконка появится на экране за пару секунд
                    </p>
                    <AndroidStep2Visual />
                  </div>
                </>
              )}
            </div>
          )}

          {platform === 'ios' && (
            <div className="mt-6 space-y-4">
              {is_ios_non_safari && (
                <div className="rounded-3xl border border-accent/30 bg-accent/5 p-5">
                  <p className="text-sm font-semibold text-neutral-900">
                    открой эту страницу в Safari
                  </p>
                  <p className="mt-1 text-xs text-neutral-600">
                    на iPhone установка на экран «Домой» работает только через стандартный Safari
                  </p>
                  <button
                    type="button"
                    onClick={handle_copy_link}
                    className="mt-3 rounded-pill bg-neutral-900 px-4 py-2 text-xs font-semibold text-white"
                  >
                    {copied ? 'ссылка скопирована ✓' : 'скопировать ссылку'}
                  </button>
                </div>
              )}

              <div className="rounded-3xl border border-neutral-200 bg-white p-5">
                <span className="text-xs font-bold uppercase tracking-[0.2em] text-accent">
                  шаг 1 из 3
                </span>
                <p className="mt-1.5 text-lg font-semibold text-neutral-900">
                  нажми «Поделиться» внизу экрана
                </p>
                <p className="mt-1 text-sm text-neutral-500">
                  иконка квадрата со стрелкой вверх в нижней панели Safari
                </p>
                <IosStep1Visual />
              </div>

              <div className="rounded-3xl border border-neutral-200 bg-white p-5">
                <span className="text-xs font-bold uppercase tracking-[0.2em] text-accent">
                  шаг 2 из 3
                </span>
                <p className="mt-1.5 text-lg font-semibold text-neutral-900">
                  нажми «На экран «Домой»»
                </p>
                <p className="mt-1 text-sm text-neutral-500">
                  пролистай меню немного вниз и найди пункт с плюсом
                </p>
                <IosStep2Visual />
              </div>

              <div className="rounded-3xl border border-neutral-200 bg-white p-5">
                <span className="text-xs font-bold uppercase tracking-[0.2em] text-accent">
                  шаг 3 из 3
                </span>
                <p className="mt-1.5 text-lg font-semibold text-neutral-900">
                  нажми «Добавить»
                </p>
                <p className="mt-1 text-sm text-neutral-500">
                  готово — {BRAND_NAME} появится на экране как обычное приложение
                </p>
                <IosStep3Visual />
              </div>
            </div>
          )}

          <div className="mt-8 text-center">
            <Link
              href="/"
              className="text-sm font-medium text-neutral-500 hover:text-neutral-900 transition-colors"
            >
              ← вернуться в меню
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
