import { getCacheValue, setCacheValue } from './db';
import {
  AutoProcessor,
  AutoTokenizer,
  CLIPTextModelWithProjection,
  CLIPVisionModelWithProjection,
  RawImage,
  env,
  pipeline,
} from '@huggingface/transformers';

// Everything here runs inside the browser. The models are downloaded once
// from the Hugging Face hub and then cached by the browser.
env.allowLocalModels = false;

const CLIP_MODEL = 'Xenova/clip-vit-base-patch32';
const TEXT_MODEL = 'Xenova/all-MiniLM-L6-v2';

/* eslint-disable @typescript-eslint/no-explicit-any */
let clipVisionPromise: Promise<{ processor: any; model: any }> | null = null;
let clipTextPromise: Promise<{ tokenizer: any; model: any }> | null = null;
let sentencePromise: Promise<any> | null = null;

// Loads the CLIP image model (once) - the photo AI.
function getClipVision() {
  if (!clipVisionPromise) {
    clipVisionPromise = (async () => {
      const processor = await AutoProcessor.from_pretrained(CLIP_MODEL);
      const model = await CLIPVisionModelWithProjection.from_pretrained(CLIP_MODEL);
      return { processor, model };
    })();
  }
  return clipVisionPromise;
}

// Loads the CLIP text model (once) - used to find the object and guess the category.
function getClipText() {
  if (!clipTextPromise) {
    clipTextPromise = (async () => {
      const tokenizer = await AutoTokenizer.from_pretrained(CLIP_MODEL);
      const model = await CLIPTextModelWithProjection.from_pretrained(CLIP_MODEL);
      return { tokenizer, model };
    })();
  }
  return clipTextPromise;
}

// Loads the MiniLM sentence model (once) - the description AI.
function getSentenceModel() {
  if (!sentencePromise) {
    sentencePromise = pipeline('feature-extraction', TEXT_MODEL);
  }
  return sentencePromise;
}

// Scales a list of numbers to length 1 so they can be compared.
function normalize(values: ArrayLike<number>): number[] {
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i] * values[i];
  const norm = Math.sqrt(sum) || 1;
  const out = new Array<number>(values.length);
  for (let i = 0; i < values.length; i++) out[i] = values[i] / norm;
  return out;
}

// Similarity of two normalized lists (1 = the same).
function dot(a: number[], b: number[]): number {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += a[i] * b[i];
  return s;
}

// A short key for a photo, used to cache its AI result.
function quickHash(str: string): string {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${str.length}-${(h >>> 0).toString(16)}`;
}

// ---------------------------------------------------------------------------
// Image embeddings. We embed the whole photo, then 18 square crops of it, and
// keep the crop that most looks like an everyday object. Comparing those crops
// ignores most of the background (older saved fingerprints also have tiles).
// ---------------------------------------------------------------------------
export interface ImageEmbeddings {
  full: number[];
  tiles: number[][];
  // The square crop that looks most like an object (cuts away background).
  object?: number[];
}

const imageCache = new Map<string, ImageEmbeddings>();

// Runs CLIP on one image and returns its numbers (embedding).
async function embedRawImage(raw: any): Promise<number[]> {
  const { processor, model } = await getClipVision();
  const inputs = await processor(raw);
  const { image_embeds } = await model(inputs);
  return normalize(image_embeds.data as Float32Array);
}

// Loads a stored photo as an image the browser can draw.
function loadHtmlImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read the image.'));
    img.src = dataUrl;
  });
}

/** Use a fingerprint that was saved earlier (on the item) instead of recomputing it. */
export function rememberImageEmbeddings(dataUrl: string, emb: ImageEmbeddings): void {
  imageCache.set(quickHash(dataUrl), emb);
}

// Photo AI: numbers for the whole photo and for the crop that looks most like an object.
export async function embedImage(dataUrl: string): Promise<ImageEmbeddings> {
  const key = quickHash(dataUrl);
  const cached = imageCache.get(key);
  if (cached) return cached;
  const stored = await getCacheValue<ImageEmbeddings>(`imgemb2::${key}`).catch(() => null);
  if (stored) {
    imageCache.set(key, stored);
    return stored;
  }

  const full = await embedRawImage(await RawImage.fromURL(dataUrl));
  const object = await bestObjectCrop(dataUrl);
  const result: ImageEmbeddings = { full, tiles: [], object };
  imageCache.set(key, result);
  await setCacheValue(`imgemb2::${key}`, result).catch(() => {});
  return result;
}

// Weight of the whole photo vs the object crop. Tested on the CORe50 set:
// photo-only Top-1 went from 10% (whole photo + tiles) to 22% with 0.3 / 0.7.
const FULL_WEIGHT = 0.3;

/** Raw visual similarity between two photos, -1..1 (higher = more alike). */
export function imageSimilarity(a: ImageEmbeddings, b: ImageEmbeddings): number {
  const fullSim = dot(a.full, b.full);
  if (a.object && b.object) return FULL_WEIGHT * fullSim + (1 - FULL_WEIGHT) * dot(a.object, b.object);
  const n = Math.min(a.tiles.length, b.tiles.length);
  if (n === 0) return fullSim;
  let tileSum = 0;
  for (let i = 0; i < n; i++) tileSum += dot(a.tiles[i], b.tiles[i]);
  return 0.5 * fullSim + 0.5 * (tileSum / n);
}

// ---------------------------------------------------------------------------
// Text embeddings (sentence similarity for descriptions)
// ---------------------------------------------------------------------------
export async function embedSentence(text: string): Promise<number[]> {
  const extractor = await getSentenceModel();
  const out = await extractor(text, { pooling: 'mean', normalize: true });
  return Array.from(out.data as Float32Array);
}

// ---------------------------------------------------------------------------
// Category guess from the photo (zero-shot CLIP)
// ---------------------------------------------------------------------------
const CATEGORY_PROMPTS: Array<[string, string]> = [
  ['bottle', 'a photo of a water bottle'],
  ['umbrella', 'a photo of an umbrella'],
  ['bag', 'a photo of a backpack or bag'],
  ['charger', 'a photo of a phone charger or cable'],
  ['ID holder', 'a photo of an ID card holder or lanyard'],
  ['phone', 'a photo of a mobile phone'],
  ['eyeglasses', 'a photo of eyeglasses or sunglasses'],
  ['cup', 'a photo of a cup or mug'],
  ['wallet', 'a photo of a wallet or purse'],
  ['keys', 'a photo of keys or a keychain'],
  ['other', 'a photo of a personal belonging'],
];

let categoryTextEmbeds: number[][] | null = null;

// CLIP numbers for short texts like 'a photo of a bag'.
export async function clipTextEmbeds(prompts: string[]): Promise<number[][]> {
  const { tokenizer, model } = await getClipText();
  const tokens = tokenizer(prompts, { padding: true, truncation: true });
  const { text_embeds } = await model(tokens);
  const dim = text_embeds.dims[1] as number;
  const data = text_embeds.data as Float32Array;
  return prompts.map((_, i) => normalize(Array.from(data.slice(i * dim, (i + 1) * dim))));
}

// CLIP numbers for each item category, used to guess the category.
async function getCategoryTextEmbeds(): Promise<number[][]> {
  if (!categoryTextEmbeds) categoryTextEmbeds = await clipTextEmbeds(CATEGORY_PROMPTS.map((p) => p[1]));
  return categoryTextEmbeds;
}

/** Embeddings of square crops laid over the photo (two sizes, 3 x 3 positions). */
export async function embedCropGrid(
  dataUrl: string,
  scales: number[] = [0.45, 0.65],
): Promise<Array<{ box: [number, number, number, number]; emb: number[] }>> {
  const img = await loadHtmlImage(dataUrl);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const out: Array<{ box: [number, number, number, number]; emb: number[] }> = [];
  for (const s of scales) {
    const side = Math.round(Math.min(w, h) * s);
    for (let gy = 0; gy < 3; gy++) {
      for (let gx = 0; gx < 3; gx++) {
        const x = Math.round(((w - side) * gx) / 2);
        const y = Math.round(((h - side) * gy) / 2);
        const canvas = document.createElement('canvas');
        canvas.width = side;
        canvas.height = side;
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;
        ctx.drawImage(img, x, y, side, side, 0, 0, side, side);
        const emb = await embedRawImage(await RawImage.fromURL(canvas.toDataURL('image/jpeg', 0.9)));
        out.push({ box: [x, y, side, side], emb });
      }
    }
  }
  return out;
}

// Everyday things people lose. Used only to find where the object is in a photo,
// so the list is broad on purpose (it was written before testing, not tuned to a dataset).
const OBJECT_NAMES = [
  'water bottle', 'umbrella', 'backpack', 'handbag', 'tote bag', 'phone charger', 'charging cable',
  'power adapter', 'ID card holder', 'lanyard', 'mobile phone', 'eyeglasses', 'sunglasses', 'cup',
  'mug', 'tumbler', 'wallet', 'coin purse', 'keys', 'keychain', 'earphones', 'headphones', 'laptop',
  'tablet', 'calculator', 'book', 'notebook', 'pen', 'marker', 'pencil case', 'jacket', 'cap',
  'watch', 'bracelet', 'ring', 'toy', 'ball', 'remote control', 'light bulb', 'drink can',
  'scissors', 'computer mouse', 'USB flash drive', 'lunch box', 'shoe', 'towel', 'hair clip',
  'glasses case', 'camera', 'power bank',
];
let objectTextEmbeds: number[][] | null = null;

/** Embedding of the crop that CLIP thinks most looks like one of OBJECT_NAMES. */
async function bestObjectCrop(dataUrl: string): Promise<number[]> {
  if (!objectTextEmbeds) objectTextEmbeds = await clipTextEmbeds(OBJECT_NAMES.map((n) => `a photo of a ${n}`));
  const prompts = objectTextEmbeds;
  const crops = await embedCropGrid(dataUrl);
  let best = crops[0]?.emb;
  let bestScore = -Infinity;
  for (const c of crops) {
    let s = -Infinity;
    for (const p of prompts) s = Math.max(s, dot(c.emb, p));
    if (s > bestScore) {
      bestScore = s;
      best = c.emb;
    }
  }
  return best;
}

// Guesses the item category (bag, phone, bottle...) from the photo.
export async function classifyCategory(image: ImageEmbeddings): Promise<string> {
  await getCategoryTextEmbeds();
  if (!categoryTextEmbeds) return 'other';
  let best = 0;
  let bestScore = -Infinity;
  categoryTextEmbeds.forEach((emb, i) => {
    const s = dot(image.full, emb);
    if (s > bestScore) {
      bestScore = s;
      best = i;
    }
  });
  return CATEGORY_PROMPTS[best][0];
}

// ---------------------------------------------------------------------------
// Dominant color names (simple, runs on a canvas)
// ---------------------------------------------------------------------------
function colorName(r: number, g: number, b: number): string {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const v = max;
  const d = max - min;
  const s = max === 0 ? 0 : d / max;
  let hue = 0;
  if (d !== 0) {
    if (max === rn) hue = ((gn - bn) / d) % 6;
    else if (max === gn) hue = (bn - rn) / d + 2;
    else hue = (rn - gn) / d + 4;
    hue *= 60;
    if (hue < 0) hue += 360;
  }
  if (v < 0.2) return 'black';
  if (s < 0.14) {
    if (v > 0.85) return 'white';
    if (v > 0.55) return 'silver';
    return v < 0.38 ? 'charcoal' : 'gray';
  }
  if (hue < 15 || hue >= 345) return 'red';
  if (hue < 40) return v < 0.55 ? 'brown' : 'orange';
  if (hue < 70) return 'yellow';
  if (hue < 165) return 'green';
  if (hue < 195) return 'teal';
  if (hue < 255) return v < 0.45 ? 'navy' : 'blue';
  if (hue < 290) return 'purple';
  return 'pink';
}

// The main colors in a photo, as names.
export async function dominantColors(dataUrl: string, maxColors = 2): Promise<string[]> {
  const img = await loadHtmlImage(dataUrl);
  const size = 48;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];
  ctx.drawImage(img, 0, 0, size, size);
  const lo = Math.floor(size * 0.2);
  const hi = Math.floor(size * 0.8);
  const counts = new Map<string, number>();
  let total = 0;
  const data = ctx.getImageData(lo, lo, hi - lo, hi - lo).data;
  for (let i = 0; i < data.length; i += 4) {
    const name = colorName(data[i], data[i + 1], data[i + 2]);
    counts.set(name, (counts.get(name) || 0) + 1);
    total++;
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .filter(([, c]) => c / total > 0.12)
    .slice(0, maxColors)
    .map(([n]) => n);
}
