// Limits for what staff and students can type, checked again here in case the form is bypassed.
export const MAX_DESCRIPTION = 1000;
export const MAX_LOCATION = 120;
export const MAX_HIDDEN_DETAIL = 300;
export const MAX_NAME_ON_ID = 100;

// Today's date as YYYY-MM-DD in the user's own time zone.
export function todayLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Throws a clear message for a date that is badly written or still in the future.
export function checkDateFound(date: string): string {
  if (!date) return todayLocal();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(`${date}T00:00:00`).getTime())) {
    throw new Error('Enter the date found as a real date.');
  }
  if (date > todayLocal()) throw new Error('The date found cannot be in the future.');
  if (date < '2000-01-01') throw new Error('The date found is too far in the past.');
  return date;
}

// Trims the text fields of a found item and cuts anything over the limit.
export function cleanItemText(description: string, locationFound: string) {
  return {
    description: description.trim().slice(0, MAX_DESCRIPTION),
    locationFound: locationFound.trim().slice(0, MAX_LOCATION),
  };
}
