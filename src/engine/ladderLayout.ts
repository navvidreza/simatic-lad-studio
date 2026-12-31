// v64 layout helpers: terminal coil pinned to the right end of the network
// (SIMATIC Manager / TIA style). The part before the coil keeps its natural
// size (same size as the coil) and only scales down when the rung is too
// long for the available network width; the wire fills the remaining space.

export const FIT_MAX_SCALE = 1;
export const FIT_MIN_SCALE = 0.5;

/** Scale so `naturalWidth` fills `availableWidth`, clamped to sane limits. */
export function fitScale(availableWidth: number, naturalWidth: number): number {
  if (!Number.isFinite(availableWidth) || !Number.isFinite(naturalWidth)) return 1;
  if (availableWidth <= 0 || naturalWidth <= 0) return 1;
  const raw = availableWidth / naturalWidth;
  return Math.min(FIT_MAX_SCALE, Math.max(FIT_MIN_SCALE, raw));
}

export interface TerminalCoilSplit<N> {
  /** Nodes before the terminal coil (scaled to fill the network width). */
  before: N[];
  /** The terminal coil node, or null when the network does not end in a coil. */
  coil: N | null;
}

/**
 * Split a network's top-level nodes into [everything before the coil, coil]
 * when the last node is a coil-type element and something precedes it.
 * Only the final coil is pinned; earlier coils stay in the scaled part.
 */
export function splitTerminalCoil<N extends { kind: string; type?: string }>(
  nodes: N[],
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  isCoil: (type: any) => boolean
): TerminalCoilSplit<N> {
  if (nodes.length >= 2) {
    const last = nodes[nodes.length - 1];
    if (last.kind === 'ELEMENT' && last.type && isCoil(last.type)) {
      return { before: nodes.slice(0, -1), coil: last };
    }
  }
  return { before: nodes, coil: null };
}
