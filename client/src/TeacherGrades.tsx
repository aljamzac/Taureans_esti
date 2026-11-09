import { useState, useEffect } from 'react';
import { api } from './api';
import { useTerm } from './Term';

const PASS = 75;
type G = { prelim: string; midterm: string; final: string; completion: string };
const num = (v: string) => v.trim() === '' ? null : Number(v);
const bad = (v: string) => { const n = num(v); return n !== null && (!Number.isFinite(n) || n < 0 || n > 100); };
// Final grade = average of Prelim, Midterm and Final. A blank term (late grade) is replaced by the Completion grade.
const finalOf = (g: G): number | null => {
  const c = num(g.completion); const parts = [num(g.prelim), num(g.midterm), num(g.final)].map(v => v ?? c);
  return parts.some(v => v === null || !Number.isFinite(v)) ? null : Math.round((parts as number[]).reduce((a, b) => a + b, 0) / 3 * 100) / 100;
};
const nameOf = (s: any) => s.last_name && s.first_name ? `${s.last_name}, ${s.first_name}${s.middle_name ? ' ' + String(s.middle_name).trim().charAt(0).toUpperCase() + '.' : ''}` : s.full_name;
const s2 = (v: any) => v === null || v === undefined ? '' : String(Number(v));

// Teacher: pick an assigned subject, enter Prelim / Midterm / Final for every student, then submit once (it cannot be edited or returned)
export function TeacherGrades() {
  const term = useTerm();
  const [classes, setClasses] = useState<any[] | null>(null); const [pick, setPick] = useState<number | null>(null);
  const [sheet, setSheet] = useState<any>(null); const [rows, setRows] = useState<Record<string, G>>({});
  const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0); const [agree, setAgree] = useState(false); const [showErr, setShowErr] = useState(false);

  const loadClasses = () => api('/teacher/classes').then(setClasses).catch((x: any) => { setErr(x.message); setClasses([]); });
  useEffect(() => { loadClasses(); }, []);
  const open = async (id: number) => {
    setPick(id); setSheet(null); setErr(''); setMsg(''); setShowErr(false); setStep(0);
    try {
      const d = await api('/teacher/class-grades/' + id); setSheet(d);
      setRows(Object.fromEntries(d.students.map((s: any) => [s.student_id, { prelim: s2(s.prelim), midterm: s2(s.midterm), final: s2(s.final), completion: s2(s.completion) }])));
    } catch (x: any) { setErr(x.message); }
  };
  const set = (id: string, k: keyof G, v: string) => setRows({ ...rows, [id]: { ...rows[id], [k]: v } });
  const students: any[] = sheet ? [...sheet.students].sort((a, b) => nameOf(a).localeCompare(nameOf(b))) : [];
  const payload = () => ({ grades: students.map(s => ({ student_id: s.student_id, ...rows[s.student_id] })) });
  const locked = !!sheet?.locked;

  const anyBad = students.some(s => Object.values(rows[s.student_id] || {}).some(bad));
  const incomplete = students.filter(s => finalOf(rows[s.student_id]) === null);
  const preview = students.map(s => finalOf(rows[s.student_id])).filter((v): v is number => v !== null);
  const passed = preview.filter(v => v >= PASS).length;

  const save = async () => {
    setErr(''); setMsg(''); if (anyBad) return setErr('Grades must be numbers from 0 to 100.');
    setBusy(true);
    try { await api('/teacher/class-grades/' + pick, 'PUT', payload()); setMsg('Draft saved. The grades are not submitted yet.'); } catch (x: any) { setErr(x.message); }
    setBusy(false);
  };
  const ask = () => {
    setErr(''); setMsg(''); setShowErr(true);
    if (anyBad) return setErr('Grades must be numbers from 0 to 100.');
    if (incomplete.length) return setErr(`${incomplete.length} student(s) still have missing grades. Enter every term, or a completion grade for a late grade.`);
    setAgree(false); setStep(1);
  };
  const submit = async () => {
    setBusy(true); setErr('');
    try { await api(`/teacher/class-grades/${pick}/submit`, 'POST', { ...payload(), confirmed: 2 }); setStep(0); await open(pick!); loadClasses(); setMsg('Grades submitted. They are now final.'); }
    catch (x: any) { setErr(x.message); setStep(0); }
    setBusy(false);
  };

  if (!classes) return <><h2>Grade Management</h2><div className="skel panel" /></>;
  return <>
    <h2>Grade Management</h2>
    {term?.active && <p className="termchip"><i className="fa-solid fa-calendar-check" /> Grades are recorded for {term.active.label}</p>}
    <div className="panel noprint">
      <b>Select the subject assigned to you</b>
      {!classes.length && <p><small>No subject is assigned to you in the active term. Ask the Registrar to assign your subjects.</small></p>}
      <div className="gradepick">{classes.map((c, i) => <button type="button" key={c.id} style={{ animationDelay: i * 0.05 + 's' }} className={'gcard' + (c.id === pick ? ' on' : '')} onClick={() => open(c.id)}>
        <b>{c.subject_code}</b><span>{c.subject_title}</span><small>{c.course} · {c.year_level}</small>
        <small>{c.students.length} student(s) · {c.submitted ? <><i className="fa-solid fa-lock" /> Submitted</> : 'Not submitted'}</small></button>)}</div>
    </div>
    {err && !sheet && <div className="err">{err}</div>}

    {sheet && <div className="gsheet anim">
      <div className="semhero" style={{ marginBottom: 14 }}>
        <div><small>{sheet.subject.course} · {sheet.subject.year_level} · {sheet.subject.semester}, SY {sheet.subject.school_year}</small><h3>{sheet.subject.subject_code} – {sheet.subject.subject_title}</h3></div>
        <div className="semstats"><div><b>{students.length}</b><small>Students</small></div><div><b>{sheet.subject.units}</b><small>Units</small></div>
          <div><b>{preview.length ? passed + '/' + preview.length : '—'}</b><small>Passing</small></div></div>
      </div>
      {locked
        ? <div className="lockbar"><i className="fa-solid fa-lock" /> <span><b>Submitted</b> on {new Date(sheet.submitted_at).toLocaleString()}. These grades are final: they cannot be edited or returned.</span></div>
        : <div className="notebar"><i className="fa-solid fa-circle-info" /> <span>Grades use a <b>100%</b> scale (passing: {PASS}). Final Grade = average of Prelim, Midterm and Final. For a late grade, leave that term blank and enter the <b>Completion</b> grade. Remarks (Passed / Failed) are filled in automatically when you submit.</span></div>}

      <div className="panel">
        <table className="gtable"><thead><tr><th>#</th><th>Student ID</th><th>Student name</th><th>Prelim</th><th>Midterm</th><th>Final</th><th>Completion</th><th>Final grade</th><th>Remarks</th></tr></thead><tbody>
          {students.map((s, i) => { const r = rows[s.student_id] || { prelim: '', midterm: '', final: '', completion: '' }; const f = finalOf(r);
            const needsC = !locked && [r.prelim, r.midterm, r.final].some(v => v.trim() === ''); const miss = showErr && f === null;
            const cell = (k: keyof G) => <td><input type="number" min={0} max={100} step="0.01" value={r[k]} disabled={locked} className={bad(r[k]) || (miss && k !== 'completion' && r[k] === '' ) ? 'gbad' : ''}
              onChange={e => set(s.student_id, k, e.target.value)} aria-label={`${k} of ${nameOf(s)}`} /></td>;
            return <tr key={s.student_id} className={miss ? 'gmiss' : ''}><td>{i + 1}</td><td>{s.student_id}</td><td><b>{nameOf(s)}</b></td>
              {cell('prelim')}{cell('midterm')}{cell('final')}
              <td><input type="number" min={0} max={100} step="0.01" value={r.completion} disabled={locked || !needsC} title={needsC ? 'Enter the completion grade for a late grade' : 'Only used when a term is blank'}
                className={bad(r.completion) ? 'gbad' : ''} onChange={e => set(s.student_id, 'completion', e.target.value)} aria-label={`completion of ${nameOf(s)}`} /></td>
              <td className="gfinal">{f === null ? '—' : f.toFixed(2)}</td>
              <td>{locked ? <span className={'rem ' + (s.remarks === 'Passed' ? 'pass' : 'fail')}>{s.remarks || '—'}</span> : <small className="gpend">auto on submit</small>}</td></tr>; })}
          {!students.length && <tr><td colSpan={9}>No students are enrolled in this subject yet.</td></tr>}</tbody></table>
      </div>
      {err && <div className="err" role="alert">{err}</div>}{msg && <div className="okmsg">{msg}</div>}
      <div className="row noprint" style={{ flexWrap: 'wrap' }}>
        {!locked && <><button className="sec" disabled={busy || !students.length} onClick={save}><i className="fa-solid fa-floppy-disk" /> Save draft</button>
          <button disabled={busy || !students.length} onClick={ask}><i className="fa-solid fa-paper-plane" /> Submit grades</button></>}
        <button className="sec" onClick={() => window.print()}><i className="fa-solid fa-print" /> Print class record</button></div>
    </div>}

    {step > 0 && sheet && <div className="modalshade" onClick={() => !busy && setStep(0)}><div className="modal gconfirm" role="dialog" onClick={e => e.stopPropagation()}>
      {step === 1 ? <>
        <h3><i className="fa-solid fa-triangle-exclamation" style={{ color: '#e0a800' }} /> Submit grades? <small>(1 of 2)</small></h3>
        <p>You are about to submit the grades of <b>{sheet.subject.subject_code} – {sheet.subject.subject_title}</b> for <b>{students.length} student(s)</b>: <b>{passed}</b> will be Passed and <b>{preview.length - passed}</b> Failed.</p>
        <div className="rejbox"><b><i className="fa-solid fa-circle-exclamation" /> Please remember</b><ul><li>Once submitted, grades <b>cannot be edited</b>.</li><li>Submitted grades <b>cannot be returned</b> to you for changes.</li></ul></div>
        <div className="row" style={{ marginTop: 14 }}><button onClick={() => setStep(2)}>Yes, continue</button><button className="sec" onClick={() => setStep(0)}>Go back and review</button></div>
      </> : <>
        <h3><i className="fa-solid fa-lock" style={{ color: '#c0392b' }} /> Final confirmation <small>(2 of 2)</small></h3>
        <p>This is your last chance to check the grades. After you press <b>Submit now</b>, they are locked for good.</p>
        <label className="agree"><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} /><span>I understand that these grades can no longer be edited or returned once submitted.</span></label>
        <div className="row" style={{ marginTop: 14 }}><button className="bad" disabled={!agree || busy} onClick={submit}><i className="fa-solid fa-paper-plane" /> {busy ? 'Submitting…' : 'Submit now'}</button>
          <button className="sec" disabled={busy} onClick={() => setStep(1)}>Back</button></div>
      </>}
    </div></div>}
  </>;
}
