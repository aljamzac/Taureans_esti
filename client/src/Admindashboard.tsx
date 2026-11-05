import { useState, useEffect, CSSProperties } from 'react';
import { api } from './api';
import { COURSES, YEARS } from './Subjects';
import { useTerm } from './Term';

const st = (i: number) => ({ '--i': i } as CSSProperties);
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dshort = (s: string) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };
const CAT: Record<string, string> = { class: '#1e7a43', exam: '#c0392b', holiday: '#e0a800', event: '#2b6cb0', deadline: '#8e44ad' };

function Count({ to }: { to: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const t0 = performance.now(); let raf = 0;
    const tick = (t: number) => { const k = Math.min(1, (t - t0) / 900); setN(Math.round(to * (1 - Math.pow(1 - k, 3)))); if (k < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [to]);
  return <>{n}</>;
}

export function AdminDashboard({ stats, students, teachers, subjects, reqs, go }:
  { stats: any; students: any[]; teachers: any[]; subjects: any[]; reqs: any[]; go: (t: string) => void }) {
  const [news, setNews] = useState<any[]>([]); const [events, setEvents] = useState<any[]>([]);
  const [ev, setEv] = useState<any>(null); const [cred, setCred] = useState<any[]>([]); const term = useTerm();
  useEffect(() => {
    Promise.allSettled([api('/announcements'), api('/calendar'), api('/admin/evaluations'), api('/admin/credentials')]).then(([a, c, e, k]) => {
      if (a.status === 'fulfilled') setNews(a.value); if (c.status === 'fulfilled') setEvents(c.value);
      if (e.status === 'fulfilled') setEv(e.value); if (k.status === 'fulfilled') setCred(k.value.rows || []);
    });
  }, []);

  const pendingReq = reqs.filter(r => r.status === 'pending'); const pendingCred = cred.filter(r => r.status === 'pending').length;
  const pendingAll = pendingReq.length + pendingCred;
  const unassigned = subjects.filter(s => !s.teacher_id && !s.teacher_name).length;
  const toSchedule = cred.filter(r => r.status === 'approved' && !r.release_date && !r.released_at).length;
  const today = ymd(new Date());
  const upcoming = events.filter(e => (e.end_date || e.event_date) >= today).slice(0, 4);
  const open = ev?.periods?.find((p: any) => p.status === 'open'); const lastPeriod = ev?.periods?.[0];

  const courses = Array.from(new Set([...COURSES, ...students.map(s => s.course)])).map(c => ({ name: c, n: students.filter(s => s.course === c).length }));
  const maxC = Math.max(1, ...courses.map(c => c.n));
  const years = YEARS.map(y => ({ name: y, n: students.filter(s => s.year_level === y).length })); const maxY = Math.max(1, ...years.map(y => y.n));

  const cnt = { pending: reqs.filter(r => r.status === 'pending').length, approved: reqs.filter(r => r.status === 'approved').length, rejected: reqs.filter(r => r.status === 'rejected').length };
  const total = cnt.pending + cnt.approved + cnt.rejected;
  const pa = total ? cnt.pending / total * 100 : 0; const pb = total ? pa + cnt.approved / total * 100 : 0;
  const donut = total ? `conic-gradient(#e0a800 0 ${pa}%, #1e7a43 ${pa}% ${pb}%, #c0392b ${pb}% 100%)` : 'conic-gradient(#dfe8e2 0 100%)';

  const kpis = [
    { k: 'Students', n: Number(stats.students ?? students.length), icon: 'fa-user-graduate', c: '#1e7a43', go: 'Students', sub: `${courses.filter(c => c.n).length} course(s)` },
    { k: 'Teachers', n: Number(stats.teachers ?? teachers.length), icon: 'fa-chalkboard-user', c: '#2b6cb0', go: 'Teachers', sub: `${teachers.length - new Set(subjects.map(s => s.teacher_id).filter(Boolean)).size} without subjects` },
    { k: 'Subjects', n: subjects.length, icon: 'fa-book-open', c: '#8e44ad', go: 'Add/Remove Subject', sub: unassigned ? `${unassigned} without a teacher` : 'All have a teacher' },
    { k: 'Pending requests', n: pendingAll, icon: 'fa-inbox', c: '#e0a800', go: 'Requests', sub: pendingCred ? `${pendingReq.length} COR/COG · ${pendingCred} credentials` : 'COR / COG' },
  ];
  const actions = [['fa-user-plus', 'Add student', 'Students'], ['fa-person-chalkboard', 'Add teacher', 'Teachers'], ['fa-book-medical', 'Add subjects', 'Add/Remove Subject'],
    ['fa-file-circle-check', 'Review requests', 'Requests'], ['fa-star-half-stroke', 'Evaluations', 'Evaluations'], ['fa-gears', 'System Setup', 'System Setup']];

  return <>
    <div className="hero panel anim adhero">
      <span className="orb o1" /><span className="orb o2" />
      <div className="herotext"><small>{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</small>
        <h3>{greeting()}, Administrator</h3>
        <small>{pendingAll ? `${pendingAll} request(s) are waiting for your review.` : 'Everything is up to date. No pending requests.'}</small>
        {term?.active && <small className="adterm"><i className="fa-solid fa-calendar-check" aria-hidden="true" /> Active term: <b>{term.active.label}</b></small>}</div>
      <div className="qacts">{actions.map(([ic, label, tab]) => <button key={tab} type="button" className="qbtn" onClick={() => go(tab)}><i className={'fa-solid ' + ic} aria-hidden="true" />{label}</button>)}</div>
    </div>

    <div className="adkpis">
      {kpis.map((x, i) => <button type="button" key={x.k} className="adkpi anim" style={{ ...st(i), animationDelay: i * 0.08 + 's', '--c': x.c } as CSSProperties} onClick={() => go(x.go)}>
        <span className="adico"><i className={'fa-solid ' + x.icon} aria-hidden="true" /></span>
        <span className="adtxt"><b><Count to={x.n} /></b><span>{x.k}</span><small>{x.sub}</small></span>
        <i className="fa-solid fa-arrow-right adgo" aria-hidden="true" />
      </button>)}
    </div>

    <div className="adgrid">
      <div className="panel anim d1">
        <h3><i className="fa-solid fa-users-viewfinder" /> Students by course</h3>
        {courses.map((c, i) => <div className="adbar" key={c.name}><span>{c.name}</span>
          <div className="bar"><i style={{ width: (c.n / maxC * 100) + '%', background: 'var(--g5)', animationDelay: i * 0.1 + 's' }} /></div><b>{c.n}</b></div>)}
        <div className="adyears">{years.map((y, i) => <div key={y.name}><div className="adcol"><i style={{ height: Math.max(4, y.n / maxY * 100) + '%', animationDelay: i * 0.1 + 's' }} /></div><b>{y.n}</b><small>{y.name}</small></div>)}</div>
      </div>

      <div className="panel anim d2">
        <h3><i className="fa-solid fa-chart-pie" /> Requests overview</h3>
        <div className="addonutwrap">
          <div className="addonut" style={{ background: donut }}><div><b>{total}</b><small>total</small></div></div>
          <div className="adlegend">
            <div><u style={{ background: '#e0a800' }} /> Pending <b>{cnt.pending}</b></div>
            <div><u style={{ background: '#1e7a43' }} /> Approved <b>{cnt.approved}</b></div>
            <div><u style={{ background: '#c0392b' }} /> Rejected <b>{cnt.rejected}</b></div>
            {pendingCred > 0 && <div className="adlegendnote"><i className="fa-solid fa-graduation-cap" /> {pendingCred} credential request(s) pending</div>}
          </div>
        </div>
      </div>

      <div className={'panel anim d2 adeval' + (open ? ' live' : '')}>
        <h3><i className="fa-solid fa-clipboard-check" /> Teacher evaluation</h3>
        <span className={'livepill ' + (open ? 'on' : 'off')}><i />{open ? 'OPEN' : 'CLOSED'}</span>
        <p style={{ margin: '8px 0 4px' }}><b>{open ? open.label : lastPeriod ? 'Last: ' + lastPeriod.label : 'No evaluation yet'}</b></p>
        {open ? <>
          <small>{open.responses} response(s) · {open.participants} of {ev?.eligible || 0} students</small>
          <div className="bar big"><i style={{ width: (ev?.eligible ? Math.min(100, open.participants / ev.eligible * 100) : 0) + '%', background: 'var(--g5)' }} /></div>
        </> : <small>Students cannot submit evaluations right now.</small>}
        <div style={{ marginTop: 12 }}><button type="button" className={open ? 'sec sm' : 'sm'} onClick={() => go('Evaluations')}>{open ? 'View live results' : 'Start an evaluation'}</button></div>
      </div>

      <div className="panel anim d3">
        <h3><i className="fa-solid fa-bell" /> Needs your attention</h3>
        {pendingReq.slice(0, 5).map((r, i) => <div className="adtask" key={r.id} style={st(i)}>
          <span className={'adtype ' + r.type}>{r.type}</span>
          <span><b>{r.full_name}</b><br /><small>{r.course} · {new Date(r.created_at).toLocaleDateString()}</small></span>
          <button type="button" className="sm" onClick={() => go('Requests')}>Review</button></div>)}
        {pendingCred > 0 && <div className="adtask"><span className="adtype CRED">CRED</span><span><b>{pendingCred} credential request(s)</b><br /><small>Academic credentials waiting for approval</small></span>
          <button type="button" className="sm" onClick={() => go('Requests')}>Review</button></div>}
        {toSchedule > 0 && <div className="adtask"><span className="adtype CRED"><i className="fa-solid fa-calendar-days" /></span><span><b>{toSchedule} approved credential request(s) need a release date</b><br /><small>Schedule them in Release Schedule</small></span>
          <button type="button" className="sm" onClick={() => go('Release Schedule')}>Schedule</button></div>}
        {unassigned > 0 && <div className="adtask"><span className="adtype WARN"><i className="fa-solid fa-triangle-exclamation" /></span><span><b>{unassigned} subject(s) without a teacher</b><br /><small>Assign them so teachers see their classes</small></span>
          <button type="button" className="sm" onClick={() => go('Teachers')}>Assign</button></div>}
        {!pendingReq.length && !pendingCred && !unassigned && !toSchedule && <p className="adok"><i className="fa-solid fa-circle-check" /> All caught up. Nothing needs attention.</p>}
      </div>

      <div className="panel anim d3">
        <h3><i className="fa-solid fa-bullhorn" /> Latest announcements</h3>
        {news.slice(0, 3).map((a, i) => <div className="news" key={a.id} style={st(i)}><b>{a.title}</b><br /><small>{new Date(a.created_at).toLocaleDateString()}</small></div>)}
        {!news.length && <p><small>No announcements yet.</small></p>}
        <h3 style={{ marginTop: 16 }}><i className="fa-solid fa-calendar-days" /> Upcoming events</h3>
        {upcoming.map((e, i) => <div className="upitem" key={e.id} style={{ ...st(i), borderLeftColor: CAT[e.category] || CAT.event }}><div>{e.title}</div>
          <small>{dshort(e.event_date)}{e.end_date && e.end_date !== e.event_date ? ' – ' + dshort(e.end_date) : ''}</small></div>)}
        {!upcoming.length && <p><small>No upcoming events.</small></p>}
      </div>
    </div>
  </>;
}
