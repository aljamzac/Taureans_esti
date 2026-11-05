import { useState, useEffect } from 'react';
import { api } from './api';

// Printable ESTI forms: Registration Form (COR, REG form) and Copy of Grades (COG, ESTI-REG028)
export const REGISTRAR = 'FLORINA M. BUÑAG';
export const PRESIDENT = 'DR. CITA J. LARGA';

const money = (n: number) => Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const toDate = (s: string) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const longDate = (s?: string | null) => s ? toDate(s).toLocaleDateString('en-US', { month: 'long', day: '2-digit', year: 'numeric' }) : '';
const stampDate = (s?: string | null) => { if (!s) return ''; const d = toDate(s); return `${d.getMonth() + 1}-${d.getDate()}-${String(d.getFullYear()).slice(2)}`; };
const nameOf = (p: any) => p.last_name && p.first_name
  ? `${p.last_name}, ${p.first_name}${p.middle_name ? ' ' + String(p.middle_name).trim().charAt(0).toUpperCase() + '.' : ''}` : (p.full_name || '');
const fullCourse = (c: string) => /^BS\s+/i.test(c || '') ? 'BACHELOR of SCIENCE in ' + c.replace(/^BS\s+/i, '').toUpperCase() : (c || '').toUpperCase();

export type Fees = { tuition: number; misc: number; disc_tf: number; disc_misc: number; surcharge: number };
export const parseFees = (r: any): Fees | null => {
  try { const f = typeof r?.fees === 'string' ? JSON.parse(r.fees) : r?.fees; if (!f) return null;
    return { tuition: +f.tuition || 0, misc: +f.misc || 0, disc_tf: +f.disc_tf || 0, disc_misc: +f.disc_misc || 0, surcharge: +f.surcharge || 0 }; } catch { return null; }
};
export const totalAssessment = (f: Fees) => f.tuition + f.misc - f.disc_tf - f.disc_misc + f.surcharge;

function DocHead() {
  return <div className="dh"><img src="/logo.png" alt="ESTI logo" />
    <div><b>EDUCATIONAL SYSTEMS TECHNOLOGICAL INSTITUTE</b><div>MURALLON, BOAC, MARINDUQUE</div><div>(042-3322068)</div></div></div>;
}

// Registration Form. p = student, r = request (semester, school_year, fees, doc_no, issued_on), subjects = enrolled subjects
export function CorDocument({ p, r, subjects }: { p: any; r: any; subjects: any[] }) {
  const f = parseFees(r); const units = subjects.reduce((a, s) => a + Number(s.units), 0);
  const fee = (label: string, v?: number, bold?: boolean) => <div className={'rdfee' + (bold ? ' b' : '')}><span>{label}</span><span>{f && v !== undefined ? money(v) : ''}</span></div>;
  return <div className="rdoc">
    <DocHead />
    <h2 className="rdtitle">Registration Form</h2>
    <div className="rdtop"><span>School Year <b>{r.school_year}</b></span><span>Term <b>{String(r.semester || '').replace(/ Semester$/, '')}</b></span></div>
    <div className="rdinfo">
      <div><div className="rdkv"><span>StudentID</span><b>{p.student_id}</b></div><div className="rdkv"><span>Name</span><b>{nameOf(p)}</b></div></div>
      <div><div className="rdkv"><span>Course</span><b>{p.course}</b></div><div className="rdkv"><span>Year</span><b>{parseInt(p.year_level) || p.year_level}</b></div></div>
    </div>
    <div className="rdmain">
      <div className="rdbox rdsubj">
        <table><thead><tr><th>Code</th><th>Description</th><th>Unit</th><th>Time</th><th>Days</th><th>Room</th><th>Prof</th></tr></thead><tbody>
          {subjects.map(s => <tr key={s.subject_code}><td>{s.subject_code}</td><td>{s.subject_title}</td><td className="c">{s.units}</td><td>{s.time_slot || ''}</td><td>{s.days || ''}</td><td>{s.room || ''}</td><td>{s.teacher_name || ''}</td></tr>)}
          {!subjects.length && <tr><td colSpan={7} className="c">No enrolled subjects for this term.</td></tr>}</tbody></table>
        {r.issued_on && <div className="rdstamp"><b>ENROLLED</b><span>DATE: {stampDate(r.issued_on)}</span><b>E.S.T.I.</b></div>}
      </div>
      <div className="rdbox rdassess"><h4>ASSESSMENT</h4>
        {fee('Tuition Fee', f?.tuition)}{fee('Misc Fee', f?.misc)}{fee('Discount on TF', f?.disc_tf)}{fee('Discount on Misc', f?.disc_misc)}{fee('Surcharge', f?.surcharge)}
        {fee('Total Assessment', f ? totalAssessment(f) : undefined, true)}</div>
    </div>
    <div className="rdtot"><span>Total Units <b>{units}</b></span></div>
    <div className="rdsigns">
      <div><div className="rdrule" />Student's Signature</div>
      <div><div className="rdrule" /><b>{REGISTRAR}</b><br />Registrar</div>
      <div><div className="rdrule" /><b>{PRESIDENT}</b><br />President</div>
    </div>
    <div className="rdfoot"><span>REVISION 0 - 03JAN2000</span><span>RF No. <u>{r.doc_no || '\u00a0'.repeat(10)}</u></span></div>
  </div>;
}

// Copy of Grades. grades = rows with midterm and final. Grade = average of midterm and final, points = grade x units.
export function CogDocument({ p, r, grades }: { p: any; r: any; grades: any[] }) {
  const has = (v: any) => v !== null && v !== undefined && v !== '' && !isNaN(Number(v));
  const rows = grades.map(g => {
    const m = has(g.midterm) ? Number(g.midterm) : null, f = has(g.final) ? Number(g.final) : null;
    const grade = has(g.final_grade) ? Number(g.final_grade) : m !== null && f !== null ? (m + f) / 2 : f !== null ? f : m;   // the submitted final grade (average of prelim, midterm, final)
    return { ...g, grade, points: grade === null ? null : grade * Number(g.units), passed: g.remarks ? g.remarks === 'Passed' : grade !== null && grade >= 75 };
  });
  const graded = rows.filter(x => x.grade !== null);
  const earned = rows.filter(x => x.passed).reduce((a, x) => a + Number(x.units), 0);
  const gradedUnits = graded.reduce((a, x) => a + Number(x.units), 0);
  const points = graded.reduce((a, x) => a + x.points, 0);
  const semNo = r.semester === 'First Semester' ? '1' : r.semester === 'Second Semester' ? '2' : (r.semester || '');
  return <div className="rdoc cog">
    <DocHead />
    <h2 className="rdtitle cogt">COPY OF GRADES</h2>
    <div className="cogrow"><span>Name:</span><b>{nameOf(p)} ({p.student_id})</b></div>
    <div className="cogrow"><span>Course:</span><b>{fullCourse(p.course)}</b></div>
    <div className="cogterm"><span>School Year <b>{r.school_year}</b></span><span>Semester <b>{semNo}</b></span><span>Year Level <b>{parseInt(p.year_level) || p.year_level}</b></span></div>
    <table className="cogtable"><thead><tr><th>Code</th><th>Descriptive Title</th><th>Completion</th><th>Grade</th><th>Unit</th><th>Remarks</th><th>Points</th></tr></thead><tbody>
      {rows.map(x => <tr key={x.subject_code}><td>{x.subject_code}</td><td>{x.subject_title}</td><td className="c">{has(x.completion) ? Number(x.completion).toFixed(2) : ''}</td><td className="c">{x.grade === null ? '' : x.grade.toFixed(2)}</td><td className="c">{x.units}</td>
        <td>{x.grade === null ? '' : x.passed ? 'Passed' : 'Failed'}</td><td className="r">{x.points === null ? '' : money(x.points)}</td></tr>)}
      {!rows.length && <tr><td colSpan={7} className="c">No grades have been recorded for this term.</td></tr>}
      {!!rows.length && <tr><td colSpan={7} className="c nf">***Nothing Follows***</td></tr>}</tbody></table>
    <div className="cogsum"><span>Total Units Earned: <b>{money(earned)}</b></span><b className="r">{money(points)}</b></div>
    <div className="cogsum"><span /><span>GPA: <b>{gradedUnits ? (points / gradedUnits).toFixed(2) : ''}</b></span></div>
    <div className="cogfoot">
      <div><div>Date: <b>{longDate(r.issued_on)}</b></div><div className="cogcode"><b>ESTI-REG028</b></div><div className="cogcode"><b>REVISION 1 - 30MAY2012</b></div></div>
      <div className="cogsign"><b>{REGISTRAR}</b><div>REGISTRAR</div><div className="cgno">CGNo.: <b>{r.doc_no || ''}</b></div></div>
    </div>
  </div>;
}

export const FEE_FIELDS: [string, string][] = [['tuition', 'Tuition Fee'], ['misc', 'Misc Fee'], ['disc_tf', 'Discount on TF'], ['disc_misc', 'Discount on Misc'], ['surcharge', 'Surcharge']];
export const emptyFees = (): Record<string, string> => ({ tuition: '', misc: '', disc_tf: '', disc_misc: '', surcharge: '' });
export const feesToStrings = (f: Fees | null): Record<string, string> => f ? Object.fromEntries(FEE_FIELDS.map(([k]) => [k, (f as any)[k] ? String((f as any)[k]) : ''])) : emptyFees();
export const feesToNumbers = (v: Record<string, string>): Fees => ({ tuition: +v.tuition || 0, misc: +v.misc || 0, disc_tf: +v.disc_tf || 0, disc_misc: +v.disc_misc || 0, surcharge: +v.surcharge || 0 });

// The ASSESSMENT block of the Registration Form as input fields. The total is worked out automatically.
export function FeeFields({ value, onChange }: { value: Record<string, string>; onChange: (v: Record<string, string>) => void }) {
  const v = { ...emptyFees(), ...(value || {}) };
  return <div className="form feefields">
    {FEE_FIELDS.map(([k, t]) => <div key={k}><label>{t}</label><input type="number" min={0} step="0.01" value={v[k]} onChange={e => onChange({ ...v, [k]: e.target.value })} placeholder="0.00" /></div>)}
    <div><label>Total Assessment</label><input readOnly className="feetotal" value={money(totalAssessment(feesToNumbers(v)))} /></div>
  </div>;
}

// Admin: edit the assessment of one student for any term (the active term is shown first). It shows on the COR by itself.
export function AssessmentModal({ student, onClose, onSaved }: { student: any; onClose: () => void; onSaved: () => void }) {
  const [fees, setFees] = useState<Record<string, string>>(emptyFees()); const [terms, setTerms] = useState<any[]>([]); const [termId, setTermId] = useState<number | ''>('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [ready, setReady] = useState(false);
  const load = (id?: number | '') => { setReady(false); setErr(''); api('/admin/students/' + student.student_id + '/assessment' + (id ? '?term=' + id : ''))
    .then(d => { setTerms(d.terms); setTermId(d.term_id); setFees(feesToStrings(d.fees)); setReady(true); }).catch((x: any) => setErr(x.message)); };
  useEffect(() => { load(); }, [student.student_id]);
  const save = async () => { setErr(''); setBusy(true); try { await api('/admin/students/' + student.student_id + '/assessment', 'PUT', { fees: feesToNumbers(fees), term_id: termId }); onSaved(); onClose(); } catch (x: any) { setErr(x.message); } setBusy(false); };
  return <div className="modalshade" onClick={onClose}><div className="modal" style={{ width: 'min(620px,100%)' }} onClick={e => e.stopPropagation()}>
    <div className="row" style={{ justifyContent: 'space-between' }}><h3><i className="fa-solid fa-peso-sign" /> Assessment</h3><button className="sec sm" onClick={onClose}>Close</button></div>
    <p><b>{student.full_name}</b> · {student.student_id} · {student.course} · {student.year_level}<br /><small>These amounts appear on the student's Registration Form (COR) automatically.</small></p>
    <label>Semester and school year</label>
    <select value={termId} onChange={e => load(Number(e.target.value))}>{terms.map(t => <option key={t.id} value={t.id}>{t.label}{t.is_active ? ' (active)' : ''}</option>)}</select>
    <div style={{ marginTop: 10 }}>{ready ? <FeeFields value={fees} onChange={setFees} /> : !err && <p>Loading…</p>}</div>
    {err && <div className="err">{err}</div>}
    <div className="row" style={{ marginTop: 14 }}><button disabled={busy || !ready} onClick={save}><i className="fa-solid fa-floppy-disk" /> {busy ? 'Saving…' : 'Save assessment'}</button><button className="sec" onClick={onClose}>Cancel</button></div>
  </div></div>;
}
