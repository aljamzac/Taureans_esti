// Group rows by the day they were requested (newest day first), for the admin request lists
const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (s: string | Date) => { const d = new Date(s); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const dayLabel = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  const text = new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  return key === dayKey(new Date()) ? 'Today · ' + text : key === dayKey(new Date(Date.now() - 864e5)) ? 'Yesterday · ' + text : text;
};
export function groupByDay<T>(rows: T[], get: (r: T) => string, newestFirst = true): { key: string; items: T[] }[] {
  const sorted = [...rows].sort((a, b) => new Date(get(newestFirst ? b : a)).getTime() - new Date(get(newestFirst ? a : b)).getTime());
  const out: { key: string; items: T[] }[] = [];
  for (const r of sorted) { const k = dayKey(get(r)); const g = out[out.length - 1]; g && g.key === k ? g.items.push(r) : out.push({ key: k, items: [r] }); }
  return out;
}
