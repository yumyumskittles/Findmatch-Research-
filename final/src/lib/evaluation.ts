import type {
  ConfigEvaluation,
  EvaluationQuery,
  EvaluationRun,
  FoundItem,
  MatchConfig,
} from '../types';
import { validateAndPreprocessImage } from './imageProcessor';
import { executeLostItemSearch } from './matcher';

export const EVAL_CONFIGS: MatchConfig[] = ['baseline', 'image-only', 'text-only', 'combined'];

export const CONFIG_LABELS: Record<MatchConfig, string> = {
  baseline: 'Baseline (color histogram + dHash)',
  'image-only': 'Image only (CLIP)',
  'text-only': 'Text only (description)',
  combined: 'Combined image + text',
};

/** Wilson score interval for a proportion, 95% confidence. */
export function wilsonInterval(successes: number, n: number): [number, number] {
  if (n === 0) return [0, 0];
  const z = 1.96;
  const p = successes / n;
  const denom = 1 + (z * z) / n;
  const centre = p + (z * z) / (2 * n);
  const margin = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [Math.max(0, (centre - margin) / denom), Math.min(1, (centre + margin) / denom)];
}

// Math helper used to turn the McNemar value into a p-value.
function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t *
                      (-0.18628806 +
                        t *
                          (0.27886807 +
                            t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    );
  return x >= 0 ? r : 2 - r;
}

/** McNemar's test with continuity correction on paired Top-1 outcomes. */
export function mcnemarTest(b: number, c: number): { chiSquare: number; pValue: number } {
  if (b + c === 0) return { chiSquare: 0, pValue: 1 };
  const chiSquare = Math.pow(Math.max(0, Math.abs(b - c) - 1), 2) / (b + c);
  const pValue = Math.min(1, erfc(Math.sqrt(chiSquare / 2)));
  return { chiSquare, pValue };
}

// Turns the rank of the correct item in each test into Top-1, Top-5 and MRR.
export function summarizeRanks(config: MatchConfig, ranks: number[]): ConfigEvaluation {
  const n = ranks.length;
  const top1Hits = ranks.filter((r) => r === 1).length;
  const top5Hits = ranks.filter((r) => r >= 1 && r <= 5).length;
  const mrr = n === 0 ? 0 : ranks.reduce((s, r) => s + (r > 0 ? 1 / r : 0), 0) / n;
  return {
    config,
    queries: n,
    top1: n === 0 ? 0 : top1Hits / n,
    top5: n === 0 ? 0 : top5Hits / n,
    mrr,
    top1Ci: wilsonInterval(top1Hits, n),
    top5Ci: wilsonInterval(top5Hits, n),
    ranks,
  };
}

// Turns a stored photo back into a file so it can be searched.
export async function dataUrlToFile(dataUrl: string, name: string): Promise<File> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const type = blob.type === 'image/png' ? 'image/png' : 'image/jpeg';
  return new File([blob], name, { type });
}

// Evaluation: runs every test search with all 4 methods, plus the no-match test.
export async function runEvaluation(params: {
  queries: EvaluationQuery[];
  items: FoundItem[];
  alpha: number;
  onProgress?: (done: number, total: number, label: string) => void;
}): Promise<EvaluationRun> {
  const { queries, items, alpha, onProgress } = params;
  const valid = queries.filter((q) => items.some((i) => i.id === q.expectedItemId));
  if (valid.length === 0) {
    throw new Error('None of the test queries point to an item that is in the database.');
  }

  const ranksByConfig: Record<MatchConfig, number[]> = {
    baseline: [],
    'image-only': [],
    'text-only': [],
    combined: [],
  };
  const perQuery: EvaluationRun['perQuery'] = [];
  const total = valid.length * (EVAL_CONFIGS.length + 1);
  let presentFlagged = 0;
  let absentFlagged = 0;
  let done = 0;
  const notFoundRank = items.length + 1;

  for (const q of valid) {
    const file = await dataUrlToFile(q.imageDataUrl, `${q.id}.jpg`);
    const processed = await validateAndPreprocessImage(file);
    const ranks = {} as Record<MatchConfig, number>;
    let scoreGap = 0;
    let topScorePresent = 0;

    for (const config of EVAL_CONFIGS) {
      onProgress?.(done, total, `${q.label} · ${q.condition} · ${config}`);
      const result = await executeLostItemSearch({
        includeReturned: true,
        processedQuery: processed,
        queryDescription: q.description,
        items,
        config,
        alpha,
        expectedItemId: q.expectedItemId,
        saveLog: false,
      });
      const hit = result.rankedCandidates.find((c) => c.itemId === q.expectedItemId);
      const rank = hit ? hit.rank : notFoundRank;
      ranks[config] = rank;
      ranksByConfig[config].push(rank);

      if (config === 'combined' && result.noStrongMatch) presentFlagged++;
      if (config === 'combined') topScorePresent = result.rankedCandidates[0]?.finalScore ?? 0;
      if (config === 'combined' && hit) {
        const bestOther = result.rankedCandidates.find((c) => c.itemId !== q.expectedItemId);
        scoreGap = hit.finalScore - (bestOther ? bestOther.finalScore : 0);
      }
      done++;
    }

    // Same query with its item taken out of the database: the app should say
    // there is no strong match instead of offering a wrong item.
    onProgress?.(done, total, `${q.label} · item removed · combined`);
    const absent = await executeLostItemSearch({
      includeReturned: true,
      processedQuery: processed,
      queryDescription: q.description,
      items: items.filter((i) => i.id !== q.expectedItemId),
      config: 'combined',
      alpha,
      saveLog: false,
    });
    if (absent.noStrongMatch) absentFlagged++;
    done++;

    perQuery.push({
      queryId: q.id,
      label: q.label,
      condition: q.condition,
      expectedItemId: q.expectedItemId,
      ranks,
      scoreGap,
      topScorePresent,
      topScoreAbsent: absent.rankedCandidates[0]?.finalScore ?? 0,
    });
  }
  onProgress?.(total, total, 'Done');

  const results = EVAL_CONFIGS.map((c) => summarizeRanks(c, ranksByConfig[c]));
  const combinedTop1 = ranksByConfig.combined.map((r) => r === 1);
  const mcnemar = EVAL_CONFIGS.filter((c) => c !== 'combined').map((against) => {
    const other = ranksByConfig[against].map((r) => r === 1);
    let b = 0;
    let c = 0;
    combinedTop1.forEach((ok, i) => {
      if (ok && !other[i]) b++;
      if (!ok && other[i]) c++;
    });
    return { against, b, c, ...mcnemarTest(b, c) };
  });

  return {
    id: `EVAL-${Date.now()}`,
    timestamp: new Date().toISOString(),
    queryCount: valid.length,
    galleryCount: items.length,
    results,
    perQuery,
    mcnemar,
    noMatch: {
      threshold: 0.5,
      absentQueries: valid.length,
      absentFlagged,
      presentQueries: valid.length,
      presentFlagged,
    },
  };
}

// Exports the evaluation results as a CSV file.
export function evaluationToCsv(run: EvaluationRun): string {
  const header = ['query_id', 'label', 'condition', 'expected_item', ...EVAL_CONFIGS.map((c) => `rank_${c}`), 'score_gap_combined', 'top_score_item_present', 'top_score_item_removed'];
  const rows = run.perQuery.map((q) => [
    q.queryId,
    q.label,
    q.condition,
    q.expectedItemId,
    ...EVAL_CONFIGS.map((c) => String(q.ranks[c])),
    q.scoreGap.toFixed(4),
    (q.topScorePresent ?? 0).toFixed(4),
    (q.topScoreAbsent ?? 0).toFixed(4),
  ]);
  const escape = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [header, ...rows].map((r) => r.map(escape).join(',')).join('\n');
}

/** System Usability Scale (Brooke, 1996): ratings 1-5 for 10 items -> 0-100. */
export function computeSusScore(ratings: number[]): number {
  if (ratings.length !== 10 || ratings.some((r) => !Number.isInteger(r) || r < 1 || r > 5)) {
    throw new Error('SUS needs 10 ratings from 1 to 5.');
  }
  const sum = ratings.reduce((s, r, i) => s + (i % 2 === 0 ? r - 1 : 5 - r), 0);
  return sum * 2.5;
}

// A word for a SUS score (for example, 'Good' or 'Excellent').
export function susAdjective(score: number): string {
  if (score < 50) return 'Not acceptable';
  if (score <= 70) return 'Marginal';
  return 'Acceptable';
}
