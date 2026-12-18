import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, EyeOff, XCircle } from 'lucide-react';
import type { Claim, FoundItem, ItemSecret } from '../types';
import { decideClaim, getAllClaims, getAllItemSecrets, markItemReturned } from '../lib/db';

interface ClaimsReviewProps {
  items: FoundItem[];
  onDecided: () => Promise<void>;
}

const STATUS_STYLE: Record<Claim['status'], string> = {
  pending: 'bg-[#FEF9C3] text-[#854D0E]',
  approved: 'bg-[#DCFCE7] text-[#166534]',
  rejected: 'bg-[#FEE2E2] text-[#991B1B]',
};

// Staff compare what the claimant wrote with the hidden detail recorded at intake,
// then approve (item returned) or reject.
export const ClaimsReview: React.FC<ClaimsReviewProps> = ({ items, onDecided }) => {
  const [claims, setClaims] = useState<Claim[]>([]);
  const [secrets, setSecrets] = useState<Map<string, ItemSecret>>(new Map());
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Reloads all claims and the items' hidden details.
  const refresh = useCallback(async () => {
    const [c, s] = await Promise.all([getAllClaims(), getAllItemSecrets()]);
    setClaims(c);
    setSecrets(new Map(s.map((x) => [x.id, x])));
  }, []);

  useEffect(() => {
    refresh().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load claims.'));
  }, [refresh]);

  // Approves (item becomes Approved, waiting to be collected) or rejects a request after asking to confirm.
  const decide = async (claim: Claim, approve: boolean) => {
    const item = items.find((i) => i.id === claim.itemId);
    const label = item?.nameOnId ? `${claim.itemId} (${item.nameOnId})` : claim.itemId;
    const question = approve
      ? `Approve ${claim.claimantEmail}'s request for ${label}? The item becomes Approved (waiting to be collected at the SSC Office), and any other open requests on it are not approved.`
      : `Reject ${claim.claimantEmail}'s request for ${label}?`;
    if (!window.confirm(question)) return;
    setError(null);
    setBusy(claim.id);
    try {
      await decideClaim(claim.id, approve);
      await refresh();
      await onDecided();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save the decision.');
    } finally {
      setBusy(null);
    }
  };

  const pending = claims.filter((c) => c.status === 'pending');
  const awaiting = items.filter((i) => i.verificationStatus === 'approved');

  // The verified owner collected the item: Approved -> Returned.
  const handOver = async (item: FoundItem) => {
    const owner = claims.find((c) => c.itemId === item.id && c.status === 'approved')?.claimantEmail;
    if (!window.confirm(`Mark ${item.id} as returned${owner ? ` to ${owner}` : ''}? Only do this once they have collected it.`)) return;
    setError(null);
    setBusy(item.id);
    try {
      await markItemReturned(item.id);
      await refresh();
      await onDecided();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not mark the item as returned.');
    } finally {
      setBusy(null);
    }
  };
  const shown = showAll ? claims : pending;
  const itemById = new Map(items.map((i) => [i.id, i]));

  return (
    <section aria-label="Claims" className="bg-white rounded-[24px] p-6 md:p-8 shadow-[0_18px_40px_rgba(60,70,120,0.08)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#111111]">
            Claims to Review{pending.length > 0 ? ` (${pending.length})` : ''}
          </h2>
          <p className="mt-1 text-sm text-[#6B6B80]">
            Compare the claimant&apos;s answer with the hidden detail you recorded. Ask for an ID at the desk before
            handing anything over.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="px-3 py-2 rounded-xl text-xs font-semibold text-[#6C5CE7] hover:bg-[#F3EEFB] cursor-pointer"
        >
          {showAll ? 'Show open claims only' : `Show all claims (${claims.length})`}
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm text-[#B91C1C]">
          {error}
        </p>
      )}

      {shown.length === 0 ? (
        <p className="mt-5 text-sm text-[#6B6B80]">{showAll ? 'No claims yet.' : 'No claims are waiting.'}</p>
      ) : (
        <div className="mt-5 space-y-4">
          {shown.map((claim) => {
            const item = itemById.get(claim.itemId);
            const secret = secrets.get(claim.itemId);
            const photo = item?.imageDataUrl || secret?.privatePhoto;
            return (
              <article
                key={claim.id}
                aria-label={`Claim on ${claim.itemId} by ${claim.claimantEmail}`}
                className="rounded-[18px] border border-[#ECE6F8] p-4 flex flex-wrap gap-4"
              >
                {photo ? (
                  <img src={photo} alt={`Item ${claim.itemId}`} className="w-24 h-24 rounded-xl object-cover bg-[#F3EEFB] shrink-0" />
                ) : (
                  <div className="w-24 h-24 rounded-xl bg-[#F3EEFB] text-[#6B6B80] text-[11px] flex items-center justify-center text-center p-2 shrink-0">
                    No photo
                  </div>
                )}
                <div className="flex-1 min-w-[240px] space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B6B80]">
                    <span className="font-mono-tabular font-semibold text-[#111111]">{claim.itemId}</span>
                    <span>·</span>
                    <span className="capitalize">{item ? item.category : 'item deleted'}</span>
                    {item?.nameOnId && (
                      <>
                        <span>·</span>
                        <span className="font-semibold text-[#111111]">{item.nameOnId}</span>
                      </>
                    )}
                    <span className={`px-2 py-0.5 rounded-full font-semibold ${STATUS_STYLE[claim.status]}`}>
                      {claim.status}
                    </span>
                  </div>
                  <p className="text-xs text-[#6B6B80]">
                    Requested by <span className="font-semibold text-[#333333]">{claim.claimantEmail}</span> on{' '}
                    <span className="font-mono-tabular">{claim.createdAt.slice(0, 16).replace('T', ' ')}</span>
                    {claim.decidedBy && (
                      <>
                        {' '}
                        · decided by {claim.decidedBy} on{' '}
                        <span className="font-mono-tabular">{claim.decidedAt?.slice(0, 10)}</span>
                      </>
                    )}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="rounded-xl bg-[#FAF8FE] p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6B6B80]">Their answer</p>
                      <p className="mt-1 text-sm text-[#111111] whitespace-pre-wrap">{claim.answer}</p>
                    </div>
                    <div className="rounded-xl bg-[#F0FDF4] p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#166534] flex items-center gap-1">
                        <EyeOff className="w-3 h-3" /> Hidden detail on record
                      </p>
                      <p className="mt-1 text-sm text-[#111111] whitespace-pre-wrap">
                        {secret?.hiddenDetail || (
                          <span className="text-[#6B6B80]">None recorded. Check the item in person.</span>
                        )}
                      </p>
                    </div>
                  </div>
                </div>
                {claim.status === 'pending' && (
                  <div className="flex sm:flex-col gap-2 justify-end">
                    <button
                      type="button"
                      disabled={busy === claim.id}
                      onClick={() => decide(claim, true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#16A34A] text-white text-xs font-semibold hover:bg-[#15803D] cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      disabled={busy === claim.id}
                      onClick={() => decide(claim, false)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-[#B91C1C] text-xs font-semibold hover:bg-[#FEF2F2] cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Reject
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <div aria-label="Waiting to be collected" role="region" className="mt-8 pt-6 border-t border-[#ECE6F8]">
        <h3 className="font-display text-lg font-semibold text-[#111111]">Waiting to be collected ({awaiting.length})</h3>
        <p className="mt-1 text-sm text-[#6B6B80]">
          Approved items. Mark one as returned once its owner collects it at the SSC Office.
        </p>
        {awaiting.length === 0 ? (
          <p className="mt-4 text-sm text-[#6B6B80]">Nothing is waiting to be collected.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {awaiting.map((item) => {
              const owner = claims.find((c) => c.itemId === item.id && c.status === 'approved')?.claimantEmail;
              return (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-[#ECE6F8] p-3">
                  <div className="text-sm">
                    <p className="font-semibold text-[#111111]">
                      <span className="font-mono-tabular">{item.id}</span> · <span className="capitalize">{item.category}</span>
                      {item.nameOnId ? ` (${item.nameOnId})` : ''}
                    </p>
                    <p className="text-xs text-[#6B6B80]">
                      Owner: {owner || 'unknown'}
                      {item.approvedAt ? ` · approved ${new Date(item.approvedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy === item.id}
                    onClick={() => handOver(item)}
                    aria-label={`Mark ${item.id} as returned`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#16A34A] text-white text-xs font-semibold hover:bg-[#15803D] cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Mark as returned
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
};
