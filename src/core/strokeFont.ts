/**
 * Single-line vector font for silkscreen legends. Glyphs sit on a 4 × 6 cell
 * (x right, y down, baseline at y = 6); strokes are "x,y x,y;x,y …".
 */
const GLYPHS: Record<string, string> = {
  A: '0,6 0,2 2,0 4,2 4,6;0,4 4,4',
  B: '0,0 0,6 3,6 4,5 4,4 3,3 0,3;3,3 4,2 4,1 3,0 0,0',
  C: '4,1 3,0 1,0 0,1 0,5 1,6 3,6 4,5',
  D: '0,0 0,6 2,6 4,4 4,2 2,0 0,0',
  E: '4,0 0,0 0,6 4,6;0,3 3,3',
  F: '4,0 0,0 0,6;0,3 3,3',
  G: '4,1 3,0 1,0 0,1 0,5 1,6 3,6 4,5 4,3 2,3',
  H: '0,0 0,6;4,0 4,6;0,3 4,3',
  I: '1,0 3,0;2,0 2,6;1,6 3,6',
  J: '4,0 4,5 3,6 1,6 0,5',
  K: '0,0 0,6;4,0 0,4;1.5,2.8 4,6',
  L: '0,0 0,6 4,6',
  M: '0,6 0,0 2,3 4,0 4,6',
  N: '0,6 0,0 4,6 4,0',
  O: '1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0',
  P: '0,6 0,0 3,0 4,1 4,2 3,3 0,3',
  Q: '1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0;2.5,4.5 4,6',
  R: '0,6 0,0 3,0 4,1 4,2 3,3 0,3;2,3 4,6',
  S: '4,1 3,0 1,0 0,1 0,2 1,3 3,3 4,4 4,5 3,6 1,6 0,5',
  T: '0,0 4,0;2,0 2,6',
  U: '0,0 0,5 1,6 3,6 4,5 4,0',
  V: '0,0 2,6 4,0',
  W: '0,0 1,6 2,3 3,6 4,0',
  X: '0,0 4,6;4,0 0,6',
  Y: '0,0 2,3 4,0;2,3 2,6',
  Z: '0,0 4,0 0,6 4,6',
  '0': '1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0;3.2,1.4 0.8,4.6',
  '1': '1,1 2,0 2,6;1,6 3,6',
  '2': '0,1 1,0 3,0 4,1 4,2 0,6 4,6',
  '3': '0,0 4,0 2,2.5 3,2.5 4,3.5 4,5 3,6 1,6 0,5',
  '4': '3,6 3,0 0,4 4,4',
  '5': '4,0 0,0 0,2.5 3,2.5 4,3.5 4,5 3,6 1,6 0,5',
  '6': '3,0 1,0 0,1.5 0,5 1,6 3,6 4,5 4,4 3,3 1,3 0,4',
  '7': '0,0 4,0 1.5,6',
  '8': '1,3 0,2 0,1 1,0 3,0 4,1 4,2 3,3 1,3 0,4 0,5 1,6 3,6 4,5 4,4 3,3',
  '9': '1,6 3,6 4,4.5 4,1 3,0 1,0 0,1 0,2 1,3 3,3 4,2',
  '.': '2,5.7 2,6',
  ',': '2,5.5 1.5,7',
  ':': '2,2 2,2.3;2,5 2,5.3',
  '-': '1,3 3,3',
  _: '0,6 4,6',
  '+': '0.5,3 3.5,3;2,1.5 2,4.5',
  '/': '0,6 4,0',
  '(': '3,0 2,1.5 2,4.5 3,6',
  ')': '1,0 2,1.5 2,4.5 1,6',
  '#': '1,1 1,5;3,1 3,5;0,2 4,2;0,4 4,4',
  '%': '0,6 4,0;0.5,0.5 1,1;3,5 3.5,5.5',
};

const FOLD: Record<string, string> = {
  Ç: 'C', Ğ: 'G', İ: 'I', Ö: 'O', Ş: 'S', Ü: 'U', Â: 'A', Î: 'I', Û: 'U', Ω: 'R', Μ: 'U', µ: 'U', μ: 'U',
};

const CELL = 5.4; // advance per character in font units

export interface FontStroke {
  points: Array<{ x: number; y: number }>;
}

export function textWidthMm(text: string, heightMm: number): number {
  return text.length === 0 ? 0 : ((text.length * CELL - (CELL - 4)) * heightMm) / 6;
}

/** Strokes for one line of text centred on (cx, cy) in board millimetres */
export function textStrokes(
  text: string,
  cx: number,
  cy: number,
  heightMm: number,
  mirrored = false
): FontStroke[] {
  const s = heightMm / 6;
  const x0 = -textWidthMm(text, heightMm) / 2;
  const out: FontStroke[] = [];
  [...text].forEach((raw, i) => {
    const up = FOLD[raw] ?? raw.toLocaleUpperCase('en-US');
    const glyph = GLYPHS[FOLD[up] ?? up];
    if (!glyph) return;
    for (const stroke of glyph.split(';')) {
      out.push({
        points: stroke.split(' ').map((pt) => {
          const [gx, gy] = pt.split(',').map(Number);
          const x = x0 + (i * CELL + gx) * s;
          return { x: cx + (mirrored ? -x : x), y: cy + (gy - 3) * s };
        }),
      });
    }
  });
  return out;
}
