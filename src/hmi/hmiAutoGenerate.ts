// Auto-generate an HMI screen from a ladder project (used on JSON import
// when the imported file carries no HMI, and from the HMI editor button).
// Pure function: networks + symbols in, HmiProject out. No overlap: elements
// are laid out in grouped rows on the 12-column grid.
import {
  HmiElement,
  HmiProject,
  newHmiId,
} from './hmiTypes';

interface LadderNodeLike {
  kind: string;
  type?: string;
  address?: string;
  edgeBit?: string;
  in1?: string;
  in2?: string;
  out?: string;
  pin2?: { address?: string };
  pinS?: { address?: string };
  pinCD?: { address?: string };
  analog?: { resetAddr?: string };
  branches?: LadderNodeLike[][];
}

interface NetworkLike {
  nodes: LadderNodeLike[];
}

const BIT_RE = /^([IQM])(\d+)\.(\d+)$/;
const WORD_RE = /^(PIW|PQW|MW|MD|IW|QW)(\d+)$/;

function sortBits(a: string, b: string): number {
  const pa = BIT_RE.exec(a);
  const pb = BIT_RE.exec(b);
  if (!pa || !pb) return a.localeCompare(b);
  return (
    Number(pa[2]) - Number(pb[2]) || Number(pa[3]) - Number(pb[3])
  );
}

function sortWords(a: string, b: string): number {
  const pa = WORD_RE.exec(a);
  const pb = WORD_RE.exec(b);
  if (!pa || !pb) return a.localeCompare(b);
  return pa[1].localeCompare(pb[1]) || Number(pa[2]) - Number(pb[2]);
}

export interface CollectedTags {
  inputs: string[];
  outputs: string[];
  markers: string[];
  values: string[];
}

/** Collect I/Q/M bit tags and MW/MD/PIW/PQW value tags used by a project. */
export function collectProjectTags(networks: NetworkLike[]): CollectedTags {
  const inputs = new Set<string>();
  const outputs = new Set<string>();
  const markers = new Set<string>();
  const values = new Set<string>();

  const add = (raw?: string) => {
    if (!raw) return;
    const s = String(raw).trim().toUpperCase().replace(/\s+/g, '');
    const bit = BIT_RE.exec(s);
    if (bit && Number(bit[3]) <= 7) {
      if (bit[1] === 'I') inputs.add(s);
      else if (bit[1] === 'Q') outputs.add(s);
      else markers.add(s);
      return;
    }
    if (WORD_RE.test(s)) values.add(s);
  };

  const walk = (nodes: LadderNodeLike[]) => {
    for (const node of nodes) {
      if (node.kind === 'ELEMENT') {
        add(node.address);
        add(node.edgeBit);
        add(node.in1);
        add(node.in2);
        add(node.out);
        add(node.pin2?.address);
        add(node.pinS?.address);
        add(node.pinCD?.address);
        add(node.analog?.resetAddr);
        for (const key of Object.keys(node)) {
          if (key.startsWith('pin') && key.endsWith('Row')) {
            const row = (node as unknown as Record<string, unknown>)[key];
            if (Array.isArray(row)) walk(row as LadderNodeLike[]);
          }
        }
      } else if (Array.isArray(node.branches)) {
        node.branches.forEach(walk);
      }
    }
  };
  networks.forEach((n) => walk(n.nodes || []));

  return {
    inputs: Array.from(inputs).sort(sortBits),
    outputs: Array.from(outputs).sort(sortBits),
    markers: Array.from(markers).sort(sortBits),
    values: Array.from(values).sort(sortWords),
  };
}

/**
 * Build an HMI project for a ladder project: pushbuttons for inputs,
 * lamps for outputs, selectors for markers, numeric displays for values.
 * Symbol names become element titles when available.
 */
export function generateHmiForProject(
  networks: NetworkLike[],
  symbols: Record<string, string> = {},
  projectName?: string
): HmiProject {
  const tags = collectProjectTags(networks);
  const elements: HmiElement[] = [];
  let y = 0;

  // Symbol keys may arrive with different case/spacing from imported JSON
  // (e.g. "i0.0" or "I 0.0"); normalise them so the tag name is found.
  // The element label is the symbol/tag name when one exists — never the
  // raw address like I0.0 — and only falls back to the address otherwise.
  const symbolByTag = new Map<string, string>();
  for (const [key, value] of Object.entries(symbols || {})) {
    const name = typeof value === 'string' ? value.trim() : '';
    if (!name) continue;
    const normKey = key.trim().toUpperCase().replace(/\s+/g, '');
    if (name.toUpperCase().replace(/\s+/g, '') === normKey) continue;
    symbolByTag.set(normKey, name);
  }

  const title = (tag: string): { fa: string; en: string } => {
    const sym = symbolByTag.get(tag);
    return sym ? { fa: sym, en: sym } : { fa: tag, en: tag };
  };

  const label = (fa: string, en: string) => {
    elements.push({
      id: newHmiId('el'),
      kind: 'label',
      x: 0,
      y,
      w: 12,
      h: 1,
      textFa: fa,
      textEn: en,
    });
    y += 1;
  };

  // Lay items in rows of `perRow`, each w wide and h tall. No overlap.
  const grid = (
    items: string[],
    perRow: number,
    w: number,
    h: number,
    make: (tag: string, x: number, yy: number) => HmiElement
  ) => {
    items.forEach((tag, i) => {
      const col = i % perRow;
      const row = Math.floor(i / perRow);
      elements.push(make(tag, col * w, y + row * h));
    });
    if (items.length > 0) y += Math.ceil(items.length / perRow) * h;
  };

  label(
    projectName ? `پنل اپراتور — ${projectName}` : 'پنل اپراتور',
    projectName ? `Operator Panel — ${projectName}` : 'Operator Panel'
  );

  if (tags.inputs.length > 0) {
    label('ورودی‌ها', 'Inputs');
    grid(tags.inputs, 4, 3, 2, (tag, x, yy) => {
      const t = title(tag);
      return {
        id: newHmiId('el'),
        kind: 'pushbutton',
        x,
        y: yy,
        w: 3,
        h: 2,
        textFa: t.fa,
        textEn: t.en,
        tag,
        momentary: false,
        colorOn: '#3B82F6',
      };
    });
  }

  if (tags.outputs.length > 0) {
    label('خروجی‌ها', 'Outputs');
    grid(tags.outputs, 4, 3, 2, (tag, x, yy) => {
      const t = title(tag);
      return {
        id: newHmiId('el'),
        kind: 'lamp',
        x,
        y: yy,
        w: 3,
        h: 2,
        textFa: t.fa,
        textEn: t.en,
        tag,
        colorOn: '#22C55E',
      };
    });
  }

  if (tags.markers.length > 0) {
    label('حافظه‌ها (M)', 'Markers (M)');
    grid(tags.markers, 4, 3, 2, (tag, x, yy) => {
      const t = title(tag);
      return {
        id: newHmiId('el'),
        kind: 'selector',
        x,
        y: yy,
        w: 3,
        h: 2,
        textFa: t.fa,
        textEn: t.en,
        tag,
      };
    });
  }

  if (tags.values.length > 0) {
    label('مقادیر', 'Values');
    grid(tags.values, 3, 4, 2, (tag, x, yy) => {
      const t = title(tag);
      const isAnalogRaw = tag.startsWith('PIW') || tag.startsWith('PQW');
      return {
        id: newHmiId('el'),
        kind: 'numericDisplay',
        x,
        y: yy,
        w: 4,
        h: 2,
        textFa: t.fa,
        textEn: t.en,
        tag,
        min: 0,
        max: isAnalogRaw ? 27648 : 100,
        unit: '',
      };
    });
  }

  return {
    version: 1,
    screens: [
      {
        id: newHmiId('scr'),
        nameFa: 'صفحه اصلی',
        nameEn: 'Main',
        elements,
      },
    ],
    alarms: [],
    recipes: [],
  };
}

/** True when an HMI project has at least one screen with elements. */
export function hmiHasContent(hmi: unknown): boolean {
  if (!hmi || typeof hmi !== 'object') return false;
  const screens = (hmi as { screens?: unknown }).screens;
  if (!Array.isArray(screens) || screens.length === 0) return false;
  return screens.some(
    (s) =>
      s &&
      typeof s === 'object' &&
      Array.isArray((s as { elements?: unknown }).elements) &&
      ((s as { elements: unknown[] }).elements.length > 0)
  );
}
