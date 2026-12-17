/**
 * ESP32 Remote I/O protocol — SIMATIC LAD Studio Mobile (phase 0/1)
 * =================================================================
 *
 * Transport: WebSocket, JSON text frames, default `ws://<host>:81/`.
 * The phone runs the ladder logic (Remote I/O model); the ESP32 only
 * reports physical inputs and applies physical outputs. A later
 * on-board runtime (phase 2) reuses this same framing.
 *
 * App -> board
 * ------------
 *   { "type": "hello",   "pairingCode": "123456" }          first frame after connect
 *   { "type": "outputs", "q": [bool x8], "pwm": [0..255, 0..255] }
 *   { "type": "run" }                                        enable outputs
 *   { "type": "stop" }                                       disable + clear outputs
 *   { "type": "ping" }                                       heartbeat, app sends every 1 s
 *
 * Board -> app
 * ------------
 *   { "type": "welcome", "name": "SIMATIC-ESP32", "firmware": "1.0.0",
 *     "io": { "di": 8, "do": 8, "ai": 2, "pwm": 2 } }       reply to a valid hello
 *   { "type": "state", "i": [bool x8], "q": [bool x8],
 *     "ai": [raw, raw], "running": bool }                   on change + every 200 ms
 *   { "type": "error", "message": "..." }                    e.g. wrong pairing code
 *   { "type": "pong" }                                       reply to ping
 *
 * Addressing / ranges
 * -------------------
 *   i[0..7]   = I0.0..I0.7   (digital inputs)
 *   q[0..7]   = Q0.0..Q0.7   (relay outputs)
 *   ai[0..1]  = AI0/AI1 raw counts, Siemens scale 0..27648
 *   pwm[0..1] = PWM0/PWM1 duty 0..255
 *
 * Fail-safe contract
 * ------------------
 *   - Outputs are OFF at board boot and after STOP.
 *   - `outputs` frames are only applied while the board is in RUN.
 *   - If the board sees no message for 2 s, or the socket drops, it
 *     forces all outputs/PWM off and leaves RUN. The app mirrors this:
 *     on disconnect/error it must treat inputs as all-false and stop
 *     trusting the last output state (see useEsp32 / HardwareScreen).
 *   - No command other than `hello` is accepted before pairing.
 *
 * This module is pure (no React, no sockets) so it can be unit-tested
 * and reused by a future native transport.
 */

export const ESP32_DEFAULT_PORT = 81;
export const ESP32_DI_COUNT = 8;
export const ESP32_DO_COUNT = 8;
export const ESP32_AI_COUNT = 2;
export const ESP32_PWM_COUNT = 2;
/** Siemens analog nominal range: 0..27648 counts. */
export const ESP32_AI_MAX = 27648;
export const ESP32_PWM_MAX = 255;

/** Fixed-length boolean byte, e.g. I0.0..I0.7 or Q0.0..Q0.7. */
export type Bool8 = [boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean];
export type AiPair = [number, number];
export type PwmPair = [number, number];

export interface Esp32IoCounts {
  di: number;
  do: number;
  ai: number;
  pwm: number;
}

/* ------------------------------------------------------------------ */
/* App -> board                                                        */
/* ------------------------------------------------------------------ */

export interface Esp32HelloMessage {
  type: 'hello';
  pairingCode: string;
}

export interface Esp32OutputsMessage {
  type: 'outputs';
  q: Bool8;
  pwm: PwmPair;
}

export interface Esp32RunMessage {
  type: 'run';
}

export interface Esp32StopMessage {
  type: 'stop';
}

export interface Esp32PingMessage {
  type: 'ping';
}

export type Esp32AppMessage =
  | Esp32HelloMessage
  | Esp32OutputsMessage
  | Esp32RunMessage
  | Esp32StopMessage
  | Esp32PingMessage;

/* ------------------------------------------------------------------ */
/* Board -> app                                                        */
/* ------------------------------------------------------------------ */

export interface Esp32WelcomeMessage {
  type: 'welcome';
  name: string;
  firmware: string;
  io: Esp32IoCounts;
}

export interface Esp32StateMessage {
  type: 'state';
  i: Bool8;
  q: Bool8;
  ai: AiPair;
  running: boolean;
}

export interface Esp32ErrorMessage {
  type: 'error';
  message: string;
}

export interface Esp32PongMessage {
  type: 'pong';
}

export type Esp32BoardMessage =
  | Esp32WelcomeMessage
  | Esp32StateMessage
  | Esp32ErrorMessage
  | Esp32PongMessage;

/* ------------------------------------------------------------------ */
/* Normalisation helpers                                               */
/* ------------------------------------------------------------------ */

export const emptyBool8 = (): Bool8 => [false, false, false, false, false, false, false, false];

/** Coerce unknown/short input into exactly 8 booleans (missing = false). */
export function normalizeBool8(value: unknown): Bool8 {
  const arr = Array.isArray(value) ? value : [];
  const out = emptyBool8();
  for (let idx = 0; idx < ESP32_DI_COUNT; idx += 1) out[idx] = arr[idx] === true;
  return out;
}

const clampInt = (value: unknown, min: number, max: number): number => {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 0;
  return Math.min(max, Math.max(min, n));
};

/** Coerce unknown input into an AI pair clamped to 0..27648. */
export function normalizeAiPair(value: unknown): AiPair {
  const arr = Array.isArray(value) ? value : [];
  return [clampInt(arr[0], 0, ESP32_AI_MAX), clampInt(arr[1], 0, ESP32_AI_MAX)];
}

/** Coerce unknown input into a PWM pair clamped to 0..255. */
export function normalizePwmPair(value: unknown): PwmPair {
  const arr = Array.isArray(value) ? value : [];
  return [clampInt(arr[0], 0, ESP32_PWM_MAX), clampInt(arr[1], 0, ESP32_PWM_MAX)];
}

/**
 * Build the WebSocket URL for a user-entered host.
 * Accepts "192.168.1.50", "192.168.1.50:81", "simatic-esp32.local",
 * "ws://192.168.1.50:81/" — adds ws:// and the default port when absent.
 */
export function esp32WebSocketUrl(host: string): string {
  let h = (host ?? '').trim();
  h = h.replace(/^wss?:\/\//i, '').replace(/\/+$/, '');
  if (!h) h = 'simatic-esp32.local';
  // Host part may already carry a port (but not for a bare IPv6 literal,
  // which this LAN tool does not need to support).
  const hasPort = /:\d+$/.test(h);
  return `ws://${h}${hasPort ? '' : `:${ESP32_DEFAULT_PORT}`}/`;
}

/* ------------------------------------------------------------------ */
/* Encode (app -> board)                                               */
/* ------------------------------------------------------------------ */

export const encodeHello = (pairingCode: string): string =>
  JSON.stringify({ type: 'hello', pairingCode } satisfies Esp32HelloMessage);

export const encodeOutputs = (q: readonly boolean[], pwm: readonly number[]): string =>
  JSON.stringify({
    type: 'outputs',
    q: normalizeBool8([...q]),
    pwm: normalizePwmPair([...pwm]),
  } satisfies Esp32OutputsMessage);

export const encodeRun = (): string => JSON.stringify({ type: 'run' } satisfies Esp32RunMessage);

export const encodeStop = (): string => JSON.stringify({ type: 'stop' } satisfies Esp32StopMessage);

export const encodePing = (): string => JSON.stringify({ type: 'ping' } satisfies Esp32PingMessage);

/** Encode any app message; outputs are normalised/clamped on the way out. */
export function encodeAppMessage(message: Esp32AppMessage): string {
  switch (message.type) {
    case 'hello':
      return encodeHello(message.pairingCode);
    case 'outputs':
      return encodeOutputs(message.q, message.pwm);
    case 'run':
      return encodeRun();
    case 'stop':
      return encodeStop();
    case 'ping':
      return encodePing();
    default:
      return JSON.stringify(message);
  }
}

/* ------------------------------------------------------------------ */
/* Decode (board -> app)                                               */
/* ------------------------------------------------------------------ */

/**
 * Parse one board frame. Returns null for anything malformed or of an
 * unknown type — callers should log and ignore null, never throw on
 * wire data. Known frames are normalised (arrays padded/clamped).
 */
export function decodeBoardMessage(raw: unknown): Esp32BoardMessage | null {
  let data: unknown = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!data || typeof data !== 'object') return null;
  const msg = data as Record<string, unknown>;

  switch (msg.type) {
    case 'welcome': {
      const io = (msg.io ?? {}) as Record<string, unknown>;
      return {
        type: 'welcome',
        name: typeof msg.name === 'string' && msg.name ? msg.name : 'ESP32',
        firmware: typeof msg.firmware === 'string' ? msg.firmware : '',
        io: {
          di: clampInt(io.di, 0, 64) || ESP32_DI_COUNT,
          do: clampInt(io.do, 0, 64) || ESP32_DO_COUNT,
          ai: clampInt(io.ai, 0, 64) || ESP32_AI_COUNT,
          pwm: clampInt(io.pwm, 0, 64) || ESP32_PWM_COUNT,
        },
      };
    }
    case 'state':
      return {
        type: 'state',
        i: normalizeBool8(msg.i),
        q: normalizeBool8(msg.q),
        ai: normalizeAiPair(msg.ai),
        running: msg.running === true,
      };
    case 'error':
      return {
        type: 'error',
        message: typeof msg.message === 'string' && msg.message ? msg.message : 'Unknown board error',
      };
    case 'pong':
      return { type: 'pong' };
    default:
      return null;
  }
}
