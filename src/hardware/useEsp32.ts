/**
 * useEsp32 — React hook for the ESP32 Remote I/O board (phase 0/1).
 *
 * One interface, two transports:
 *   - real board:  connect(host, pairingCode) over WebSocket (ws://host:81/)
 *   - virtual:     connectVirtual() — an in-memory simulated board with
 *                  toggleable inputs / AI sliders, for testing the ladder
 *                  and the UI with no hardware attached. `isVirtual` is
 *                  always true in this mode so the UI can badge it clearly.
 *
 * Fail-safe: `status` leaves 'connected' the moment the socket errors,
 * closes, pairing fails, or no frame arrives for RECEIVE_TIMEOUT_MS.
 * On any such transition `lastState` is forced to inputs/outputs as last
 * known for inputs but outputs OFF + running=false, and the coordinator
 * MUST treat the board as gone (force ladder inputs false, stop sending
 * outputs) whenever status !== 'connected'. The board independently
 * forces its relays off after 2 s without a message (heartbeat: 1 s).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AiPair,
  Bool8,
  ESP32_AI_MAX,
  Esp32StateMessage,
  Esp32WelcomeMessage,
  PwmPair,
  decodeBoardMessage,
  emptyBool8,
  encodeHello,
  encodeOutputs,
  encodePing,
  encodeRun,
  encodeStop,
  esp32WebSocketUrl,
  normalizeBool8,
  normalizePwmPair,
} from './esp32Protocol';

export type Esp32Status = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface Esp32LogEntry {
  /** Monotonic id, stable React key. */
  id: number;
  /** Epoch milliseconds. */
  at: number;
  level: 'info' | 'warn' | 'error';
  message: string;
}

export interface UseEsp32 {
  status: Esp32Status;
  /** True only for the in-memory simulated board. */
  isVirtual: boolean;
  /** Welcome frame of the current board, null when not connected. */
  boardInfo: Esp32WelcomeMessage | null;
  /** Latest state frame (synthesised in virtual mode), null before first. */
  lastState: Esp32StateMessage | null;
  /** Chronological event log, capped at 100 entries. */
  log: Esp32LogEntry[];
  /** Connect to a real board. Host may omit scheme/port (default 81). */
  connect: (host: string, pairingCode: string) => void;
  /** Connect to the in-memory virtual board. */
  connectVirtual: () => void;
  /** Send STOP + outputs-off (best effort), then close. Safe to call anytime. */
  disconnect: () => void;
  /**
   * Apply Q0.0..Q0.7 + PWM0/1. No-op unless connected; the board (and the
   * virtual board) only energises outputs while running, otherwise the
   * values are remembered and applied on the next RUN.
   */
  sendOutputs: (q: readonly boolean[], pwm: readonly number[]) => void;
  /** RUN (true) / STOP (false). STOP clears outputs on the board. */
  setRunning: (running: boolean) => void;
  /** Virtual mode only: set I0.<idx>. No-op on a real board. */
  setVirtualInput: (idx: number, value: boolean) => void;
  /** Virtual mode only: set AI<idx> raw counts 0..27648. No-op on real. */
  setVirtualAi: (idx: number, raw: number) => void;
  clearLog: () => void;
}

const HEARTBEAT_MS = 1000;
const RECEIVE_TIMEOUT_MS = 4000;
const LOG_CAP = 100;

interface VirtualBoard {
  i: Bool8;
  ai: AiPair;
  q: Bool8;
  pwm: PwmPair;
  running: boolean;
}

const freshVirtualBoard = (): VirtualBoard => ({
  i: emptyBool8(),
  ai: [0, 0],
  q: emptyBool8(),
  pwm: [0, 0],
  running: false,
});

const virtualState = (v: VirtualBoard): Esp32StateMessage => ({
  type: 'state',
  i: [...v.i] as Bool8,
  // Mirror the firmware: outputs are only energised in RUN.
  q: v.running ? ([...v.q] as Bool8) : emptyBool8(),
  ai: [...v.ai] as AiPair,
  running: v.running,
});

export function useEsp32(): UseEsp32 {
  const [status, setStatus] = useState<Esp32Status>('disconnected');
  const [isVirtual, setIsVirtual] = useState(false);
  const [boardInfo, setBoardInfo] = useState<Esp32WelcomeMessage | null>(null);
  const [lastState, setLastState] = useState<Esp32StateMessage | null>(null);
  const [log, setLog] = useState<Esp32LogEntry[]>([]);

  const socketRef = useRef<WebSocket | null>(null);
  const virtualRef = useRef<VirtualBoard | null>(null);
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const watchdogRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastRxRef = useRef(0);
  const logIdRef = useRef(0);
  // Latest desired outputs/running, re-applied after (re)connect + RUN.
  const desiredRef = useRef<{ q: Bool8; pwm: PwmPair; running: boolean }>({
    q: emptyBool8(),
    pwm: [0, 0],
    running: false,
  });
  // Guards stale socket callbacks after disconnect/reconnect.
  const sessionRef = useRef(0);

  const pushLog = useCallback((level: Esp32LogEntry['level'], message: string) => {
    logIdRef.current += 1;
    const entry: Esp32LogEntry = { id: logIdRef.current, at: Date.now(), level, message };
    setLog((prev) => [...prev.slice(-(LOG_CAP - 1)), entry]);
  }, []);

  const clearTimers = useCallback(() => {
    if (heartbeatRef.current) clearInterval(heartbeatRef.current);
    if (watchdogRef.current) clearInterval(watchdogRef.current);
    heartbeatRef.current = null;
    watchdogRef.current = null;
  }, []);

  /** Common teardown. `next` is 'disconnected' (user) or 'error' (fault). */
  const teardown = useCallback(
    (next: Esp32Status, reason: string, level: Esp32LogEntry['level'] = 'info') => {
      sessionRef.current += 1;
      clearTimers();
      const ws = socketRef.current;
      socketRef.current = null;
      virtualRef.current = null;
      if (ws) {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        try {
          ws.close();
        } catch {
          /* already closed */
        }
      }
      setIsVirtual(false);
      setBoardInfo(null);
      // Fail-safe view of the world: nothing is energised anymore.
      setLastState((prev) =>
        prev ? { ...prev, q: emptyBool8(), running: false } : prev,
      );
      setStatus(next);
      if (reason) pushLog(level, reason);
    },
    [clearTimers, pushLog],
  );

  const disconnect = useCallback(() => {
    const ws = socketRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(encodeOutputs(emptyBool8(), [0, 0]));
        ws.send(encodeStop());
      } catch {
        /* board fail-safe covers a dead socket */
      }
    }
    teardown('disconnected', 'Disconnected');
  }, [teardown]);

  const connectVirtual = useCallback(() => {
    teardown('disconnected', '');
    const v = freshVirtualBoard();
    v.running = desiredRef.current.running;
    v.q = [...desiredRef.current.q] as Bool8;
    v.pwm = [...desiredRef.current.pwm] as PwmPair;
    virtualRef.current = v;
    setIsVirtual(true);
    setBoardInfo({
      type: 'welcome',
      name: 'VIRTUAL ESP32',
      firmware: 'virtual',
      io: { di: 8, do: 8, ai: 2, pwm: 2 },
    });
    setLastState(virtualState(v));
    setStatus('connected');
    pushLog('info', 'Virtual ESP32 connected (simulated board, no hardware)');
  }, [pushLog, teardown]);

  const connect = useCallback(
    (host: string, pairingCode: string) => {
      teardown('disconnected', '');
      const session = sessionRef.current;
      const url = esp32WebSocketUrl(host);
      setStatus('connecting');
      pushLog('info', `Connecting to ${url} …`);

      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch (err) {
        setStatus('error');
        pushLog('error', `Cannot open ${url}: ${err instanceof Error ? err.message : String(err)}`);
        return;
      }
      socketRef.current = ws;
      const alive = () => sessionRef.current === session && socketRef.current === ws;

      ws.onopen = () => {
        if (!alive()) return;
        lastRxRef.current = Date.now();
        ws.send(encodeHello(pairingCode.trim()));
        pushLog('info', 'Socket open, pairing…');
        heartbeatRef.current = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            try {
              ws.send(encodePing());
            } catch {
              /* onclose/onerror will surface it */
            }
          }
        }, HEARTBEAT_MS);
        watchdogRef.current = setInterval(() => {
          if (alive() && Date.now() - lastRxRef.current > RECEIVE_TIMEOUT_MS) {
            teardown('error', 'No data from board for 4 s — outputs forced off (fail-safe)', 'error');
          }
        }, 500);
      };

      ws.onmessage = (event) => {
        if (!alive()) return;
        lastRxRef.current = Date.now();
        const msg = decodeBoardMessage(typeof event.data === 'string' ? event.data : '');
        if (!msg) {
          pushLog('warn', 'Ignored malformed frame from board');
          return;
        }
        switch (msg.type) {
          case 'welcome': {
            setBoardInfo(msg);
            setStatus('connected');
            pushLog('info', `Connected to ${msg.name} (firmware ${msg.firmware || '?'})`);
            // Re-apply the app's current RUN/output intent on the fresh board.
            if (desiredRef.current.running) {
              ws.send(encodeRun());
              ws.send(encodeOutputs(desiredRef.current.q, desiredRef.current.pwm));
            }
            break;
          }
          case 'state':
            setLastState(msg);
            break;
          case 'error':
            teardown('error', `Board error: ${msg.message}`, 'error');
            break;
          case 'pong':
            break;
          default:
            break;
        }
      };

      ws.onerror = () => {
        if (!alive()) return;
        teardown('error', `Connection error (${url}) — outputs forced off (fail-safe)`, 'error');
      };

      ws.onclose = () => {
        if (!alive()) return;
        teardown('error', 'Connection closed by board/network — outputs forced off (fail-safe)', 'warn');
      };
    },
    [pushLog, teardown],
  );

  const sendOutputs = useCallback((q: readonly boolean[], pwm: readonly number[]) => {
    const nq = normalizeBool8([...q]);
    const npwm = normalizePwmPair([...pwm]);
    desiredRef.current.q = nq;
    desiredRef.current.pwm = npwm;

    const v = virtualRef.current;
    if (v) {
      v.q = nq;
      v.pwm = npwm;
      setLastState(virtualState(v));
      return;
    }
    const ws = socketRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(encodeOutputs(nq, npwm));
      } catch {
        /* surfaced via onclose/onerror */
      }
    }
  }, []);

  const setRunning = useCallback(
    (running: boolean) => {
      desiredRef.current.running = running;
      const v = virtualRef.current;
      if (v) {
        v.running = running;
        if (!running) {
          v.q = emptyBool8();
          v.pwm = [0, 0];
          desiredRef.current.q = emptyBool8();
          desiredRef.current.pwm = [0, 0];
        }
        setLastState(virtualState(v));
        pushLog('info', running ? 'Virtual board RUN' : 'Virtual board STOP (outputs off)');
        return;
      }
      const ws = socketRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(running ? encodeRun() : encodeStop());
          if (running) ws.send(encodeOutputs(desiredRef.current.q, desiredRef.current.pwm));
        } catch {
          /* surfaced via onclose/onerror */
        }
        pushLog('info', running ? 'Sent RUN to board' : 'Sent STOP to board (outputs off)');
      }
    },
    [pushLog],
  );

  const setVirtualInput = useCallback((idx: number, value: boolean) => {
    const v = virtualRef.current;
    if (!v || idx < 0 || idx > 7) return;
    v.i[idx] = value;
    setLastState(virtualState(v));
  }, []);

  const setVirtualAi = useCallback((idx: number, raw: number) => {
    const v = virtualRef.current;
    if (!v || idx < 0 || idx > 1) return;
    v.ai[idx] = Math.min(ESP32_AI_MAX, Math.max(0, Math.round(raw) || 0));
    setLastState(virtualState(v));
  }, []);

  const clearLog = useCallback(() => setLog([]), []);

  // Unmount: close the socket without touching state of a dead component.
  useEffect(
    () => () => {
      sessionRef.current += 1;
      clearTimers();
      const ws = socketRef.current;
      socketRef.current = null;
      virtualRef.current = null;
      if (ws) {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        try {
          if (ws.readyState === WebSocket.OPEN) ws.send(encodeStop());
          ws.close();
        } catch {
          /* ignore */
        }
      }
    },
    [clearTimers],
  );

  return {
    status,
    isVirtual,
    boardInfo,
    lastState,
    log,
    connect,
    connectVirtual,
    disconnect,
    sendOutputs,
    setRunning,
    setVirtualInput,
    setVirtualAi,
    clearLog,
  };
}
