import type { CallSheet, PersonSheet } from '../model/callsheet';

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

/** Drawing tools shared by both sheets; `y` is where the next thing goes. */
function pen(c: CanvasRenderingContext2D) {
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

  /** Dark header: small line, big title, then details. */
  const band = (over: string, title: string, lines: string[]) => {
    c.font = font(700, 76, COND);
    const rows = wrap(c, title, W - 2 * M).length;
    const h = 48 + 40 + rows * 80 + lines.length * 54 + 38;
    c.fillStyle = INK;
    c.fillRect(0, 0, W, h);
    y = 44;
    y += text(over, M, W - 2 * M, font(500, 32), '#b9c2cb', 44, 1);
    y += text(title, M, W - 2 * M, font(700, 76, COND), '#ffffff', 80);
    for (const l of lines) y += text(l, M, W - 2 * M, font(600, 40), '#ffffff', 54, 1);
    y = h;
  };
  const para = (t: string) => {
    y += text(t, M, W - 2 * M, font(500, 34), INK, 44);
  };
  const program = (plan: CallSheet['plan']) => {
    plan.forEach((r, i) => {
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
      if (r.quote) y += text(r.quote, x1, W - M - x1, font(600, 32), INK, 42);
      if (r.who) y += text(r.who, x1, W - M - x1, font(600, 30), MUTED, 40);
      y = Math.max(y, top + 12 + 44) + 12;
    });
  };
  return {
    text,
    rule,
    heading,
    band,
    para,
    program,
    get y() {
      return y;
    },
    set y(v: number) {
      y = v;
    },
  };
}

/** Painters run twice: once to measure the height, once to draw. */
type Painter = (c: CanvasRenderingContext2D) => number;

const paintDay = (s: CallSheet): Painter => (c) => {
  const k = pen(c);
  const { text, rule, heading } = k;
  k.band(`${s.project} · feuille de service`, s.title, [s.date, s.hours].filter(Boolean));

  if (s.places.length) {
    heading('Lieu');
    k.para(s.places.join(', '));
  }
  if (s.info) {
    heading('Infos pratiques');
    k.para(s.info);
  }

  if (s.cast.length) {
    heading('Comédiens');
    s.cast.forEach((a, i) => {
      if (i) rule();
      k.y += 14;
      const x = a.call ? M + 150 : M;
      if (a.call) text(a.call, M, 140, font(700, 44, COND), INK, 48, 1);
      const w = W - M - x;
      k.y += text(a.role ? `${a.name} (${a.role})` : a.name, x, w, font(600, 36), INK, 46);
      k.y += text(a.detail, x, w, font(500, 30), MUTED, 40);
      if (a.contact) k.y += text(a.contact, x, w, font(500, 30), INK, 40);
      k.y += 12;
    });
  }

  if (s.plan.length) {
    heading('Programme');
    k.program(s.plan);
  }

  if (s.props.length) {
    heading('À apporter');
    const owners = [...new Set(s.props.map((x) => x.owner))];
    for (const o of owners) {
      const list = s.props.filter((x) => x.owner === o);
      k.y += text(o || 'Personne n’est désigné', M, W - 2 * M, font(700, 32), o ? INK : WARN, 44);
      for (const x of list) k.y += text(`• ${x.name}${x.todo ? ` (${x.todo})` : ''}`, M + 18, W - 2 * M - 18, font(500, 32), x.todo ? WARN : INK, 42);
      k.y += 10;
    }
  }
  if (s.crew) {
    heading('Équipe');
    k.para(s.crew);
  }
  return k.y + M;
};

const paintPerson = (s: PersonSheet): Painter => (c) => {
  const k = pen(c);
  const single = s.days.length === 1;
  const when = (d: PersonSheet['days'][number]) => [d.date, d.title].filter(Boolean).join(' · ');
  k.band(`${s.project} · feuille de service`, s.title, [s.role, single ? when(s.days[0]) : `${s.days.length} journées`].filter(Boolean));
  s.days.forEach((d) => {
    if (!single) {
      k.y += 40;
      c.font = font(700, 44, COND);
      const h = wrap(c, when(d), W - 2 * M).length * 54 + 24;
      c.fillStyle = '#dfe6f5';
      c.fillRect(0, k.y, W, h);
      k.y += 17;
      k.text(when(d), M, W - 2 * M, font(700, 44, COND), INK, 54);
      k.y += h - 17;
    }
    if (d.call) {
      k.y += 28;
      k.y += k.text(`Convocation ${d.call}`, M, W - 2 * M, font(700, 60, COND), ACCENT, 68);
      k.y += k.text(`Plans de ${d.hours.replace(' – ', ' à ')}`, M, W - 2 * M, font(500, 34), MUTED, 44);
    }
    const part = (title: string, body: string) => {
      if (!body) return;
      k.heading(title);
      k.para(body);
    };
    part('Lieu', d.places.join(', '));
    part('Infos pratiques', d.info);
    part('Costume', d.costumes.join('\n'));
    part('À apporter', d.bring.join('\n'));
    k.heading('Tes plans');
    k.program(d.plan);
  });
  return k.y + M;
};

export const drawCallSheet = (s: CallSheet) => draw(paintDay(s));
export const drawPersonSheet = (s: PersonSheet) => draw(paintPerson(s));

async function draw(paint: Painter): Promise<HTMLCanvasElement> {
  // Canvas text does not wait for web fonts.
  await Promise.all([font(500, 32), font(600, 32), font(700, 32), font(700, 32, COND)].map((f) => document.fonts.load(f, 'Aé').catch(() => undefined)));
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = 10;
  const c = canvas.getContext('2d')!;
  c.textBaseline = 'top';
  const h = Math.ceil(paint(c));
  canvas.height = h;
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, W, h);
  c.textBaseline = 'top';
  paint(c);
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
