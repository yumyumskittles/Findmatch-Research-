import React, { useRef, useState } from 'react';
import { CheckCircle2, Clock, XCircle } from 'lucide-react';
import type { Claim, FoundItem } from '../types';

interface ClaimButtonProps {
  item: FoundItem;
  canClaim: boolean;
  myClaims: Claim[];
  onClaim: (item: FoundItem, answer: string) => Promise<void>;
}

// "This is mine" button. Opens a short form: the student must describe something
// about the item that is not in the photo, which staff compare with the hidden detail.
export const ClaimButton: React.FC<ClaimButtonProps> = ({ item, canClaim, myClaims, onClaim }) => {
  const [open, setOpen] = useState(false);
  const [answer, setAnswer] = useState('');
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const mine = myClaims.find((c) => c.itemId === item.id);
  const pill = 'inline-flex items-center gap-1.5 px-4 py-2 rounded-[14px] text-xs font-semibold whitespace-nowrap shrink-0';

  if (item.verificationStatus === 'returned') {
    return (
      <span className={`${pill} bg-[#ECFDF5] text-[#166534]`}>
        <CheckCircle2 className="w-3.5 h-3.5" /> {mine?.status === 'approved' ? 'Returned to you' : 'Returned to owner'}
      </span>
    );
  }
  if (item.verificationStatus === 'approved') {
    return (
      <span className={`${pill} bg-[#EFF6FF] text-[#1D4ED8]`}>
        <CheckCircle2 className="w-3.5 h-3.5" />{' '}
        {mine?.status === 'approved' ? 'Approved: collect it at the SSC Office' : 'Approved for its owner'}
      </span>
    );
  }
  if (mine?.status === 'pending') {
    return (
      <span className={`${pill} bg-[#F3EEFB] text-[#6C5CE7]`}>
        <Clock className="w-3.5 h-3.5" /> Your request is under review
      </span>
    );
  }
  if (!canClaim) {
    return (
      <span className={`${pill} bg-[#F7F5FC] text-[#6B6B80] font-medium`}>
        Log in with an account to request this item
      </span>
    );
  }

  // Sends the claim with the student's answer about a hidden detail.
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (answer.trim().length < 3) {
      setError('Describe something about the item that is not shown in the photo.');
      return;
    }
    if (sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    try {
      await onClaim(item, answer);
      setOpen(false);
      setAnswer('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not send the request.');
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col items-end gap-2 w-full sm:w-auto">
      {mine?.status === 'rejected' && !open && (
        <span className="inline-flex items-center gap-1 text-[11px] text-[#B91C1C]">
          <XCircle className="w-3 h-3" /> Your earlier request was not approved
        </span>
      )}
      {item.verificationStatus === 'pending_verification' && !mine && !open && (
        <span className="text-[11px] text-[#6B6B80]">Under review: someone else also sent a request</span>
      )}
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[14px] border border-[#6C5CE7] text-[#6C5CE7] text-xs font-semibold hover:bg-[#6C5CE7] hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          This is mine, request verification
        </button>
      ) : (
        <form
          onSubmit={submit}
          aria-label={`Claim ${item.id}`}
          className="w-full sm:w-[360px] rounded-[16px] bg-[#FAF8FE] border border-[#E2DAF5] p-3.5 space-y-2.5 text-left"
        >
          <label htmlFor={`claim-answer-${item.id}`} className="block text-xs font-semibold text-[#333333]">
            To prove it is yours, describe something about it that is not shown in the photo
          </label>
          <p className="text-[11px] text-[#6B6B80]">
            For example a sticker, a name written on it, a scratch, or what was inside. Staff compare your answer with
            what they recorded.
          </p>
          <textarea
            id={`claim-answer-${item.id}`}
            rows={3}
            value={answer}
            maxLength={500}
            onChange={(e) => setAnswer(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-[#E2DAF5] bg-white text-sm focus:outline-none focus:border-[#6C5CE7] resize-none"
          />
          {error && (
            <p role="alert" className="text-xs text-[#B91C1C]">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setError(null);
              }}
              className="px-3 py-2 rounded-xl text-xs font-semibold text-[#6B6B80] hover:bg-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sending}
              className="px-4 py-2 rounded-xl bg-[#6C5CE7] text-white text-xs font-semibold hover:bg-[#5D4CE0] cursor-pointer disabled:opacity-60"
            >
              {sending ? 'Sending...' : 'Send request'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
