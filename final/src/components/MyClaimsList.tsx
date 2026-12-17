import React from 'react';
import { CheckCircle2, Clock, XCircle } from 'lucide-react';
import type { Claim, FoundItem } from '../types';
import { claimDecisionMessage } from '../lib/claimNotices';
import { isIdCard } from '../lib/idCards';

interface MyClaimsListProps {
  claims: Claim[];
  items: FoundItem[];
}

function formatDate(iso?: string): string {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

export const MyClaimsList: React.FC<MyClaimsListProps> = ({ claims, items }) => {
  if (claims.length === 0) return null;
  const itemById = new Map(items.map((i) => [i.id, i]));
  const sorted = [...claims].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <section aria-label="My claims" className="bg-white rounded-[24px] p-5 md:p-6 space-y-4">
      <div>
        <h2 className="font-display text-xl font-semibold text-[#111111]">My claims</h2>
        <p className="text-sm text-[#6B6B80] mt-1">Items you asked to claim, and what the SSC Office decided.</p>
      </div>
      <ul className="space-y-3">
        {sorted.map((claim) => {
          const item = itemById.get(claim.itemId);
          const showPhoto = item && !isIdCard(item) && item.imageDataUrl;
          return (
            <li
              key={claim.id}
              aria-label={`Claim for item ${claim.itemId}`}
              className="flex gap-4 items-start rounded-[18px] border border-[#EEEAF7] p-3"
            >
              {showPhoto ? (
                <img
                  src={item.imageDataUrl}
                  alt={`Found item ${item.id}`}
                  className="w-16 h-16 rounded-[14px] object-cover bg-[#F3EEFB] shrink-0"
                />
              ) : (
                <div className="w-16 h-16 rounded-[14px] bg-[#F3EEFB] shrink-0" aria-hidden="true" />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[#111111]">
                  Item {claim.itemId}
                  {item ? ` · ${item.category}` : ''}
                </p>
                <p className="text-xs text-[#6B6B80]">Claimed on {formatDate(claim.createdAt)}</p>
                {claim.status === 'pending' && (
                  <p className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-[12px] text-xs font-semibold bg-[#F3EEFB] text-[#6C5CE7]">
                    <Clock className="w-3.5 h-3.5" /> Being reviewed
                  </p>
                )}
                {claim.status === 'approved' && (
                  <p className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-[12px] text-xs font-semibold bg-[#ECFDF5] text-[#166534]">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approved {formatDate(claim.decidedAt)}
                  </p>
                )}
                {claim.status === 'rejected' && (
                  <p className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-[12px] text-xs font-semibold bg-[#FEF2F2] text-[#B91C1C]">
                    <XCircle className="w-3.5 h-3.5" /> Not approved
                  </p>
                )}
                {claim.status !== 'pending' && (
                  <p className="mt-2 text-sm text-[#333333]">{claimDecisionMessage(claim)}</p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
