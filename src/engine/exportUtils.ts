import {
  ElementNode,
  EvaluationResult,
  LadderNode,
  Network,
} from '../types/plc';
import { generateProgramSTL } from './stlGenerator';
import { isBlockType, isCoilType } from './plcEngine';

function sanitizeSlug(name: string): string {
  const clean = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || 'simatic-lad-project';
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Normalize non-ASCII text cleanly for standard PDF Helvetica/Courier WinAnsi encoding */
function toPdfAscii(text: string): string {
  return text
    .replace(/[→⇒]/g, '->')
    .replace(/[←⇐]/g, '<-')
    .replace(/[–—]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/·/g, '|')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function escapePdfString(text: string): string {
  return toPdfAscii(text)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapLine(text: string, maxChars: number): string[] {
  const clean = toPdfAscii(text);
  if (clean.length <= maxChars) return [clean];
  const out: string[] = [];
  let remaining = clean;
  while (remaining.length > maxChars) {
    let split = remaining.lastIndexOf(' ', maxChars);
    if (split <= 0) split = maxChars;
    out.push(remaining.slice(0, split).trimEnd());
    remaining = remaining.slice(split).trimStart();
  }
  if (remaining.length > 0) out.push(remaining);
  return out;
}

function summarizeNodes(nodes: LadderNode[]): string {
  return nodes
    .map((n) => {
      if (n.kind === 'ELEMENT') {
        const operand = n.address || n.in1 || n.edgeBit || '';
        return operand ? `${n.type}(${operand})` : n.type;
      }
      const legs = n.branches.map((leg) => `[${summarizeNodes(leg)}]`).join(' OR ');
      return `{${legs}}`;
    })
    .join(' -- ');
}

export function buildPdfReportBytes(
  projectName: string,
  networks: Network[],
  symbols: Record<string, string>
): Uint8Array {
  const stl = generateProgramSTL(networks);
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);

  interface PdfLine {
    text: string;
    font: 'F1' | 'F2' | 'F3';
    size: number;
  }

  const lines: PdfLine[] = [];
  const pushWrapped = (text: string, font: 'F1' | 'F2' | 'F3', size: number, maxChars: number) => {
    for (const part of wrapLine(text, maxChars)) {
      lines.push({ text: part, font, size });
    }
  };

  pushWrapped('SIMATIC LAD Studio Mobile - Printable Project Report', 'F2', 14, 72);
  pushWrapped(`Project: ${projectName}`, 'F2', 11, 82);
  pushWrapped(`Generated: ${nowStr}   |   Networks: ${networks.length}`, 'F1', 9, 92);
  lines.push({ text: '------------------------------------------------------------------------------------', font: 'F3', size: 9 });

  const symbolEntries = Object.entries(symbols).filter(([, v]) => Boolean(v && v.trim()));
  if (symbolEntries.length > 0) {
    pushWrapped('Symbol Table:', 'F2', 11, 82);
    for (const [addr, tag] of symbolEntries) {
      pushWrapped(`  ${addr.padEnd(8, ' ')} : ${tag}`, 'F3', 9, 88);
    }
    lines.push({ text: '', font: 'F1', size: 8 });
  }

  pushWrapped('Ladder Networks:', 'F2', 11, 82);
  if (networks.length === 0) {
    pushWrapped('  (No networks in this project)', 'F1', 10, 88);
  } else {
    networks.forEach((net, idx) => {
      pushWrapped(`NW ${idx + 1}: ${net.title || `Network ${idx + 1}`}`, 'F2', 10, 84);
      if (net.comment) {
        pushWrapped(`  Comment: ${net.comment}`, 'F1', 9, 90);
      }
      const logicSummary = net.nodes.length > 0 ? summarizeNodes(net.nodes) : '(Empty)';
      pushWrapped(`  Logic: ${logicSummary}`, 'F3', 8.5, 88);
      lines.push({ text: '', font: 'F1', size: 6 });
    });
  }

  lines.push({ text: '------------------------------------------------------------------------------------', font: 'F3', size: 9 });
  pushWrapped('Statement List (STL / AWL):', 'F2', 11, 82);
  for (const rawLine of stl.split('\n')) {
    if (rawLine.trim().length === 0) {
      lines.push({ text: '', font: 'F3', size: 9 });
    } else {
      pushWrapped(rawLine, 'F3', 9, 88);
    }
  }

  // Paginate onto A4 (595 x 842 pt)
  const pageHeight = 842;
  const topMargin = 790;
  const bottomMargin = 50;
  const lineSpacing = 14;
  const pages: PdfLine[][] = [];
  let current: PdfLine[] = [];
  let y = topMargin;

  for (const line of lines) {
    if (y < bottomMargin) {
      pages.push(current);
      current = [];
      y = topMargin;
    }
    current.push(line);
    y -= lineSpacing;
  }
  if (current.length > 0 || pages.length === 0) {
    pages.push(current);
  }

  // Build PDF objects:
  // 1: Catalog, 2: Pages, 3: F1 Helvetica, 4: F2 Helvetica-Bold, 5: F3 Courier
  // Then for each page i: pageObj (6 + i*2), contentObj (7 + i*2)
  const objects: string[] = [];
  const pageIds: number[] = [];

  for (let i = 0; i < pages.length; i++) {
    pageIds.push(6 + i * 2);
  }

  objects[1] = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';
  objects[2] = `2 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`;
  objects[3] = '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n';
  objects[4] = '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n';
  objects[5] = '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n';

  for (let i = 0; i < pages.length; i++) {
    const pageObjId = 6 + i * 2;
    const contentObjId = 7 + i * 2;
    const pageLines = pages[i];
    const streamOps: string[] = [];
    let cursorY = topMargin;
    for (const pl of pageLines) {
      if (pl.text.length > 0) {
        streamOps.push(`BT /${pl.font} ${pl.size} Tf 44 ${cursorY} Td (${escapePdfString(pl.text)}) Tj ET`);
      }
      cursorY -= lineSpacing;
    }
    streamOps.push(`BT /F1 8 Tf 44 28 Td (Page ${i + 1} of ${pages.length}) Tj ET`);
    const streamBody = streamOps.join('\n');
    objects[pageObjId] =
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`;
    objects[contentObjId] =
      `${contentObjId} 0 obj\n<< /Length ${streamBody.length} >>\nstream\n${streamBody}\nendstream\nendobj\n`;
  }

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = pdf.length;
    pdf += objects[id];
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length}\n`;
  pdf += '0000000000 65535 f \n';
  for (let id = 1; id < objects.length; id++) {
    pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) {
    bytes[i] = pdf.charCodeAt(i) & 0xff;
  }
  return bytes;
}

export function exportProgramToPdf(
  projectName: string,
  networks: Network[],
  symbols: Record<string, string>
): void {
  const bytes = buildPdfReportBytes(projectName, networks, symbols);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  triggerDownload(blob, `${sanitizeSlug(projectName)}-report.pdf`);
}

// ---------- High-DPI Canvas Ladder PNG Exporter ----------

const NODE_W = 108;
const BOX_W = 128;
const H_GAP = 14;
const LEG_H = 64;

function measureSeriesWidth(nodes: LadderNode[]): number {
  if (nodes.length === 0) return 90;
  let w = 0;
  nodes.forEach((n, idx) => {
    if (idx > 0) w += H_GAP;
    if (n.kind === 'ELEMENT') {
      w += isBlockType(n.type) ? BOX_W : NODE_W;
    } else {
      const legWidths = n.branches.map((leg) => Math.max(96, measureSeriesWidth(leg)));
      w += Math.max(...legWidths) + 28;
    }
  });
  return w;
}

function measureSeriesHeight(nodes: LadderNode[]): number {
  if (nodes.length === 0) return LEG_H;
  let maxH = LEG_H;
  for (const n of nodes) {
    if (n.kind === 'BRANCH') {
      const totalBranchH = n.branches.reduce((acc, leg) => acc + measureSeriesHeight(leg), 0);
      if (totalBranchH > maxH) maxH = totalBranchH;
    }
  }
  return maxH;
}

function drawElement(
  ctx: CanvasRenderingContext2D,
  el: ElementNode,
  x: number,
  wireY: number,
  symbols: Record<string, string>,
  evaluation: EvaluationResult,
  isRunning: boolean
): number {
  const power = evaluation.nodePower[el.id];
  const active = isRunning && Boolean(power?.active);
  const pIn = isRunning && Boolean(power?.powerIn);
  const pOut = isRunning && Boolean(power?.powerOut);
  const w = isBlockType(el.type) ? BOX_W : NODE_W;
  const green = '#22C55E';
  const wireOff = '#4A5A6D';
  const strokeColor = active ? green : '#E8EAED';

  // Address + symbol above/below
  ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = active ? green : '#FFFFFF';
  const topAddr = el.address || el.in1 || el.edgeBit || '';
  if (topAddr) {
    ctx.fillText(topAddr, x + w / 2, wireY - 18);
  }
  const sym = topAddr ? symbols[topAddr] : '';
  if (sym) {
    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#A7B0BC';
    ctx.fillText(sym.slice(0, 14), x + w / 2, wireY + 28);
  }

  if (isBlockType(el.type)) {
    const boxX = x + 10;
    const boxY = wireY - 18;
    const boxW = w - 20;
    const boxH = 38;

    ctx.strokeStyle = pIn ? green : wireOff;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x, wireY);
    ctx.lineTo(boxX, wireY);
    ctx.stroke();

    ctx.strokeStyle = pOut ? green : wireOff;
    ctx.beginPath();
    ctx.moveTo(boxX + boxW, wireY);
    ctx.lineTo(x + w, wireY);
    ctx.stroke();

    ctx.fillStyle = '#131922';
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.strokeStyle = active ? green : '#A7B0BC';
    ctx.lineWidth = 2;
    ctx.strokeRect(boxX, boxY, boxW, boxH);

    ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = active ? green : '#FFFFFF';
    ctx.fillText(el.type, x + w / 2, wireY + 4);

    if (el.tv || el.presetValue !== undefined || el.in2) {
      ctx.font = '9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#A7B0BC';
      const sub = el.tv || (el.presetValue !== undefined ? `PV:${el.presetValue}` : el.in2 || '');
      ctx.fillText(sub, x + w / 2, wireY + 15);
    }
    return w;
  }

  const cx = x + w / 2;

  // Lead-in and lead-out wires
  ctx.strokeStyle = pIn ? green : wireOff;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x, wireY);
  ctx.lineTo(cx - 12, wireY);
  ctx.stroke();

  ctx.strokeStyle = pOut ? green : wireOff;
  ctx.beginPath();
  ctx.moveTo(cx + 12, wireY);
  ctx.lineTo(x + w, wireY);
  ctx.stroke();

  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 2.4;

  if (isCoilType(el.type)) {
    // Coil arcs ( )
    ctx.beginPath();
    ctx.arc(cx - 4, wireY, 11, Math.PI * 0.65, Math.PI * 1.35);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + 4, wireY, 11, -Math.PI * 0.35, Math.PI * 0.35);
    ctx.stroke();
    const inner =
      el.type === 'SET'
        ? 'S'
        : el.type === 'RESET'
          ? 'R'
          : el.type === 'NCOIL'
            ? '/'
            : el.type === 'MID'
              ? '#'
              : '';
    if (inner) {
      ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = strokeColor;
      ctx.fillText(inner, cx, wireY + 4);
    }
  } else {
    // Contact | |
    ctx.beginPath();
    ctx.moveTo(cx - 9, wireY - 11);
    ctx.lineTo(cx - 9, wireY + 11);
    ctx.moveTo(cx + 9, wireY - 11);
    ctx.lineTo(cx + 9, wireY + 11);
    ctx.stroke();
    if (el.type === 'NC' || el.type === 'NOT') {
      ctx.beginPath();
      ctx.moveTo(cx - 6, wireY + 9);
      ctx.lineTo(cx + 6, wireY - 9);
      ctx.stroke();
    } else if (el.type === 'P' || el.type === 'POS_BOX') {
      ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = strokeColor;
      ctx.fillText('P', cx, wireY + 4);
    } else if (el.type === 'N' || el.type === 'NEG_BOX') {
      ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = strokeColor;
      ctx.fillText('N', cx, wireY + 4);
    }
  }

  return w;
}

function drawSeries(
  ctx: CanvasRenderingContext2D,
  nodes: LadderNode[],
  startX: number,
  wireY: number,
  totalWidth: number,
  symbols: Record<string, string>,
  evaluation: EvaluationResult,
  isRunning: boolean
): void {
  const wireOff = '#4A5A6D';
  let curX = startX;

  nodes.forEach((node, idx) => {
    if (idx > 0) {
      ctx.strokeStyle = wireOff;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(curX, wireY);
      ctx.lineTo(curX + H_GAP, wireY);
      ctx.stroke();
      curX += H_GAP;
    }

    if (node.kind === 'ELEMENT') {
      curX += drawElement(ctx, node, curX, wireY, symbols, evaluation, isRunning);
    } else {
      const innerMaxW = Math.max(
        96,
        ...node.branches.map((leg) => measureSeriesWidth(leg))
      );
      const splitX = curX + 14;
      const joinX = splitX + innerMaxW;
      const totalBrW = innerMaxW + 28;

      ctx.strokeStyle = wireOff;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(curX, wireY);
      ctx.lineTo(splitX, wireY);
      ctx.stroke();

      let legTopY = wireY;
      const legYs: number[] = [];
      node.branches.forEach((leg, legIdx) => {
        const legH = measureSeriesHeight(leg);
        const legY = legIdx === 0 ? wireY : legTopY;
        legYs.push(legY);
        const legW = measureSeriesWidth(leg);
        drawSeries(ctx, leg, splitX, legY, legW, symbols, evaluation, isRunning);
        if (legW < innerMaxW) {
          ctx.strokeStyle = wireOff;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(splitX + legW, legY);
          ctx.lineTo(joinX, legY);
          ctx.stroke();
        }
        legTopY = legY + legH;
      });

      const firstY = legYs[0];
      const lastY = legYs[legYs.length - 1];
      ctx.strokeStyle = wireOff;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(splitX, firstY);
      ctx.lineTo(splitX, lastY);
      if (node.closed !== false) {
        ctx.moveTo(joinX, firstY);
        ctx.lineTo(joinX, lastY);
        ctx.moveTo(joinX, wireY);
        ctx.lineTo(curX + totalBrW, wireY);
      }
      ctx.stroke();

      curX += totalBrW;
    }
  });

  if (curX < startX + totalWidth) {
    ctx.strokeStyle = wireOff;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(curX, wireY);
    ctx.lineTo(startX + totalWidth, wireY);
    ctx.stroke();
  }
}

export async function exportLadderToPng(
  projectName: string,
  networks: Network[],
  symbols: Record<string, string>,
  evaluation: EvaluationResult,
  isRunning: boolean
): Promise<boolean> {
  const padX = 28;
  const headerH = 56;
  const netPadY = 16;
  const netHeaderH = 32;

  const netLayouts = networks.map((net) => {
    const contentW = Math.max(420, measureSeriesWidth(net.nodes));
    const contentH = Math.max(LEG_H, measureSeriesHeight(net.nodes));
    return { net, contentW, contentH };
  });

  const canvasW = Math.max(
    680,
    ...netLayouts.map((l) => l.contentW + padX * 2 + 40)
  );
  const canvasH =
    headerH +
    24 +
    (netLayouts.length === 0
      ? 120
      : netLayouts.reduce(
          (sum, l) => sum + netHeaderH + l.contentH + netPadY * 2 + 14,
          0
        ));

  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = canvasW * scale;
  canvas.height = canvasH * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  ctx.scale(scale, scale);

  // Dark SIMATIC grey-black background
  ctx.fillStyle = '#131922';
  ctx.fillRect(0, 0, canvasW, canvasH);

  // Header bar
  ctx.fillStyle = '#19212C';
  ctx.fillRect(0, 0, canvasW, headerH);
  ctx.strokeStyle = '#2B3644';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, headerH);
  ctx.lineTo(canvasW, headerH);
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`SIMATIC LAD Studio — ${projectName}`, 20, 26);

  ctx.fillStyle = '#A7B0BC';
  ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(
    `${networks.length} Network${networks.length === 1 ? '' : 's'} · ${isRunning ? 'RUN' : 'STOP'} · ${new Date().toLocaleString()}`,
    20,
    44
  );

  let y = headerH + 16;
  if (netLayouts.length === 0) {
    ctx.fillStyle = '#1E2733';
    ctx.fillRect(20, y, canvasW - 40, 80);
    ctx.strokeStyle = '#2B3644';
    ctx.strokeRect(20, y, canvasW - 40, 80);
    ctx.fillStyle = '#E8EAED';
    ctx.font = '13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Empty Project — 0 Networks', canvasW / 2, y + 44);
  } else {
    netLayouts.forEach((layout, idx) => {
      const cardH = netHeaderH + layout.contentH + netPadY * 2;
      const cardX = 16;
      const cardW = canvasW - 32;

      ctx.fillStyle = '#1E2733';
      ctx.fillRect(cardX, y, cardW, cardH);
      ctx.strokeStyle = '#2B3644';
      ctx.lineWidth = 1;
      ctx.strokeRect(cardX, y, cardW, cardH);

      ctx.fillStyle = '#19212C';
      ctx.fillRect(cardX, y, cardW, netHeaderH);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 12px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`NW ${idx + 1} · ${layout.net.title || `Network ${idx + 1}`}`, cardX + 12, y + 20);

      const railX = cardX + 18;
      const wireY = y + netHeaderH + netPadY + 26;

      // Left power rail
      ctx.fillStyle = isRunning ? '#22C55E' : '#4A5A6D';
      ctx.fillRect(railX, y + netHeaderH + 10, 4, layout.contentH + 6);

      drawSeries(
        ctx,
        layout.net.nodes,
        railX + 4,
        wireY,
        cardW - 36,
        symbols,
        evaluation,
        isRunning
      );

      y += cardH + 14;
    });
  }

  return new Promise<boolean>((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        resolve(false);
        return;
      }
      triggerDownload(blob, `${sanitizeSlug(projectName)}-ladder.png`);
      resolve(true);
    }, 'image/png');
  });
}
