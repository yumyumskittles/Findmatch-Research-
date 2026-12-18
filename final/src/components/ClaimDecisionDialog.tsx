import React from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import type { Claim, FoundItem } from '../types';
import { claimDecisionMessage } from '../lib/claimNotices';
import { isIdCard } from '../lib/idCards';

interface ClaimDecisionDialogProps {
  claim: Claim;
  item?: FoundItem;
  onClose: () => void;
}

// Pop-up telling the student their claim was approved or not approved.
export const ClaimDecisionDialog: React.FC<ClaimDecisionDialogProps> = ({ claim, item, onClose }) => {
  const approved = claim.status === 'approved';
  const showPhoto = item && !isIdCard(item) && item.imageDataUrl;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111111]/55 px-4">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="claim-decision-title"
        aria-describedby="claim-decision-message"
        className="w-full max-w-md bg-white rounded-[28px] p-6 md:p-7 shadow-2xl text-center"
      >
        <div
          className={`w-14 h-14 mx-auto rounded-2xl flex items-center justify-center ${
            approved ? 'bg-[#ECFDF5] text-[#166534]' : 'bg-[#FEF2F2] text-[#B91C1C]'
          }`}
        >
          {approved ? <CheckCircle2 className="w-7 h-7" /> : <XCircle className="w-7 h-7" />}
        </div>
        <h2 id="claim-decision-title" className="mt-4 font-display text-2xl font-semibold text-[#111111]">
          {approved ? 'Your request was approved' : 'Your request was not approved'}
        </h2>
        {showPhoto && (
          <img
            src={item.imageDataUrl}
            alt={`Found item ${item.id}`}
            className="mt-4 mx-auto w-40 h-40 rounded-[18px] object-cover bg-[#F3EEFB]"
          />
        )}
        <p className="mt-2 text-xs text-[#6B6B80] font-mono-tabular">
          Item {claim.itemId}
          {item ? ` · ${item.category}` : ''}
        </p>
        <p id="claim-decision-message" className="mt-4 text-[16px] font-medium text-[#111111] leading-relaxed">
          {claimDecisionMessage(claim)}
        </p>
        <p className="mt-2 text-xs text-[#6B6B80]">You can see all your requests on the My Reports page.</p>
        <button
          type="button"
          onClick={onClose}
          className="mt-6 w-full px-6 py-3 rounded-[16px] bg-[#6C5CE7] text-white font-semibold text-sm hover:bg-[#5B4BD6] cursor-pointer"
        >
          OK
        </button>
      </div>
    </div>
  );
};
