import React, { useMemo, useState } from 'react';
import { PackageSearch, Search as SearchIcon } from 'lucide-react';
import { PHOTO_CATEGORIES, type Claim, type FoundItem } from '../types';
import { searchableItems } from '../lib/matcher';
import { ClaimButton } from './ClaimButton';

interface BrowsePageProps {
  items: FoundItem[];
  canClaim: boolean;
  myClaims: Claim[];
  onClaim: (item: FoundItem, answer: string) => Promise<void>;
  onGoToSearch: () => void;
}

const PAGE_SIZE = 24;

// Every found item staff registered, newest first. ID cards are left out on
// purpose (they are found by name on the Search page and never shown by photo).
export const BrowsePage: React.FC<BrowsePageProps> = ({ items, canClaim, myClaims, onClaim, onGoToSearch }) => {
  const [category, setCategory] = useState<string>('all');
  const [text, setText] = useState('');
  const [showReturned, setShowReturned] = useState(false);
  const [limit, setLimit] = useState(PAGE_SIZE);

  const all = useMemo(
    () =>
      searchableItems(items, true).sort(
        (a, b) => (b.dateFound + b.createdAt).localeCompare(a.dateFound + a.createdAt),
      ),
    [items],
  );

  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const filtered = all.filter((item) => {
    if (!showReturned && item.verificationStatus === 'returned') return false;
    if (category !== 'all' && item.category !== category) return false;
    if (words.length > 0) {
      const hay = `${item.id} ${item.category} ${item.description} ${item.locationFound} ${item.visualProfile.caption}`.toLowerCase();
      if (!words.every((w) => hay.includes(w))) return false;
    }
    return true;
  });
  const shown = filtered.slice(0, limit);
  const usedCategories = PHOTO_CATEGORIES.filter((c) => all.some((i) => i.category === c));

  return (
    <div className="space-y-8">
      <div>
        <div className="flex items-center gap-3">
          <span className="w-2.5 h-2.5 bg-[#E53935] inline-block" aria-hidden="true" />
          <span className="text-[13px] font-bold tracking-[0.25em] uppercase text-[#6C5CE7]">Found Items</span>
        </div>
        <h1 className="font-display text-3xl md:text-5xl font-semibold text-[#111111] mt-2 tracking-tight">Browse Items</h1>
        <p className="text-[16px] text-[#333333] mt-2 max-w-2xl">
          Everything turned in to the lost-and-found desk, newest first. Lost an ID? Look it up by name on the Search
          page.
        </p>
      </div>

      <form
        aria-label="Filter found items"
        onSubmit={(e) => e.preventDefault()}
        className="bg-white rounded-[24px] p-5 md:p-6 shadow-[0_14px_34px_rgba(60,70,120,0.08)] flex flex-wrap items-end gap-4"
      >
        <div className="flex-1 min-w-[220px]">
          <label htmlFor="browse-text" className="block text-xs font-semibold text-[#333333] mb-1.5">
            Search words
          </label>
          <div className="relative">
            <SearchIcon className="w-4 h-4 text-[#6B6B80] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              id="browse-text"
              type="search"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setLimit(PAGE_SIZE);
              }}
              placeholder="e.g. red, library, sticker"
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#E2DAF5] bg-[#FAF8FE] text-sm focus:outline-none focus:border-[#6C5CE7]"
            />
          </div>
        </div>
        <div className="min-w-[160px]">
          <label htmlFor="browse-category" className="block text-xs font-semibold text-[#333333] mb-1.5">
            Category
          </label>
          <select
            id="browse-category"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setLimit(PAGE_SIZE);
            }}
            className="w-full px-3 py-2.5 rounded-xl border border-[#E2DAF5] bg-[#FAF8FE] text-sm capitalize focus:outline-none focus:border-[#6C5CE7]"
          >
            <option value="all">All categories</option>
            {usedCategories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <label className="flex items-center gap-2 text-sm text-[#333333] py-2.5 cursor-pointer">
          <input
            id="browse-returned"
            type="checkbox"
            checked={showReturned}
            onChange={(e) => setShowReturned(e.target.checked)}
            className="w-4 h-4 accent-[#6C5CE7]"
          />
          Show returned items
        </label>
      </form>

      <p role="status" className="text-sm text-[#6B6B80]">
        {filtered.length === all.length
          ? `${filtered.length} item(s)`
          : `${filtered.length} of ${all.length} item(s) match`}
      </p>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-[24px] p-10 text-center text-[#6B6B80]">
          <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-[#F3EEFB] flex items-center justify-center text-[#6C5CE7]">
            <PackageSearch className="w-7 h-7" />
          </div>
          <p>{all.length === 0 ? 'No found items have been registered yet.' : 'No items match these filters.'}</p>
          <button
            type="button"
            onClick={onGoToSearch}
            className="mt-5 px-6 py-3 rounded-[16px] bg-[#6C5CE7] text-white font-medium text-sm hover:bg-[#5B4BD6] cursor-pointer"
          >
            Search with a photo instead
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {shown.map((item) => (
            <article
              key={item.id}
              aria-label={`Found item ${item.id}`}
              className="bg-white rounded-[24px] p-4 shadow-[0_12px_28px_rgba(60,70,120,0.07)] flex flex-col justify-between gap-4"
            >
              <div>
                <div className="relative h-48 rounded-[16px] overflow-hidden bg-[#F3EEFB]">
                  <img
                    src={item.imageDataUrl}
                    alt={`Found ${item.category} ${item.id}`}
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full bg-[#111111]/80 text-white text-xs font-mono-tabular font-semibold">
                    {item.id}
                  </span>
                  {item.verificationStatus === 'pending_verification' && (
                    <span className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full bg-[#F5C518] text-[#111111] text-[11px] font-semibold">
                      Claim under review
                    </span>
                  )}
                </div>
                <div className="mt-3 space-y-1.5">
                  <p className="flex flex-wrap items-center gap-x-2 text-xs text-[#6B6B80]">
                    <span className="capitalize font-semibold text-[#111111]">{item.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.locationFound}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{item.dateFound}</span>
                  </p>
                  <p className="text-sm text-[#333333] line-clamp-3 leading-relaxed">
                    {item.description || item.visualProfile.caption}
                  </p>
                </div>
              </div>
              <div className="pt-3 border-t border-[#ECE6F8] flex justify-end">
                <ClaimButton item={item} canClaim={canClaim} myClaims={myClaims} onClaim={onClaim} />
              </div>
            </article>
          ))}
        </div>
      )}

      {filtered.length > shown.length && (
        <div className="text-center">
          <button
            type="button"
            onClick={() => setLimit((l) => l + PAGE_SIZE)}
            className="px-6 py-3 rounded-[16px] bg-white text-[#6C5CE7] font-semibold text-sm shadow-sm hover:bg-[#F3EEFB] cursor-pointer"
          >
            Show more ({filtered.length - shown.length} left)
          </button>
        </div>
      )}
    </div>
  );
};
