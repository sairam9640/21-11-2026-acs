import { deflateSync } from 'zlib';

/**
 * The fonts inside every PDF reader have no Indian letters, so a word written in them is drawn here once
 * and goes into the PDF as a picture of the word. Where the server has no font for it, the word is left out as before.
 */
export interface WordPicture {
  /** Size in units of the letter size */
  width: number;
  height: number;
  /** How far below the base of the letters the picture ends */
  below: number;
  pixels: { width: number; height: number; data: Buffer };
}

const SCRIPTS = [
  // The third is the first two joined. With a real font it is narrower than both side by side; boxes for missing letters are not.
  { letters: /[\u0C00-\u0C7F]/, font: 'Noto Sans Telugu, Nirmala UI, Gautami', probe: ['క', 'ష', 'క్ష'] },
  { letters: /[\u0900-\u097F]/, font: 'Noto Sans Devanagari, Nirmala UI, Mangal', probe: ['क', 'ष', 'क्ष'] },
];
const EM = 100;
const HEIGHT = 200;
const BASE = 125;
const done = new Map<string, WordPicture | null>();
const fonts = new Map<string, Promise<boolean>>();

async function draw(word: string, font: string, bold: boolean): Promise<WordPicture | null> {
  const { default: sharp } = (await import('sharp')) as any;
  const canvas = EM * (word.length + 1);
  const safe = word.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas}" height="${HEIGHT}"><text x="${EM / 2}" y="${BASE}" font-family="${font}" font-size="${EM}" font-weight="${bold ? 700 : 400}">${safe}</text></svg>`;
  const { data, info } = await sharp(Buffer.from(svg)).ensureAlpha().extractChannel(3).raw().toBuffer({ resolveWithObject: true });
  let left = info.width;
  let right = -1;
  for (let i = 0; i < data.length; i++) {
    if (!data[i]) continue;
    const x = i % info.width;
    if (x < left) left = x;
    if (x > right) right = x;
  }
  if (right < left) return null;
  const width = right - left + 1;
  const cut = Buffer.alloc(width * info.height);
  for (let y = 0; y < info.height; y++) data.copy(cut, y * width, y * info.width + left, y * info.width + right + 1);
  return { width: (width + 6) / EM, height: info.height / EM, below: (info.height - BASE) / EM, pixels: { width, height: info.height, data: deflateSync(cut) } };
}

const hasFont = (script: (typeof SCRIPTS)[number]): Promise<boolean> => {
  if (!fonts.has(script.font)) {
    fonts.set(
      script.font,
      Promise.all(script.probe.map((word) => draw(word, script.font, false)))
        .then(([a, b, joined]) => Boolean(a && b && joined && joined.width < a.width + b.width))
        .catch(() => false)
    );
  }
  return fonts.get(script.font)!;
};

export const pictureKey = (word: string, bold = false): string => `${bold ? 'b' : 'r'}${word}`;

/** Pictures of the Indian words in these texts, plain and bold */
export async function pictureWords(texts: unknown[]): Promise<Map<string, WordPicture>> {
  const found = new Map<string, WordPicture>();
  for (const word of new Set(texts.flatMap((t) => String(t ?? '').split(/\s+/)))) {
    const script = SCRIPTS.find((s) => s.letters.test(word));
    if (!script || word.length > 60 || !(await hasFont(script))) continue;
    for (const bold of [false, true]) {
      const key = pictureKey(word, bold);
      if (!done.has(key)) {
        if (done.size > 2000) done.clear();
        done.set(key, await draw(word, script.font, bold).catch(() => null));
      }
      const picture = done.get(key);
      if (picture) found.set(key, picture);
    }
  }
  return found;
}
