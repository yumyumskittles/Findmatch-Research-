import React, { useEffect } from 'react';
import { Calendar, MapPin, Tag, X } from 'lucide-react';
import type { FoundItem, RankedCandidate } from '../types';
import { getConfidenceLabel } from '../lib/similarity';
import { EVENT_LABEL, STATUS_HINT, STATUS_LABEL, formatWhen, itemTimeline } from '../lib/itemStatus';

interface ItemDetailDialogProps {
  item: FoundItem;
  candidate?: RankedCandidate;
  showScoreDetails?: boolean;
  onClose: () => void;
}

const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${Math.round(v * 100)}%`);

export const ItemDetailDialog: React.FC<ItemDetailDialogProps> = ({ item, candidate, showScoreDetails, onClose }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#111111]/70 p-3 md:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Details for ${item.id}`}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-5xl max-h-full overflow-y-auto bg-white rounded-[28px] shadow-2xl grid grid-cols-1 md:grid-cols-[1.3fr_1fr]"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close details"
          className="absolute top-3 right-3 z-10 w-10 h-10 rounded-full bg-white/90 text-[#111111] flex items-center justify-center shadow cursor-pointer hover:bg-white"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="bg-[#111111] flex items-center justify-center min-h-[260px] md:min-h-[520px] md:rounded-l-[28px]">
          {item.imageDataUrl ? (
            <img
              src={item.imageDataUrl}
              alt={`Found ${item.category} ${item.id}, full photo`}
              className="max-w-full max-h-[70vh] object-contain"
            />
          ) : (
            <p className="text-white/70 text-sm px-6 text-center">No photo is shown for this item.</p>
          )}
        </div>

        <div className="p-6 md:p-8 space-y-5">
          <div>
            <p className="font-mono-tabular text-sm font-semibold text-[#6C5CE7]">{item.id}</p>
            <h2 className="font-display text-2xl md:text-3xl font-semibold text-[#111111] capitalize mt-1">
              {item.category}
            </h2>
            <p className="mt-2 text-sm font-semibold text-[#111111]">
              Status: <span data-testid="item-status">{STATUS_LABEL[item.verificationStatus]}</span>
            </p>
            <p className="text-xs text-[#6B6B80]">{STATUS_HINT[item.verificationStatus]}</p>
          </div>

          <dl className="space-y-3 text-sm">
            <div className="flex gap-3">
              <MapPin className="w-4 h-4 text-[#6B6B80] mt-0.5 shrink-0" />
              <div>
                <dt className="text-xs text-[#6B6B80]">Where it was found</dt>
                <dd className="text-[#111111]">{item.locationFound || '—'}</dd>
              </div>
            </div>
            <div className="flex gap-3">
              <Calendar className="w-4 h-4 text-[#6B6B80] mt-0.5 shrink-0" />
              <div>
                <dt className="text-xs text-[#6B6B80]">Date found</dt>
                <dd className="text-[#111111] font-mono-tabular">{item.dateFound || '—'}</dd>
              </div>
            </div>
            <div className="flex gap-3">
              <Tag className="w-4 h-4 text-[#6B6B80] mt-0.5 shrink-0" />
              <div>
                <dt className="text-xs text-[#6B6B80]">Description</dt>
                <dd className="text-[#111111] leading-relaxed">
                  {item.description || item.visualProfile?.caption || 'No description.'}
                </dd>
              </div>
            </div>
          </dl>

          <section aria-label="Item history" className="pt-4 border-t border-[#ECE6F8]">
            <p className="text-xs font-bold tracking-[0.15em] uppercase text-[#6B6B80]">History</p>
            <ol className="mt-3 space-y-2.5">
              {itemTimeline(item).map((e, i) => (
                <li key={`${e.type}-${e.at}-${i}`} className="flex gap-3 text-sm">
                  <span className="mt-1.5 w-2 h-2 rounded-full bg-[#6C5CE7] shrink-0" aria-hidden="true" />
                  <div>
                    <p className="text-[#111111] font-medium">{EVENT_LABEL[e.type]}</p>
                    <p className="text-xs text-[#6B6B80] font-mono-tabular">{formatWhen(e.at)}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          {candidate && (
            <div className="pt-4 border-t border-[#ECE6F8] space-y-2 text-sm">
              <p className="text-xs font-bold tracking-[0.15em] uppercase text-[#6B6B80]">This search</p>
              <p className="text-[#111111]">
                Rank <b>#{candidate.rank}</b> · Overall match <b>{pct(candidate.finalScore)}</b> ·{' '}
                {getConfidenceLabel(candidate.finalScore)}
              </p>
              {showScoreDetails && (
                <p className="text-[#6B6B80]">
                  Photo similarity {pct(candidate.sImage)} · Description similarity {pct(candidate.sText)}
                </p>
              )}
              <p className="text-[#6B6B80]">Possible match — verify in person with lost-and-found staff.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
