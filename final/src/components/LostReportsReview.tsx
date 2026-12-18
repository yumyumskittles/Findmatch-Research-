import React, { useCallback, useEffect, useState } from 'react';
import { BellRing, Send } from 'lucide-react';
import type { FoundItem, LostReport } from '../types';
import { getAllLostReports, sendPickupNotice } from '../lib/db';
import { defaultDeadline, formatDeadline, pickupMessage } from '../lib/pickup';
import { isIdCard } from '../lib/idCards';

interface LostReportsReviewProps {
  items: FoundItem[];
}

// Admin: missing-item reports, where the admin flags a match and notifies the student.
export const LostReportsReview: React.FC<LostReportsReviewProps> = ({ items }) => {
  const [reports, setReports] = useState<LostReport[]>([]);
  const [showClosed, setShowClosed] = useState(false);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [deadline, setDeadline] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Reloads all missing-item reports.
  const refresh = useCallback(async () => {
    const all = await getAllLostReports();
    setReports(all.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }, []);

  useEffect(() => {
    refresh().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load lost reports.'));
  }, [refresh]);

  const itemById = new Map(items.map((i) => [i.id, i]));
  const available = items
    .filter((i) => i.verificationStatus !== 'returned' && i.verificationStatus !== 'approved')
    .sort((a, b) => a.id.localeCompare(b.id));
  const open = reports.filter((r) => r.status === 'open');
  const shown = showClosed ? reports : open;

  // Flag & notify student: sends the SSC Office notice with the chosen item and deadline.
  const send = async (report: LostReport) => {
    const itemId = choice[report.id] || report.pickupNotice?.itemId || report.matches[0]?.itemId || '';
    const date = deadline[report.id] || defaultDeadline();
    if (!itemId) {
      setError('Choose the found item that may belong to this student.');
      return;
    }
    if (!window.confirm(`Send this to ${report.ownerEmail}?\n\n${itemId}: "${pickupMessage(date)}"`)) return;
    setError(null);
    setNotice(null);
    setBusy(report.id);
    try {
      await sendPickupNotice(report.id, itemId, date);
      await refresh();
      setNotice(`Notice sent to ${report.ownerEmail}. They will see it as a pop-up when they open the app.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not send the notice.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-label="Lost reports" className="bg-white rounded-[24px] p-6 md:p-8 shadow-[0_18px_40px_rgba(60,70,120,0.08)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#111111]">
            Lost Reports{open.length > 0 ? ` (${open.length} open)` : ''}
          </h2>
          <p className="mt-1 text-sm text-[#6B6B80]">
            Flag a found item as a possible match and the student gets a pop-up asking them to come to the SSC
            Office by the date you set.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowClosed((v) => !v)}
          className="px-3 py-2 rounded-xl text-xs font-semibold text-[#6C5CE7] hover:bg-[#F3EEFB] cursor-pointer"
        >
          {showClosed ? 'Show open reports only' : `Show all reports (${reports.length})`}
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-[14px] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C]">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-4 rounded-[14px] bg-[#F0FDF4] px-4 py-3 text-sm text-[#166534]">
          {notice}
        </p>
      )}

      {shown.length === 0 ? (
        <p className="mt-5 text-sm text-[#6B6B80]">No {showClosed ? '' : 'open '}lost reports.</p>
      ) : (
        <div className="mt-5 space-y-4">
          {shown.map((report) => {
            const suggested = report.matches.map((m) => m.itemId).filter((id) => itemById.has(id));
            const sentItem = report.pickupNotice ? itemById.get(report.pickupNotice.itemId) : undefined;
            const selected = choice[report.id] ?? report.pickupNotice?.itemId ?? suggested[0] ?? '';
            const preview = itemById.get(selected);
            return (
              <article
                key={report.id}
                aria-label={`Lost report ${report.id}`}
                className="rounded-[20px] border border-[#ECE6F8] p-4 md:p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start gap-4">
                  <img
                    src={report.imageDataUrl}
                    alt="Reported lost item"
                    className="w-20 h-20 rounded-[14px] object-cover bg-[#F3EEFB] shrink-0"
                  />
                  <div className="flex-1 min-w-[200px] text-sm">
                    <p className="font-semibold text-[#111111] break-all">{report.ownerEmail}</p>
                    <p className="text-xs text-[#6B6B80] font-mono-tabular">
                      Reported {report.createdAt.slice(0, 10)} · {report.status === 'open' ? 'Open' : 'Closed'}
                    </p>
                    <p className="mt-1.5 text-[#333333]">{report.description || 'No description'}</p>
                    <p className="mt-1 text-xs text-[#6B6B80]">
                      {suggested.length > 0
                        ? `Auto-matched: ${suggested.join(', ')}`
                        : 'No automatic matches yet.'}
                    </p>
                  </div>
                </div>

                {report.pickupNotice && (
                  <div className="rounded-[14px] bg-[#F3EEFB] px-4 py-3 text-sm text-[#333333] flex items-start gap-2.5">
                    <BellRing className="w-4 h-4 text-[#6C5CE7] mt-0.5 shrink-0" />
                    <span>
                      Notice sent for <b>{report.pickupNotice.itemId}</b>
                      {sentItem ? ` (${sentItem.category})` : ''}: come by{' '}
                      <b>{formatDeadline(report.pickupNotice.deadline)}</b>.{' '}
                      {report.pickupNoticeSeenAt && report.pickupNoticeSeenAt >= report.pickupNotice.sentAt
                        ? 'The student has seen it.'
                        : 'Not seen yet.'}
                    </span>
                  </div>
                )}

                {report.status === 'open' && (
                  <form
                    aria-label={`Send pickup notice for ${report.id}`}
                    onSubmit={(e) => {
                      e.preventDefault();
                      void send(report);
                    }}
                    className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
                  >
                    <div className="md:col-span-5">
                      <label htmlFor={`notice-item-${report.id}`} className="block text-xs font-semibold text-[#333333] mb-1.5">
                        Possible match
                      </label>
                      <select
                        id={`notice-item-${report.id}`}
                        value={selected}
                        onChange={(e) => setChoice((c) => ({ ...c, [report.id]: e.target.value }))}
                        className="w-full px-3 py-2.5 rounded-xl border border-[#E2DAF5] bg-[#FAF8FE] text-sm"
                      >
                        <option value="">Choose a found item</option>
                        {suggested.length > 0 && (
                          <optgroup label="Auto-matched">
                            {suggested.map((id) => (
                              <option key={id} value={id}>
                                {id} · {itemById.get(id)?.category}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        <optgroup label="All found items">
                          {available.map((i) => (
                            <option key={i.id} value={i.id}>
                              {i.id} · {i.category}
                              {isIdCard(i) && i.nameOnId ? ` · ${i.nameOnId}` : ''}
                            </option>
                          ))}
                        </optgroup>
                      </select>
                    </div>
                    <div className="md:col-span-3">
                      <label htmlFor={`notice-date-${report.id}`} className="block text-xs font-semibold text-[#333333] mb-1.5">
                        Come on or before
                      </label>
                      <input
                        id={`notice-date-${report.id}`}
                        type="date"
                        min={new Date().toISOString().slice(0, 10)}
                        value={deadline[report.id] ?? report.pickupNotice?.deadline ?? defaultDeadline()}
                        onChange={(e) => setDeadline((d) => ({ ...d, [report.id]: e.target.value }))}
                        className="w-full px-3 py-2.5 rounded-xl border border-[#E2DAF5] bg-[#FAF8FE] text-sm"
                      />
                    </div>
                    <div className="md:col-span-4">
                      <button
                        type="submit"
                        disabled={busy === report.id}
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#6C5CE7] text-white text-sm font-semibold hover:bg-[#5B4BD6] cursor-pointer disabled:opacity-60"
                      >
                        <Send className="w-4 h-4" />
                        {busy === report.id ? 'Sending...' : report.pickupNotice ? 'Send again' : 'Flag & notify student'}
                      </button>
                    </div>
                    {preview && !isIdCard(preview) && preview.imageDataUrl && (
                      <div className="md:col-span-12 flex items-center gap-3 text-xs text-[#6B6B80]">
                        <img src={preview.imageDataUrl} alt={`Found item ${preview.id}`} className="w-14 h-14 rounded-xl object-cover" />
                        <span>
                          {preview.id} · {preview.locationFound} · {preview.dateFound}
                          <br />
                          {preview.description}
                        </span>
                      </div>
                    )}
                  </form>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
