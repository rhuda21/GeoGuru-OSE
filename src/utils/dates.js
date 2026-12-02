/**
 * Date helpers. TODAY is the local date as YYYY-MM-DD.
 */
export function daysBetween(from, to) {
  const a = new Date(from);
  const b = new Date(to);
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.floor((utcB - utcA) / 86400000);
}
export function getLocalDateString() {
  return new Date().toLocaleDateString("en-CA");
}
export const TODAY = getLocalDateString();
