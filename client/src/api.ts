export interface User { code: string; role: 'admin' | 'teacher' | 'student'; name: string }
export async function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch('/api' + path, {
      method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (sessionStorage.getItem('token') || '') },
      body: body ? JSON.stringify(body) : undefined });
  } catch { throw new Error('Cannot reach the server. Is "npm run dev" still running?'); }
  const text = await r.text(); let d: any = {};
  try { d = JSON.parse(text); } catch { /* not JSON */ }
  if (!r.ok) throw new Error((d.error && d.error + (d.detail ? ' (' + d.detail + ')' : '')) || (r.status === 404
    ? 'Server route not found (404). Press Ctrl+C and run "npm run dev" again so the server loads the latest code.'
    : `The server did not respond properly (HTTP ${r.status}). Check the terminal for [API] errors.`));
  return d;
}