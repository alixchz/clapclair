import type { CallSheet } from '../model/callsheet';

/**
 * Draw a call sheet as one tall picture, sized to be read on a phone without
 * zooming. Always light, whatever the theme: it is meant to be sent.
 */

const W = 1080;
const M = 56;
const INK = '#1a2027';
const MUTED = '#5b6570';
const LINE = '#d0d6dc';
const ACCENT = '#2255c4';
const WARN = '#a8740a';
const BODY = 'Barlow, "Segoe UI", sans-serif';
const COND = '"Barlow Condensed", "Arial Narrow", sans-serif';

const font = (w: number, size: number, f = BODY) => `${w} ${size}px ${f}`;

function wrap(c: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (let word of para.split(/\s+/)) {
      // A word longer than the line (a link) is cut.
      while (c.measureText(word).width > width) {
        let n = word.length;
        while (n > 1 && c.measureText(word.slice(0, n)).width > width) n--;
        if (line) out.push(line);
        line = '';
        out.push(word.slice(0, n));
        word = word.slice(n);
      }
      const next = line ? line + ' ' + word : word;
      if (c.measureText(next).width > width && line) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}

/** Runs twice: once to measure the height, once to draw. */
function paint(c: CanvasRenderingContext2D, s: CallSheet): number {
  let y = 0;
  const text = (t: string, x: number, width: number, f: string, color: string, lh: number, max = Infinity): number => {
    c.font = f;
    c.fillStyle = color;
    let lines = wrap(c, t, width);
    if (lines.length > max) {
      lines = lines.slice(0, max);
      let last = lines[max - 1];
      while (last && c.measureText(last + '…').width > width) last = last.slice(0, -1);
      lines[max - 1] = last.trimEnd() + '…';
    }
    lines.forEach((l, i) => c.fillText(l, x, y + lh * i));
    return lines.length * lh;
  };
  const rule = (x = M) => {
    c.fillStyle = LINE;
    c.fillRect(x, y, W - M - x, 2);
  };
  const heading = (t: string) => {
    y += 34;
    y += text(t, M, W - 2 * M, font(700, 40, COND), ACCENT, 50);
    y += 6;
  };

  // Header band
  c.font = font(700, 76, COND);
  const titleLines = wrap(c, s.title, W - 2 * M).length;
  const bandH = 48 + 40 + titleLines * 80 + (s.date ? 54 : 0) + (s.hours ? 54 : 0) + 38;
  c.fillStyle = INK;
  c.fillRect(0, 0, W, bandH);
  y = 44;
  y += text(`${s.project} · feuille de service`, M, W - 2 * M, font(500, 32), '#b9c2cb', 44, 1);
  y += text(s.title, M, W - 2 * M, font(700, 76, COND), '#ffffff', 80);
  if (s.date) y += text(s.date, M, W - 2 * M, font(600, 40), '#ffffff', 54, 1);
  if (s.hours) y += text(s.hours, M, W - 2 * M, font(600, 40), '#ffffff', 54, 1);
  y = bandH;

  if (s.places.length) {
    heading('Lieu');
    y += text(s.places.join(', '), M, W - 2 * M, font(500, 34), INK, 44);
  }
  if (s.info) {
    heading('Infos pratiques');
    y += text(s.info, M, W - 2 * M, font(500, 34), INK, 44);
  }

  if (s.cast.length) {
    heading('Comédiens');
    s.cast.forEach((a, i) => {
      if (i) rule();
      y += 14;
      const x = a.call ? M + 150 : M;
      if (a.call) text(a.call, M, 140, font(700, 44, COND), INK, 48, 1);
      const w = W - M - x;
      y += text(a.role ? `${a.name} (${a.role})` : a.name, x, w, font(600, 36), INK, 46);
      y += text(a.detail, x, w, font(500, 30), MUTED, 40);
      if (a.contact) y += text(a.contact, x, w, font(500, 30), INK, 40);
      y += 12;
    });
  }

  if (s.plan.length) {
    heading('Programme');
    s.plan.forEach((r, i) => {
      if (r.head) {
        y += i ? 16 : 0;
        y += text(r.head, M, W - 2 * M, font(700, 32), MUTED, 46);
      } else if (i) rule();
      const top = y;
      const x0 = r.time ? M + 130 : M;
      if (r.block) {
        c.font = font(600, 34);
        const h = wrap(c, r.text, W - M - x0 - 16).length * 44 + 24;
        c.fillStyle = '#eef1f4';
        c.fillRect(M - 16, top, W - 2 * M + 32, h);
        y = top + 12;
        if (r.time) text(r.time, M, 120, font(700, 38, COND), INK, 44, 1);
        text(r.text, x0, W - M - x0 - 16, font(600, 34), INK, 44);
        y = top + h;
        return;
      }
      y = top + 12;
      if (r.time) text(r.time, M, 120, font(700, 38, COND), INK, 44, 1);
      const x1 = x0 + 100;
      text(r.n, x0, 94, font(700, 38, COND), ACCENT, 44, 1);
      if (r.text) y += text(r.text, x1, W - M - x1, font(500, 32), INK, 42, 3);
      if (r.who) y += text(r.who, x1, W - M - x1, font(600, 30), MUTED, 40);
      y = Math.max(y, top + 12 + 44) + 12;
    });
  }

  if (s.props.length) {
    heading('À apporter');
    const owners = [...new Set(s.props.map((x) => x.owner))];
    for (const o of owners) {
      const list = s.props.filter((x) => x.owner === o);
      y += text(o || 'Personne n’est désigné', M, W - 2 * M, font(700, 32), o ? INK : WARN, 44);
      for (const x of list) y += text(`• ${x.name}${x.todo ? ` (${x.todo})` : ''}`, M + 18, W - 2 * M - 18, font(500, 32), x.todo ? WARN : INK, 42);
      y += 10;
    }
  }
  if (s.crew) {
    heading('Équipe');
    y += text(s.crew, M, W - 2 * M, font(500, 34), INK, 44);
  }
  return y + M;
}

export async function drawCallSheet(s: CallSheet): Promise<HTMLCanvasElement> {
  // Canvas text does not wait for web fonts.
  await Promise.all([font(500, 32), font(600, 32), font(700, 32), font(700, 32, COND)].map((f) => document.fonts.load(f, 'Aé').catch(() => undefined)));
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = 10;
  const c = canvas.getContext('2d')!;
  c.textBaseline = 'top';
  const h = Math.ceil(paint(c, s));
  canvas.height = h;
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, W, h);
  c.textBaseline = 'top';
  paint(c, s);
  return canvas;
}

/**
 * Encode at once. canvas.toBlob() waits for the browser to be idle and can
 * stall for seconds, which loses the click that allows copying.
 */
export function encode(c: HTMLCanvasElement, type: 'image/png' | 'image/jpeg'): Blob {
  const bin = atob(c.toDataURL(type, 0.92).split(',')[1]);
  return new Blob([Uint8Array.from(bin, (ch) => ch.charCodeAt(0))], { type });
}
