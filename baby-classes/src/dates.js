// Class times are "YYYY-MM-DDTHH:MM" wall-clock strings; they sort and compare as text.

export const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function localNow(timeZone) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).format(new Date()).replace(' ', 'T');
}

// Treat the wall-clock value as UTC purely so Date can do calendar arithmetic on it.
const asDate = (local) => new Date(`${local}:00Z`);

export function isValidLocal(value) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return false;
  const d = asDate(value);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 16) === value;
}

const shift = (local, minutes) =>
  new Date(asDate(local).getTime() + minutes * 60000).toISOString().slice(0, 16);

export const addWeeks = (local, weeks) => shift(local, weeks * 7 * 24 * 60);

export const formatDay = (local) =>
  asDate(local).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

export const formatTime = (local) => local.slice(11);
export const endTime = (cls) => formatTime(shift(cls.starts_at, cls.duration_minutes));
