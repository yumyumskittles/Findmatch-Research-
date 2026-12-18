import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Download,
    ImagePlus,
  Loader2,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import type { EvaluationQuery, EvaluationRun, FoundItem } from '../types';
import {
  clearEvaluationQueries,
  deleteEvaluationQuery,
  getAllEvaluationQueries,
  saveEvaluationQuery,
} from '../lib/db';
import {
  CONFIG_LABELS,
  EVAL_CONFIGS,
  computeSusScore,
  evaluationToCsv,
  runEvaluation,
  susAdjective,
} from '../lib/evaluation';
import {
  ImageValidationError,
  INVALID_IMAGE_ERROR,
  validateAndPreprocessImage,
} from '../lib/imageProcessor';
import { QUERY_CSV_COLUMNS, importEvaluationQueries } from '../lib/datasetImport';
import { CsvImportCard } from './CsvImportCard';

interface EvaluationPageProps {
  items: FoundItem[];
  alpha: number;
}

// The 10 System Usability Scale survey questions.
const SUS_ITEMS = [
  'I think that I would like to use this system frequently.',
  'I found the system unnecessarily complex.',
  'I thought the system was easy to use.',
  'I think that I would need the support of a technical person to be able to use this system.',
  'I found the various functions in this system were well integrated.',
  'I thought there was too much inconsistency in this system.',
  'I would imagine that most people would learn to use this system very quickly.',
  'I found the system very cumbersome to use.',
  'I felt very confident using the system.',
  'I needed to learn a lot of things before I could get going with this system.',
];

// Shows a number like 0.78 as 78.0%.
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

// Evaluation page: test searches, accuracy by method, McNemar test, no-match test and SUS.
export const EvaluationPage: React.FC<EvaluationPageProps> = ({ items, alpha }) => {
  const [queries, setQueries] = useState<EvaluationQuery[]>([]);
  const [run, setRun] = useState<EvaluationRun | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [newImage, setNewImage] = useState<string | null>(null);
  const [newDesc, setNewDesc] = useState('');
  const [newCondition, setNewCondition] = useState('Normal lighting');
  const [newExpected, setNewExpected] = useState('');

  const [susRatings, setSusRatings] = useState<number[]>(Array(10).fill(0));
  const [susScores, setSusScores] = useState<number[]>([]);

  // Reloads the list of test searches.
  const refreshQueries = async () => {
    setQueries(await getAllEvaluationQueries());
  };

  useEffect(() => {
    refreshQueries().catch((err: unknown) =>
      setError(err instanceof Error ? err.message : 'Could not load test queries.'),
    );
  }, []);

  useEffect(() => {
    if (!newExpected && items.length > 0) setNewExpected(items[0].id);
    if (newExpected && !items.some((i) => i.id === newExpected)) {
      setNewExpected(items[0]?.id ?? '');
    }
  }, [items, newExpected]);

  // Checks the photo chosen for a new test search.
  const handleImage = async (file: File | null) => {
    setError(null);
    if (!file) return;
    try {
      const processed = await validateAndPreprocessImage(file);
      setNewImage(processed.imageDataUrl);
    } catch (err) {
      setNewImage(null);
      setError(err instanceof ImageValidationError ? err.message : INVALID_IMAGE_ERROR);
    }
  };

  // Saves a new test search (photo, description, correct item).
  const handleAddQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!newImage) {
      setError(INVALID_IMAGE_ERROR);
      return;
    }
    if (!newExpected) {
      setError('Pick the found item this photo really belongs to.');
      return;
    }
    const target = items.find((i) => i.id === newExpected);
    const query: EvaluationQuery = {
      id: `Q-custom-${Date.now()}`,
      label: `${target?.category ?? 'item'} (${newExpected})`,
      condition: newCondition.trim() || 'Not specified',
      imageDataUrl: newImage,
      description: newDesc.trim(),
      expectedItemId: newExpected,
    };
    try {
      await saveEvaluationQuery(query);
      await refreshQueries();
      setNewImage(null);
      setNewDesc('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save the test query.');
    }
  };

  // Runs the full evaluation and shows the results.
  const handleRun = async () => {
    setError(null);
    if (items.length === 0) {
      setError('The found-items database is empty.');
      return;
    }
    if (queries.length === 0) {
      setError('Add at least one test query first.');
      return;
    }
    setBusy('Starting evaluation...');
    try {
      const result = await runEvaluation({
        queries,
        items,
        alpha,
        onProgress: (done, total, label) =>
          setBusy(`Running ${done}/${total}: ${label}`),
      });
      setRun(result);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Evaluation failed.');
    } finally {
      setBusy(null);
    }
  };

  // Downloads the evaluation results as a CSV file.
  const handleDownload = () => {
    if (!run) return;
    const blob = new Blob([evaluationToCsv(run)], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `findmatch-evaluation-${run.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Computes the SUS score from the survey answers.
  const handleSusSubmit = () => {
    setError(null);
    try {
      const score = computeSusScore(susRatings);
      setSusScores((prev) => [...prev, score]);
      setSusRatings(Array(10).fill(0));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid SUS answers.');
    }
  };

  const susMean = susScores.length ? susScores.reduce((a, b) => a + b, 0) / susScores.length : 0;
  const susSd =
    susScores.length > 1
      ? Math.sqrt(susScores.reduce((s, x) => s + (x - susMean) ** 2, 0) / (susScores.length - 1))
      : 0;

  const card = 'bg-white rounded-[24px] p-6 md:p-8 shadow-[0_14px_34px_rgba(60,70,120,0.08)]';
  const brokenQueries = queries.filter((q) => !items.some((i) => i.id === q.expectedItemId)).length;

  return (
    <div className="space-y-10">
      <div>
        <div className="flex items-center gap-3">
          <span className="w-2.5 h-2.5 bg-[#E53935] inline-block" aria-hidden="true" />
          <span className="text-[13px] font-bold tracking-[0.25em] uppercase text-[#6C5CE7]">
            Comparative Evaluation
          </span>
        </div>
        <h1 className="font-display text-3xl md:text-5xl font-semibold text-[#111111] mt-2 tracking-tight">
          Top-1 / Top-5 Accuracy
        </h1>
        <p className="text-[16px] text-[#333333] mt-2 max-w-3xl">
          Every test query runs through all four configurations (baseline, image-only, text-only and combined) on the same gallery, so the comparison is paired. Results include mean reciprocal rank, 95% Wilson intervals and McNemar&apos;s test against the combined approach.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-[16px] bg-[#FEF2F2] border border-[#E53935]/30 px-4 py-3 flex items-center gap-2.5 text-sm text-[#B91C1C]">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {busy && (
        <div role="status" className="rounded-[16px] bg-[#F3EEFB] px-4 py-3 flex items-center gap-2.5 text-sm text-[#333333]">
          <Loader2 className="w-4 h-4 animate-spin text-[#6C5CE7] shrink-0" />
          <span>{busy}</span>
        </div>
      )}

      <section className={`${card} space-y-5`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-2xl font-semibold text-[#111111]">
            Test Queries ({queries.length})
          </h2>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={async () => { if (window.confirm('Remove all test queries?')) { await clearEvaluationQueries(); await refreshQueries(); setRun(null); } }} disabled={Boolean(busy) || queries.length === 0} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[14px] text-[#E53935] text-xs font-semibold hover:bg-[#FEF2F2] cursor-pointer disabled:opacity-40">
              <Trash2 className="w-3.5 h-3.5" /> Clear all
            </button>
            <button type="button" onClick={handleRun} disabled={Boolean(busy)} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[14px] bg-[#6C5CE7] text-white text-xs font-semibold hover:bg-[#5D4CE0] cursor-pointer disabled:opacity-60">
              <Play className="w-3.5 h-3.5" /> Run evaluation
            </button>
          </div>
        </div>

        {brokenQueries > 0 && (
          <p className="text-xs text-[#B45309]">
            {brokenQueries} query(ies) point to an item that is no longer in the database and will be skipped.
          </p>
        )}

        {queries.length === 0 ? (
          <p className="text-sm text-[#6B6B80]">
            No test queries yet. Add query photos from your dataset below, each with the found item it really belongs to.
          </p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {queries.map((q) => (
              <div key={q.id} className="rounded-[16px] bg-[#FAF8FE] p-2 text-xs space-y-1.5">
                <img src={q.imageDataUrl} alt={`Test query ${q.id}`} className="w-full h-28 object-cover rounded-xl" />
                <p className="font-semibold text-[#111111] truncate">{q.label}</p>
                <p className="text-[#6B6B80] truncate">{q.condition}</p>
                <button type="button" onClick={async () => { await deleteEvaluationQuery(q.id); await refreshQueries(); }} className="text-[#E53935] font-semibold cursor-pointer">
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleAddQuery} className="border-t border-[#ECE6F8] pt-5 grid grid-cols-1 md:grid-cols-12 gap-4">
          <label htmlFor="eval-photo" className="md:col-span-3 min-h-[130px] rounded-[18px] border-2 border-dashed border-[#6C5CE7]/40 bg-[#FAF8FE] flex flex-col items-center justify-center text-center text-xs text-[#6B6B80] cursor-pointer p-3">
            <input id="eval-photo" type="file" accept="image/jpeg,image/png,.jpg,.jpeg,.png" className="sr-only" onChange={(e) => { void handleImage(e.target.files?.[0] || null); e.target.value = ''; }} />
            {newImage ? <img src={newImage} alt="New test query preview" className="max-h-28 rounded-xl" /> : (<><ImagePlus className="w-6 h-6 text-[#6C5CE7] mb-1" />Add a query photo (JPG/PNG)</>)}
          </label>
          <div className="md:col-span-9 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs font-semibold text-[#111111] sm:col-span-2">
              Owner&apos;s description
              <input value={newDesc} onChange={(e) => setNewDesc(e.target.value)} placeholder="e.g. black bottle with a gold star sticker" className="mt-1 w-full rounded-[12px] border border-[#E2DAF5] bg-[#FAF8FE] px-3 py-2 text-sm font-normal" />
            </label>
            <label className="text-xs font-semibold text-[#111111]">
              Correct found item
              <select value={newExpected} onChange={(e) => setNewExpected(e.target.value)} className="mt-1 w-full rounded-[12px] border border-[#E2DAF5] bg-[#FAF8FE] px-3 py-2 text-sm font-normal">
                {items.length === 0 && <option value="">No items in database</option>}
                {items.map((i) => (<option key={i.id} value={i.id}>{i.id} · {i.category}</option>))}
              </select>
            </label>
            <label className="text-xs font-semibold text-[#111111]">
              Condition (lighting / angle / background)
              <input value={newCondition} onChange={(e) => setNewCondition(e.target.value)} className="mt-1 w-full rounded-[12px] border border-[#E2DAF5] bg-[#FAF8FE] px-3 py-2 text-sm font-normal" />
            </label>
            <div className="sm:col-span-2">
              <button type="submit" className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[14px] border border-[#6C5CE7] text-[#6C5CE7] text-xs font-semibold hover:bg-[#6C5CE7] hover:text-white cursor-pointer">
                <Plus className="w-3.5 h-3.5" /> Add test query
              </button>
            </div>
          </div>
        </form>
      </section>

      <CsvImportCard
        title="Import Test Queries from CSV"
        idPrefix="query-import"
        columns={QUERY_CSV_COLUMNS}
        optionalColumns={['condition']}
        disabledReason={items.length === 0 ? 'Register the found items first (Register Item page).' : null}
        description={
          <>
            Add many lost-item query photos at once. <code className="font-mono-tabular">item_key</code> must match the
            item_key of a registered found item (or its FI- number). Use different photos from the ones you registered.
          </>
        }
        onImport={async (csvText, photos, onProgress) => {
          const report = await importEvaluationQueries({
            csvText,
            photos,
            items,
            existingQueries: queries,
            onProgress,
          });
          await refreshQueries();
          return report;
        }}
      />

      {run && (
        <section className={`${card} space-y-6`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-2xl font-semibold text-[#111111] flex items-center gap-2">
              <BarChart3 className="w-6 h-6 text-[#6C5CE7]" /> Results
            </h2>
            <button type="button" onClick={handleDownload} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[14px] bg-[#F3EEFB] text-[#6C5CE7] text-xs font-semibold cursor-pointer">
              <Download className="w-3.5 h-3.5" /> Download CSV log
            </button>
          </div>
          <p className="text-sm text-[#6B6B80]">
            {run.queryCount} queries against a gallery of {run.galleryCount} found items · α = {alpha.toFixed(2)}
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-sm" aria-label="Accuracy by configuration">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-[#6B6B80]">
                  <th className="py-2 pr-4">Configuration</th>
                  <th className="py-2 pr-4">Top-1</th>
                  <th className="py-2 pr-4">95% CI</th>
                  <th className="py-2 pr-4">Top-5</th>
                  <th className="py-2 pr-4">95% CI</th>
                  <th className="py-2">MRR</th>
                </tr>
              </thead>
              <tbody className="font-mono-tabular">
                {run.results.map((r) => (
                  <tr key={r.config} className={`border-t border-[#ECE6F8] ${r.config === 'combined' ? 'font-semibold text-[#111111]' : ''}`}>
                    <td className="py-2 pr-4 font-sans">{CONFIG_LABELS[r.config]}</td>
                    <td className="py-2 pr-4">{pct(r.top1)}</td>
                    <td className="py-2 pr-4 text-[#6B6B80]">{pct(r.top1Ci[0])}–{pct(r.top1Ci[1])}</td>
                    <td className="py-2 pr-4">{pct(r.top5)}</td>
                    <td className="py-2 pr-4 text-[#6B6B80]">{pct(r.top5Ci[0])}–{pct(r.top5Ci[1])}</td>
                    <td className="py-2">{r.mrr.toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="overflow-x-auto">
            <h3 className="font-display text-lg font-semibold text-[#111111] mb-2">McNemar&apos;s test (Top-1, combined vs. other)</h3>
            <table className="w-full text-sm" aria-label="McNemar test results">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-[#6B6B80]">
                  <th className="py-2 pr-4">Against</th>
                  <th className="py-2 pr-4">Only combined correct (b)</th>
                  <th className="py-2 pr-4">Only other correct (c)</th>
                  <th className="py-2 pr-4">χ²</th>
                  <th className="py-2 pr-4">p-value</th>
                  <th className="py-2">At α = 0.05</th>
                </tr>
              </thead>
              <tbody className="font-mono-tabular">
                {run.mcnemar.map((m) => (
                  <tr key={m.against} className="border-t border-[#ECE6F8]">
                    <td className="py-2 pr-4 font-sans">{CONFIG_LABELS[m.against]}</td>
                    <td className="py-2 pr-4">{m.b}</td>
                    <td className="py-2 pr-4">{m.c}</td>
                    <td className="py-2 pr-4">{m.chiSquare.toFixed(3)}</td>
                    <td className="py-2 pr-4">{m.pValue.toFixed(4)}</td>
                    <td className="py-2 font-sans">{m.pValue < 0.05 ? 'Significant' : 'Not significant'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {run.noMatch && (
            <div aria-label="No-match test">
              <h3 className="font-display text-lg font-semibold text-[#111111] mb-1">No-match message (item not in database)</h3>
              <p className="text-xs text-[#6B6B80] mb-3">
                Each query is run again with its item removed. The message should appear when the top score is below{' '}
                {Math.round(run.noMatch.threshold * 100)}%.
              </p>
              <div className="grid sm:grid-cols-2 gap-3 text-sm">
                <div className="rounded-[16px] bg-[#F3EEFB] p-4">
                  <p className="font-mono-tabular text-2xl font-semibold text-[#111111]">
                    {Math.round((run.noMatch.absentFlagged / run.noMatch.absentQueries) * 100)}%
                  </p>
                  <p className="text-[#333333]">
                    Item missing: message shown in {run.noMatch.absentFlagged} of {run.noMatch.absentQueries} searches
                  </p>
                </div>
                <div className="rounded-[16px] bg-[#F3EEFB] p-4">
                  <p className="font-mono-tabular text-2xl font-semibold text-[#111111]">
                    {Math.round((run.noMatch.presentFlagged / run.noMatch.presentQueries) * 100)}%
                  </p>
                  <p className="text-[#333333]">
                    Item present: message shown by mistake in {run.noMatch.presentFlagged} of {run.noMatch.presentQueries} searches
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="overflow-x-auto">
            <h3 className="font-display text-lg font-semibold text-[#111111] mb-2">Per-query rank of the correct item</h3>
            <table className="w-full text-xs" aria-label="Per-query ranks">
              <thead>
                <tr className="text-left uppercase tracking-wider text-[#6B6B80]">
                  <th className="py-2 pr-3">Query</th>
                  <th className="py-2 pr-3">Condition</th>
                  {EVAL_CONFIGS.map((c) => (<th key={c} className="py-2 pr-3">{c}</th>))}
                  <th className="py-2">Score gap</th>
                </tr>
              </thead>
              <tbody className="font-mono-tabular">
                {run.perQuery.map((q) => (
                  <tr key={q.queryId} className="border-t border-[#ECE6F8]">
                    <td className="py-1.5 pr-3 font-sans">{q.label}</td>
                    <td className="py-1.5 pr-3 font-sans text-[#6B6B80]">{q.condition}</td>
                    {EVAL_CONFIGS.map((c) => (
                      <td key={c} className={`py-1.5 pr-3 ${q.ranks[c] === 1 ? 'text-[#0F766E] font-semibold' : q.ranks[c] > 5 ? 'text-[#B91C1C]' : ''}`}>#{q.ranks[c]}</td>
                    ))}
                    <td className="py-1.5">{q.scoreGap >= 0 ? '+' : ''}{q.scoreGap.toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className={`${card} space-y-4`}>
        <h2 className="font-display text-2xl font-semibold text-[#111111]">System Usability Scale (SUS)</h2>
        <p className="text-sm text-[#6B6B80]">
          Enter one participant&apos;s answers (1 = strongly disagree, 5 = strongly agree) and add them. The mean and standard deviation update for every participant added.
        </p>
        <ol className="space-y-2">
          {SUS_ITEMS.map((text, i) => (
            <li key={i} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-[#333333]">{i + 1}. {text}</span>
              <span className="flex gap-1" role="radiogroup" aria-label={`SUS item ${i + 1}`}>
                {[1, 2, 3, 4, 5].map((v) => (
                  <button key={v} type="button" role="radio" aria-checked={susRatings[i] === v} onClick={() => setSusRatings((prev) => prev.map((p, j) => (j === i ? v : p)))} className={`w-8 h-8 rounded-lg text-xs font-semibold cursor-pointer ${susRatings[i] === v ? 'bg-[#6C5CE7] text-white' : 'bg-[#F3EEFB] text-[#6C5CE7]'}`}>
                    {v}
                  </button>
                ))}
              </span>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center gap-4">
          <button type="button" onClick={handleSusSubmit} disabled={susRatings.some((r) => r === 0)} className="px-5 py-2.5 rounded-[14px] bg-[#6C5CE7] text-white text-xs font-semibold cursor-pointer disabled:opacity-40">
            Add participant
          </button>
          {susScores.length > 0 && (
            <p className="text-sm text-[#333333] font-mono-tabular">
              n = {susScores.length} · last = {susScores[susScores.length - 1].toFixed(1)} · mean = {susMean.toFixed(1)} · SD = {susSd.toFixed(1)} · {susAdjective(susMean)}
            </p>
          )}
        </div>
      </section>
    </div>
  );
};
