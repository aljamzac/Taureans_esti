import { useState, useEffect, useRef } from 'react';
import { api } from './api';
import { useTerm } from './Term';
import { COURSES, YEARS, SEMESTERS } from './Subjects';

// A student passes when the final grade is at least this value. Change it to match your school's grading scale.
const PASSING = 75;

type Row = { student_id: string; full_name: string; prelim: string; midterm: string; finals: string; submitted: boolean };
type Key = 'prelim' | 'midterm' | 'finals';
const COLS: { k: Key; label: string }[] = [{ k: 'prelim', label: 'Prelim' }, { k: 'midterm', label: 'Midterm' }, { k: 'finals', label: 'Finals' }];

const ok = (v: string) => { const t = v.trim(); if (t === '') return false; const n = Number(t); return !isNaN(n) && n >= 0 && n <= 100; };
const doneCount = (r: Row) => COLS.filter(c => ok(r[c.k])).length;
const finalOf = (r: Row): number | null =>
  doneCount(r) === 3 ? Math.round((Number(r.prelim) + Number(r.midterm) + Number(r.finals)) / 3 * 100) / 100 : null;
const remarksOf = (r: Row): 'Passed' | 'Failed' | '' => { const f = finalOf(r); return f === null ? '' : f >= PASSING ? 'Passed' : 'Failed'; };
const ord = (a: any, b: any) => COURSES.indexOf(a.course) - COURSES.indexOf(b.course) || YEARS.indexOf(a.year_level) - YEARS.indexOf(b.year_level)
  || SEMESTERS.indexOf(a.semester) - SEMESTERS.indexOf(b.semester) || String(a.subject_code).localeCompare(String(b.subject_code));
const initials = (n: string) => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0)).join('').toUpperCase();

// Page 2: every enrolled student of one subject in a table. The teacher types the grades here.
function GradeSheet({ cls, onBack }: { cls: any; onBack: () => void }) {
  // The table appears at once from the class list; saved grades are merged in when they arrive
  const [rows, setRows] = useState<Row[]>(() => (cls.students || [])
    .map((s: any): Row => ({ student_id: s.student_id, full_name: s.full_name, prelim: '', midterm: '', finals: '', submitted: false }))
    .sort((a: Row, b: Row) => a.full_name.localeCompare(b.full_name)));
  const [loading, setLoading] = useState(true); const [note, setNote] = useState(''); const [dirty, setDirty] = useState(false);
  const [q, setQ] = useState(''); const [err, setErr] = useState(''); const [done, setDone] = useState(''); const [check, setCheck] = useState(false);
  const [step, setStep] = useState<0 | 1 | 2>(0); const [busy, setBusy] = useState(false);
  const grid = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api('/teacher/gradesheet/' + cls.id).then((d: any) => {
      const m = new Map<string, any>((d.rows || []).map((r: any) => [r.student_id, r] as [string, any]));
      setRows(prev => prev.map(r => { const g = m.get(r.student_id); if (!g) return r;
        return { ...r, prelim: g.prelim == null ? '' : String(g.prelim), midterm: g.midterm == null ? '' : String(g.midterm),
          finals: g.finals == null ? '' : String(g.finals), submitted: !!g.submitted }; }));
    }).catch((x: any) => setNote(x.message)).finally(() => setLoading(false));
  }, [cls.id]);

  const locked = rows.length > 0 && rows.every(r => r.submitted);
  const complete = rows.filter(r => doneCount(r) === 3).length;
  const missing = rows.length - complete;
  const passed = rows.filter(r => remarksOf(r) === 'Passed').length;
  const failed = rows.filter(r => remarksOf(r) === 'Failed').length;
  const shown = rows.filter(r => !q.trim() || (r.full_name + ' ' + r.student_id).toLowerCase().includes(q.trim().toLowerCase()));

  const setCell = (id: string, k: Key, v: string) => {
    if (locked) return;
    setRows(rows.map(r => r.student_id === id ? { ...r, [k]: v.replace(/[^0-9.]/g, '') } : r)); setDirty(true); setDone('');
  };
  // Enter moves down the same column
  const cellKey = (e: React.KeyboardEvent, i: number, k: Key) => {
    if (e.key !== 'Enter') return; e.preventDefault();
    grid.current?.querySelectorAll<HTMLInputElement>(`input[data-col="${k}"]`)[i + 1]?.focus();
  };
  const back = () => {
    if (dirty && !window.confirm('You have grades that are not submitted yet. They will be lost if you leave this page. Leave anyway?')) return;
    onBack();
  };
  const review = () => {
    setErr(''); setDone('');
    if (missing) { setCheck(true); return setErr(`${missing} student(s) still have a missing or invalid grade. Every grade must be a number from 0 to 100.`); }
    setStep(1);
  };
  const submit = async () => {
    setBusy(true); setErr('');
    try {
      await api('/teacher/gradesheet/' + cls.id, 'POST', { rows: rows.map(r => ({
        student_id: r.student_id, prelim: Number(r.prelim), midterm: Number(r.midterm), finals: Number(r.finals), final_grade: finalOf(r), remarks: remarksOf(r) })) });
      setRows(rows.map(r => ({ ...r, submitted: true }))); setDirty(false); setNote('');
      setDone(`Grades for ${cls.subject_code} were submitted and locked. Remarks have been filled in.`);
    } catch (x: any) { setErr(x.message); }
    setStep(0); setBusy(false);
  };

  return <div className="reveal">
    <div className="row noprint" style={{ marginBottom: 12, justifyContent: 'space-between', flexWrap: 'wrap' }}>
      <button type="button" className="sec sm" onClick={back}><i className="fa-solid fa-arrow-left" aria-hidden="true" /> Back to subjects</button>
      <button type="button" className="sec sm" onClick={() => window.print()}><i className="fa-solid fa-print" aria-hidden="true" /> Print class list</button>
    </div>

    <div className="semhero" style={{ marginBottom: 14 }}>
      <div><small>{cls.course} · {cls.year_level} · {cls.semester}</small><h3>{cls.subject_code} – {cls.subject_title}</h3></div>
      <div className="semstats"><div><b>{rows.length}</b><small>Students</small></div><div><b>{cls.units}</b><small>Units</small></div>
        {locked ? <><div><b>{passed}</b><small>Passed</small></div><div><b>{failed}</b><small>Failed</small></div></>
          : <div><b>{complete}/{rows.length}</b><small>Complete</small></div>}</div>
    </div>

    <div className="panel">
      {err && <div className="err" style={{ marginTop: 0 }}>{err}</div>}
      {note && !locked && <div className="gm-note"><i className="fa-solid fa-circle-exclamation" aria-hidden="true" /> <span><b>Saved grades could not be loaded.</b> You can still type grades, but saving needs the server routes to be added. <small>{note}</small></span></div>}
      {done && <div className="okmsg gradedone"><i className="fa-solid fa-circle-check" aria-hidden="true" /> {done}</div>}
      {locked
        ? <p className="gradelock"><i className="fa-solid fa-lock" aria-hidden="true" /> Grades submitted. They are locked. Only the administrator can update them.</p>
        : <div className="gm-help"><i className="fa-solid fa-pen-to-square" aria-hidden="true" /><span>Type each student's <b>Prelim</b>, <b>Midterm</b> and <b>Finals</b>. Press <kbd>Enter</kbd> to go down the column. Final grade is the average; remarks (Passed at {PASSING} and above, otherwise Failed) fill in automatically after you submit.</span></div>}

      <div className="row noprint" style={{ flexWrap: 'wrap', margin: '12px 0' }}>
        <input style={{ maxWidth: 280 }} value={q} onChange={e => setQ(e.target.value)} placeholder="Search student name or ID" aria-label="Search students" />
        <div className="gm-prog"><div className="gm-progress"><i style={{ width: (rows.length ? complete / rows.length * 100 : 0) + '%' }} /></div>
          <small>{complete} of {rows.length} students fully graded</small></div>
      </div>

      {loading && !rows.length ? <div className="skel" style={{ height: 160 }} /> : <div ref={grid} className="gm-wrap">
        <table className="gm-tbl"><thead><tr><th style={{ width: 40 }}>#</th><th>Student ID</th><th>Student name</th>
          {COLS.map(c => <th key={c.k} style={{ textAlign: 'center' }}>{c.label}</th>)}<th>Completion</th><th style={{ textAlign: 'center' }}>Final grade</th><th>Remarks</th></tr></thead>
          <tbody>
            {shown.map((r, i) => { const fg = finalOf(r); const n = doneCount(r); const rm = r.submitted ? remarksOf(r) : '';
              return <tr key={r.student_id}>
                <td>{i + 1}</td><td>{r.student_id}</td>
                <td><span className="gm-name"><span className="gm-av">{initials(r.full_name)}</span><b>{r.full_name}</b></span></td>
                {COLS.map(c => { const bad = (check && !ok(r[c.k])) || (r[c.k] !== '' && !ok(r[c.k]));
                  return <td key={c.k} style={{ textAlign: 'center' }}><input className={'gm-in' + (bad ? ' bad' : '')} data-col={c.k} inputMode="decimal" placeholder="—"
                    value={r[c.k]} disabled={locked} aria-label={`${c.label} grade of ${r.full_name}`}
                    onChange={e => setCell(r.student_id, c.k, e.target.value)} onKeyDown={e => cellKey(e, i, c.k)} /></td>; })}
                <td><span className={'comp' + (n === 3 ? ' full' : '')}><i style={{ width: n / 3 * 100 + '%' }} /><small>{n === 3 ? 'Complete' : `${n} of 3`}</small></span></td>
                <td style={{ textAlign: 'center' }}><b className={'gm-fg' + (rm === 'Failed' ? ' fail' : rm === 'Passed' ? ' pass' : '')}>{fg === null ? '—' : fg.toFixed(2)}</b></td>
                <td>{rm ? <span className={'rem ' + (rm === 'Passed' ? 'pass' : 'fail')}>{rm}</span> : <small>{r.submitted ? '—' : 'After submit'}</small>}</td></tr>; })}
            {!shown.length && <tr><td colSpan={8}><small>{rows.length ? 'No student matches your search.' : 'No students are enrolled in this subject yet.'}</small></td></tr>}
          </tbody></table>
      </div>}

      {!!rows.length && !locked && <div className="gm-bar noprint">
        <button type="button" onClick={review}><i className="fa-solid fa-paper-plane" aria-hidden="true" /> Submit grades</button>
        <small>{missing ? `${missing} student(s) still incomplete` : 'All grades complete. Ready to submit.'}</small></div>}
    </div>

    {step > 0 && <div className="modalshade" onClick={() => !busy && setStep(0)}><div className="modal" style={{ width: 'min(480px,100%)' }} onClick={e => e.stopPropagation()}>
      {step === 1 ? <>
        <h3><i className="fa-solid fa-clipboard-check" style={{ color: '#1e7a43' }} aria-hidden="true" /> Submit these grades?</h3>
        <p><b>{cls.subject_code} – {cls.subject_title}</b><br /><small>{cls.course} · {cls.year_level} · {cls.semester}</small></p>
        <ul className="confirmlist">
          <li><b>{rows.length}</b> student(s): <b>{passed}</b> will be marked Passed, <b>{failed}</b> Failed.</li>
          <li>Please review the grades once more before you continue.</li>
        </ul>
        <div className="row" style={{ marginTop: 14 }}><button onClick={() => setStep(2)}>Continue</button><button className="sec" onClick={() => setStep(0)}>Go back and review</button></div>
      </> : <>
        <h3><i className="fa-solid fa-triangle-exclamation" style={{ color: '#c0392b' }} aria-hidden="true" /> Final confirmation</h3>
        <p>You are about to submit the grades of <b>{cls.subject_code}</b> permanently.</p>
        <ul className="confirmlist">
          <li><b>No changes can be made</b> after submitting. There is no edit option for teachers.</li>
          <li>Only the <b>administrator</b> can update these grades later.</li>
        </ul>
        <div className="row" style={{ marginTop: 14 }}>
          <button className="bad" disabled={busy} onClick={submit}>{busy ? 'Submitting…' : 'Yes, submit permanently'}</button>
          <button className="sec" disabled={busy} onClick={() => setStep(1)}>Back</button></div>
      </>}
    </div></div>}
  </div>;
}

// Page 1: the teacher's subjects. Click one to open its student table. Used by "My Classes" and "Grade Management".
export function GradeManagement({ title = 'Grade Management' }: { title?: string }) {
  const term = useTerm();
  const [classes, setClasses] = useState<any[] | null>(null); const [err, setErr] = useState('');
  const [pick, setPick] = useState<number | null>(null); const [fc, setFc] = useState('All'); const [sq, setSq] = useState('');
  useEffect(() => {
    api('/teacher/classes').then((d: any[]) => setClasses([...d].sort(ord))).catch((x: any) => { setErr(x.message); setClasses([]); });
  }, []);

  const cur = classes?.find(c => c.id === pick);
  if (cur) return <><h2>{title}</h2><GradeSheet key={cur.id} cls={cur} onBack={() => { setPick(null); window.scrollTo({ top: 0 }); }} /></>;

  const list = classes || [];
  const courses = Array.from(new Set(list.map(c => c.course)));
  const total = new Set(list.flatMap(c => (c.students || []).map((s: any) => s.student_id))).size;
  const groups: { key: string; list: any[] }[] = [];
  list.filter(c => (fc === 'All' || c.course === fc) && (!sq.trim() || (c.subject_code + ' ' + c.subject_title).toLowerCase().includes(sq.trim().toLowerCase())))
    .forEach(c => { const k = c.course + ' · ' + c.year_level; const g = groups.find(x => x.key === k); g ? g.list.push(c) : groups.push({ key: k, list: [c] }); });

  return <>
    <h2>{title}</h2>
    {term?.active && <p className="termchip"><i className="fa-solid fa-calendar-check" /> Grades are recorded for {term.active.label}</p>}
    {err && <div className="err">{err}</div>}
    {!classes && <div className="skel panel" />}
    {!!classes && <div className="stats">
      <div className="stat anim"><b>{list.length}</b>Subjects handled</div>
      <div className="stat anim d1"><b>{total}</b>Students in all classes</div>
      <div className="stat anim d2"><b>{courses.length}</b>Course(s)</div>
    </div>}
    {classes && !list.length && !err && <div className="panel emptysem"><div className="emptyico">🧑‍🏫</div><h3>No subjects yet</h3>
      <p>The admin has not assigned any subject to you. Once assigned, your subjects appear here.</p></div>}

    {!!list.length && <>
      <div className="gm-tools">
        <input value={sq} onChange={e => setSq(e.target.value)} placeholder="🔍  Search your subjects" aria-label="Search subjects" />
        {courses.length > 1 && <select value={fc} onChange={e => setFc(e.target.value)} aria-label="Filter by course"><option>All</option>{courses.map(c => <option key={c}>{c}</option>)}</select>}
      </div>
      <p className="gm-hint"><i className="fa-solid fa-hand-pointer" aria-hidden="true" /> Click a subject to open its student table and encode grades.</p>
      {groups.map(g => <div key={g.key}><div className="assignhead">{g.key}</div>
        <div className="gm-grid">{g.list.map((c, i) => <button type="button" key={c.id} className="gm-card anim" style={{ animationDelay: i * 0.05 + 's' }} onClick={() => { setPick(c.id); window.scrollTo({ top: 0 }); }}>
          <span className="gm-top"><b className="gm-code">{c.subject_code}</b><span className="gm-count"><i className="fa-solid fa-user-graduate" aria-hidden="true" /> {(c.students || []).length}</span></span>
          <span className="gm-title">{c.subject_title}</span>
          <small>{c.semester} · {c.units} units</small>
          <span className="gm-open">Open student table <i className="fa-solid fa-arrow-right" aria-hidden="true" /></span></button>)}</div></div>)}
      {!groups.length && <p><small>No subject matches your search.</small></p>}
    </>}
  </>;
}