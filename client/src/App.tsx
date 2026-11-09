import { useState, useEffect, useRef, FormEvent, ReactNode, Fragment, MouseEvent } from 'react';
import { api, User } from './api';
import { EvalReport, StudentEval } from './Evaluation';
import { StudentDashboard } from './Dashboard';
import { StudentCredentials, AdminCredentials } from './Credentials';
import { CorDocument, CogDocument, parseFees, FeeFields, AssessmentModal, feesToStrings, feesToNumbers } from './Documents';
import { AssignSubjects, TeacherClasses } from './TeacherClasses';
import { AdminDashboard } from './AdminDashboard';
import { AdminCalendar, AdminAnnouncements } from './Dashboard';
import { TeacherGrades } from './TeacherGrades';
import { groupByDay, dayLabel } from './dateGroups';
import { SystemSetup } from './SystemSetup';
import { ReleaseSchedule } from './ReleaseSchedule';
import { useTerm } from './Term';
import { TopBar, StudentBell, AdminBell } from './Header';
import { SubjectsModule, SubjectPicker, MySubjects, COURSES, YEARS, SEMESTERS } from './Subjects';

const Badge = ({ s }: { s: string }) => <span className={'badge ' + s}>{s}</span>;
const Logo = () => <div className="logo"><img src="/logo.png" alt="ESTI logo" /></div>;
const DEPARTMENTS = ['Computer Science Department', 'Criminology Department', 'Information Systems Department', 'Marine Department', 'Tourism Department'];
const POSITIONS = ['Instructor', 'Department Head', 'Dean'];

function Login({ onLogin }: { onLogin: (u: User) => void }) {
  const [code, setCode] = useState(''); const [password, setPassword] = useState(''); const [err, setErr] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr('');
    try {
      const d = await api('/login', 'POST', { code, password });
      sessionStorage.setItem('token', d.token); sessionStorage.setItem('user', JSON.stringify(d.user)); onLogin(d.user);
    } catch (x: any) { setErr(x.message); }
  };
  return <div className="login"><form className="card" onSubmit={submit}>
    <Logo /><h1>EDUCATIONAL SYSTEMS TECHNOLOGICAL INSTITUTE</h1><p>TAUREANS College Information Management Systems</p>
    <label>Student ID / Teacher ID / Username</label><input value={code} onChange={e => setCode(e.target.value)} placeholder="Enter your ID" required />
    <label>Password</label><input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Enter your password" required />
    <button className="full">Log in</button>{err && <div className="err" role="alert">{err}</div>}
    <small style={{ display: 'block', marginTop: 14, color: '#678' }}>Murallon, Boac, Marinduque</small>
    <small className="copyright">© {new Date().getFullYear()} ESTI. All rights reserved.</small>
  </form></div>;
}

// Font Awesome icon for each sidebar item
const NAV_ICONS: Record<string, string> = {
  'Dashboard': 'fa-gauge-high', 'Students': 'fa-user-graduate', 'Teachers': 'fa-chalkboard-user', 'Add/Remove Subject': 'fa-book-open',
  'Evaluations': 'fa-clipboard-check', 'Requests': 'fa-inbox', 'My Subjects': 'fa-book', 'Evaluation': 'fa-star',
  'My Classes': 'fa-people-group', 'Grade Management': 'fa-pen-to-square', 'My Evaluation': 'fa-chart-column',
  'COR': 'fa-file-lines', 'COG': 'fa-file-signature', 'Academic Credentials': 'fa-graduation-cap',
  'System Setup': 'fa-gears', 'Release Schedule': 'fa-calendar-days', 'Academic Calendar': 'fa-calendar-plus', 'Announcements': 'fa-bullhorn', 'Change password': 'fa-key', 'Logout': 'fa-right-from-bracket',
};
const NavIcon = ({ name }: { name: string }) => <i className={'fa-solid navico ' + (NAV_ICONS[name] || 'fa-circle')} aria-hidden="true" />;

function Shell({ user, tabs, subs, labels, tab, setTab, onLogout, children, bell }: { user: User; tabs: string[]; subs?: Record<string, string[]>; labels?: Record<string, string>; tab: string; setTab: (t: string) => void; onLogout: () => void; children: ReactNode; bell?: ReactNode }) {
  const [opened, setOpened] = useState<string[]>([]);   // which submenus are open; none at start
  useEffect(() => {   // going to a page inside a submenu (for example from the bell) opens its group
    const parent = tabs.find(t => (subs?.[t] || []).includes(tab));
    if (parent) setOpened(o => o.includes(parent) ? o : [...o, parent]);
  }, [tab]);
  return <div className="shell"><aside>
    <div className="brand"><Logo /><div><b>ESTI</b><small>TAUREANS College Information Management Systems</small></div></div>
    <h3>{(user.role === 'admin' ? 'registrar' : user.role).toUpperCase()} PORTAL</h3>
    {tabs.map(t => {
      const kids = subs?.[t] || [];
      const open = kids.length > 0 && opened.includes(t);
      const flip = (e: MouseEvent) => { e.stopPropagation(); setOpened(open ? opened.filter(x => x !== t) : [...opened, t]); };   // chevron: only hide / show the submenu
      return <div key={t} className="navgroup">
        <button className={t === tab ? 'on' : ''} onClick={() => { if (kids.length && !opened.includes(t)) setOpened([...opened, t]); setTab(t); }}><span className="navlbl"><NavIcon name={t} />{t}</span>
          {kids.length > 0 && <span className={'chev' + (open ? ' up' : '')} role="button" tabIndex={0} aria-expanded={open} aria-label={(open ? 'Hide ' : 'Show ') + t + ' submenu'}
            onClick={flip} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(e as any); } }}><i className="fa-solid fa-chevron-down" aria-hidden="true" /></span>}</button>
        {open && <div className="submenu">
          {kids.map(k => <button key={k} className={k === tab ? 'on' : ''} onClick={() => setTab(k)}><span className="navlbl"><NavIcon name={k} />{labels?.[k] ?? k}</span></button>)}</div>}
      </div>;
    })}
    <button className="out" onClick={onLogout}><span className="navlbl"><NavIcon name="Logout" />Logout</span></button>
  </aside><main><TopBar user={user} section={labels?.[tab] ?? tab} onLogout={onLogout} bell={bell} />{children}</main></div>;
}

// Admin: review the requested document before approving or rejecting
function ReviewModal({ id, onClose, onDone }: { id: number; onClose: () => void; onDone: () => void }) {
  const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'details' | 'preview'>('details'); const [msg, setMsg] = useState('');
  const [fees, setFees] = useState<Record<string, string>>({ tuition: '', misc: '', disc_tf: '', disc_misc: '', surcharge: '' });
  const [docNo, setDocNo] = useState(''); const [issued, setIssued] = useState('');
  useEffect(() => {
    api('/admin/requests/' + id + '/review').then(r => {
      setD(r); const f = parseFees(r.request);
      setFees(feesToStrings(f));
      setDocNo(r.request.doc_no || ''); setIssued(r.request.issued_on || '');
    }).catch((x: any) => setErr(x.message));
  }, [id]);
  const feeObj = () => feesToNumbers(fees);
  const details = (type: string) => ({ ...(type === 'COR' ? { fees: feeObj() } : {}), doc_no: docNo, issued_on: issued || undefined });
  const saveDetails = async () => { setErr(''); setMsg(''); setBusy(true); try { await api('/admin/requests/' + id, 'PATCH', details(d.request.type)); setMsg('Saved.'); } catch (x: any) { setErr(x.message); } setBusy(false); };
  const decide = async (status: string) => {
    setErr('');
    if (status === 'rejected' && reason.trim().length < 3) return setErr('Please write the reason for rejection.');
    setBusy(true);
    try { await api('/admin/requests/' + id, 'PATCH', { status, remarks: reason, ...(status === 'approved' ? details(d.request.type) : {}) }); onDone(); }
    catch (x: any) { setErr(x.message); setBusy(false); }
  };
  const r = d?.request; const isCOG = r?.type === 'COG';
  const units = (d?.subjects || []).reduce((a: number, s: any) => a + Number(s.units), 0);
  return <div className="modalshade" onClick={onClose}><div className="modal" onClick={e => e.stopPropagation()}>
    <div className="row" style={{ justifyContent: 'space-between' }}><h3>Review {r?.type || ''} request</h3><button className="sec sm" onClick={onClose}>Close</button></div>
    {!d && !err && <p>Loading…</p>}
    {d && <>
      <p><b>{r.full_name}</b> · {r.student_id} · {r.course} · {r.year_level}<br />
        <small>Requested {new Date(r.created_at).toLocaleString()} · {r.semester ? `${r.semester}, SY ${r.school_year}` : 'No semester given'} · <Badge s={r.status} /></small></p>
      <div className="pills noprint"><button type="button" className={tab === 'details' ? 'on' : ''} onClick={() => setTab('details')}><i className="fa-solid fa-clipboard-list" /> Details</button>
        <button type="button" className={tab === 'preview' ? 'on' : ''} onClick={() => setTab('preview')}><i className="fa-solid fa-file-lines" /> Preview of the {isCOG ? 'Copy of Grades' : 'Registration Form'}</button></div>
      {tab === 'preview' ? <div className="paperwrap" style={{ maxHeight: '60vh', overflow: 'auto' }}>
        {isCOG ? <CogDocument p={r} r={{ ...r, doc_no: docNo, issued_on: issued || r.issued_on }} grades={d.grades} />
          : <CorDocument p={r} r={{ ...r, fees: feeObj(), doc_no: docNo, issued_on: issued || r.issued_on }} subjects={d.subjects} />}</div> : <>
      {isCOG ? <>
        <b>Grades on record</b>
        <table><thead><tr><th>Code</th><th>Subject</th><th>Units</th><th>Prelim</th><th>Midterm</th><th>Final</th><th>Completion</th><th>Final grade</th><th>Remarks</th></tr></thead><tbody>
          {d.grades.map((g: any) => <tr key={g.subject_code}><td>{g.subject_code}</td><td>{g.subject_title}</td><td>{g.units}</td><td>{g.prelim ?? '—'}</td><td>{g.midterm ?? '—'}</td><td>{g.final ?? '—'}</td><td>{g.completion ?? '—'}</td><td><b>{g.final_grade ?? '—'}</b></td><td>{g.remarks || '—'}</td></tr>)}
          {!d.grades.length && <tr><td colSpan={9}>No submitted grades for this student in this term yet.</td></tr>}</tbody></table>
      </> : <>
        <b>Enrolled subjects{r.semester ? ` — ${r.semester}` : ''}</b>
        <table><thead><tr><th>Code</th><th>Subject</th><th>Units</th><th>Schedule</th><th>Teacher</th></tr></thead><tbody>
          {d.subjects.map((s: any) => <tr key={s.subject_code}><td>{s.subject_code}</td><td>{s.subject_title}</td><td>{s.units}</td><td><small>{[s.days, s.time_slot, s.room].filter(Boolean).join(' · ') || '—'}</small></td><td>{s.teacher_name || '—'}</td></tr>)}
          {!d.subjects.length && <tr><td colSpan={5}>No enrolled subjects found for this semester.</td></tr>}</tbody></table>
        {!!units && <p><b>Total units: {units}</b></p>}
        <b style={{ display: 'block', marginTop: 10 }}>Assessment <small style={{ fontWeight: 400 }}>· from the student's information (editable here)</small></b>
        <div style={{ marginTop: 6 }}><FeeFields value={fees} onChange={setFees} /></div>
      </>}
      <div className="form" style={{ marginTop: 10 }}>
        <div><label>{isCOG ? 'CGNo.' : 'RF No.'} (automatic if left blank)</label><input value={docNo} maxLength={30} onChange={e => setDocNo(e.target.value)} placeholder="e.g. 26-45745" /></div>
        <div><label>{isCOG ? 'Date on the form' : 'Enrolled date (stamp)'}</label><input type="date" value={issued} onChange={e => setIssued(e.target.value)} /></div></div>
      </>}
      {r.status !== 'pending' && <p>{r.status === 'rejected' && r.remarks ? <>Rejected. Reason: {r.remarks}</> : <>This request was already {r.status}.</>}</p>}
      {r.status === 'approved' && <div className="row noprint"><button className="sec" disabled={busy} onClick={saveDetails}><i className="fa-solid fa-floppy-disk" /> Save details</button>{msg && <span className="okmsg" style={{ margin: 0 }}>{msg}</span>}</div>}
      {r.status === 'pending' && (rejecting
        ? <div style={{ marginTop: 12 }}><label>Reason for rejection (the student will be notified)</label>
            <input value={reason} onChange={e => setReason(e.target.value)} maxLength={300} placeholder="e.g. Unpaid balance, please see the cashier" autoFocus />
            <div className="row" style={{ marginTop: 10 }}><button className="bad" disabled={busy} onClick={() => decide('rejected')}>Confirm rejection</button>
              <button className="sec" onClick={() => { setRejecting(false); setErr(''); }}>Cancel</button></div></div>
        : <div className="row" style={{ marginTop: 14 }}><button disabled={busy} onClick={() => decide('approved')}>Approve</button>
            <button className="bad" onClick={() => setRejecting(true)}>Reject…</button></div>)}
    </>}
    {err && <div className="err">{err}</div>}
  </div></div>;
}

function Admin() {
  const term = useTerm();
  const [reqTab, setReqTab] = useState<'docs' | 'cred'>('docs'); const [rf, setRf] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all'); const [rt, setRt] = useState('all'); const [rnew, setRnew] = useState(true); const [credPending, setCredPending] = useState(0);
  const [tab, setTab] = useState('Dashboard'); const [stats, setStats] = useState<any>({});
  useEffect(() => { api('/admin/credentials').then(d => setCredPending(d.rows.filter((r: any) => r.status === 'pending').length)).catch(() => {}); }, [tab, reqTab]);
  const [students, setStudents] = useState<any[]>([]); const [teachers, setTeachers] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]); const [reqs, setReqs] = useState<any[]>([]);
  const [sf, setSf] = useState<any>({}); const [tf, setTf] = useState<any>({}); const [assign, setAssign] = useState<any>(null); const [assessFor, setAssessFor] = useState<any>(null); const [picked, setPicked] = useState<number[]>([]);
  const [err, setErr] = useState(''); const [ok, setOk] = useState('');
  const [reviewId, setReviewId] = useState<number | null>(null);
  const load = async () => {
    try {
      setStats(await api('/admin/stats')); setStudents(await api('/admin/students'));
      setTeachers(await api('/admin/teachers')); setSubjects(await api('/admin/subjects')); setReqs(await api('/admin/requests'));
    } catch (x: any) { setErr('Cannot reach the server: ' + x.message); }
  };
  useEffect(() => { load(); }, []);
  const save = (path: string, f: any, reset: () => void) => async (e: FormEvent) => {
    e.preventDefault(); setErr(''); setOk('');
    try {
      const r = await api(path, 'POST', f); reset();
      setOk(r.enrolled !== undefined ? `Saved. Enrolled in ${r.enrolled} subject(s).` : 'Saved.'); load();
    } catch (x: any) { setErr(x.message); }
  };
  const resetPw = async (code: string) => {
    if (confirm('Reset password of ' + code + ' to their ID?')) { await api('/admin/reset-password/' + code, 'POST'); alert('Password reset. They can log in with their ID.'); }
  };
  const del = async (path: string, name: string) => { if (confirm('Delete ' + name + '?')) { await api(path, 'DELETE'); load(); } };
  const inp = (f: any, set: (v: any) => void, k: string, label: string, req = true) =>
    <div><label>{label}</label><input value={f[k] || ''} required={req} minLength={k === 'password' ? 6 : undefined} onChange={e => set({ ...f, [k]: e.target.value })} /></div>;
  const user: User = JSON.parse(sessionStorage.getItem('user')!);
  const reqGroups = groupByDay<any>(reqs.filter(r => (rf === 'all' || r.status === rf) && (rt === 'all' || r.type === rt)), r => r.created_at, rnew);
  const title = tab === 'System Setup' ? '' : tab === 'Academic Calendar' ? 'Academic Calendar (shown to students)' : tab === 'Announcements' ? 'Announcements (shown to students)' : tab === 'Release Schedule' ? 'Release Schedule of Academic Credentials' : tab === 'Requests' ? 'Requests' : tab === 'Evaluations' ? 'Teacher Evaluation Report (Anonymous)'
    : tab === 'Add/Remove Subject' ? 'Add / Remove Subject' : tab === 'Dashboard' ? 'Dashboard' : tab + ' Management';
  const year = sf.year_level || YEARS[0]; const sem = term?.active?.semester || SEMESTERS[0];   // locked to the active term
  const studentPayload = { ...sf, fees: feesToNumbers(sf.fees || {}), year_level: year, semester: sem, password: sf.password ?? sf.student_id ?? '', subject_ids: picked };
  const teacherPayload = { ...tf, position: tf.position || 'Instructor', password: tf.password ?? tf.teacher_id ?? '' };
  const sortedTeachers = [...teachers].sort((a, b) =>
    String(a.department).localeCompare(String(b.department)) ||
    String(a.last_name || a.full_name).localeCompare(String(b.last_name || b.full_name)) ||
    String(a.first_name || '').localeCompare(String(b.first_name || '')));

  return <Shell user={user} tabs={['Dashboard', 'Students', 'Teachers', 'Add/Remove Subject', 'Evaluations', 'Requests', 'Release Schedule', 'Academic Calendar', 'Announcements', 'System Setup']} tab={tab}
    setTab={t => { setErr(''); setOk(''); setTab(t); }} onLogout={logout} bell={<AdminBell reqs={reqs} onOpen={t => { setReqTab(t); setTab('Requests'); }} />}>
    <h2>{title}</h2>

    {tab === 'Dashboard' && <>
      {err && <div className="err">{err}</div>}
      <AdminDashboard stats={stats} students={students} teachers={teachers} subjects={subjects} reqs={reqs} go={setTab} />
    </>}

    {tab === 'Students' && <>
      <form className="panel" onSubmit={save('/admin/students', studentPayload, () => { setSf({}); setPicked([]); })}>
        <div className="form">
          {inp(sf, setSf, 'student_id', 'Student ID')}
          {inp(sf, setSf, 'last_name', 'Last name')}
          {inp(sf, setSf, 'first_name', 'First name')}
          {inp(sf, setSf, 'middle_name', 'Middle name', false)}
          <div><label>Course</label><select required value={sf.course || ''} onChange={e => setSf({ ...sf, course: e.target.value })}>
            <option value="">Select course</option>{COURSES.map(c => <option key={c}>{c}</option>)}</select></div>
          <div><label>Year level</label><select value={year} onChange={e => setSf({ ...sf, year_level: e.target.value })}>
            {YEARS.map(y => <option key={y}>{y}</option>)}</select></div>
          <div><label>Active term</label><div className="termlock sm"><i className="fa-solid fa-lock" aria-hidden="true" /> {term?.active ? term.active.label : '…'}</div></div>
          <div><label>Login password (min 6)</label><input required minLength={6} value={sf.password ?? sf.student_id ?? ''} onChange={e => setSf({ ...sf, password: e.target.value })} /></div>
        </div>
        <SubjectPicker subjects={subjects} course={sf.course || ''} year={year} sem={sem} picked={picked} setPicked={setPicked} />
        <div className="subjbox" style={{ background: '#fffdf3' }}>
          <b><i className="fa-solid fa-peso-sign" /> Assessment <small style={{ fontWeight: 400 }}>· {term?.active?.label || ''} · printed on the student's COR automatically</small></b>
          <div style={{ marginTop: 8 }}><FeeFields value={sf.fees || {}} onChange={v => setSf({ ...sf, fees: v })} /></div>
        </div>
        <div style={{ marginTop: 14 }}><button>Add student</button></div>
        <small style={{ display: 'block', marginTop: 8 }}>The login password is filled in with the Student ID (you can change it). Untick any subject the student should not take.</small>
      </form>
      {err && <div className="err">{err}</div>}{ok && <div style={{ color: '#13632f', marginTop: 10 }}>{ok}</div>}
      <div className="panel"><table><thead><tr><th>Student ID</th><th>Full name</th><th>Course</th><th>Year</th><th>Assessment</th><th /></tr></thead><tbody>
        {students.map(s => <tr key={s.id}><td>{s.student_id}</td><td>{s.full_name}</td><td>{s.course}</td><td>{s.year_level}</td>
          <td>{s.total_assessment != null ? '₱' + Number(s.total_assessment).toLocaleString('en-US', { minimumFractionDigits: 2 }) : <small>Not set</small>}</td>
          <td className="row"><button className="sm" onClick={() => setAssessFor(s)}><i className="fa-solid fa-peso-sign" /> Assessment</button><button className="sec sm" onClick={() => resetPw(s.student_id)}>Reset password</button>
            <button className="bad sm" onClick={() => del('/admin/students/' + s.student_id, s.full_name)}>Delete</button></td></tr>)}
        {!students.length && <tr><td colSpan={6}>No students yet. Add one above; their ID and the password become their login.</td></tr>}
      </tbody></table></div>
      {assessFor && <AssessmentModal student={assessFor} onClose={() => setAssessFor(null)} onSaved={load} />}
    </>}

    {tab === 'Teachers' && <>
      <form className="panel form" onSubmit={save('/admin/teachers', teacherPayload, () => setTf({}))}>
        {inp(tf, setTf, 'teacher_id', 'Teacher ID')}
        {inp(tf, setTf, 'last_name', 'Last name')}
        {inp(tf, setTf, 'first_name', 'First name')}
        {inp(tf, setTf, 'middle_name', 'Middle name', false)}
        <div><label>Department</label><select required value={tf.department || ''} onChange={e => setTf({ ...tf, department: e.target.value })}>
          <option value="">Select department</option>{DEPARTMENTS.map(d => <option key={d}>{d}</option>)}</select></div>
        <div><label>Position</label><select required value={tf.position || 'Instructor'} onChange={e => setTf({ ...tf, position: e.target.value })}>
          {POSITIONS.map(p => <option key={p}>{p}</option>)}</select></div>
        <div><label>Login password (min 6)</label><input required minLength={6} value={tf.password ?? tf.teacher_id ?? ''} onChange={e => setTf({ ...tf, password: e.target.value })} /></div>
        <button>Add teacher</button>
      </form>
      <p><small>The login password is filled in with the Teacher ID (you can change it). Teachers are listed alphabetically by department, then by name.</small></p>
      {err && <div className="err">{err}</div>}{ok && <div style={{ color: '#13632f', marginTop: 10 }}>{ok}</div>}
      <div className="panel"><table><thead><tr><th>Teacher ID</th><th>Full name</th><th>Position</th><th>Subjects handled</th><th /></tr></thead><tbody>
        {sortedTeachers.map((s, i) => <Fragment key={s.id}>
          {(i === 0 || sortedTeachers[i - 1].department !== s.department) &&
            <tr><td colSpan={5} style={{ background: 'var(--g1)', fontWeight: 700, color: 'var(--g9)' }}>{s.department}</td></tr>}
          <tr><td>{s.teacher_id}</td><td>{s.full_name}</td><td>{s.position}</td>
            <td>{(() => { const n = subjects.filter(x => x.teacher_id === s.teacher_id || (!x.teacher_id && x.teacher_name === s.full_name)).length; return <span className={'chip' + (n ? '' : ' none')}>{n} subject(s)</span>; })()}</td>
            <td className="row"><button className="sm" onClick={() => setAssign(s)}>Assign subjects</button><button className="sec sm" onClick={() => resetPw(s.teacher_id)}>Reset password</button>
              <button className="bad sm" onClick={() => del('/admin/teachers/' + s.teacher_id, s.full_name)}>Delete</button></td></tr>
        </Fragment>)}
        {!teachers.length && <tr><td colSpan={5}>No teachers yet.</td></tr>}
      </tbody></table></div>
      {assign && <AssignSubjects teacher={assign} subjects={subjects} onClose={() => setAssign(null)} onSaved={load} />}
    </>}

    {tab === 'System Setup' && <SystemSetup />}
    {tab === 'Release Schedule' && <ReleaseSchedule />}
    {tab === 'Academic Calendar' && <AdminCalendar />}
    {tab === 'Announcements' && <AdminAnnouncements />}
    {tab === 'Add/Remove Subject' && <SubjectsModule subjects={subjects} teachers={teachers} onChange={load} />}
    {tab === 'Evaluations' && <EvalReport path="/admin/evaluations" />}

    {tab === 'Requests' && <div className="pills noprint">
      <button type="button" className={reqTab === 'docs' ? 'on' : ''} onClick={() => setReqTab('docs')}><i className="fa-solid fa-file-lines" /> COR / COG <small>{reqs.filter(r => r.status === 'pending').length}</small></button>
      <button type="button" className={reqTab === 'cred' ? 'on' : ''} onClick={() => setReqTab('cred')}><i className="fa-solid fa-graduation-cap" /> Academic Credentials <small>{credPending}</small></button></div>}
    {tab === 'Requests' && reqTab === 'cred' && <AdminCredentials />}
    {tab === 'Requests' && reqTab === 'docs' && <>
      <div className="reqbar noprint">
        <div className="pills" style={{ margin: 0 }}>{(['all', 'pending', 'approved', 'rejected'] as const).map(f => <button type="button" key={f} className={rf === f ? 'on' : ''} onClick={() => setRf(f)}>
          {f[0].toUpperCase() + f.slice(1)} <small>{reqs.filter(r => (f === 'all' || r.status === f) && (rt === 'all' || r.type === rt)).length}</small></button>)}</div>
        <select value={rt} onChange={e => setRt(e.target.value)} aria-label="Filter by document" style={{ maxWidth: 190 }}><option value="all">All documents</option><option value="COR">COR only</option><option value="COG">COG only</option></select>
        <button type="button" className="sec sm" onClick={() => setRnew(!rnew)} title="Change the order of the dates"><i className={'fa-solid ' + (rnew ? 'fa-arrow-down-wide-short' : 'fa-arrow-up-short-wide')} /> {rnew ? 'Newest first' : 'Oldest first'}</button>
      </div>
      <div className="panel"><table><thead><tr><th>Student</th><th>Document</th><th>Semester / School year</th><th>Time requested</th><th>Status</th><th>Action</th></tr></thead><tbody>
        {reqGroups.map(g => <Fragment key={g.key}>
          <tr className="dategrp"><td colSpan={6}><i className="fa-solid fa-calendar-day" /> {dayLabel(g.key)} <span className="chip">{g.items.length} request{g.items.length === 1 ? '' : 's'}</span></td></tr>
          {g.items.map(r => <tr key={r.id}><td>{r.full_name}<br /><small>{r.student_id} · {r.course}</small></td><td><b>{r.type}</b></td>
            <td>{r.semester ? <>{r.semester}<br /><small>SY {r.school_year}</small></> : '—'}</td>
            <td>{new Date(r.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</td><td><Badge s={r.status} />{r.remarks && <small> {r.remarks}</small>}</td>
            <td><button className={r.status === 'pending' ? 'sm' : 'sec sm'} onClick={() => setReviewId(r.id)}>{r.status === 'pending' ? 'Review' : 'View'}</button></td></tr>)}
        </Fragment>)}
        {!reqGroups.length && <tr><td colSpan={6}>{reqs.length ? 'No requests match these filters.' : 'No requests yet.'}</td></tr>}
      </tbody></table></div></>}
    {reviewId !== null && <ReviewModal id={reviewId} onClose={() => setReviewId(null)} onDone={() => { setReviewId(null); load(); }} />}
  </Shell>;
}

function Teacher() {
  const term = useTerm();
  const [tab, setTab] = useState('My Classes');
  const user: User = JSON.parse(sessionStorage.getItem('user')!);

  return <Shell user={user} tabs={['My Classes', 'Grade Management', 'My Evaluation']} tab={tab} setTab={setTab} onLogout={logout}>
    {tab === 'My Classes' && <TeacherClasses />}
    {tab === 'My Evaluation' && <><h2>My Evaluation Report</h2><EvalReport path="/teacher/evaluations" /></>}

    {tab === 'Grade Management' && <TeacherGrades />}
  </Shell>;
}

// Turns a certificate into a PNG. Phones: share sheet (Save Image / Gallery). Computers: downloads the file.
async function saveAsImage(el: HTMLElement | null, name: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (!el) throw new Error('Nothing to save');
  const html2canvas = (await import('html2canvas')).default;   // loaded only when needed
  const canvas = await html2canvas(el, {
    scale: 3, backgroundColor: '#ffffff', useCORS: true,
    onclone: d => { const c = d.querySelector('[data-doc]') as HTMLElement | null; if (c) { c.style.width = '760px'; c.style.maxWidth = 'none'; } },
  });
  const blob: Blob = await new Promise((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error('Could not create image')), 'image/png'));
  const file = new File([blob], name + '.png', { type: 'image/png' });
  const nav: any = navigator;
  if (nav.canShare && nav.canShare({ files: [file] })) {
    try { await nav.share({ files: [file], title: name }); return 'shared'; }
    catch (e: any) { if (e && e.name === 'AbortError') return 'cancelled'; /* otherwise fall back to download */ }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name + '.png';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return 'downloaded';
}

function Student() {
  const [tab, setTab] = useState('Dashboard'); const [me, setMe] = useState<any>({}); const [reqs, setReqs] = useState<any[]>([]);
  const [grades, setGrades] = useState<any[] | null>(null); const [doc, setDoc] = useState<any>(null); const [sel, setSel] = useState<any>(null); const [err, setErr] = useState(''); const [ok, setOk] = useState('');
  const [sem, setSem] = useState(''); const [sy, setSy] = useState(''); const termInfo = useTerm();
  useEffect(() => { if (termInfo?.active && !sem) { setSem(termInfo.active.semester); setSy(termInfo.active.school_year); } }, [termInfo]);
  const docRef = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false); const [saveMsg, setSaveMsg] = useState('');
  const saveDoc = async (type: string) => {
    setSaveMsg(''); setSaving(true);
    try {
      const name = `${type}_${me.student_id}_${sel?.school_year || ''}_${String(sel?.semester || '').replace(/\s+/g, '')}`.replace(/_+$/, '');
      const how = await saveAsImage(docRef.current, name);
      setSaveMsg(how === 'shared' ? 'On your phone, choose “Save Image” (iPhone) or your Gallery / Photos app to keep it.'
        : how === 'downloaded' ? 'Saved! Look in your Downloads folder.' : '');
    } catch { setSaveMsg('Could not save the image. Please try Print instead.'); }
    setSaving(false);
  };
  const load = async () => {
    try { setMe(await api('/student/me')); setReqs(await api('/student/requests')); }
    catch (x: any) { setErr('Cannot load your data: ' + x.message); }
  };
  useEffect(() => { load(); }, []);
  const ask = async (type: string) => {
    setErr(''); setOk('');
    if (!sem) return setErr('Please choose a semester first.');
    if (!sy) return setErr('Please choose a school year first.');
    try { await api('/student/requests', 'POST', { type, semester: sem, school_year: sy }); setOk(`${type} request sent for ${sem}, SY ${sy}.`); load(); }
    catch (x: any) { setErr(x.message); }
  };
  const view = async (r: any) => {
    setErr(''); setSaveMsg('');
    try { setDoc(await api((r.type === 'COG' ? '/student/cog?request=' : '/student/cor?request=') + r.id)); setSel(r); setTab(r.type); } catch (x: any) { setErr(x.message); }
  };
  const latest = (t: string) => reqs.find(r => r.type === t && r.status === 'approved');   // newest first from the server
  const go = (t: string) => {
    if (t === 'COR' || t === 'COG') { const r = latest(t); if (r) view(r); else { setErr(''); setSel(null); setDoc(null); setSaveMsg(''); setTab(t); } }
    else { setErr(''); setOk(''); setTab(t); }
  };
  const gwa = grades && grades.length
    ? (grades.reduce((a: number, g: any) => a + (Number(g.midterm) + Number(g.final)) / 2 * Number(g.units), 0)
      / grades.reduce((a: number, g: any) => a + Number(g.units), 0)).toFixed(2)
    : '–';
  const user: User = JSON.parse(sessionStorage.getItem('user')!);
  const term = sel && sel.semester ? `${sel.semester}, SY ${sel.school_year}` : '';
  const head = (t: string) => <>
    <img src="/logo.png" alt="ESTI logo" style={{ width: 80, display: 'block', margin: '0 auto 8px' }} />
    <h3>EDUCATIONAL SYSTEMS TECHNOLOGICAL INSTITUTE</h3><p>Murallon, Boac, Marinduque</p>
    <h3 style={{ margin: '10px 0' }}>{t}</h3>
    {term && <p><b>{term}</b></p>}
    <p><b>{me.full_name}</b> · {me.student_id} · {me.course} · {me.year_level}</p><br />
  </>;
  const tabs = ['Dashboard', 'Requests', 'My Subjects', 'Evaluation'];
  const subs = { Requests: ['COR', 'COG', 'Academic Credentials'] };
  const labels = { COR: 'COR (Certificate of Registration)', COG: 'COG (Certificate of Grades)' };

  return <Shell user={user} tabs={tabs} subs={subs} labels={labels} tab={tab} setTab={go} onLogout={logout} bell={<StudentBell onOpen={t => go(t === 'cred' ? 'Academic Credentials' : 'Requests')} />}>
    {err && tab !== 'Requests' && <div className="err">{err}</div>}

    {tab === 'Requests' && <>
      <h2>My document requests</h2>
      <div className="panel">
        <div className="form">
          <div style={{ gridColumn: 'span 2' }}><label>Semester and school year</label><select value={sem + '|' + sy} onChange={e => { const [a, b] = e.target.value.split('|'); setSem(a); setSy(b); }}>
            {(termInfo?.terms || []).map(t => <option key={t.id} value={t.semester + '|' + t.school_year}>{t.label}{t.is_active ? ' (current)' : ''}</option>)}</select></div>
          <button onClick={() => ask('COR')}>Request COR</button>
          <button onClick={() => ask('COG')}>Request COG</button>
        </div>
        <small>COR = Certificate of Registration · COG = Certificate of Grades. Choose the semester and school year you are requesting for.</small>
      </div>
      {err && <div className="err">{err}</div>}{ok && <div style={{ color: '#13632f', marginBottom: 10 }}>{ok}</div>}
      <div className="panel"><table><thead><tr><th>Document</th><th>Semester</th><th>School year</th><th>Requested</th><th>Status</th><th /></tr></thead><tbody>
        {reqs.map(r => <tr key={r.id}><td>{r.type}</td><td>{r.semester || '—'}</td><td>{r.school_year || '—'}</td>
          <td>{new Date(r.created_at).toLocaleDateString()}</td>
          <td><Badge s={r.status} />{r.remarks && <small> {r.remarks}</small>}</td>
          <td>{r.status === 'approved' && <button className="sm" onClick={() => view(r)}>View / print</button>}</td></tr>)}
        {!reqs.length && <tr><td colSpan={6}>No requests yet. Choose a semester and school year, then tap “Request COR” or “Request COG”.</td></tr>}
      </tbody></table></div>
    </>}

    {tab === 'Dashboard' && <StudentDashboard />}
    {tab === 'My Subjects' && <MySubjects />}
    {tab === 'Academic Credentials' && <StudentCredentials />}
    {tab === 'Evaluation' && <StudentEval />}

    {tab === 'COR' && !(sel && doc) && <>
      <h2>COR (Certificate of Registration)</h2>
      <div className="panel">
        {reqs.some(r => r.type === 'COR' && r.status === 'pending')
          ? <p>Your COR request is <b>pending</b>. It will appear here once the Registrar approves it.</p>
          : <p>You don't have an approved COR yet. Request one from the Requests page.</p>}
        <button onClick={() => go('Requests')}>Go to Requests</button>
      </div></>}

    {tab === 'COR' && sel && doc && doc.subjects && <>
      <div className="paperwrap" data-doc ref={docRef}><CorDocument p={doc.student} r={doc.request} subjects={doc.subjects} /></div>
      <div className="row noprint" style={{ marginTop: 12, flexWrap: 'wrap' }}>
        <button disabled={saving} onClick={() => saveDoc('COR')}>{saving ? 'Saving…' : '📥 Save as image'}</button>
        <button className="sec" onClick={() => window.print()}>Print</button></div>
      {saveMsg && <p className="noprint"><small>{saveMsg}</small></p>}
    </>}

    {tab === 'COG' && !(sel && doc) && <>
      <h2>COG (Certificate of Grades)</h2>
      <div className="panel">
        {reqs.some(r => r.type === 'COG' && r.status === 'pending')
          ? <p>Your COG request is <b>pending</b>. It will appear here once the Registrar approves it.</p>
          : <p>You don't have an approved COG yet. Request one from the Requests page.</p>}
        <button onClick={() => go('Requests')}>Go to Requests</button>
      </div></>}

    {tab === 'COG' && sel && doc && doc.grades && <>
      <div className="paperwrap" data-doc ref={docRef}><CogDocument p={doc.student} r={doc.request} grades={doc.grades} /></div>
      <div className="row noprint" style={{ marginTop: 12, flexWrap: 'wrap' }}>
        <button disabled={saving} onClick={() => saveDoc('COG')}>{saving ? 'Saving…' : '📥 Save as image'}</button>
        <button className="sec" onClick={() => window.print()}>Print official report</button></div>
      {saveMsg && <p className="noprint"><small>{saveMsg}</small></p>}
    </>}
  </Shell>;
}

function logout() { sessionStorage.clear(); location.reload(); }

export default function App() {
  const [user, setUser] = useState<User | null>(() => { localStorage.removeItem('token'); localStorage.removeItem('user');   // forget logins saved by older versions
    try { return JSON.parse(sessionStorage.getItem('user') || 'null'); } catch { return null; } });
  if (!user) return <Login onLogin={setUser} />;
  return user.role === 'admin' ? <Admin /> : user.role === 'teacher' ? <Teacher /> : <Student />;
}