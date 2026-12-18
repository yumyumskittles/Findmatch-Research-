import React, { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, FileSpreadsheet, Images, Loader2, Upload } from 'lucide-react';
import type { ImportReport } from '../lib/datasetImport';

interface CsvImportCardProps {
  title: string;
  description: React.ReactNode;
  columns: string[];
  optionalColumns: string[];
  idPrefix: string;
  disabledReason?: string | null;
  onImport: (
    csvText: string,
    photos: File[],
    onProgress: (msg: string) => void,
  ) => Promise<ImportReport>;
}

// Admin: upload a CSV file and its photos to add many items or test searches.
export const CsvImportCard: React.FC<CsvImportCardProps> = ({
  title,
  description,
  columns,
  optionalColumns,
  idPrefix,
  disabledReason,
  onImport,
}) => {
  const csvRef = useRef<HTMLInputElement>(null);
  const photosRef = useRef<HTMLInputElement>(null);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);

  const busy = progress !== null;

  // Runs the CSV import and shows how many rows were added.
  const handleImport = async () => {
    setError(null);
    setReport(null);
    if (!csvFile) {
      setError('Choose the CSV file first.');
      return;
    }
    if (photos.length === 0) {
      setError('Choose the photos listed in the CSV file.');
      return;
    }
    setProgress('Reading CSV...');
    try {
      const text = await csvFile.text();
      const result = await onImport(text, photos, setProgress);
      setReport(result);
      setCsvFile(null);
      setPhotos([]);
      if (csvRef.current) csvRef.current.value = '';
      if (photosRef.current) photosRef.current.value = '';
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setProgress(null);
    }
  };

  const pick =
    'inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#E2DAF5] bg-[#FAF8FE] text-sm font-medium text-[#333333] hover:border-[#6C5CE7] cursor-pointer transition-colors';

  return (
    <section
      aria-label={title}
      className="bg-white rounded-[24px] p-6 md:p-8 shadow-[0_18px_40px_rgba(60,70,120,0.08)] space-y-4"
    >
      <div>
        <h2 className="font-display text-xl font-semibold text-[#111111] flex items-center gap-2">
          <FileSpreadsheet className="w-5 h-5 text-[#6C5CE7]" />
          {title}
        </h2>
        <div className="mt-1.5 text-sm text-[#6B6B80] leading-relaxed">{description}</div>
        <p className="mt-2 text-xs text-[#6B6B80]">
          Required columns:{' '}
          <code className="font-mono-tabular text-[#111111]">{columns.join(', ')}</code>
          {optionalColumns.length > 0 && (
            <>
              {' '}· optional:{' '}
              <code className="font-mono-tabular text-[#111111]">{optionalColumns.join(', ')}</code>
            </>
          )}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <input
          id={`${idPrefix}-csv`}
          ref={csvRef}
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          onChange={(e) => setCsvFile(e.target.files?.[0] ?? null)}
        />
        <label htmlFor={`${idPrefix}-csv`} className={pick}>
          <FileSpreadsheet className="w-4 h-4" />
          {csvFile ? csvFile.name : 'Choose CSV file'}
        </label>

        <input
          id={`${idPrefix}-photos`}
          ref={photosRef}
          type="file"
          accept="image/jpeg,image/png"
          multiple
          className="sr-only"
          onChange={(e) => setPhotos(e.target.files ? Array.from(e.target.files) : [])}
        />
        <label htmlFor={`${idPrefix}-photos`} className={pick}>
          <Images className="w-4 h-4" />
          {photos.length > 0 ? `${photos.length} photo(s) selected` : 'Choose photos'}
        </label>

        <button
          type="button"
          onClick={handleImport}
          disabled={busy || !!disabledReason}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#6C5CE7] text-white text-sm font-semibold hover:bg-[#5D4CE0] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
          Import
        </button>
      </div>

      {disabledReason && <p className="text-xs text-[#B45309]">{disabledReason}</p>}

      {progress && (
        <p role="status" className="text-sm text-[#6C5CE7]">
          {progress}
        </p>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-[14px] bg-[#FEF2F2] border border-[#E53935]/30 px-4 py-3 flex items-center gap-2.5 text-sm text-[#B91C1C]"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {report && (
        <div className="rounded-[14px] bg-[#F0FDF4] border border-[#16A34A]/30 px-4 py-3 text-sm text-[#166534] space-y-1">
          <p className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="w-4 h-4" />
            Imported {report.imported} row(s)
            {report.skipped.length > 0 && `, skipped ${report.skipped.length}`}.
          </p>
          {report.skipped.length > 0 && (
            <ul className="list-disc pl-6 text-xs text-[#6B6B80] max-h-40 overflow-auto">
              {report.skipped.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
};
