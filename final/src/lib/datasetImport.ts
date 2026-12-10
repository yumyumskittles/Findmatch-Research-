import type { EvaluationQuery, FoundItem, ItemCategory } from '../types';
import { normalizeCategory } from './similarity';
import { validateAndPreprocessImage } from './imageProcessor';
import { indexFoundItemFromProcessed } from './matcher';
import { saveEvaluationQuery, saveItemSecret } from './db';

export type CsvRow = Record<string, string>;

export function parseCsv(text: string): CsvRow[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const src = text.replace(/^﻿/, '');

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  const nonEmpty = rows.filter((r) => r.some((c) => c.trim() !== ''));
  if (nonEmpty.length === 0) return [];
  const header = nonEmpty[0].map((h) => h.trim().toLowerCase());
  return nonEmpty.slice(1).map((r) => {
    const obj: CsvRow = {};
    header.forEach((h, idx) => {
      obj[h] = (r[idx] ?? '').trim();
    });
    return obj;
  });
}

function requireColumns(rows: CsvRow[], columns: string[]): void {
  if (rows.length === 0) throw new Error('The CSV file has no data rows.');
  const missing = columns.filter((c) => !(c in rows[0]));
  if (missing.length > 0) {
    throw new Error(`The CSV file is missing column(s): ${missing.join(', ')}.`);
  }
}

function fileMap(files: File[]): Map<string, File> {
  const map = new Map<string, File>();
  for (const f of files) map.set(f.name.toLowerCase(), f);
  return map;
}

function baseName(path: string): string {
  return path.split(/[\\/]/).pop()!.toLowerCase();
}

export interface ImportReport {
  imported: number;
  skipped: string[];
}

export const FOUND_CSV_COLUMNS = ['filename', 'item_key', 'category', 'description'];
export const QUERY_CSV_COLUMNS = ['filename', 'item_key', 'description'];

export async function importFoundItems(params: {
  csvText: string;
  photos: File[];
  existingItems: FoundItem[];
  defaultLocation: string;
  defaultDate: string;
  onProgress?: (msg: string) => void;
}): Promise<ImportReport> {
  const rows = parseCsv(params.csvText);
  requireColumns(rows, FOUND_CSV_COLUMNS);
  const photos = fileMap(params.photos);
  const usedKeys = new Set(params.existingItems.map((i) => i.datasetKey).filter(Boolean));
  const report: ImportReport = { imported: 0, skipped: [] };

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const key = row.item_key;
    const label = row.filename || `row ${i + 2}`;
    if (!key) {
      report.skipped.push(`${label}: no item_key`);
      continue;
    }
    if (usedKeys.has(key)) {
      report.skipped.push(`${label}: item_key ${key} is already registered`);
      continue;
    }
    const file = photos.get(baseName(row.filename));
    if (!file) {
      report.skipped.push(`${label}: photo not selected`);
      continue;
    }
    params.onProgress?.(`Registering ${label} (${i + 1}/${rows.length})...`);
    try {
      const processed = await validateAndPreprocessImage(file);
      const category: ItemCategory = normalizeCategory(row.category);
      const saved = await indexFoundItemFromProcessed({
        processed,
        category,
        description: row.description,
        locationFound: row.location || params.defaultLocation,
        dateFound: row.date || params.defaultDate,
        datasetKey: key,
      });
      if (row.hidden_detail?.trim()) await saveItemSecret({ id: saved.id, hiddenDetail: row.hidden_detail });
      usedKeys.add(key);
      report.imported++;
    } catch (err) {
      report.skipped.push(`${label}: ${err instanceof Error ? err.message : 'could not import'}`);
    }
  }
  return report;
}

export async function importEvaluationQueries(params: {
  csvText: string;
  photos: File[];
  items: FoundItem[];
  existingQueries: EvaluationQuery[];
  onProgress?: (msg: string) => void;
}): Promise<ImportReport> {
  const rows = parseCsv(params.csvText);
  requireColumns(rows, QUERY_CSV_COLUMNS);
  const photos = fileMap(params.photos);
  const itemIds = new Set(params.items.map((i) => i.id));
  // A query counts as already added only while the item it points to still exists;
  // otherwise it is re-linked to the newly registered item.
  const existing = new Set(
    params.existingQueries.filter((q) => itemIds.has(q.expectedItemId)).map((q) => q.id),
  );
  const report: ImportReport = { imported: 0, skipped: [] };

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const label = row.filename || `row ${i + 2}`;
    const target =
      params.items.find((it) => it.datasetKey && it.datasetKey === row.item_key) ||
      params.items.find((it) => it.id === row.item_key);
    if (!target) {
      report.skipped.push(`${label}: no registered found item with item_key ${row.item_key}`);
      continue;
    }
    const id = `Q-${row.item_key}-${baseName(row.filename)}`;
    if (existing.has(id)) {
      report.skipped.push(`${label}: already added`);
      continue;
    }
    const file = photos.get(baseName(row.filename));
    if (!file) {
      report.skipped.push(`${label}: photo not selected`);
      continue;
    }
    params.onProgress?.(`Adding ${label} (${i + 1}/${rows.length})...`);
    try {
      const processed = await validateAndPreprocessImage(file);
      const query: EvaluationQuery = {
        id,
        label: `${target.category} (${target.id})`,
        condition: row.condition || 'Not specified',
        imageDataUrl: processed.imageDataUrl,
        description: row.description,
        expectedItemId: target.id,
      };
      await saveEvaluationQuery(query);
      existing.add(id);
      report.imported++;
    } catch (err) {
      report.skipped.push(`${label}: ${err instanceof Error ? err.message : 'could not import'}`);
    }
  }
  return report;
}

export const INCLUDED_DATASET = {
  name: 'CORe50 subset (50 items)',
  base: `${import.meta.env.BASE_URL}datasets/core50/`,
};

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url} (${res.status}).`);
  return res.text();
}

async function fetchPhotos(base: string, folder: string, csvText: string): Promise<File[]> {
  const files: File[] = [];
  for (const row of parseCsv(csvText)) {
    if (!row.filename) continue;
    const res = await fetch(`${base}${folder}/${row.filename}`);
    if (!res.ok) continue;
    const blob = await res.blob();
    const type = row.filename.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
    files.push(new File([blob], row.filename, { type }));
  }
  return files;
}

export async function loadIncludedDataset(params: {
  existingItems: FoundItem[];
  existingQueries: EvaluationQuery[];
  getItems: () => Promise<FoundItem[]>;
  onProgress?: (msg: string) => void;
}): Promise<{ found: ImportReport; queries: ImportReport }> {
  const base = INCLUDED_DATASET.base;
  params.onProgress?.('Loading dataset files...');
  const foundCsv = await fetchText(`${base}found_items.csv`);
  const queryCsv = await fetchText(`${base}queries.csv`);
  const foundPhotos = await fetchPhotos(base, 'found', foundCsv);
  const found = await importFoundItems({
    csvText: foundCsv,
    photos: foundPhotos,
    existingItems: params.existingItems,
    defaultLocation: 'Lost & Found Desk',
    defaultDate: new Date().toISOString().slice(0, 10),
    onProgress: params.onProgress,
  });
  const items = await params.getItems();
  const queryPhotos = await fetchPhotos(base, 'queries', queryCsv);
  const queries = await importEvaluationQueries({
    csvText: queryCsv,
    photos: queryPhotos,
    items,
    existingQueries: params.existingQueries,
    onProgress: params.onProgress,
  });
  return { found, queries };
}
