import { useEffect, useRef } from 'react';

/**
 * Unified phone/browser back-button stack.
 *
 * Every minimize-able / close-able layer (bottom panels, sheets, dialogs,
 * drawers, collapsible sections, fullscreen runtime…) registers itself while
 * open. One back press closes/minimizes exactly ONE layer: the topmost one
 * (highest priority; most recently opened wins ties). Only when no layer is
 * open does the registered fallback (tab navigation) run, and only after
 * that does the app navigate to projects / exit.
 */

export const BACK_PRIORITY = {
  dialog: 100, // confirm dialogs (delete network/project, new project)
  upgrade: 95,
  helpSheet: 90,
  profile: 60,
  panel: 50, // Instructions / I/O / Edit / Menu bottom panels (minimize)
  inlineForm: 45, // I/O add form, login forgot-password help
  collapsible: 40, // templates library
  hmiSheet: 46, // HMI element editor sheet
  hmiRuntime: 44, // HMI runtime mode (back returns to edit)
} as const;

interface BackLayer {
  id: number;
  priority: number;
  seq: number;
  close: () => void;
}

let nextId = 1;
let nextSeq = 1;
const layers = new Map<number, BackLayer>();
let fallback: (() => boolean) | null = null;

export function registerBackLayer(priority: number, close: () => void): () => void {
  const id = nextId++;
  layers.set(id, { id, priority, seq: nextSeq++, close });
  return () => {
    layers.delete(id);
  };
}

/** Workspace tab-navigation fallback, run only when no layer is open. */
export function setBackFallback(fn: (() => boolean) | null): void {
  fallback = fn;
}

/**
 * Handle one back press. Returns true when a layer was closed/minimized or
 * the fallback consumed the press; false at the root (caller exits / lets
 * the browser navigate).
 */
export function handleBackPress(): boolean {
  let top: BackLayer | null = null;
  for (const layer of layers.values()) {
    if (
      !top ||
      layer.priority > top.priority ||
      (layer.priority === top.priority && layer.seq > top.seq)
    ) {
      top = layer;
    }
  }
  if (top) {
    layers.delete(top.id);
    top.close();
    return true;
  }
  if (fallback) return fallback();
  return false;
}

/** Test/inspection helper: number of currently open layers. */
export function openBackLayerCount(): number {
  return layers.size;
}

/**
 * Register a layer while `open` is true. `close` should minimize/close it
 * (the same action as its on-screen minimize/close affordance).
 */
export function useBackLayer(open: boolean, close: () => void, priority: number): void {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open) return;
    return registerBackLayer(priority, () => closeRef.current());
  }, [open, priority]);
}
