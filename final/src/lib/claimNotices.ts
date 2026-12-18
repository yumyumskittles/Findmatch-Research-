import type { Claim } from '../types';

const KEY_PREFIX = 'findmatch_claim_seen::';

// Browser storage key for the claims this student has already been told about.
function seenKey(email: string): string {
  return `${KEY_PREFIX}${email.toLowerCase()}`;
}

// Reads which claim decisions this student has already seen.
function readSeen(email: string): Set<string> {
  try {
    const raw = localStorage.getItem(seenKey(email));
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

// A claim the admin approved or rejected that the student has not been told about yet.
export function firstUnseenDecision(claims: Claim[], email: string): Claim | undefined {
  const seen = readSeen(email);
  return claims
    .filter((c) => c.status !== 'pending' && !seen.has(c.id))
    .sort((a, b) => (a.decidedAt || '').localeCompare(b.decidedAt || ''))[0];
}

// Remembers that the student closed the pop-up for this claim.
export function markDecisionSeen(claim: Claim, email: string): void {
  const seen = readSeen(email);
  seen.add(claim.id);
  try {
    localStorage.setItem(seenKey(email), JSON.stringify([...seen]));
  } catch {
    // storage full or blocked: the pop-up may show again next time
  }
}

// The text shown to the student for an approved or rejected claim.
export function claimDecisionMessage(claim: Claim): string {
  if (claim.status === 'approved') {
    return 'Your request was approved. Bring a valid ID to the SSC Office to collect your item.';
  }
  return 'Your request was not approved. If you think this is a mistake, please visit the SSC Office with a valid ID.';
}
