// Pure HMI element editing operations (rename / delete / duplicate /
// change kind). Kept separate from the view so they are unit-testable and
// every edit produces a fresh HmiProject that persists via project JSON.
import {
  clampElementToGrid,
  createHmiElement,
  HMI_COMPACT_SIZE,
  HMI_GRID_COLS,
  newHmiId,
  normalizeTag,
  type HmiElement,
  type HmiElementKind,
  type HmiProject,
} from './hmiTypes';

function mapScreen(
  hmi: HmiProject,
  screenId: string,
  fn: (elements: HmiElement[]) => HmiElement[],
): HmiProject {
  return {
    ...hmi,
    screens: hmi.screens.map((s) =>
      s.id === screenId ? { ...s, elements: fn(s.elements) } : s,
    ),
  };
}

export function updateHmiElement(
  hmi: HmiProject,
  screenId: string,
  elementId: string,
  patch: Partial<HmiElement>,
): HmiProject {
  return mapScreen(hmi, screenId, (els) =>
    els.map((e) => (e.id === elementId ? clampElementToGrid({ ...e, ...patch }) : e)),
  );
}

/** Rename an element. Sets both languages so the name shows in FA and EN. */
export function renameHmiElement(
  hmi: HmiProject,
  screenId: string,
  elementId: string,
  name: string,
): HmiProject {
  return updateHmiElement(hmi, screenId, elementId, { textFa: name, textEn: name });
}

export function deleteHmiElement(
  hmi: HmiProject,
  screenId: string,
  elementId: string,
): { hmi: HmiProject; removed: HmiElement | null; index: number } {
  const screen = hmi.screens.find((s) => s.id === screenId);
  const index = screen ? screen.elements.findIndex((e) => e.id === elementId) : -1;
  const removed = index >= 0 && screen ? screen.elements[index] : null;
  return {
    hmi: mapScreen(hmi, screenId, (els) => els.filter((e) => e.id !== elementId)),
    removed,
    index,
  };
}

/** Undo a delete: put the element back at its original index. */
export function restoreHmiElement(
  hmi: HmiProject,
  screenId: string,
  element: HmiElement,
  index: number,
): HmiProject {
  return mapScreen(hmi, screenId, (els) => {
    if (els.some((e) => e.id === element.id)) return els;
    const next = [...els];
    next.splice(Math.max(0, Math.min(index, next.length)), 0, element);
    return next;
  });
}

export function duplicateHmiElement(
  hmi: HmiProject,
  screenId: string,
  elementId: string,
): { hmi: HmiProject; copyId: string | null } {
  const screen = hmi.screens.find((s) => s.id === screenId);
  const src = screen?.elements.find((e) => e.id === elementId);
  if (!src) return { hmi, copyId: null };
  const copy = clampElementToGrid({ ...src, id: newHmiId('el'), y: src.y + src.h });
  return {
    hmi: mapScreen(hmi, screenId, (els) => [...els, copy]),
    copyId: copy.id,
  };
}

const NUMERIC: HmiElementKind[] = ['numericDisplay', 'numericInput', 'barGraph', 'gauge'];
const TAGGED: HmiElementKind[] = [
  'pushbutton',
  'lamp',
  'selector',
  'numericDisplay',
  'numericInput',
  'barGraph',
  'gauge',
];

/**
 * Change element kind, keeping name, position, size and (when the new kind
 * uses one) the bound tag. Missing kind-specific fields get sane defaults.
 */
export function changeHmiElementKind(
  hmi: HmiProject,
  screenId: string,
  elementId: string,
  kind: HmiElementKind,
): HmiProject {
  const screen = hmi.screens.find((s) => s.id === screenId);
  const src = screen?.elements.find((e) => e.id === elementId);
  if (!src || src.kind === kind) return hmi;
  const defaults = createHmiElement(kind, src.x, src.y);
  const next: HmiElement = {
    ...defaults,
    id: src.id,
    kind,
    x: src.x,
    y: src.y,
    w: Math.max(src.w, kind === 'label' ? 1 : 2),
    h: src.h,
    textFa: src.textFa,
    textEn: src.textEn,
    colorOn: src.colorOn ?? defaults.colorOn,
  };
  if (TAGGED.includes(kind)) {
    next.tag = src.tag ? normalizeTag(src.tag) : defaults.tag;
  } else {
    next.tag = undefined;
  }
  if (kind === 'pushbutton') next.momentary = src.momentary ?? false;
  if (NUMERIC.includes(kind)) {
    next.min = src.min ?? defaults.min ?? 0;
    next.max = src.max ?? defaults.max ?? 100;
    next.unit = src.unit ?? defaults.unit ?? '';
  }
  if (kind === 'navButton') next.targetScreenId = src.targetScreenId;
  return updateHmiElement(hmi, screenId, elementId, next);
}

/**
 * Reflow a screen's elements to compact proportional sizes, preserving
 * reading order (top-to-bottom, left-to-right), labels, tags and types.
 * Labels become slim full-width bars on their own row; other elements are
 * shelf-packed so several fit per row without overlap.
 */
export function compactHmiLayout(hmi: HmiProject, screenId: string): HmiProject {
  return mapScreen(hmi, screenId, (els) => {
    const ordered = [...els].sort((a, b) => a.y - b.y || a.x - b.x);
    let x = 0;
    let y = 0;
    let rowH = 0;
    return ordered.map((el) => {
      const size = HMI_COMPACT_SIZE[el.kind] ?? { w: 3, h: 2 };
      if (el.kind === 'label') {
        if (x > 0) { y += rowH; x = 0; rowH = 0; }
        const placed = { ...el, x: 0, y, w: HMI_GRID_COLS, h: 1 };
        y += 1;
        return placed;
      }
      if (x + size.w > HMI_GRID_COLS) { y += rowH; x = 0; rowH = 0; }
      const placed = { ...el, x, y, w: size.w, h: size.h };
      x += size.w;
      rowH = Math.max(rowH, size.h);
      return placed;
    });
  });
}
