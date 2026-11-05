import { useState, useEffect } from 'react';
import { api } from './api';

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStr = () => ymd(new Date());
const fdate = (s?: string | null) => { if (!s) return '—'; const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }); };
const label = (r: any, i: string) => i === 'Others' && r.other_text ? `Others: ${r.other_text}` : i;
const isWeekend = (d: string) => { const w = new Date(d + 'T00:00:00').getDay(); return w === 0 || w === 6; };

// Registrar: schedule the release date of approved credential requests, see the load per day, and mark requests as released
export function ReleaseSchedule() {
  const [rows, setRows] = useState<any[]>([]); const [perDay, setPerDay] = useState(20); const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const [filter, setFilter] = useState<'todo' | 'sched' | 'done' | 'all'>('todo'); const [sel, setSel] = useState<number[]>([]); const [dlg, setDlg] = useState<number[] | null>(null);
  const [day, setDay] = useState(''); const [busy, setBusy] = useState(false);
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const load = () => api('/admin/credentials').then(d => { setRows(d.rows.filter((r: any) => r.status === 'approved')); setPerDay(d.per_day); }).catch((x: any) => setErr(x.message));
  useEffect(() => { load(); }, []);

  const todo = rows.filter(r => !r.released_at && !r.release_date);
  const sched = rows.filter(r => !r.released_at && r.release_date);
  const done = rows.filter(r => r.released_at);
  const ready = sched.filter(r => r.release_date <= todayStr());
  const perDate: Record<string, number> = {}; sched.forEach(r => { perDate[r.release_date] = (perDate[r.release_date] || 0) + 1; });
  const wished: Record<string, number> = {}; todo.forEach(r => { if (r.reservation_date) wished[r.reservation_date] = (wished[r.reservation_date] || 0) + 1; });

  const base = filter === 'todo' ? todo : filter === 'sched' ? sched : filter === 'done' ? done : rows;
  const shown = (day ? rows.filter(r => r.release_date === day && !r.released_at) : base).slice().sort((a, b) => (a.release_date || a.reservation_date || '').localeCompare(b.release_date || b.reservation_date || ''));
  const toggle = (id: number) => setSel(sel.includes(id) ? sel.filter(x => x !== id) : [...sel, id]);

  const act = async (path: string, ok: string) => { setErr(''); setMsg(''); setBusy(true); try { await api(path, 'POST', {}); setMsg(ok); await load(); } catch (x: any) { setErr(x.message); } setBusy(false); };

  const first = month.getDay(); const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (string | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => `${month.getFullYear()}-${pad(month.getMonth() + 1)}-${pad(i + 1)}`)];
  const tiles: [string, number, string, string][] = [['To schedule', todo.length, 'fa-hourglass-half', '#e0a800'], ['Scheduled', sched.length, 'fa-calendar-check', '#2b6cb0'], ['Ready for release', ready.length, 'fa-box-open', '#1e7a43'], ['Released', done.length, 'fa-circle-check', '#8e44ad']];

  return <>
    {err && <div className="err">{err}</div>}{msg && <div className="okmsg">{msg}</div>}
    <div className="adkpis">{tiles.map(([k, n, ic, c], i) => <div key={k} className="adkpi anim" style={{ ['--c' as any]: c, animationDelay: i * 0.07 + 's' }}>
      <span className="adico"><i className={'fa-solid ' + ic} aria-hidden="true" /></span><span className="adtxt"><b>{n}</b><span>{k}</span></span></div>)}</div>

    <div className="rsgrid">
      <div className="panel anim d1 noprint">
        <div className="calhead"><button type="button" className="sec sm" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} aria-label="Previous month"><i className="fa-solid fa-chevron-left" /></button>
          <b>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</b>
          <button type="button" className="sec sm" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} aria-label="Next month"><i className="fa-solid fa-chevron-right" /></button></div>
        <div className="calgrid">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => <div key={d} className="caldow">{d}</div>)}
          {cells.map((d, i) => d === null ? <div key={'x' + i} /> : <button type="button" key={d} className={'calday rsday' + (d === todayStr() ? ' today' : '') + (d === day ? ' picked' : '') + (isWeekend(d) ? ' wkend' : '')}
            onClick={() => setDay(d === day ? '' : d)} title={`${perDate[d] || 0} scheduled · ${wished[d] || 0} preferred`}>
            <span>{Number(d.slice(8))}</span>
            {perDate[d] ? <em className={'rsn' + (perDate[d] >= perDay ? ' full' : '')}>{perDate[d]}</em> : null}
            {wished[d] ? <u className="rspref">{wished[d]}</u> : null}</button>)}</div>
        <div className="callegend"><span><em className="rsn">n</em>Scheduled releases (max {perDay} a day)</span><span><u className="rspref">n</u>Students' preferred dates</span></div>
        {day && <p className="calpick"><b>{fdate(day)}</b> · {perDate[day] || 0} of {perDay} release slots used <button type="button" className="sec sm" onClick={() => setDay('')}>Show all</button></p>}
      </div>

      <div className="panel anim d2">
        <div className="pills noprint" style={{ marginTop: 0 }}>
          {([['todo', 'To schedule', todo.length], ['sched', 'Scheduled', sched.length], ['done', 'Released', done.length], ['all', 'All', rows.length]] as const).map(([k, t, n]) =>
            <button type="button" key={k} className={!day && filter === k ? 'on' : ''} onClick={() => { setFilter(k); setDay(''); setSel([]); }}>{t} <small>{n}</small></button>)}</div>
        <div className="row noprint" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
          {filter === 'todo' && !day && <button type="button" disabled={!sel.length} onClick={() => setDlg(sel)}><i className="fa-solid fa-calendar-plus" /> Set release date for selected ({sel.length})</button>}
          {filter === 'todo' && !day && todo.length > 0 && <button type="button" className="sec sm" onClick={() => setSel(sel.length === todo.length ? [] : todo.map(r => r.id))}>{sel.length === todo.length ? 'Clear selection' : 'Select all'}</button>}
          <button type="button" className="sec sm" onClick={() => window.print()}><i className="fa-solid fa-print" /> Print list</button></div>
        <table><thead><tr>{filter === 'todo' && !day && <th className="noprint" />}<th>Student</th><th>Credentials</th><th>Preferred date</th><th>Release</th><th className="noprint" /></tr></thead><tbody>
          {shown.map(r => <tr key={r.id}>
            {filter === 'todo' && !day && <td className="noprint"><input type="checkbox" checked={sel.includes(r.id)} onChange={() => toggle(r.id)} aria-label={'Select ' + r.full_name} /></td>}
            <td><b>{r.full_name}</b><br /><small>{r.student_id} · {r.course}</small></td>
            <td><small>{r.items.map((i: string) => label(r, i)).join(', ')}</small>{r.release_note && <><br /><small className="rsnote"><i className="fa-solid fa-note-sticky" /> {r.release_note}</small></>}</td>
            <td>{fdate(r.reservation_date)}</td>
            <td>{r.released_at ? <b style={{ color: '#13632f' }}><i className="fa-solid fa-circle-check" /> Released {fdate(r.released_at)}</b>
              : r.release_date ? <>{fdate(r.release_date)}{r.release_date <= todayStr() && <><br /><span className="rem pass">Ready for release</span></>}</> : <span className="tba">Not scheduled</span>}</td>
            <td className="row noprint">
              {!r.released_at && !r.release_date && <button type="button" className="sm" onClick={() => setDlg([r.id])}>Set date</button>}
              {!r.released_at && r.release_date && <><button type="button" className="sec sm" onClick={() => setDlg([r.id])}>Reschedule</button>
                <button type="button" className="sm" disabled={busy} onClick={() => { if (window.confirm(`Mark the credentials of ${r.full_name} as released?`)) act(`/admin/credentials/${r.id}/release`, 'Marked as released. The student was notified.'); }}><i className="fa-solid fa-box-open" /> Released</button></>}
              {r.released_at && <button type="button" className="sec sm" disabled={busy} onClick={() => act(`/admin/credentials/${r.id}/unrelease`, 'Release undone.')}>Undo</button>}</td></tr>)}
          {!shown.length && <tr><td colSpan={6}>{day ? 'Nothing is scheduled for this day.' : filter === 'todo' ? 'No approved request is waiting for a release date.' : 'Nothing to show here.'}</td></tr>}</tbody></table>
      </div>
    </div>

    {dlg && <ScheduleDialog reqs={rows.filter(r => dlg.includes(r.id))} perDay={perDay} perDate={perDate} onClose={() => setDlg(null)}
      onDone={n => { setDlg(null); setSel([]); setMsg(`Release date saved for ${n} request(s). The students were notified.`); load(); }} />}
  </>;
}

function ScheduleDialog({ reqs, perDay, perDate, onClose, onDone }: { reqs: any[]; perDay: number; perDate: Record<string, number>; onClose: () => void; onDone: (n: number) => void }) {
  const wish = reqs.length === 1 && reqs[0].reservation_date >= todayStr() && !isWeekend(reqs[0].reservation_date) ? reqs[0].reservation_date : '';
  const [date, setDate] = useState(reqs.length === 1 && reqs[0].release_date ? reqs[0].release_date : wish); const [note, setNote] = useState(reqs.length === 1 ? reqs[0].release_note || '' : '');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const already = reqs.filter(r => r.release_date === date).length;
  const used = (perDate[date] || 0) - already + reqs.length;
  const save = async () => {
    setErr(''); if (!date) return setErr('Please choose a release date.'); if (isWeekend(date)) return setErr('The Registrar is open Monday to Friday. Please choose a weekday.');
    setBusy(true);
    try { await api('/admin/credentials/schedule', 'POST', { ids: reqs.map(r => r.id), release_date: date, note }); onDone(reqs.length); } catch (x: any) { setErr(x.message); }
    setBusy(false);
  };
  return <div className="modalshade" onClick={onClose}><div className="modal" style={{ width: 'min(560px,100%)' }} onClick={e => e.stopPropagation()}>
    <div className="row" style={{ justifyContent: 'space-between' }}><h3><i className="fa-solid fa-calendar-plus" /> Set release date</h3><button className="sec sm" onClick={onClose}>Close</button></div>
    <div className="rsnames">{reqs.map(r => <div key={r.id}><b>{r.full_name}</b> <small>· {r.items.map((i: string) => label(r, i)).join(', ')} · preferred {fdate(r.reservation_date)}</small></div>)}</div>
    <label>Release date</label>
    <input type="date" min={todayStr()} value={date} onChange={e => setDate(e.target.value)} />
    {date && <p className={'rsslots' + (used > perDay ? ' over' : '')}><i className="fa-solid fa-users" /> {used} of {perDay} release slots on {fdate(date)}</p>}
    <label>Message to the student (optional)</label>
    <input value={note} maxLength={255} onChange={e => setNote(e.target.value)} placeholder="e.g. Please bring your valid ID and the O.R." />
    <p><small>The student is notified of the date right away.</small></p>
    {err && <div className="err">{err}</div>}
    <div className="row" style={{ marginTop: 12 }}><button disabled={busy} onClick={save}><i className="fa-solid fa-floppy-disk" /> {busy ? 'Saving…' : 'Save and notify'}</button><button className="sec" onClick={onClose}>Cancel</button></div>
  </div></div>;
}
