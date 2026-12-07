'use client';

type mode = 'phone' | 'qr';

type props = {
  mode: mode;
  on_mode: (next: mode) => void;
  phone: string;
  on_phone: (value: string) => void;
  code: string;
  on_code: (value: string) => void;
  on_scan: () => void;
};

export default function GuestLookupField({
  mode,
  on_mode,
  phone,
  on_phone,
  code,
  on_code,
  on_scan,
}: props) {
  return (
    <div className="space-y-2">
      <div className="flex text-sm">
        <button
          type="button"
          onClick={() => on_mode('phone')}
          className={`flex-1 py-1.5 text-center transition ${
            mode === 'phone' ? 'font-semibold text-neutral-900' : 'text-neutral-400 hover:text-neutral-700'
          }`}
        >
          номер
        </button>
        <span className="self-center text-neutral-300">|</span>
        <button
          type="button"
          onClick={() => {
            on_mode('qr');
            on_scan();
          }}
          className={`flex-1 py-1.5 text-center transition ${
            mode === 'qr' ? 'font-semibold text-neutral-900' : 'text-neutral-400 hover:text-neutral-700'
          }`}
        >
          qr
        </button>
      </div>
      {mode === 'phone' ? (
        <div className="flex items-center gap-2 rounded-xl border border-neutral-200 px-3 py-2.5">
          <span className="text-sm text-neutral-400">+7</span>
          <input
            type="tel"
            inputMode="numeric"
            value={phone}
            onChange={(e) => on_phone(e.target.value)}
            placeholder="900 000-00-00"
            className="w-full bg-transparent text-sm outline-none"
          />
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <div className="flex flex-1 items-center rounded-xl border border-neutral-200 px-3 py-2.5">
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => on_code(e.target.value)}
              placeholder="123456"
              className="w-full bg-transparent font-mono text-sm tracking-[0.2em] outline-none"
            />
          </div>
          <button
            type="button"
            onClick={on_scan}
            className="text-sm font-medium text-neutral-500 hover:text-neutral-900"
          >
            камера
          </button>
        </div>
      )}
    </div>
  );
}
