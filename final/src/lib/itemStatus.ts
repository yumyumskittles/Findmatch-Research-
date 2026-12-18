import type { FoundItem, ItemEvent, ItemEventType } from '../types';

// Status names shown to everyone. "Under review" = someone said it is theirs;
// "Approved" = staff verified the owner, who still has to collect it;
// "Returned" = staff handed it to the owner.
export const STATUS_LABEL: Record<FoundItem['verificationStatus'], string> = {
  available: 'Available',
  pending_verification: 'Under review',
  approved: 'Approved',
  returned: 'Returned',
};

export const STATUS_HINT: Record<FoundItem['verificationStatus'], string> = {
  available: 'Waiting for its owner',
  pending_verification: 'Someone said this is theirs; staff are checking',
  approved: 'Owner verified; waiting to be collected at the SSC Office',
  returned: 'Handed over to its owner',
};

export const EVENT_LABEL: Record<ItemEventType, string> = {
  registered: 'Turned in and registered',
  requested: 'Ownership request sent',
  approved: 'Owner verified (approved)',
  rejected: 'Request not approved',
  returned: 'Returned to owner',
  reopened: 'Made available again',
};

// True when the item is reserved for or already with its owner, so it is left
// out of searches and cannot be requested again.
export function isSettled(item: FoundItem): boolean {
  return item.verificationStatus === 'approved' || item.verificationStatus === 'returned';
}

export function logEvent(type: ItemEventType, at = new Date().toISOString()): ItemEvent {
  return { type, at };
}

// The public log of an item: registration first, then every recorded step.
export function itemTimeline(item: FoundItem): ItemEvent[] {
  const events = [...(item.history || [])];
  if (!events.some((e) => e.type === 'registered')) events.unshift({ type: 'registered', at: item.createdAt });
  // Items changed before the log existed: rebuild what the saved dates show.
  if (!item.history?.length) {
    if (item.verificationRequestedAt) events.push({ type: 'requested', at: item.verificationRequestedAt });
    if (item.approvedAt) events.push({ type: 'approved', at: item.approvedAt });
    if (item.returnedAt) events.push({ type: 'returned', at: item.returnedAt });
  }
  return events.sort((a, b) => a.at.localeCompare(b.at));
}

export function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}
