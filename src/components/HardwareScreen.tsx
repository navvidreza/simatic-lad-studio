/**
 * HardwareScreen — ESP32 Remote I/O screen (phase 0/1).
 *
 * Coordinator integration (props):
 *   lang               'fa' | 'en' — all strings are inline bilingual;
 *                      the screen sets its own dir (rtl for fa).
 *   isRunning          App/ladder RUN state. Mirrored to the board:
 *                      RUN enables outputs, STOP clears them.
 *   qOutputs           Current ladder Q0.0..Q0.7 (length 8). Sent to the
 *                      board whenever they change while connected+running;
 *                      all-false is sent while stopped.
 *   onInputsChange     Called with I0.0..I0.7 whenever board inputs change.
 *                      Called with all-false on disconnect/error (fail-safe)
 *                      so the ladder never keeps a stale physical input.
 *   onAiChange?        AI0/AI1 raw counts 0..27648; [0,0] on disconnect.
 *   onConnectionChange? (connected, isVirtual) on every transition.
 *                      `connected` is true only in status 'connected'.
 *
 * The screen owns the useEsp32 hook instance. If the coordinator later
 * needs board state elsewhere (e.g. ladder online colours), lift the
 * hook up and pass it in — the props above stay the same.
 *
 * Virtual mode: "Virtual ESP32" connects an in-memory simulated board;
 * input lamps become toggle buttons and AI sliders become editable.
 * It is badged VIRTUAL at all times so simulation is never mistaken
 * for real hardware.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Cpu, Plug, PlugZap, Power, Radio, ScrollText, TriangleAlert } from 'lucide-react';
import { useEsp32 } from '../hardware/useEsp32';
import { ESP32_AI_MAX, emptyBool8 } from '../hardware/esp32Protocol';
import { ESP32_HELP, HelpButton } from './HelpSheet';

export interface HardwareScreenProps {
  lang: 'fa' | 'en';
  isRunning: boolean;
  qOutputs: boolean[];
  onInputsChange: (i: boolean[]) => void;
  onAiChange?: (aiRaw: [number, number]) => void;
  onConnectionChange?: (connected: boolean, isVirtual: boolean) => void;
}

const STR = {
  fa: {
    title: 'سخت‌افزار ESP32',
    subtitle: 'ورودی/خروجی راه‌دور — منطق روی گوشی اجرا می‌شود',
    host: 'آدرس برد (IP یا نام)',
    hostHint: 'مثال: 192.168.4.1 یا simatic-esp32.local — پورت پیش‌فرض 81',
    pairing: 'کد جفت‌سازی',
    connect: 'اتصال به برد',
    virtual: 'برد مجازی (بدون سخت‌افزار)',
    disconnect: 'قطع اتصال',
    virtualBadge: 'مجازی',
    status: {
      disconnected: 'قطع',
      connecting: 'در حال اتصال…',
      connected: 'آنلاین',
      error: 'خطا / قطع شد',
    },
    board: 'برد',
    firmware: 'فریم‌ور',
    inputs: 'ورودی‌ها I0.0 تا I0.7',
    inputsVirtualHint: 'روی هر چراغ بزن تا ورودی مجازی عوض شود',
    inputsRealHint: 'وضعیت زنده شستی‌ها و سنسورهای واقعی',
    outputs: 'خروجی‌ها Q0.0 تا Q0.7',
    outputsHint: 'وضعیت رله‌ها روی برد (از برنامه لدر)',
    analog: 'ورودی آنالوگ',
    analogVirtualHint: 'با اسلایدر مقدار مجازی بساز (0 تا 27648)',
    pwm: 'خروجی PWM',
    pwmHint: '0 تا 255 — فقط در حالت RUN روی برد اعمال می‌شود',
    runStop: 'هماهنگی RUN / STOP',
    app: 'اپ',
    boardState: 'برد',
    run: 'RUN',
    stop: 'STOP',
    synced: 'هماهنگ',
    notSynced: 'ناهماهنگ',
    notConnected: 'متصل نیست',
    log: 'رویدادها',
    logEmpty: 'هنوز رویدادی ثبت نشده است.',
    safety:
      'ایمنی: ESP32 هرگز مستقیم به ۲۴ یا ۲۲۰ ولت وصل نمی‌شود؛ ورودی صنعتی فقط با اپتوکوپلر و خروجی فقط با ماژول رله ایزوله. توقف اضطراری باید سخت‌افزاری و سری با تغذیه خروجی‌ها باشد. با قطع ارتباط، خروجی‌ها خودکار خاموش می‌شوند.',
  },
  en: {
    title: 'ESP32 Hardware',
    subtitle: 'Remote I/O — ladder logic runs on the phone',
    host: 'Board address (IP or name)',
    hostHint: 'e.g. 192.168.4.1 or simatic-esp32.local — default port 81',
    pairing: 'Pairing code',
    connect: 'Connect to board',
    virtual: 'Virtual ESP32 (no hardware)',
    disconnect: 'Disconnect',
    virtualBadge: 'VIRTUAL',
    status: {
      disconnected: 'Disconnected',
      connecting: 'Connecting…',
      connected: 'Online',
      error: 'Error / dropped',
    },
    board: 'Board',
    firmware: 'Firmware',
    inputs: 'Inputs I0.0 – I0.7',
    inputsVirtualHint: 'Tap a lamp to toggle the virtual input',
    inputsRealHint: 'Live state of real pushbuttons and sensors',
    outputs: 'Outputs Q0.0 – Q0.7',
    outputsHint: 'Relay state on the board (from the ladder program)',
    analog: 'Analog inputs',
    analogVirtualHint: 'Drag to set a virtual value (0 – 27648)',
    pwm: 'PWM outputs',
    pwmHint: '0 – 255 — applied on the board only while RUN',
    runStop: 'RUN / STOP sync',
    app: 'App',
    boardState: 'Board',
    run: 'RUN',
    stop: 'STOP',
    synced: 'Synced',
    notSynced: 'Not synced',
    notConnected: 'Not connected',
    log: 'Event log',
    logEmpty: 'No events yet.',
    safety:
      'Safety: never wire an ESP32 directly to 24 V or 220 V — industrial inputs only via optocouplers, outputs only via an isolated relay module. The emergency stop must be hardwired in series with the output supply. Outputs switch off automatically if the link drops.',
  },
} as const;

const card =
  'w-full bg-[#1E2733] border border-[#2B3644] rounded-xl p-3 sm:p-4 space-y-3';
const labelCls = 'block text-[11px] font-semibold text-[#A7B0BC] mb-1';
const inputCls =
  'w-full min-h-[44px] px-3 rounded-lg bg-[#131922] border border-[#2B3644] focus:border-[#E8EAED] focus:outline-none font-mono text-sm text-white placeholder:text-[#A7B0BC]';
const btnBase =
  'min-h-[44px] px-3.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

function Lamp({
  addr,
  on,
  onToggle,
}: {
  addr: string;
  on: boolean;
  onToggle?: () => void;
}) {
  const body = (
    <>
      <span
        className={`block w-5 h-5 rounded-full border transition-colors ${
          on
            ? 'bg-emerald-400 border-emerald-300 shadow-[0_0_10px_rgba(52,211,153,0.8)]'
            : 'bg-[#131922] border-[#3D4C5E]'
        }`}
      />
      <span dir="ltr" className="font-mono text-[11px] font-semibold text-[#E8EAED]">
        {addr}
      </span>
    </>
  );
  const cls =
    'flex flex-col items-center gap-1.5 py-2.5 rounded-lg bg-[#19212C] border border-[#2B3644] min-h-[64px] justify-center';
  return onToggle ? (
    <button
      type="button"
      aria-pressed={on}
      aria-label={addr}
      onClick={onToggle}
      className={`${cls} cursor-pointer hover:border-[#E8EAED] active:bg-[#2B3644]`}
    >
      {body}
    </button>
  ) : (
    <div className={cls} aria-label={`${addr} ${on ? '1' : '0'}`}>
      {body}
    </div>
  );
}

export const HardwareScreen: React.FC<HardwareScreenProps> = ({
  lang,
  isRunning,
  qOutputs,
  onInputsChange,
  onAiChange,
  onConnectionChange,
}) => {
  const t = STR[lang];
  const esp = useEsp32();
  const [host, setHost] = useState('simatic-esp32.local');
  const [pairingCode, setPairingCode] = useState('123456');
  const [pwm, setPwm] = useState<[number, number]>([0, 0]);

  const connected = esp.status === 'connected';
  const inputs = esp.lastState?.i ?? emptyBool8();
  const boardQ = esp.lastState?.q ?? emptyBool8();
  const ai = esp.lastState?.ai ?? ([0, 0] as [number, number]);
  const boardRunning = esp.lastState?.running ?? false;

  // Latest callbacks in refs so effects fire on data change, not identity.
  const cbRef = useRef({ onInputsChange, onAiChange, onConnectionChange });
  cbRef.current = { onInputsChange, onAiChange, onConnectionChange };

  const inputsKey = inputs.map((v) => (v ? '1' : '0')).join('');
  const aiKey = ai.join(',');
  const qKey = useMemo(
    () =>
      Array.from({ length: 8 }, (_, idx) => (qOutputs[idx] ? '1' : '0')).join(''),
    [qOutputs],
  );

  // Connection transitions -> coordinator + fail-safe input reset.
  const prevConnectedRef = useRef(false);
  useEffect(() => {
    cbRef.current.onConnectionChange?.(connected, esp.isVirtual);
    if (prevConnectedRef.current && !connected) {
      cbRef.current.onInputsChange(emptyBool8());
      cbRef.current.onAiChange?.([0, 0]);
    }
    prevConnectedRef.current = connected;
  }, [connected, esp.isVirtual]);

  // Live inputs / AI -> coordinator (only while connected).
  useEffect(() => {
    if (connected) cbRef.current.onInputsChange([...inputs]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, inputsKey]);
  useEffect(() => {
    if (connected) cbRef.current.onAiChange?.([ai[0], ai[1]]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, aiKey]);

  // Mirror app RUN/STOP to the board on connect and on every toggle.
  useEffect(() => {
    if (connected) esp.setRunning(isRunning);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, isRunning]);

  // Push ladder outputs (+ PWM) whenever they change; zero while stopped.
  useEffect(() => {
    if (!connected) return;
    const q = Array.from({ length: 8 }, (_, idx) => qKey[idx] === '1');
    esp.sendOutputs(isRunning ? q : emptyBool8(), isRunning ? pwm : [0, 0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, isRunning, qKey, pwm]);

  const statusBadge =
    esp.status === 'connected'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
      : esp.status === 'connecting'
        ? 'bg-sky-500/15 text-sky-300 border-sky-500/40'
        : esp.status === 'error'
          ? 'bg-red-500/15 text-red-300 border-red-500/40'
          : 'bg-[#19212C] text-[#A7B0BC] border-[#2B3644]';

  const synced = connected && boardRunning === isRunning;

  return (
    <div
      dir={lang === 'fa' ? 'rtl' : 'ltr'}
      className="w-full max-w-3xl mx-auto px-3 py-4 space-y-3 text-[#E8EAED]"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Cpu className="w-5 h-5 shrink-0" />
            {t.title}
            {esp.isVirtual && connected && (
              <span className="px-2 py-0.5 rounded-full border border-violet-400/50 bg-violet-500/15 text-violet-300 text-[10px] font-bold tracking-wide">
                {t.virtualBadge}
              </span>
            )}
          </h2>
          <p className="text-[11px] text-[#A7B0BC] mt-0.5">{t.subtitle}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <HelpButton lang={lang} content={ESP32_HELP} compact />
        <span
          className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold ${statusBadge}`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              connected ? 'bg-emerald-400' : esp.status === 'error' ? 'bg-red-400' : 'bg-[#A7B0BC]'
            }`}
          />
          {t.status[esp.status]}
        </span>
        </div>
      </div>

      {/* Connection */}
      <section className={card}>
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_160px] gap-3">
          <div>
            <label className={labelCls} htmlFor="esp32-host">
              {t.host}
            </label>
            <input
              id="esp32-host"
              dir="ltr"
              className={`${inputCls} text-left`}
              value={host}
              onChange={(e) => setHost(e.target.value)}
              placeholder="192.168.4.1"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              disabled={connected || esp.status === 'connecting'}
            />
            <p className="text-[10px] text-[#A7B0BC] mt-1">{t.hostHint}</p>
          </div>
          <div>
            <label className={labelCls} htmlFor="esp32-pairing">
              {t.pairing}
            </label>
            <input
              id="esp32-pairing"
              dir="ltr"
              className={`${inputCls} text-left`}
              value={pairingCode}
              onChange={(e) => setPairingCode(e.target.value)}
              inputMode="numeric"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              disabled={connected || esp.status === 'connecting'}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {!connected ? (
            <>
              <button
                type="button"
                className={`${btnBase} bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500 flex-1 min-w-[140px]`}
                disabled={esp.status === 'connecting'}
                onClick={() => esp.connect(host, pairingCode)}
              >
                <PlugZap className="w-4 h-4" />
                {t.connect}
              </button>
              <button
                type="button"
                className={`${btnBase} bg-violet-600/80 hover:bg-violet-500 text-white border-violet-400/60 flex-1 min-w-[140px]`}
                disabled={esp.status === 'connecting'}
                onClick={() => esp.connectVirtual()}
              >
                <Radio className="w-4 h-4" />
                {t.virtual}
              </button>
            </>
          ) : (
            <button
              type="button"
              className={`${btnBase} bg-red-600/90 hover:bg-red-500 text-white border-red-400/60 flex-1`}
              onClick={() => esp.disconnect()}
            >
              <Plug className="w-4 h-4" />
              {t.disconnect}
            </button>
          )}
        </div>

        {connected && esp.boardInfo && (
          <p dir="ltr" className="text-[11px] font-mono text-[#A7B0BC] text-left">
            {t.board}: <span className="text-[#E8EAED]">{esp.boardInfo.name}</span>
            {'  ·  '}
            {t.firmware}: <span className="text-[#E8EAED]">{esp.boardInfo.firmware || '—'}</span>
            {'  ·  DI '}
            {esp.boardInfo.io.di}
            {' / DO '}
            {esp.boardInfo.io.do}
            {' / AI '}
            {esp.boardInfo.io.ai}
            {' / PWM '}
            {esp.boardInfo.io.pwm}
          </p>
        )}
      </section>

      {/* RUN / STOP sync */}
      <section className={card}>
        <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
          <Power className="w-4 h-4" />
          {t.runStop}
        </h3>
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
          <span className="px-2.5 py-1.5 rounded-lg bg-[#19212C] border border-[#2B3644]">
            {t.app}:{' '}
            <span dir="ltr" className={isRunning ? 'text-emerald-300' : 'text-red-300'}>
              {isRunning ? t.run : t.stop}
            </span>
          </span>
          <span className="px-2.5 py-1.5 rounded-lg bg-[#19212C] border border-[#2B3644]">
            {t.boardState}:{' '}
            <span dir="ltr" className={boardRunning && connected ? 'text-emerald-300' : 'text-red-300'}>
              {connected ? (boardRunning ? t.run : t.stop) : '—'}
            </span>
          </span>
          <span
            className={`px-2.5 py-1.5 rounded-lg border ${
              !connected
                ? 'bg-[#19212C] text-[#A7B0BC] border-[#2B3644]'
                : synced
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  : 'bg-red-500/15 text-red-300 border-red-500/40'
            }`}
          >
            {!connected ? t.notConnected : synced ? t.synced : t.notSynced}
          </span>
        </div>
      </section>

      {/* Digital inputs */}
      <section className={card}>
        <div>
          <h3 dir="ltr" className="text-xs font-bold text-white text-left">
            {t.inputs}
          </h3>
          <p className="text-[10px] text-[#A7B0BC] mt-0.5">
            {esp.isVirtual && connected ? t.inputsVirtualHint : t.inputsRealHint}
          </p>
        </div>
        <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5" dir="ltr">
          {inputs.map((on, idx) => (
            <Lamp
              key={`i-${idx}`}
              addr={`I0.${idx}`}
              on={connected && on}
              onToggle={
                esp.isVirtual && connected
                  ? () => esp.setVirtualInput(idx, !on)
                  : undefined
              }
            />
          ))}
        </div>
      </section>

      {/* Digital outputs */}
      <section className={card}>
        <div>
          <h3 dir="ltr" className="text-xs font-bold text-white text-left">
            {t.outputs}
          </h3>
          <p className="text-[10px] text-[#A7B0BC] mt-0.5">{t.outputsHint}</p>
        </div>
        <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5" dir="ltr">
          {boardQ.map((on, idx) => (
            <Lamp key={`q-${idx}`} addr={`Q0.${idx}`} on={connected && on} />
          ))}
        </div>
      </section>

      {/* Analog inputs */}
      <section className={card}>
        <div>
          <h3 className="text-xs font-bold text-white">{t.analog}</h3>
          {esp.isVirtual && connected && (
            <p className="text-[10px] text-[#A7B0BC] mt-0.5">{t.analogVirtualHint}</p>
          )}
        </div>
        {[0, 1].map((idx) => {
          const raw = connected ? ai[idx] : 0;
          const pct = Math.round((raw / ESP32_AI_MAX) * 100);
          return (
            <div key={`ai-${idx}`} className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span dir="ltr" className="font-mono font-semibold text-white">
                  AI{idx}
                </span>
                <span dir="ltr" className="font-mono text-[#A7B0BC] tabular-nums">
                  {raw} / {ESP32_AI_MAX} · {pct}% · {((raw / ESP32_AI_MAX) * 3.3).toFixed(2)} V
                </span>
              </div>
              <div dir="ltr" className="h-2 rounded-full bg-[#131922] border border-[#2B3644] overflow-hidden">
                <div
                  className="h-full bg-sky-400 transition-[width] duration-150"
                  style={{ width: `${pct}%` }}
                />
              </div>
              {esp.isVirtual && connected && (
                <input
                  dir="ltr"
                  type="range"
                  min={0}
                  max={ESP32_AI_MAX}
                  step={1}
                  value={raw}
                  aria-label={`AI${idx}`}
                  onChange={(e) => esp.setVirtualAi(idx, Number(e.target.value))}
                  className="w-full min-h-[32px] accent-sky-400 cursor-pointer"
                />
              )}
            </div>
          );
        })}
      </section>

      {/* PWM outputs */}
      <section className={card}>
        <div>
          <h3 className="text-xs font-bold text-white">{t.pwm}</h3>
          <p className="text-[10px] text-[#A7B0BC] mt-0.5">{t.pwmHint}</p>
        </div>
        {[0, 1].map((idx) => (
          <div key={`pwm-${idx}`} className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span dir="ltr" className="font-mono font-semibold text-white">
                PWM{idx}
              </span>
              <span dir="ltr" className="font-mono text-[#A7B0BC] tabular-nums">
                {pwm[idx]} / 255 · {Math.round((pwm[idx] / 255) * 100)}%
              </span>
            </div>
            <input
              dir="ltr"
              type="range"
              min={0}
              max={255}
              step={1}
              value={pwm[idx]}
              aria-label={`PWM${idx}`}
              disabled={!connected}
              onChange={(e) => {
                const next: [number, number] = [pwm[0], pwm[1]];
                next[idx] = Number(e.target.value);
                setPwm(next);
              }}
              className="w-full min-h-[32px] accent-emerald-400 cursor-pointer disabled:opacity-40"
            />
          </div>
        ))}
      </section>

      {/* Event log */}
      <section className={card}>
        <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
          <ScrollText className="w-4 h-4" />
          {t.log}
        </h3>
        {esp.log.length === 0 ? (
          <p className="text-[11px] text-[#A7B0BC]">{t.logEmpty}</p>
        ) : (
          <ul className="max-h-44 overflow-y-auto space-y-1" dir="ltr">
            {[...esp.log].reverse().map((entry) => (
              <li
                key={entry.id}
                className={`text-[11px] font-mono text-left ${
                  entry.level === 'error'
                    ? 'text-red-300'
                    : entry.level === 'warn'
                      ? 'text-orange-300'
                      : 'text-[#A7B0BC]'
                }`}
              >
                <span className="text-[#E8EAED]">
                  {new Date(entry.at).toLocaleTimeString('en-GB')}
                </span>{' '}
                {entry.message}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Safety */}
      <p className="flex gap-2 text-[11px] leading-relaxed text-[#A7B0BC] bg-[#19212C] border border-[#2B3644] rounded-xl p-3">
        <TriangleAlert className="w-4 h-4 shrink-0 text-red-300 mt-0.5" />
        <span>{t.safety}</span>
      </p>
    </div>
  );
};

export default HardwareScreen;
