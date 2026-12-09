import type { EvaluationQuery, FoundItem, ItemCategory } from '../types';
import { validateAndPreprocessImage } from './imageProcessor';
import { indexFoundItemFromProcessed } from './matcher';

interface SampleItemSpec {
  key: string;
  imagePath: string;
  filename: string;
  category: ItemCategory;
  description: string;
  ownerDescription: string;
  locationFound: string;
  dateFound: string;
}

export const SAMPLE_ITEMS: SampleItemSpec[] = [
  {
    key: 'sample-bottle-star',
    imagePath: '/src/assets/images/sample_bottle_star_1794977278348.jpg',
    filename: 'sample_bottle_star.jpg',
    category: 'bottle',
    description: 'Matte black stainless steel insulated bottle with a metallic gold star sticker on the side.',
    ownerDescription: 'My black water bottle has a gold star sticker on the side.',
    locationFound: 'Main Library, 2nd Floor Study Table',
    dateFound: '2026-11-14',
  },
  {
    key: 'sample-bottle-plain',
    imagePath: '/src/assets/images/sample_bottle_plain_1794977279021.jpg',
    filename: 'sample_bottle_plain.jpg',
    category: 'bottle',
    description: 'Matte black insulated water bottle with white TERRA logo and small scuff near the bottom edge.',
    ownerDescription: 'Black insulated bottle with a white TERRA logo and a scuff near the bottom.',
    locationFound: 'Engineering Hall Room 204',
    dateFound: '2026-11-15',
  },
  {
    key: 'sample-umbrella-scratch',
    imagePath: '/src/assets/images/sample_umbrella_scratch_1794977281134.jpg',
    filename: 'sample_umbrella_scratch.jpg',
    category: 'umbrella',
    description: 'Charcoal gray compact folding umbrella with a diagonal silver scratch on the black handle and white woven wrist strap.',
    ownerDescription: 'Gray folding umbrella, there is a silver scratch on the black handle and a white strap.',
    locationFound: 'Science Building North Entrance',
    dateFound: '2026-11-15',
  },
  {
    key: 'sample-umbrella-clean',
    imagePath: '/src/assets/images/sample_umbrella_clean_1794977281096.jpg',
    filename: 'sample_umbrella_clean.jpg',
    category: 'umbrella',
    description: 'Charcoal gray compact folding umbrella with smooth unmarked black handle and gray strap.',
    ownerDescription: 'Plain charcoal gray compact umbrella with a smooth black handle and gray strap.',
    locationFound: 'Student Union Cafeteria',
    dateFound: '2026-11-16',
  },
  {
    key: 'sample-bag-pin',
    imagePath: '/src/assets/images/sample_bag_pin_1794977282144.jpg',
    filename: 'sample_bag_pin.jpg',
    category: 'bag',
    description: 'Navy blue canvas commuter backpack with a round yellow smiley enamel pin on the front pocket.',
    ownerDescription: 'Navy blue backpack with a yellow smiley pin on the front pocket.',
    locationFound: 'Campus Shuttle Stop B',
    dateFound: '2026-11-16',
  },
];

async function fetchSampleFile(spec: SampleItemSpec): Promise<File> {
  const res = await fetch(spec.imagePath);
  if (!res.ok) {
    throw new Error(`Failed to fetch sample image ${spec.filename}`);
  }
  const blob = await res.blob();
  return new File([blob], spec.filename, { type: 'image/jpeg' });
}

export async function loadSampleFoundItems(
  existingItems: FoundItem[],
  onProgress?: (current: number, total: number, label: string) => void,
): Promise<{ created: FoundItem[]; skipped: number }> {
  const existingKeys = new Set(existingItems.map((i) => i.sampleKey).filter(Boolean));
  const created: FoundItem[] = [];
  let skipped = 0;
  for (let i = 0; i < SAMPLE_ITEMS.length; i++) {
    const spec = SAMPLE_ITEMS[i];
    if (existingKeys.has(spec.key)) {
      skipped++;
      continue;
    }
    onProgress?.(i + 1, SAMPLE_ITEMS.length, `Indexing ${spec.category} sample (${i + 1}/${SAMPLE_ITEMS.length})...`);
    const file = await fetchSampleFile(spec);
    const processed = await validateAndPreprocessImage(file);
    const saved = await indexFoundItemFromProcessed({
      processed,
      category: spec.category,
      description: spec.description,
      locationFound: spec.locationFound,
      dateFound: spec.dateFound,
      sampleKey: spec.key,
    });
    created.push(saved);
  }
  return { created, skipped };
}

type Variant = {
  condition: string;
  draw: (ctx: CanvasRenderingContext2D, img: ImageBitmap, size: number) => void;
};

const VARIANTS: Variant[] = [
  {
    condition: 'Dim lighting',
    draw: (ctx, img, size) => {
      ctx.filter = 'brightness(0.55) contrast(0.9)';
      ctx.drawImage(img, 0, 0, size, size);
    },
  },
  {
    condition: 'Different angle',
    draw: (ctx, img, size) => {
      ctx.fillStyle = '#d9d4cc';
      ctx.fillRect(0, 0, size, size);
      ctx.translate(size / 2, size / 2);
      ctx.rotate((12 * Math.PI) / 180);
      ctx.scale(0.9, 0.9);
      ctx.drawImage(img, -size / 2, -size / 2, size, size);
    },
  },
  {
    condition: 'Closer crop, warm light',
    draw: (ctx, img, size) => {
      ctx.filter = 'sepia(0.35) saturate(1.2) brightness(1.08)';
      const crop = img.width * 0.18;
      ctx.drawImage(img, crop, crop, img.width - crop * 2, img.height - crop * 2, 0, 0, size, size);
    },
  },
];

/**
 * Builds lost-item test queries from the sample photos by changing lighting,
 * angle and framing, so the evaluation page works before a real dataset exists.
 */
export async function buildSampleEvaluationQueries(
  items: FoundItem[],
): Promise<EvaluationQuery[]> {
  const byKey = new Map(items.filter((i) => i.sampleKey).map((i) => [i.sampleKey as string, i]));
  const queries: EvaluationQuery[] = [];
  for (const spec of SAMPLE_ITEMS) {
    const target = byKey.get(spec.key);
    if (!target) continue;
    const file = await fetchSampleFile(spec);
    const bitmap = await createImageBitmap(file);
    try {
      VARIANTS.forEach((variant, idx) => {
        const size = 512;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        variant.draw(ctx, bitmap, size);
        queries.push({
          id: `Q-${spec.key}-${idx + 1}`,
          label: `${spec.category} (${target.id})`,
          condition: variant.condition,
          imageDataUrl: canvas.toDataURL('image/jpeg', 0.9),
          description: spec.ownerDescription,
          expectedItemId: target.id,
        });
      });
    } finally {
      bitmap.close();
    }
  }
  return queries;
}
