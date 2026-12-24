// Words typed onto a page, in a hand's letters (Caveat). A text is a mark among the page's others (ink.js):
//   { tool: 'text', text (as typed), lines (as broken then), pts: the four corners of its box [u, v, …], the first where it
//     begins, w: the letters' size (fraction of page width), c, a, tilt (radians, clockwise) }

export const TEXT_LINE = 1.05; // from line to line, in letter sizes
const BASE = 0.855; // from a line's top to where its letters stand (the font's own 0.96 and 0.3, in lines this close)
const FACE = '"Caveat", cursive';
const EDGE = 0.02; // this much of the page stays free at its edges

let ready = null;
/** The letters are there to draw with. */
export function handReady() {
  return (ready ||= document.fonts.load(`40px ${FACE}`).catch(() => (ready = null)));
}

let ruler = null;
/** How wide words are, in letter sizes. */
function measureHand(t) {
  ruler ||= document.createElement('canvas').getContext('2d');
  ruler.font = `100px ${FACE}`;
  return ruler.measureText(t).width / 100;
}

/** Text as lines at most `width` wide. */
export function wrap(text, width, measure) {
  const out = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const on = line ? `${line} ${word}` : word;
      if (measure(on) <= width) {
        line = on;
        continue;
      }
      if (line) out.push(line);
      line = '';
      // (a word too long for any line is broken where it has to be)
      for (const ch of word) {
        if (line && measure(line + ch) > width) {
          out.push(line);
          line = '';
        }
        line += ch;
      }
    }
    out.push(line);
  }
  return out;
}

const round5 = (x) => Math.round(x * 100000) / 100000;

/** The corners of a box w × h (page widths) that begins at (u, v), turned by `tilt` about that spot. */
export function corners(u, v, w, h, tilt, aspect) {
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  return [[0, 0], [w, 0], [w, h], [0, h]].flatMap(([x, y]) => [round5(u + x * c - y * s), round5(v + (x * s + y * c) * aspect)]);
}

/** How wide a text that begins at u may get. (Close to the edge it moves in, rather than break every word.) */
export const roomAt = (u) => Math.max(0.25, 1 - EDGE - u);

/** A text as a mark, moved onto the page where it would stick out. */
export function makeText({ text, u, v, w, c, tilt, aspect }, measure = measureHand) {
  const lines = wrap(text, roomAt(u) / w, measure);
  const wide = Math.max(...lines.map(measure)) * w;
  let pts = corners(u, v, wide, lines.length * TEXT_LINE * w, tilt, aspect);
  const off = (i) => {
    const xs = pts.filter((_, k) => k % 2 === i);
    return Math.max(0, EDGE - Math.min(...xs)) || Math.min(0, 1 - EDGE - Math.max(...xs));
  };
  pts = shifted(pts, off(0), off(1));
  return { tool: 'text', text, lines, pts, w: round5(w), c, a: 0.96, tilt };
}

export const shifted = (pts, du, dv) => pts.map((x, i) => round5(x + (i % 2 ? dv : du)));

/** Is (u, v) in the text's box, or within r (page widths) of it? */
export function hitText(s, u, v, r, aspect) {
  const [x0, y0, x1, y1, , , x3, y3] = s.pts.map((x, i) => (i % 2 ? x / aspect : x));
  const along = (ax, ay) => {
    const len = Math.hypot(ax - x0, ay - y0) || 1e-6;
    const d = ((u - x0) * (ax - x0) + (v / aspect - y0) * (ay - y0)) / len;
    return d >= -r && d <= len + r;
  };
  return along(x1, y1) && along(x3, y3);
}

export function drawText(ctx, s, W, H) {
  const size = s.w * W;
  ctx.save();
  ctx.translate(s.pts[0] * W, s.pts[1] * H);
  ctx.rotate(s.tilt || 0);
  ctx.globalAlpha = s.a;
  ctx.fillStyle = `rgb(${s.c.join(',')})`;
  ctx.font = `${size}px ${FACE}`;
  ctx.textBaseline = 'alphabetic';
  s.lines.forEach((t, i) => ctx.fillText(t, 0, (i * TEXT_LINE + BASE) * size));
  ctx.restore();
}
