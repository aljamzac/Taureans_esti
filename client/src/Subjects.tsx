import { useState, useEffect, useRef } from 'react';
import type React from 'react';
import { api } from './api';
import { useTerm } from './Term';

export const COURSES = ['BS Criminology', 'BS Information Systems', 'BS Computer Science', 'BS Marine Transportation', 'BS Tourism Management'];
export const YEARS = ['1st Year', '2nd Year', '3rd Year', '4th Year'];
export const SEMESTERS = ['First Semester', 'Second Semester', 'Summer'];

// Admin: Add / Remove Subject. Pick course > year level > semester, type many subjects in a grid, save once.
type Row = { code: string; title: string; units: string; teacher_id: string; days: string; time: string; room: string };
const blank = (): Row => ({ code: '', title: '', units: '3', teacher_id: '', days: '', time: '', room: '' });

export function SubjectsModule({ subjects, teachers, onChange }: { subjects: any[]; teachers: any[]; onChange: () => void }) {
  const [course, setCourse] = useState(COURSES[0]); const [year, setYear] = useState(YEARS[0]); const term = useTerm(); const sem = term?.active?.semester || '';   // locked to the active term (System Setup)
  const [rows, setRows] = useState<Row[]>([blank()]); const [rowErr, setRowErr] = useState<Record<number, string>>({});
  const [err, setErr] = useState(''); const [ok, setOk] = useState(''); const [busy, setBusy] = useState(false);
  const grid = useRef<HTMLDivElement>(null);

  const inCourse = subjects.filter(s => s.course === course);
  const inYear = inCourse.filter(s => s.year_level === year);
  const inSem = (sm: string) => inYear.filter(s => s.semester === sm);
  const unitsOf = (l: any[]) => l.reduce((a, s) => a + Number(s.units), 0);

  const setRow = (i: number, k: keyof Row, v: string) => setRows(rows.map((r, j) => j === i ? { ...r, [k]: v } : r));
  const codeInputs = (): HTMLInputElement[] => { const n = grid.current ? grid.current.querySelectorAll<HTMLInputElement>('input[data-code]') : null; return n ? Array.from(n) : []; };
  const addRow = () => { setRows([...rows, blank()]); setTimeout(() => { const l = codeInputs(); l[l.length - 1]?.focus(); }, 0); };
  const dropRow = (i: number) => { const n = rows.filter((_, j) => j !== i); setRows(n.length ? n : [blank()]); setRowErr({}); };
  // Enter moves down the grid; Enter on the last row adds a new one
  const onKey = (e: React.KeyboardEvent, i: number) => {
    if (e.key !== 'Enter' || (e.target as HTMLElement).tagName === 'BUTTON') return;
    e.preventDefault();
    if (i < rows.length - 1) codeInputs()[i + 1]?.focus();
    else if (rows[i].code.trim() && rows[i].title.trim()) addRow();
  };
  const pick = (c: string, y: string) => { setCourse(c); setYear(y); setErr(''); setOk(''); setRowErr({}); };

  const filled = rows.filter(r => r.code.trim() || r.title.trim());
  const save = async () => {
    setErr(''); setOk('');
    if (!filled.length) return setErr('Type at least one subject code and title first.');
    const exist = new Set(inSem(sem).map(s => String(s.subject_code).toUpperCase())); const seen = new Set<string>(); const e: Record<number, string> = {};
    rows.forEach((r, i) => {
      if (!r.code.trim() && !r.title.trim()) return;
      const c = r.code.trim().toUpperCase();
      if (!c || !r.title.trim()) e[i] = 'Code and title are required';
      else if (Number(r.units) < 1) e[i] = 'Units must be at least 1';
      else if (exist.has(c)) e[i] = 'Already listed for this semester';
      else if (seen.has(c)) e[i] = 'Typed twice in this list';
      seen.add(c);
    });
    setRowErr(e);
    if (Object.keys(e).length) return setErr('Please fix the highlighted rows.');
    setBusy(true);
    const left: Row[] = []; const leftErr: Record<number, string> = {}; let saved = 0;
    for (const r of rows) {
      if (!r.code.trim() && !r.title.trim()) continue;
      try {
        await api('/admin/subjects', 'POST', { course, year_level: year, semester: sem, subject_code: r.code.trim().toUpperCase(), subject_title: r.title.trim(), units: r.units, teacher_id: r.teacher_id, days: r.days, time_slot: r.time, room: r.room });
        saved++;
      } catch (x: any) { leftErr[left.length] = x.message; left.push(r); }
    }
    setBusy(false);
    setRows(left.length ? left : [blank()]); setRowErr(leftErr);
    if (saved) { setOk(`${saved} subject(s) added to ${course} · ${year} · ${sem}.`); onChange(); }
    if (left.length) setErr(`${left.length} subject(s) could not be saved. See the red notes below.`);
    else setTimeout(() => codeInputs()[0]?.focus(), 0);
  };
  const del = async (s: any) => {
    if (confirm(`Remove ${s.subject_code} from ${s.course} · ${s.year_level} · ${s.semester}?\nStudents already enrolled keep their subjects.`)) {
      try { await api('/admin/subjects/' + s.id, 'DELETE'); onChange(); } catch (x: any) { setErr(x.message); }
    }
  };

  const semUnits = unitsOf(inSem(sem));
  return <>
    <div className="panel stepcard anim">
      <div className="step"><span className="stepno">1</span><div><b>Course</b>
        <div className="pills">{COURSES.map(c => <button type="button" key={c} className={c === course ? 'on' : ''} onClick={() => pick(c, year)}>
          {c} <small>{subjects.filter(s => s.course === c).length}</small></button>)}</div></div></div>
      <div className="step"><span className="stepno">2</span><div><b>Year level</b>
        <div className="pills">{YEARS.map(y => <button type="button" key={y} className={y === year ? 'on' : ''} onClick={() => pick(course, y)}>
          {y} <small>{inCourse.filter(s => s.year_level === y).length}</small></button>)}</div></div></div>
      <div className="step"><span className="stepno"><i className="fa-solid fa-lock" aria-hidden="true" /></span><div><b>Semester and school year</b>
        <div className="termlock"><i className="fa-solid fa-calendar-check" aria-hidden="true" /> {term?.active ? term.active.label : 'Loading…'}
          <small>Set in System Setup. Subjects are saved to this term.</small></div></div></div>
    </div>

    {!sem && <div className="panel emptysem anim d1" hidden={!!term}>
      <div className="emptyico">📚</div>
      <h3>Loading the active term…</h3>
      <p>The subjects of <b>{course} · {year}</b> will appear here.</p>
    </div>}

    {sem && <div key={course + year + sem} className="reveal">
      <div className="semhero">
        <div><small>{course} · {year}</small><h3>{sem} · SY {term?.active?.school_year}</h3></div>
        <div className="semstats"><div><b>{inSem(sem).length}</b><small>Subjects</small></div><div><b>{semUnits}</b><small>Units</small></div></div>
      </div>

      <div className="panel" ref={grid}>
        <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0 }}>✏️ Encode new subjects</h3>
          <small>Type, then press Enter to go to the next row.</small>
        </div>
        <div className="encgrid">
          <div className="enchead"><span>#</span><span>Subject code</span><span>Subject title</span><span>Units</span><span>Teacher (optional)</span><span>Days</span><span>Time</span><span>Room</span><span /></div>
          {rows.map((r, i) => <div key={i} onKeyDown={e => onKey(e, i)}>
            <div className={'encrow' + (rowErr[i] ? ' bad' : '')}>
              <span className="encn">{i + 1}</span>
              <input data-code value={r.code} onChange={e => setRow(i, 'code', e.target.value.toUpperCase())} placeholder="e.g. CRIM101" aria-label="Subject code" />
              <input value={r.title} onChange={e => setRow(i, 'title', e.target.value)} placeholder="e.g. Introduction to Criminology" aria-label="Subject title" />
              <input type="number" min={1} value={r.units} onChange={e => setRow(i, 'units', e.target.value)} aria-label="Units" />
              <select value={r.teacher_id} onChange={e => setRow(i, 'teacher_id', e.target.value)} aria-label="Teacher">
                <option value="">No teacher yet</option>{teachers.map(t => <option key={t.teacher_id} value={t.teacher_id}>{t.full_name}</option>)}</select>
              <input value={r.days} onChange={e => setRow(i, 'days', e.target.value)} placeholder="MWF" aria-label="Days" maxLength={30} />
              <input value={r.time} onChange={e => setRow(i, 'time', e.target.value)} placeholder="8:00-9:00" aria-label="Time" maxLength={40} />
              <input value={r.room} onChange={e => setRow(i, 'room', e.target.value)} placeholder="Rm 101" aria-label="Room" maxLength={30} />
              <button type="button" className="sec sm" onClick={() => dropRow(i)} aria-label="Remove this row" title="Remove this row">✕</button>
            </div>
            {rowErr[i] && <div className="err encerr">{rowErr[i]}</div>}
          </div>)}
        </div>
        <div className="row" style={{ marginTop: 12, flexWrap: 'wrap' }}>
          <button type="button" className="sec" onClick={addRow}>+ Add row</button>
          <button type="button" disabled={busy || !filled.length} onClick={save}>{busy ? 'Saving…' : `Save ${filled.length || ''} subject(s)`.replace('  ', ' ')}</button>
        </div>
        {err && <div className="err">{err}</div>}{ok && <div style={{ color: '#13632f', marginTop: 8 }}>{ok}</div>}
        <p><small>When you add a student, the subjects saved here for the student's course, year level and semester appear with checkboxes.</small></p>
      </div>

      <div className="panel">
        <h3>📋 Subjects in {sem}</h3>
        <table><thead><tr><th>Code</th><th>Subject</th><th>Units</th><th>Teacher</th><th /></tr></thead><tbody>
          {inSem(sem).map((s, i) => <tr key={s.id} style={{ animationDelay: i * 0.05 + 's' }} className="subrow"><td><b>{s.subject_code}</b></td><td>{s.subject_title}{(s.days || s.time_slot || s.room) && <><br /><small>{[s.days, s.time_slot, s.room].filter(Boolean).join(' · ')}</small></>}</td><td>{s.units}</td>
            <td>{s.teacher_name || <small>Not assigned</small>}</td><td><button className="bad sm" onClick={() => del(s)}>Remove</button></td></tr>)}
          {!inSem(sem).length && <tr><td colSpan={5}><small>No subjects yet for {sem}. Use the form above to add them.</small></td></tr>}</tbody></table>
        {!!inSem(sem).length && <p style={{ margin: '10px 0 0' }}><b>Total: {semUnits} units</b></p>}
      </div>
    </div>}
  </>;
}

// Used on the Add Student form: subjects for the chosen course/year/semester with checkboxes (all ticked by default)
export function SubjectPicker({ subjects, course, year, sem, picked, setPicked }:
  { subjects: any[]; course: string; year: string; sem: string; picked: number[]; setPicked: (v: number[]) => void }) {
  const list = subjects.filter(s => s.course === course && s.year_level === year && s.semester === sem);
  useEffect(() => { setPicked(list.map(s => s.id)); }, [course, year, sem, subjects]);
  const toggle = (id: number) => setPicked(picked.includes(id) ? picked.filter(x => x !== id) : [...picked, id]);
  const units = list.filter(s => picked.includes(s.id)).reduce((a, s) => a + Number(s.units), 0);
  return <div className="subjbox">
    <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
      <b>Subjects to enroll{course ? ` — ${course} · ${year} · ${sem}` : ''}</b>
      <span className="row"><button type="button" className="sec sm" onClick={() => setPicked(list.map(s => s.id))}>Select all</button>
        <button type="button" className="sec sm" onClick={() => setPicked([])}>Clear</button></span>
    </div>
    <div className="subjlist">
      {!course && <small>Choose a course to see its subjects.</small>}
      {course && !list.length && <small>No subjects are listed for this course, year level and semester yet. Add them in “Add/Remove Subject”.</small>}
      {list.map(s => <label key={s.id} className="chk"><input type="checkbox" checked={picked.includes(s.id)} onChange={() => toggle(s.id)} />
        <span><b>{s.subject_code}</b> – {s.subject_title} <small>· {s.units} units{s.teacher_name ? ' · ' + s.teacher_name : ''}</small></span></label>)}
    </div>
    {!!list.length && <small>{picked.length} of {list.length} subject(s) selected · {units} units</small>}
  </div>;
}

// Student: subjects the student is enrolled in
export function MySubjects() {
  const [list, setList] = useState<any[] | null>(null); const term = useTerm();
  useEffect(() => { api('/student/enrollments').then(setList); }, []);
  const total = (list || []).reduce((a, s) => a + Number(s.units), 0);
  return <><h2>My Enrolled Subjects</h2>{term?.active && <p className="termchip"><i className="fa-solid fa-calendar-check" /> {term.active.label}</p>}<div className="panel"><table><thead><tr><th>Code</th><th>Subject</th><th>Semester</th><th>Units</th><th>Teacher</th></tr></thead><tbody>
    {(list || []).map(s => <tr key={s.id}><td>{s.subject_code}</td><td>{s.subject_title}</td><td>{s.semester}</td><td>{s.units}</td><td>{s.teacher_name || <small>To be assigned</small>}</td></tr>)}
    {list && !list.length && <tr><td colSpan={5}>No subjects enrolled yet. Please contact the Registrar.</td></tr>}</tbody></table>
    {!!total && <p><b>Total units: {total}</b></p>}</div></>;
}