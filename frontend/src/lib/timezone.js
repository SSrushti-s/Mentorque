// All slot data from the backend is UTC ISO strings. This is the ONLY place
// in the frontend that converts UTC -> a display timezone, so the GMT/IST
// toggle on the Admin dashboard is just "which IANA zone do we hand to
// Intl.DateTimeFormat" — no other component needs to know about timezones.
export const TIMEZONES = {
  GMT: 'Etc/GMT',
  IST: 'Asia/Kolkata',
};

export function formatInZone(isoString, tzKey) {
  const zone = TIMEZONES[tzKey] || TIMEZONES.IST;
  const date = new Date(isoString);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatRangeInZone(startIso, endIso, tzKey) {
  const zone = TIMEZONES[tzKey] || TIMEZONES.IST;
  const start = new Date(startIso);
  const end = new Date(endIso);
  const dayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'short', day: '2-digit', month: 'short' });
  const timeFmt = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hour12: true });
  return `${dayFmt.format(start)}, ${timeFmt.format(start)} – ${timeFmt.format(end)} ${tzKey}`;
}
