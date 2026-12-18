import type { LostReport } from '../types';

export const PICKUP_DAYS_DEFAULT = 7;

// The SSC Office pop-up text with the deadline.
export function pickupMessage(deadline: string): string {
  return `Please come to SSC OFFICE on or before ${formatDeadline(deadline)} to verify and claim your things.`;
}

// Shows a date like 'December 24, 2026'.
export function formatDeadline(deadline: string): string {
  const [y, m, d] = deadline.split('-').map(Number);
  if (!y || !m || !d) return deadline;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

// The default deadline: 7 days from today.
export function defaultDeadline(days = PICKUP_DAYS_DEFAULT): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// A notice the owner has not dismissed yet (a new notice replaces a seen one).
export function hasUnseenNotice(report: LostReport): boolean {
  const n = report.pickupNotice;
  if (!n) return false;
  return !report.pickupNoticeSeenAt || report.pickupNoticeSeenAt < n.sentAt;
}
