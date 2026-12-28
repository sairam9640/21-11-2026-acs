import { pictureKey, type WordPicture } from './indianText.js';

/** A small A4 page writer: text, boxes, lines and QR codes with the fonts every PDF reader has. Sizes are in points. */

const REGULAR = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];

/** These fonts have no rupee sign and no Indian scripts (see indianText.ts for those). */
export const latinOnly = (value: unknown): string =>
  String(value ?? '')
    .replace(/₹\s*/g, 'Rs. ')
    .replace(/[–—]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/•/g, '-')
    .normalize('NFKD')
    .replace(/[^\x20-\x7e\n]/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim();

const colour = (hex: string): string => {
  const n = parseInt(/^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1) : '000000', 16);
  return [n >> 16, (n >> 8) & 255, n & 255].map((c) => (c / 255).toFixed(3)).join(' ');
};

export interface TextStyle {
  size?: number;
  bold?: boolean;
  color?: string;
  align?: 'left' | 'right' | 'center';
}

export class SimplePdf {
  static readonly WIDTH = 595;
  static readonly HEIGHT = 842;
  private pages: string[][] = [[]];
  private used = new Map<string, { picture: WordPicture; colour: string }>();

  constructor(private words: Map<string, WordPicture> = new Map()) {}

  private get page() {
    return this.pages[this.pages.length - 1];
  }
  newPage() {
    this.pages.push([]);
  }

  static width(text: string, size: number, bold = false): number {
    const table = bold ? BOLD : REGULAR;
    return ([...text].reduce((sum, ch) => sum + (table[ch.charCodeAt(0) - 32] ?? 556), 0) * size) / 1000;
  }

  /** What can be written: Indian words that have a picture stay, the rest is made to fit the built-in fonts */
  readable(value: unknown): string {
    if (!this.words.size) return latinOnly(value);
    return String(value ?? '')
      .split('\n')
      .map((line) => line.split(/\s+/).map((word) => (this.words.has(pictureKey(word)) ? word : latinOnly(word))).filter(Boolean).join(' '))
      .join('\n')
      .trim();
  }
  private measure(text: string, size: number, bold = false): number {
    if (!this.words.size) return SimplePdf.width(text, size, bold);
    const words = text.split(' ');
    return words.reduce((sum, word) => sum + (this.words.has(pictureKey(word, bold)) ? this.words.get(pictureKey(word, bold))!.width * size : SimplePdf.width(word, size, bold)), SimplePdf.width(' ', size, bold) * (words.length - 1));
  }
  private write(text: string, x: number, y: number, size: number, bold: boolean, color: string) {
    const safe = text.replace(/([\\()])/g, '\\$1');
    this.page.push(`BT ${colour(color)} rg /${bold ? 'F2' : 'F1'} ${size} Tf ${x.toFixed(2)} ${(SimplePdf.HEIGHT - y).toFixed(2)} Td (${safe}) Tj ET`);
  }

  /** `y` is measured from the top of the page to the base of the letters. */
  text(value: unknown, x: number, y: number, { size = 10, bold = false, color = '#0f172a', align = 'left' }: TextStyle = {}) {
    const text = this.readable(value).replace(/\n/g, ' ');
    const width = align === 'left' ? 0 : this.measure(text, size, bold);
    let left = align === 'right' ? x - width : align === 'center' ? x - width / 2 : x;
    const words = text.split(' ');
    if (!words.some((word) => this.words.has(pictureKey(word, bold)))) return this.write(text, left, y, size, bold, color);
    for (const word of words) {
      const picture = this.words.get(pictureKey(word, bold));
      if (picture) {
        const name = `W${pictureKey(word, bold)}${color}`;
        if (!this.used.has(name)) this.used.set(name, { picture, colour: color });
        const at = [...this.used.keys()].indexOf(name);
        this.page.push(`q ${((picture.pixels.width / 100) * size).toFixed(2)} 0 0 ${(picture.height * size).toFixed(2)} ${left.toFixed(2)} ${(SimplePdf.HEIGHT - y - picture.below * size).toFixed(2)} cm /W${at} Do Q`);
      } else if (word) this.write(word, left, y, size, bold, color);
      left += this.measure(word, size, bold) + SimplePdf.width(' ', size, bold);
    }
  }

  /** Text broken into lines. Returns the y below the last line. */
  paragraph(value: unknown, x: number, y: number, width: number, style: TextStyle & { lineHeight?: number } = {}): number {
    const size = style.size ?? 10;
    const lineHeight = style.lineHeight ?? size * 1.4;
    for (const part of this.readable(value).split('\n')) {
      let line = '';
      for (let word of part.split(' ')) {
        // A word longer than the line is cut, so it never runs over its neighbour
        while (!this.words.has(pictureKey(word, style.bold)) && SimplePdf.width(word, size, style.bold) > width) {
          let n = word.length - 1;
          while (n > 1 && SimplePdf.width(word.slice(0, n), size, style.bold) > width) n--;
          if (line) { this.text(line, x, y, style); y += lineHeight; line = ''; }
          this.text(word.slice(0, n), x, y, style);
          y += lineHeight;
          word = word.slice(n);
        }
        const next = line ? `${line} ${word}` : word;
        if (line && this.measure(next, size, style.bold) > width) {
          this.text(line, x, y, style);
          y += lineHeight;
          line = word;
        } else line = next;
      }
      if (line) { this.text(line, x, y, style); y += lineHeight; }
    }
    return y;
  }

  rect(x: number, y: number, width: number, height: number, fill: string) {
    this.page.push(`${colour(fill)} rg ${x.toFixed(2)} ${(SimplePdf.HEIGHT - y - height).toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re f`);
  }
  line(x1: number, y1: number, x2: number, y2: number, stroke = '#e2e8f0', width = 0.8) {
    this.page.push(`${colour(stroke)} RG ${width} w ${x1} ${SimplePdf.HEIGHT - y1} m ${x2} ${SimplePdf.HEIGHT - y2} l S`);
  }
  squares(modules: { size: number; data: ArrayLike<number> }, x: number, y: number, side: number) {
    const cell = side / modules.size;
    const parts: string[] = [];
    for (let row = 0; row < modules.size; row++) {
      for (let col = 0; col < modules.size; col++) {
        if (modules.data[row * modules.size + col]) parts.push(`${(x + col * cell).toFixed(2)} ${(SimplePdf.HEIGHT - y - (row + 1) * cell).toFixed(2)} ${(cell + 0.05).toFixed(2)} ${(cell + 0.05).toFixed(2)} re`);
      }
    }
    this.page.push(`0 0 0 rg ${parts.join(' ')} f`);
  }

  build(title: string): Buffer {
    const objects: string[] = [];
    const kids = this.pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ');
    objects.push('<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${kids}] /Count ${this.pages.length} >>`);
    for (const font of ['Helvetica', 'Helvetica-Bold']) objects.push(`<< /Type /Font /Subtype /Type1 /BaseFont /${font} /Encoding /WinAnsiEncoding >>`);
    // Two objects for each picture of a word: its colour, and its shape as the see-through mask
    const first = 5 + this.pages.length * 2;
    const pictures = [...this.used.values()];
    const xobjects = pictures.length ? ` /XObject << ${pictures.map((_, i) => `/W${i} ${first + i * 2} 0 R`).join(' ')} >>` : '';
    this.pages.forEach((page, i) => {
      const content = page.join('\n');
      objects.push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${SimplePdf.WIDTH} ${SimplePdf.HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xobjects} >> /Contents ${6 + i * 2} 0 R >>`,
        `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`
      );
    });
    pictures.forEach(({ picture: { pixels }, colour: color }, i) => {
      const rgb = String.fromCharCode(...colour(color).split(' ').map((c) => Math.round(Number(c) * 255)));
      objects.push(
        `<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceRGB /BitsPerComponent 8 /SMask ${first + i * 2 + 1} 0 R /Length 3 >>\nstream\n${rgb}\nendstream`,
        `<< /Type /XObject /Subtype /Image /Width ${pixels.width} /Height ${pixels.height} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${pixels.data.length} >>\nstream\n${pixels.data.toString('latin1')}\nendstream`
      );
    });
    objects.push(`<< /Title (${latinOnly(title).replace(/([\\()])/g, '\\$1')}) >>`);
    let out = '%PDF-1.4\n';
    const offsets = objects.map((body, i) => {
      const at = out.length;
      out += `${i + 1} 0 obj\n${body}\nendobj\n`;
      return at;
    });
    const xref = out.length;
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
    out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return Buffer.from(out, 'latin1');
  }
}
