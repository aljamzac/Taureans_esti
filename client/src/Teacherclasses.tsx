import { useState, useEffect } from 'react';
import { api } from './api';
import { COURSES, YEARS, SEMESTERS } from './Subjects';

const ord = (a: any, b: any) => COURSES.indexOf(a.course) - COURSES.indexOf(b.course) || YEARS.indexOf(a.year_level) - YEARS.indexOf(b.year_level)
  || SEMESTERS.indexOf(a.semester) - SEMESTERS.indexOf(b.semester) || String(a.subject_code).localeCompare(String(b.subject_code));

// Admin: tick every subject a teacher handles (shows subject code, course, year level and semester)
export function AssignSubjects({ teacher, subjects, onClose, onSaved }: { teacher: any; subjects: any[]; onClose: () => void; onSaved: () => void }) {
  const mine = (s: any) => s.teacher_id === teacher.teacher_id || (!s.teacher_id && !!s.teacher_name && s.teacher_name === teacher.full_name);
  const original = subjects.filter(mine).map(s => s.id);
  const [sel, setSel] = useState<number[]>(original);
  const [fc, setFc] = useState('All'); const [fy, setFy] = useState('All'); const [fs, setFs] = useState('All'); const [q, setQ] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);

  const shown = subjects.filter(s => (fc === 'All' || s.course === fc) && (fy === 'All' || s.year_level === fy) && (fs === 'All' || s.semester === fs)
    && (!q.trim() || (s.subject_code + ' ' + s.subject_title).toLowerCase().includes(q.trim().toLowerCase()))).sort(ord);
  const groups: { key: string; list: any[] }[] = [];
  shown.forEach(s => { const k = s.course + ' · ' + s.year_level; const g = groups.find(x => x.key === k); g ? g.list.push(s) : groups.push({ key: k, list: [s] }); });

  const toggle = (id: number) => setSel(sel.includes(id) ? sel.filter(x => x !== id) : [...sel, id]);
  const addShown = () => setSel(Array.from(new Set([...sel, ...shown.map(s => s.id)])));
  const clearShown = () => { const ids = new Set(shown.map(s => s.id)); setSel(sel.filter(x => !ids.has(x))); };
  const units = subjects.filter(s => sel.includes(s.id)).reduce((a, s) => a + Number(s.units), 0);
  const toAdd = sel.filter(id => !original.includes(id)); const toDrop = original.filter(id => !sel.includes(id));

  const save = async () => {
    setErr(''); setBusy(true); let failed = 0;
    for (const id of toAdd) { try { await api('/admin/subjects/' + id, 'PATCH', { teacher_id: teacher.teacher_id }); } catch (x: any) { failed++; setErr(x.message); } }
    for (const id of toDrop) { try { await api('/admin/subjects/' + id, 'PATCH', { teacher_id: '' }); } catch (x: any) { failed++; setErr(x.message); } }
    setBusy(false); onSaved(); if (!failed) onClose();
  };

  return <div className="modalshade" onClick={onClose}><div className="modal assign" onClick={e => e.stopPropagation()}>
    <div className="row" style={{ justifyContent: 'space-between' }}>
      <div><h3 style={{ margin: 0 }}>Subjects handled by {teacher.full_name}</h3><small>{teacher.teacher_id} · {teacher.department}</small></div>
      <button className="sec sm" onClick={onClose}>Close</button></div>
    <p><small>Tick every subject this teacher handles. The teacher will see these classes, with the names of enrolled students, in his or her portal.</small></p>
    <div className="form" style={{ marginBottom: 10 }}>
      <div><label>Course</label><select value={fc} onChange={e => setFc(e.target.value)}><option>All</option>{COURSES.map(c => <option key={c}>{c}</option>)}</select></div>
      <div><label>Year level</label><select value={fy} onChange={e => setFy(e.target.value)}><option>All</option>{YEARS.map(y => <option key={y}>{y}</option>)}</select></div>
      <div><label>Semester</label><select value={fs} onChange={e => setFs(e.target.value)}><option>All</option>{SEMESTERS.map(s => <option key={s}>{s}</option>)}</select></div>
      <div><label>Search code or title</label><input value={q} onChange={e => setQ(e.target.value)} placeholder="e.g. CRIM" /></div>
    </div>
    <div className="row" style={{ flexWrap: 'wrap', marginBottom: 8 }}>
      <button type="button" className="sec sm" onClick={addShown}>Tick all shown ({shown.length})</button>
      <button type="button" className="sec sm" onClick={clearShown}>Untick all shown</button>
      <span className="chip" style={{ marginLeft: 'auto' }}>{sel.length} selected · {units} units</span></div>
    <div className="assignlist">
      {groups.map(g => <div key={g.key}><div className="assignhead">{g.key}</div>
        {g.list.map(s => <label key={s.id} className={'chk' + (sel.includes(s.id) ? ' picked' : '')}>
          <input type="checkbox" checked={sel.includes(s.id)} onChange={() => toggle(s.id)} />
          <span><b>{s.subject_code}</b> – {s.subject_title} <small>· {s.semester} · {s.units} units</small>
            {s.teacher_name && !mine(s) && <small className="taken"> · now with {s.teacher_name}</small>}</span></label>)}</div>)}
      {!groups.length && <p><small>{subjects.length ? 'No subjects match the filters.' : 'No subjects yet. Add them in “Add/Remove Subject” first.'}</small></p>}
    </div>
    {err && <div className="err">{err}</div>}
    <div className="row" style={{ marginTop: 12 }}>
      <button disabled={busy || (!toAdd.length && !toDrop.length)} onClick={save}>{busy ? 'Saving…' : 'Save subjects'}</button>
      <button className="sec" onClick={onClose}>Cancel</button>
      {(toAdd.length > 0 || toDrop.length > 0) && <small>{toAdd.length} to add · {toDrop.length} to remove</small>}</div>
  </div></div>;
}

// Teacher portal: handled classes (subject code, course, year level) and the students enrolled in each
export function TeacherClasses() {
  const [list, setList] = useState<any[] | null>(null); const [err, setErr] = useState('');
  const [pick, setPick] = useState<number | null>(null); const [q, setQ] = useState(''); const [fc, setFc] = useState('All');
  useEffect(() => { api('/teacher/classes').then((d: any[]) => { const l = [...d].sort(ord); setList(l); if (l.length) setPick(l[0].id); }).catch((x: any) => { setErr(x.message); setList([]); }); }, []);
  if (!list) return <><h2>My Classes</h2><div className="skel panel" /></>;

  const visible = list.filter(c => fc === 'All' || c.course === fc);
  const groups: { key: string; list: any[] }[] = [];
  visible.forEach(c => { const k = c.course + ' · ' + c.year_level; const g = groups.find(x => x.key === k); g ? g.list.push(c) : groups.push({ key: k, list: [c] }); });
  const cur = list.find(c => c.id === pick);
  const roster = (cur?.students || []).filter((s: any) => !q.trim() || (s.full_name + ' ' + s.student_id).toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a: any, b: any) => String(a.full_name).localeCompare(String(b.full_name)));
  const total = new Set(list.flatMap(c => (c.students || []).map((s: any) => s.student_id))).size;
  const courses = Array.from(new Set(list.map(c => c.course)));

  return <>
    <h2>My Classes</h2>
    {err && <div className="err">{err}</div>}
    <div className="stats">
      <div className="stat anim"><b>{list.length}</b>Subjects handled</div>
      <div className="stat anim d1"><b>{total}</b>Students in all classes</div>
      <div className="stat anim d2"><b>{courses.length}</b>Course(s)</div>
    </div>
    {!list.length && !err && <div className="panel emptysem"><div className="emptyico">🧑‍🏫</div><h3>No classes yet</h3>
      <p>The Registrar has not assigned any subject to you. Once subjects are assigned, they appear here with the enrolled students.</p></div>}
    {!!list.length && <div className="classgrid">
      <div className="classlist">
        {courses.length > 1 && <select value={fc} onChange={e => setFc(e.target.value)} aria-label="Filter by course"><option>All</option>{courses.map(c => <option key={c}>{c}</option>)}</select>}
        {groups.map(g => <div key={g.key}><div className="assignhead">{g.key}</div>
          {g.list.map((c, i) => <button type="button" key={c.id} style={{ animationDelay: i * 0.05 + 's' }} className={'classcard' + (c.id === pick ? ' on' : '')} onClick={() => { setPick(c.id); setQ(''); }}>
            <b>{c.subject_code}</b><span>{c.subject_title}</span>
            <small>{c.semester} · {(c.students || []).length} student(s)</small></button>)}</div>)}
      </div>
      <div className="panel roster" key={pick}>
        {cur && <>
          <div className="semhero" style={{ marginBottom: 14 }}>
            <div><small>{cur.course} · {cur.year_level} · {cur.semester}</small><h3>{cur.subject_code} – {cur.subject_title}</h3></div>
            <div className="semstats"><div><b>{(cur.students || []).length}</b><small>Students</small></div><div><b>{cur.units}</b><small>Units</small></div></div>
          </div>
          <div className="row noprint" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
            <input style={{ maxWidth: 280 }} value={q} onChange={e => setQ(e.target.value)} placeholder="Search student name or ID" aria-label="Search students" />
            <button className="sec" onClick={() => window.print()}>Print class list</button></div>
          <table><thead><tr><th style={{ width: 50 }}>#</th><th>Student ID</th><th>Student name</th></tr></thead><tbody>
            {roster.map((s: any, i: number) => <tr key={s.student_id} className="subrow" style={{ animationDelay: Math.min(i, 20) * 0.03 + 's' }}><td>{i + 1}</td><td>{s.student_id}</td><td><b>{s.full_name}</b></td></tr>)}
            {!roster.length && <tr><td colSpan={3}><small>{(cur.students || []).length ? 'No student matches your search.' : 'No students are enrolled in this subject yet.'}</small></td></tr>}
          </tbody></table>
        </>}
      </div>
    </div>}
  </>;
}
