import { PRIVATE_ID_CATEGORY, type FoundItem } from '../types';
import { getNextItemId, saveFoundItem, saveItemSecret } from './db';
import { validateAndPreprocessImage } from './imageProcessor';

function nameTokens(name: string): string[] {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

// ID cards are never shown by photo. They are registered with the name printed on
// them; the photo (if any) goes to the admin-only store.
export async function registerIdCard(params: {
  nameOnId: string;
  photo: File | null;
  description: string;
  hiddenDetail: string;
  locationFound: string;
  dateFound: string;
}): Promise<FoundItem> {
  const name = params.nameOnId.trim().replace(/\s+/g, ' ');
  if (nameTokens(name).length < 2) {
    throw new Error('Enter the full name printed on the ID (first and last name).');
  }
  const privatePhoto = params.photo
    ? (await validateAndPreprocessImage(params.photo)).imageDataUrl
    : undefined;
  const now = new Date().toISOString();
  const id = await getNextItemId();
  const item: FoundItem = {
    id,
    imageDataUrl: '',
    imageHash: '',
    category: PRIVATE_ID_CATEGORY,
    description: params.description.trim(),
    locationFound: params.locationFound.trim() || 'Lost & Found Desk',
    dateFound: params.dateFound || now.slice(0, 10),
    createdAt: now,
    updatedAt: now,
    baselineFeatures: { hsvHistogram: [], dHashHex: '' },
    visualProfile: {
      category: PRIVATE_ID_CATEGORY,
      main_colors: [],
      brand_or_logo: null,
      shape_material: '',
      distinctive_marks: [],
      caption: 'ID card',
    },
    textEmbedding: [],
    verificationStatus: 'available',
    nameOnId: name,
  };
  await saveFoundItem(item);
  await saveItemSecret({ id, hiddenDetail: params.hiddenDetail, privatePhoto });
  return item;
}

// A student must type at least a first and last name, and every word they type
// must appear in the name on the ID. This keeps people from listing everyone's
// IDs by typing one common name.
export function findIdCardsByName(items: FoundItem[], typedName: string): FoundItem[] {
  const typed = nameTokens(typedName);
  if (typed.length < 2) return [];
  return items.filter((item) => {
    if (item.category !== PRIVATE_ID_CATEGORY || !item.nameOnId) return false;
    if (item.verificationStatus === 'returned') return false;
    const onId = new Set(nameTokens(item.nameOnId));
    return typed.every((t) => onId.has(t));
  });
}

export function isIdCard(item: FoundItem): boolean {
  return item.category === PRIVATE_ID_CATEGORY;
}
