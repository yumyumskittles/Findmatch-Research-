import React, { useState } from 'react';
import { IdCard } from 'lucide-react';
import type { Claim, FoundItem } from '../types';
import { findIdCardsByName } from '../lib/idCards';
import { ClaimButton } from './ClaimButton';

interface IdSearchCardProps {
  items: FoundItem[];
  canClaim: boolean;
  myClaims: Claim[];
  onClaim: (item: FoundItem, answer: string) => Promise<void>;
}

// Lost IDs are found by name. Photos of IDs are never shown to students.
export const IdSearchCard: React.FC<IdSearchCardProps> = ({ items, canClaim, myClaims, onClaim }) => {
  const [name, setName] = useState('');
  const [searched, setSearched] = useState<string | null>(null);
  const results = searched ? findIdCardsByName(items, searched) : [];
  const tooShort = searched !== null && searched.trim().split(/\s+/).filter((w) => w.length >= 2).length < 2;

  return (
    <section
      aria-label="Find a lost ID"
      className="bg-white rounded-[24px] p-6 md:p-8 shadow-[0_14px_34px_rgba(60,70,120,0.08)] space-y-4"
    >
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-2xl bg-[#ECE6F8] text-[#6C5CE7] flex items-center justify-center shrink-0">
          <IdCard className="w-5 h-5" />
        </div>
        <div>
          <h2 className="font-display text-xl font-semibold text-[#111111]">Lost an ID?</h2>
          <p className="text-sm text-[#6B6B80] mt-0.5">
            Type the full name printed on it. For privacy, found IDs are listed by name only, with no photo.
          </p>
        </div>
      </div>
      <form
        className="flex flex-wrap gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setSearched(name);
        }}
      >
        <label htmlFor="id-name-search" className="sr-only">
          Full name on the ID
        </label>
        <input
          id="id-name-search"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="First and last name, e.g. Maria Santos"
          autoComplete="name"
          className="flex-1 min-w-[220px] px-4 py-3 rounded-xl border border-[#E2DAF5] bg-[#FAF8FE] text-sm focus:outline-none focus:border-[#6C5CE7]"
        />
        <button
          type="submit"
          className="px-5 py-3 rounded-xl bg-[#6C5CE7] text-white text-sm font-semibold hover:bg-[#5D4CE0] cursor-pointer"
        >
          Find my ID
        </button>
      </form>

      {searched !== null && (
        <div role="status" className="space-y-3">
          {tooShort ? (
            <p className="text-sm text-[#B45309]">Enter at least a first and last name.</p>
          ) : results.length === 0 ? (
            <p className="text-sm text-[#6B6B80]">
              No found ID with that name yet. Check back later or ask at the lost-and-found desk.
            </p>
          ) : (
            results.map((item) => (
              <article
                key={item.id}
                className="rounded-[18px] border border-[#ECE6F8] p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[#111111]">{item.nameOnId}</p>
                  <p className="text-xs text-[#6B6B80] mt-0.5">
                    <span className="font-mono-tabular">{item.id}</span> · ID card · {item.locationFound} ·{' '}
                    <span className="font-mono-tabular">{item.dateFound}</span>
                  </p>
                </div>
                <ClaimButton item={item} canClaim={canClaim} myClaims={myClaims} onClaim={onClaim} />
              </article>
            ))
          )}
        </div>
      )}
    </section>
  );
};
