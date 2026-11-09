import { useState, useEffect, FormEvent, CSSProperties } from 'react';
import { api } from './api';
import { SEMESTERS } from './Subjects';
import { useTerm } from './Term';

const CATS: Record<string, { label: string; color: string }> = {
  class: { label: 'Classes', color: '#1e7a43' }, exam: { label: 'Exams', color: '#c0392b' }, holiday: { label: 'Holiday', color: '#e0a800' },
  event: { label: 'School event', color: '#2b6cb0' }, deadline: { label: 'Deadline', color: '#8e44ad' },
};
const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmt = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); };
const range = (e: any) => e.end_date && e.end_date !== e.event_date ? `${fmt(e.event_date)} – ${fmt(e.end_date)}` : fmt(e.event_date);

// Number that counts up from 0 when it appears
function Count({ to }: { to: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const t0 = performance.now(); let raf = 0;
    const tick = (t: number) => { const k = Math.min(1, (t - t0) / 900); setN(Math.round(to * (1 - Math.pow(1 - k, 3)))); if (k < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [to]);
  return <>{n}</>;
}
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
const st = (i: number) => ({ '--i': i } as CSSProperties);

// Month calendar with colored dots, a day detail and the upcoming list
export function CalendarView({ events, onPickDay }: { events: any[]; onPickDay?: (d: string) => void }) {
  const [m, setM] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [pick, setPick] = useState('');
  const today = ymd(new Date());
  const first = m.getDay(); const days = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
  const cells: (string | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => `${m.getFullYear()}-${pad(m.getMonth() + 1)}-${pad(i + 1)}`)];
  const on = (d: string) => events.filter(e => e.event_date <= d && d <= (e.end_date || e.event_date));
  const upcoming = events.filter(e => (e.end_date || e.event_date) >= today).slice(0, 6);
  const shown = pick ? on(pick) : [];
  return <div className="calwrap">
    <div className="cal">
      <div className="calhead">
        <button type="button" className="sec sm" onClick={() => setM(new Date(m.getFullYear(), m.getMonth() - 1, 1))} aria-label="Previous month">‹</button>
        <b>{m.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</b>
        <button type="button" className="sec sm" onClick={() => setM(new Date(m.getFullYear(), m.getMonth() + 1, 1))} aria-label="Next month">›</button>
      </div>
      <div className="calgrid" key={m.getTime()}>
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => <div key={d} className="caldow">{d}</div>)}
        {cells.map((d, i) => d === null ? <div key={'x' + i} /> : <button type="button" key={d} style={st(i)}
          className={'calday' + (d === today ? ' today' : '') + (d === pick ? ' picked' : '')} onClick={() => { setPick(d === pick ? '' : d); onPickDay?.(d); }}>
          <span>{Number(d.slice(8))}</span>
          <i>{on(d).slice(0, 3).map(e => <u key={e.id} style={{ background: (CATS[e.category] || CATS.event).color }} />)}</i>
        </button>)}
      </div>
      <div className="callegend">{Object.values(CATS).map(c => <span key={c.label}><u style={{ background: c.color }} />{c.label}</span>)}</div>
      {pick && <div className="calpick"><b>{fmt(pick)}</b>
        {shown.map(e => <div key={e.id}><u style={{ background: (CATS[e.category] || CATS.event).color }} /> {e.title}</div>)}
        {!shown.length && <div><small>No events on this day.</small></div>}</div>}
    </div>
    <div className="calup"><b>Upcoming</b>
      {upcoming.map((e, i) => <div className="upitem" key={e.id} style={{ ...st(i), borderLeftColor: (CATS[e.category] || CATS.event).color }}>
        <div>{e.title}</div><small>{range(e)} · {(CATS[e.category] || CATS.event).label}</small></div>)}
      {!upcoming.length && <p><small>No upcoming events.</small></p>}
    </div>
  </div>;
}

// Student dashboard: information, semester subjects, announcements, academic calendar
export function StudentDashboard() {
  const [me, setMe] = useState<any>(null); const [subs, setSubs] = useState<any[]>([]); const [news, setNews] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]); const [sem, setSem] = useState(SEMESTERS[0]); const [err, setErr] = useState(''); const term = useTerm();
  useEffect(() => {
    Promise.all([api('/student/me'), api('/student/enrollments'), api('/announcements'), api('/calendar')])
      .then(([m, s, a, c]) => {
        setMe(m); setSubs(s); setNews(a); setEvents(c);
      }).catch((x: any) => setErr(x.message));
  }, []);
  if (err) return <><h2>Dashboard</h2><div className="err">{err}</div></>;
  if (!me) return <><h2>Dashboard</h2><div className="skel hero" /><div className="dgrid"><div className="skel panel" /><div className="skel panel" /></div></>;
  const sem2 = term?.active?.semester || sem; const list = subs.filter(s => s.semester === sem2);
  const units = list.reduce((a, s) => a + Number(s.units), 0);
  const weekAgo = Date.now() - 7 * 864e5;
  return <>
    <h2>Dashboard</h2>
    <div className="hero panel anim">
      <span className="orb o1" /><span className="orb o2" />
      <div className="heroav"><i className="ring" />{String(me.first_name || me.full_name || '?').charAt(0).toUpperCase()}</div>
      <div className="herotext"><small>{greeting()}, welcome back</small><h3>{me.full_name}</h3></div>
      <div className="infogrid">
        <div style={st(0)}><small>🪪 Student ID</small><b>{me.student_id}</b></div>
        <div style={st(1)}><small>🎓 Course</small><b>{me.course}</b></div>
        <div style={st(2)}><small>📅 Year level</small><b>{me.year_level}</b></div>
        <div style={st(3)}><small>📖 {term?.active?.label || sem2}</small><b><Count to={list.length} /> subject(s) · <Count to={units} /> units</b></div>
      </div>
    </div>

    <div className="dgrid">
      <div className="panel anim d1">
        <h3>📚 My Subjects <span className="chip">{list.length}</span></h3>
        <p className="termchip" style={{ margin: '0 0 12px' }}><i className="fa-solid fa-calendar-check" /> {term?.active?.label || '…'}</p>
        <table key={sem2} className="fadetable"><thead><tr><th>Code</th><th>Subject</th><th>Units</th><th>Teacher</th></tr></thead><tbody>
          {list.map((s, i) => <tr key={s.id} style={st(i)}><td><b>{s.subject_code}</b></td><td>{s.subject_title}</td><td>{s.units}</td><td>{s.teacher_name || <small>To be assigned</small>}</td></tr>)}
          {!list.length && <tr><td colSpan={4}>No subjects for {term?.active?.label || sem2} yet.</td></tr>}</tbody></table>
      </div>
      <div className="panel anim d2">
        <h3>📢 Announcements</h3>
        <div className="newslist">
          {news.map((a, i) => <div className="news" key={a.id} style={st(i)}>
            <div className="newshead"><b>{a.title}</b>{new Date(a.created_at).getTime() > weekAgo && <span className="newtag">NEW</span>}</div>
            <small>{new Date(a.created_at).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}</small>
            <p>{a.body}</p></div>)}
          {!news.length && <p>No announcements yet.</p>}
        </div>
      </div>
    </div>

    <div className="panel anim d3"><h3>🗓️ Academic Calendar</h3><CalendarView events={events} /></div>
  </>;
}

// Admin: post and remove announcements
export function AdminAnnouncements() {
  const [list, setList] = useState<any[]>([]); const [f, setF] = useState({ title: '', body: '' }); const [err, setErr] = useState(''); const [ok, setOk] = useState('');
  const load = () => api('/announcements').then(setList).catch((x: any) => setErr(x.message));
  useEffect(() => { load(); }, []);
  const add = async (e: FormEvent) => {
    e.preventDefault(); setErr(''); setOk('');
    try { await api('/admin/announcements', 'POST', f); setF({ title: '', body: '' }); setOk('Announcement posted. Students see it on their dashboard.'); load(); }
    catch (x: any) { setErr(x.message); }
  };
  const del = async (a: any) => { if (confirm(`Delete “${a.title}”?`)) { await api('/admin/announcements/' + a.id, 'DELETE'); load(); } };
  return <>
    <form className="panel" onSubmit={add}>
      <label>Title</label><input required maxLength={150} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="e.g. Enrollment for Second Semester" />
      <label>Message</label><textarea required rows={4} maxLength={2000} value={f.body} onChange={e => setF({ ...f, body: e.target.value })} />
      <div style={{ marginTop: 12 }}><button>Post announcement</button></div>
    </form>
    {err && <div className="err">{err}</div>}{ok && <div style={{ color: '#13632f', marginBottom: 10 }}>{ok}</div>}
    <div className="panel"><table><thead><tr><th>Date</th><th>Title</th><th>Message</th><th /></tr></thead><tbody>
      {list.map(a => <tr key={a.id}><td>{new Date(a.created_at).toLocaleDateString()}</td><td><b>{a.title}</b></td><td>{a.body}</td>
        <td><button className="bad sm" onClick={() => del(a)}>Delete</button></td></tr>)}
      {!list.length && <tr><td colSpan={4}>No announcements yet.</td></tr>}</tbody></table></div>
  </>;
}

// Admin: add and remove academic calendar events
export function AdminCalendar() {
  const [events, setEvents] = useState<any[]>([]); const [f, setF] = useState<any>({ category: 'event' }); const [err, setErr] = useState(''); const [ok, setOk] = useState('');
  const load = () => api('/calendar').then(setEvents).catch((x: any) => setErr(x.message));
  useEffect(() => { load(); }, []);
  const [editId, setEditId] = useState<number | null>(null);
  const add = async (e: FormEvent) => {
    e.preventDefault(); setErr(''); setOk('');
    try {
      if (editId) await api('/admin/calendar/' + editId, 'PUT', f); else await api('/admin/calendar', 'POST', f);
      setOk(editId ? 'Event updated. Students see the change on their dashboard.' : 'Event added to the academic calendar.');
      setF({ category: f.category }); setEditId(null); load();
    } catch (x: any) { setErr(x.message); }
  };
  const edit = (ev: any) => { setErr(''); setOk(''); setEditId(ev.id); setF({ title: ev.title, event_date: String(ev.event_date).slice(0, 10), end_date: ev.end_date ? String(ev.end_date).slice(0, 10) : '', category: ev.category }); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const cancel = () => { setEditId(null); setF({ category: f.category }); setErr(''); };
  const del = async (ev: any) => { if (confirm(`Delete “${ev.title}”?`)) { await api('/admin/calendar/' + ev.id, 'DELETE'); load(); } };
  return <>
    <form className="panel form" onSubmit={add}>
      {editId && <div className="editbar" style={{ gridColumn: '1 / -1' }}><i className="fa-solid fa-pen-to-square" /> Editing an event. Change the details below, then press <b>Save changes</b>.</div>}
      <div style={{ gridColumn: 'span 2' }}><label>Event title</label><input required maxLength={150} value={f.title || ''} onChange={e => setF({ ...f, title: e.target.value })} placeholder="e.g. Midterm Examinations" /></div>
      <div><label>Start date</label><input type="date" required value={f.event_date || ''} onChange={e => setF({ ...f, event_date: e.target.value })} /></div>
      <div><label>End date (optional)</label><input type="date" min={f.event_date || undefined} value={f.end_date || ''} onChange={e => setF({ ...f, end_date: e.target.value })} /></div>
      <div><label>Category</label><select value={f.category} onChange={e => setF({ ...f, category: e.target.value })}>
        {Object.entries(CATS).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}</select></div>
      <div className="row"><button>{editId ? 'Save changes' : 'Add event'}</button>{editId && <button type="button" className="sec" onClick={cancel}>Cancel</button>}</div>
    </form>
    {err && <div className="err">{err}</div>}{ok && <div style={{ color: '#13632f', marginBottom: 10 }}>{ok}</div>}
    <div className="panel"><h3>Preview <small style={{ fontWeight: 400 }}>· click a day to start a new event on that date</small></h3><CalendarView events={events} onPickDay={d => { if (!editId) setF({ ...f, event_date: d }); }} /></div>
    <div className="panel"><table><thead><tr><th>Date</th><th>Event</th><th>Category</th><th /></tr></thead><tbody>
      {events.map(e => <tr key={e.id}><td>{range(e)}</td><td><b>{e.title}</b></td>
        <td><u className="catdot" style={{ background: (CATS[e.category] || CATS.event).color }} /> {(CATS[e.category] || CATS.event).label}</td>
        <td className="row"><button className="sec sm" onClick={() => edit(e)}><i className="fa-solid fa-pen" /> Edit</button><button className="bad sm" onClick={() => del(e)}>Delete</button></td></tr>)}
      {!events.length && <tr><td colSpan={4}>No events yet. Add the semester dates, exams and holidays above.</td></tr>}</tbody></table></div>
  </>;
}