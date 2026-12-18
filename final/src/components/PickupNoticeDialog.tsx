import React from 'react';
import { MapPin } from 'lucide-react';
import type { FoundItem, LostReport } from '../types';
import { pickupMessage } from '../lib/pickup';
import { isIdCard } from '../lib/idCards';

interface PickupNoticeDialogProps {
  report: LostReport;
  item?: FoundItem;
  onClose: () => void;
}

// Pop-up: 'Please come to SSC OFFICE on or before {date} to verify and claim your things.'
export const PickupNoticeDialog: React.FC<PickupNoticeDialogProps> = ({ report, item, onClose }) => {
  const notice = report.pickupNotice;
  if (!notice) return null;
  const showPhoto = item && !isIdCard(item) && item.imageDataUrl;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111111]/55 px-4">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="pickup-title"
        aria-describedby="pickup-message"
        className="w-full max-w-md bg-white rounded-[28px] p-6 md:p-7 shadow-2xl text-center"
      >
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[#F3EEFB] flex items-center justify-center text-[#6C5CE7]">
          <MapPin className="w-7 h-7" />
        </div>
        <h2 id="pickup-title" className="mt-4 font-display text-2xl font-semibold text-[#111111]">
          We may have found your item
        </h2>
        {showPhoto && (
          <img
            src={item.imageDataUrl}
            alt={`Found item ${item.id}`}
            className="mt-4 mx-auto w-40 h-40 rounded-[18px] object-cover bg-[#F3EEFB]"
          />
        )}
        <p className="mt-2 text-xs text-[#6B6B80] font-mono-tabular">
          Item {notice.itemId}
          {item ? ` · ${item.category}` : ''}
        </p>
        <p id="pickup-message" className="mt-4 text-[16px] font-medium text-[#111111] leading-relaxed">
          {pickupMessage(notice.deadline)}
        </p>
        <p className="mt-2 text-xs text-[#6B6B80]">Bring a valid ID. This message stays on your My Reports page.</p>
        <button
          type="button"
          onClick={onClose}
          className="mt-6 w-full px-6 py-3 rounded-[16px] bg-[#6C5CE7] text-white font-semibold text-sm hover:bg-[#5B4BD6] cursor-pointer"
        >
          OK, I understand
        </button>
      </div>
    </div>
  );
};
