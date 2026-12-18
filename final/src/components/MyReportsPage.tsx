import React, { useEffect, useState } from 'react';
import { BellRing, Trash2 } from 'lucide-react';
import type { Claim, FoundItem, LostReport } from '../types';
import { deleteLostReport, saveLostReport } from '../lib/db';
import { unseenMatches } from '../lib/lostReports';
import { pickupMessage } from '../lib/pickup';
import { ClaimButton } from './ClaimButton';
import { MyClaimsList } from './MyClaimsList';

interface MyReportsPageProps {
  reports: LostReport[];
  items: FoundItem[];
  myClaims: Claim[];
  onClaim: (item: FoundItem, answer: string) => Promise<void>;
  onChanged: () => Promise<void>;
  onGoToSearch: () => void;
}

// My Reports page: the student's claims, missing-item reports, their matches and SSC Office notices.
export const MyReportsPage: React.FC<MyReportsPageProps> = ({
  reports,
  items,
  myClaims,
  onClaim,
  onChanged,
  onGoToSearch,
}) => {
  const [error, setError] = useState<string | null>(null);
  // Matches that were new when the page opened stay highlighted until the next visit.
  const [newIds] = useState(() => new Set(reports.flatMap((r) => unseenMatches(r))));

  useEffect(() => {
    const toMark = reports.filter((r) => unseenMatches(r).length > 0);
    if (toMark.length === 0) return;
    Promise.all(
      toMark.map((r) => saveLostReport({ ...r, seenMatchIds: r.matches.map((m) => m.itemId) })),
    )
      .then(onChanged)
      .catch(() => {});
    // Only when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Runs an action (close or delete a report) and shows any error.
  const run = async (fn: () => Promise<void>) => {
    setError(null);
    try {
      await fn();
      await onChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    }
  };

  const itemById = new Map(items.map((i) => [i.id, i]));

  return (
    <div className="space-y-8">
      <div>
        <div className="flex items-center gap-3">
          <span className="w-2.5 h-2.5 bg-[#E53935] inline-block" aria-hidden="true" />
          <span className="text-[13px] font-bold tracking-[0.25em] uppercase text-[#6C5CE7]">Lost Reports</span>
        </div>
        <h1 className="font-display text-3xl md:text-5xl font-semibold text-[#111111] mt-2 tracking-tight">My Reports</h1>
        <p className="text-[16px] text-[#333333] mt-2 max-w-2xl">
          Searches you saved. Each time staff register a new item, it is checked against your open reports, and close
          matches show up here.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-[16px] bg-[#FEF2F2] border border-[#E53935]/30 px-4 py-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      <MyClaimsList claims={myClaims} items={items} />

      {reports.length === 0 ? (
        <div className="bg-white rounded-[24px] p-10 text-center text-[#6B6B80]">
          <p>You have no lost reports yet.</p>
          <p className="text-sm mt-1">
            Search for your item first. If it is not there, press "Report as missing" on the results.
          </p>
          <button
            type="button"
            onClick={onGoToSearch}
            className="mt-5 px-6 py-3 rounded-[16px] bg-[#6C5CE7] text-white font-medium text-sm hover:bg-[#5B4BD6] cursor-pointer"
          >
            Go to Search
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {reports.map((report) => {
            const matches = report.matches
              .map((m) => ({ m, item: itemById.get(m.itemId) }))
              .filter((x): x is { m: typeof x.m; item: FoundItem } => Boolean(x.item));
            return (
              <article
                key={report.id}
                aria-label={`Lost report from ${report.createdAt.slice(0, 10)}`}
                className="bg-white rounded-[24px] p-5 md:p-6 shadow-[0_14px_34px_rgba(60,70,120,0.08)] space-y-4"
              >
                <div className="flex flex-wrap items-start gap-4">
                  <img
                    src={report.imageDataUrl}
                    alt="Your lost item"
                    className="w-24 h-24 rounded-[16px] object-cover bg-[#F3EEFB] shrink-0"
                  />
                  <div className="flex-1 min-w-[200px]">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B6B80]">
                      <span className="font-mono-tabular">Saved {report.createdAt.slice(0, 10)}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          report.status === 'open' ? 'bg-[#ECE6F8] text-[#6C5CE7]' : 'bg-[#F1F5F9] text-[#64748B]'
                        }`}
                      >
                        {report.status === 'open' ? 'Open' : 'Closed'}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[15px] text-[#333333]">{report.description || 'No description'}</p>
                    <p className="mt-1 text-xs text-[#6B6B80]">
                      {matches.length === 0
                        ? 'No matching item has been registered since you saved this.'
                        : `${matches.length} possible match(es) registered since you saved this.`}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        run(() => saveLostReport({ ...report, status: report.status === 'open' ? 'closed' : 'open' }))
                      }
                      className="px-3 py-2 rounded-xl text-xs font-semibold text-[#6C5CE7] hover:bg-[#F3EEFB] cursor-pointer"
                    >
                      {report.status === 'open' ? 'Close report' : 'Reopen'}
                    </button>
                    <button
                      type="button"
                      aria-label="Delete report"
                      onClick={() => {
                        if (window.confirm('Delete this lost report?')) void run(() => deleteLostReport(report));
                      }}
                      className="px-3 py-2 rounded-xl text-xs font-semibold text-[#E53935] hover:bg-[#FEF2F2] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {report.pickupNotice && (
                  <div
                    role="note"
                    aria-label="SSC Office notice"
                    className="rounded-[16px] bg-[#FFFBEB] border border-[#F5C518]/60 px-4 py-3 text-sm text-[#111111] flex items-start gap-2.5"
                  >
                    <BellRing className="w-4 h-4 text-[#B45309] mt-0.5 shrink-0" />
                    <span>
                      <b>Possible match: {report.pickupNotice.itemId}.</b> {pickupMessage(report.pickupNotice.deadline)}
                    </span>
                  </div>
                )}

                {matches.length > 0 && (
                  <div className="space-y-3 pt-3 border-t border-[#ECE6F8]">
                    {matches.map(({ m, item }) => (
                      <div
                        key={item.id}
                        className="rounded-[18px] border border-[#ECE6F8] p-3 flex flex-wrap items-center gap-4"
                      >
                        <img
                          src={item.imageDataUrl}
                          alt={`Found ${item.category} ${item.id}`}
                          className="w-20 h-20 rounded-xl object-cover bg-[#F3EEFB] shrink-0"
                        />
                        <div className="flex-1 min-w-[180px]">
                          <p className="text-xs text-[#6B6B80]">
                            <span className="font-mono-tabular font-semibold text-[#111111]">{item.id}</span> ·{' '}
                            <span className="capitalize">{item.category}</span> · {item.locationFound} ·{' '}
                            <span className="font-mono-tabular">{item.dateFound}</span>
                          </p>
                          <p className="text-sm text-[#333333] mt-1 line-clamp-2">{item.description}</p>
                          <p className="text-xs text-[#6B6B80] mt-1 flex items-center gap-1.5">
                            {newIds.has(item.id) && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F5C518] text-[#111111] font-semibold">
                                <BellRing className="w-3 h-3" /> New
                              </span>
                            )}
                            {Math.round(m.score * 100)}% similar · found {m.foundAt.slice(0, 10)}
                          </p>
                        </div>
                        <ClaimButton item={item} canClaim myClaims={myClaims} onClaim={onClaim} />
                      </div>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
