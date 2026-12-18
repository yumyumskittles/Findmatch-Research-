import { PRIVATE_ID_CATEGORY, type FoundItem } from '../types';
import { MAX_NAME_ON_ID, checkDateFound, cleanItemText } from './fieldLimits';
import { getNextItemId, saveFoundItem, saveItemSecret } from './db';
import { validateAndPreprocessImage } from './imageProcessor';

// Splits a name into lowercase words without accents, for name matching.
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
  const name = params.nameOnId.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME_ON_ID);
  if (nameTokens(name).filter((t) => /[a-z]/.test(t)).length < 2) {
    throw new Error('Enter the full name printed on the ID (first and last name).');
  }
  const dateFound = checkDateFound(params.dateFound);
  const text = cleanItemText(params.description, params.locationFound);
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
    description: text.description,
    locationFound: text.locationFound || 'Lost & Found Desk',
    dateFound,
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
    if (item.verificationStatus === 'returned' || item.verificationStatus === 'approved') return false;
    const onIdList = nameTokens(item.nameOnId);
    const onId = new Set(onIdList);
    // the first name on the ID must be typed too, so a surname alone lists no one
    return typed.includes(onIdList[0]) && typed.every((t) => onId.has(t));
  });
}

// True if the item is an ID card (its photo is never shown).
export function isIdCard(item: FoundItem): boolean {
  return item.category === PRIVATE_ID_CATEGORY;
}
