import type { FoundItem, LostReport, SearchExecutionResult } from '../types';
import { getOpenLostReports, saveLostReport } from './db';
import type { ProcessedImageResult } from './imageProcessor';
import { executeLostItemSearch } from './matcher';

// A newly registered item counts as a possible match for a lost report when it
// lands in that report's top 3 with at least this score.
const MATCH_TOP_N = 3;
const MATCH_MIN_SCORE = 0.45;

// Report as missing: turns a search with no good match into a saved report.
export function createLostReport(result: SearchExecutionResult, ownerEmail: string): LostReport {
  const q = result.queryInput;
  if (!q) throw new Error('Search again, then save the report.');
  const now = new Date().toISOString();
  return {
    id: `LR-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ownerEmail: ownerEmail.trim().toLowerCase(),
    createdAt: now,
    description: q.description,
    imageDataUrl: q.imageDataUrl,
    imageHash: q.imageHash,
    baselineFeatures: q.baselineFeatures,
    status: 'open',
    lastCheckedAt: now,
    matches: [],
    seenMatchIds: [],
  };
}

// Matches added to a report that the student has not looked at yet.
export function unseenMatches(report: LostReport): string[] {
  if (report.status !== 'open') return [];
  return report.matches.map((m) => m.itemId).filter((id) => !report.seenMatchIds.includes(id));
}

// Run after an admin adds items: re-run every open report's search and record
// any new item that now ranks near the top. Returns how many matches were found.
export async function checkLostReports(params: {
  newItemIds: string[];
  allItems: FoundItem[];
  alpha: number;
  onProgress?: (msg: string) => void;
}): Promise<number> {
  const newIds = new Set(params.newItemIds);
  if (newIds.size === 0) return 0;
  const reports = await getOpenLostReports();
  let found = 0;
  for (let i = 0; i < reports.length; i++) {
    const report = reports[i];
    params.onProgress?.(`Checking lost reports for matches (${i + 1}/${reports.length})...`);
    const processedQuery: ProcessedImageResult = {
      imageDataUrl: report.imageDataUrl,
      imageHash: report.imageHash,
      width: 0,
      height: 0,
      baselineFeatures: report.baselineFeatures,
      preprocessing: {
        meanBrightnessBefore: 0,
        meanBrightnessAfter: 0,
        contrastBefore: 0,
        contrastAfter: 0,
        consistencyScore: 0,
      },
    };
    const result = await executeLostItemSearch({
      processedQuery,
      queryDescription: report.description,
      items: params.allItems,
      config: 'combined',
      alpha: params.alpha,
      saveLog: false,
    });
    const known = new Set(report.matches.map((m) => m.itemId));
    const now = new Date().toISOString();
    const fresh = result.rankedCandidates
      .filter((c) => c.rank <= MATCH_TOP_N && c.finalScore >= MATCH_MIN_SCORE)
      .filter((c) => newIds.has(c.itemId) && !known.has(c.itemId))
      .map((c) => ({ itemId: c.itemId, rank: c.rank, score: c.finalScore, foundAt: now }));
    found += fresh.length;
    await saveLostReport({ ...report, matches: [...report.matches, ...fresh], lastCheckedAt: now });
  }
  return found;
}
