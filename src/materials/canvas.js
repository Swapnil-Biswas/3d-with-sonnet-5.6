import { mulberry32 } from '../core/util.js';

export const SERIF = '"IM Fell English", "Iowan Old Style", Georgia, serif';
export const SMALL_CAPS = '"IM Fell English SC", "IM Fell English", Georgia, serif';
export const SCRIPT = '"Pinyon Script", "IM Fell English", cursive';

export async function loadFonts() {
  const faces = [`32px ${SERIF}`, `italic 32px ${SERIF}`, `32px ${SMALL_CAPS}`, `48px ${SCRIPT}`];
  await Promise.all(faces.map((f) => document.fonts.load(f).catch(() => null)));
}

/** Word wraps text and returns the y position after the last line. */
export function wrapText(ctx, text, x, y, maxWidth, lineHeight, { justify = false } = {}) {
  const paragraphs = String(text).split('\n');
  for (const paragraph of paragraphs) {
    if (!paragraph.trim()) {
      y += lineHeight * 0.55;
      continue;
    }
    const words = paragraph.split(/\s+/);
    let line = [];
    const flush = (last) => {
      if (!line.length) return;
      const content = line.join(' ');
      if (justify && !last && line.length > 1) {
        const total = line.reduce((s, w) => s + ctx.measureText(w).width, 0);
        const gap = (maxWidth - total) / (line.length - 1);
        let cursor = x;
        const align = ctx.textAlign;
        ctx.textAlign = 'left';
        for (const w of line) {
          ctx.fillText(w, cursor, y);
          cursor += ctx.measureText(w).width + gap;
        }
        ctx.textAlign = align;
      } else ctx.fillText(content, x, y);
      y += lineHeight;
    };
    for (const word of words) {
      const test = [...line, word].join(' ');
      if (ctx.measureText(test).width > maxWidth && line.length) {
        flush(false);
        line = [word];
      } else line.push(word);
    }
    flush(true);
  }
  return y;
}

export function measureWrapped(ctx, text, maxWidth, lineHeight) {
  let y = 0;
  for (const paragraph of String(text).split('\n')) {
    if (!paragraph.trim()) {
      y += lineHeight * 0.55;
      continue;
    }
    let line = '';
    for (const word of paragraph.split(/\s+/)) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        y += lineHeight;
        line = word;
      } else line = test;
    }
    y += lineHeight;
  }
  return y;
}

/** Aged paper with fibres, stains and a warm burnt edge. */
export function paintParchment(ctx, w, h, { seed = 5, edge = 0.5, base = '#e9dbb6' } = {}) {
  const rand = mulberry32(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < (w * h) / 5200; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 6 + rand() * 40;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const tone = rand() < 0.5 ? '150,110,55' : '255,248,226';
    g.addColorStop(0, `rgba(${tone},${0.04 + rand() * 0.05})`);
    g.addColorStop(1, `rgba(${tone},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.lineCap = 'round';
  for (let i = 0; i < (w * h) / 900; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const a = rand() * Math.PI;
    const l = 2 + rand() * 9;
    ctx.strokeStyle = rand() < 0.6 ? 'rgba(120,88,45,0.09)' : 'rgba(255,252,236,0.16)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = `rgba(140,92,40,${0.08 + rand() * 0.16})`;
    ctx.beginPath();
    ctx.arc(rand() * w, rand() * h, 0.6 + rand() * 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  if (edge > 0) {
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.hypot(w, h) * 0.55);
    g.addColorStop(0, 'rgba(120,75,25,0)');
    g.addColorStop(1, `rgba(110,66,20,${edge})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
}

/** Letters cut into metal: a light lip below a dark groove. */
export function engrave(ctx, text, x, y, { dark = 'rgba(42,24,6,0.92)', light = 'rgba(255,238,190,0.55)', offset = 1.5 } = {}) {
  ctx.fillStyle = light;
  ctx.fillText(text, x + offset * 0.6, y + offset);
  ctx.fillStyle = dark;
  ctx.fillText(text, x, y);
}

export function paintBrushedBrass(ctx, w, h, { seed = 11, base = ['#e0bd76', '#b89150', '#d4ae66'] } = {}) {
  const rand = mulberry32(seed);
  const g = ctx.createLinearGradient(0, 0, w * 0.35, h);
  g.addColorStop(0, base[0]);
  g.addColorStop(0.55, base[1]);
  g.addColorStop(1, base[2]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < (w * h) / 240; i++) {
    const y = rand() * h;
    const x = rand() * w;
    ctx.strokeStyle = rand() < 0.5 ? 'rgba(255,240,200,0.09)' : 'rgba(80,52,20,0.09)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 8 + rand() * 50, y + (rand() - 0.5));
    ctx.stroke();
  }
}
