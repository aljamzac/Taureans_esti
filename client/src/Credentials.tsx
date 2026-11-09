import { useState, useEffect, Fragment, FormEvent, CSSProperties } from 'react';
import { groupByDay, dayLabel } from './dateGroups';
import { api } from './api';

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStr = () => ymd(new Date());
const fmtDate = (s?: string | null) => { if (!s) return '—'; const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }); };
const peso = (n: number | string) => '₱' + Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const St = ({ s }: { s: string }) => <span className={'badge ' + s}>{s}</span>;
const st = (i: number) => ({ '--i': i } as CSSProperties);
const label = (r: any, i: string) => i === 'Others' && r.other_text ? `Others: ${r.other_text}` : i;
const printForm = () => { document.body.classList.add('printing-form'); try { window.print(); } finally { document.body.classList.remove('printing-form'); } };
const Release = ({ r }: { r: any }) => r.status !== 'approved' ? <>—</>
  : r.released_at ? <b style={{ color: '#13632f' }}>Released {fmtDate(r.released_at)}</b>
  : r.release_date ? (r.release_date <= todayStr() ? <b style={{ color: '#13632f' }}>Ready for release</b> : <>{fmtDate(r.release_date)}</>)
  : <span className="tba">To be scheduled by the Registrar</span>;

// Progress of a request: submitted > verified > release scheduled > released
function Tracker({ r }: { r: any }) {
  const steps = [['Submitted', true, 'fa-paper-plane'], ['Verified', r.status === 'approved', 'fa-clipboard-check'], ['Release scheduled', !!r.release_date && r.status === 'approved', 'fa-calendar-check'], ['Released', !!r.released_at, 'fa-box-open']] as const;
  const cur = steps.filter(s => s[1]).length - 1;
  return <div className="trk" aria-label="Progress of your request">{steps.map(([t, on, ic], i) => <div key={t} className={'trkstep' + (on ? ' on' : '') + (i === cur ? ' cur' : '')}><span><i className={'fa-solid ' + ic} aria-hidden="true" /></span>{t}</div>)}</div>;
}

// Shown right after a request is sent
function SubmittedDialog({ onClose }: { onClose: () => void }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);
  return <div className="modalshade" onClick={onClose}><div className="submitdlg" role="dialog" aria-label="Request submitted" onClick={e => e.stopPropagation()}>
    <div className="sdcheck"><i className="fa-solid fa-circle-check" aria-hidden="true" /></div>
    <h3>Request Submitted!</h3>
    <p className="sdsub">Your request has been successfully submitted.</p>
    <div className="sdrule" />
    <b>What happens next?</b>
    <ol><li>The Registrar's Office will review and verify your request.</li><li>Your request will undergo processing.</li><li>You will receive a notification once your requested credentials are ready for release.</li></ol>
    <span className="sdbadge">Pending Verification</span>
    <button type="button" className="sdok" autoFocus onClick={onClose}>OK, Got It</button>
  </div></div>;
}

const REASONS = ['Unsettled account or balance (see the Cashier)', 'Incomplete requirements', 'Clearance not completed (Librarian / Department Head / Cashier)',
  'Incorrect or incomplete information on the form', 'Requested date is not available', 'Not yet eligible for the requested credential'];
const reasonList = (t?: string | null) => String(t || '').split('\n').map(x => x.trim()).filter(Boolean);

const CERTS = ['Official Transcript of Records', 'Diploma', 'List of Graduates', 'Basic Safety Course Certificate/Marine', 'Certificate of Grades',
  'OJT Certificate/Marine', 'Certificate of Graduation', 'Certificate of Good Moral', 'Authentication of Credentials', 'Others'];

// The paper form (ESTI-REG007) as a printable page. Used by the student and by the admin.
export function CredForm({ r, p }: { r: any; p: any }) {
  const line = (v: any) => <span className="cfval">{v || '\u00a0'}</span>;
  const sign = (name: string, ok: boolean) => <div className="cfsign">{ok ? <b className="cfok">✓ Cleared</b> : <b>&nbsp;</b>}<div className="cfrule" />{name}</div>;
  return <div className="credform">
    <div className="cfrev">REVISION 1 - 29MAY2001</div>
    <div className="cfhead">Office of the Registrar<br /><b>Educational Systems Technological Institute</b><br />Murallon, Boac, Marinduque</div>
    <div className="cftitle">GRADUATES REQUEST FOR<br />ACADEMIC CREDENTIALS FORM</div>
    <div className="cfrow"><span>NAME:</span>{line(`${p.last_name || ''}, ${p.first_name || ''} ${p.middle_name || ''}`.trim())}</div>
    <div className="cfsub"><span>Lastname</span><span>Firstname</span><span>Middlename</span></div>
    <div className="cfgrid">
      <div className="cfrow"><span>Student's Number:</span>{line(p.student_id || r.student_id)}</div>
      <div className="cfrow"><span>Last Attendance in School</span>{line(r.last_attendance)}</div>
      <div className="cfrow"><span>Course</span>{line(p.course)}</div>
      <div className="cfrow"><span>Tel. Number(s)</span>{line(r.tel)}</div>
      <div className="cfrow full"><span>Address:</span>{line(r.address)}</div>
      <div className="cfrow"><span>Date Applied :</span>{line(fmtDate(r.created_at))}</div>
      <div className="cfrow"><span>Preferred Date :</span>{line(fmtDate(r.reservation_date))}</div>
    </div>
    <p className="cfwish">I wish to obtain the following credentials:</p>
    <div className="cfsig"><div className="cfrule" />Signature of Applicant<br /><small>{p.full_name || `${p.first_name || ''} ${p.last_name || ''}`} (submitted online)</small></div>
    <div className="cfcols"><b>CERTIFICATE REQUESTED:</b><b>ASSESSMENT:</b></div>
    {CERTS.map(c => { const on = (r.items || []).includes(c); return <div className="cfcert" key={c}>
      <span>{on ? '☑' : '☐'} {c === 'Others' && on && r.other_text ? <>Others <u>{r.other_text}</u></> : c}</span>
      <span className="cfamt">{on && r.fees?.[c] ? peso(r.fees[c]) : '\u00a0'}</span></div>; })}
    <div className="cfcert total"><span>TOTAL</span><span className="cfamt">{r.total ? peso(r.total) : '\u00a0'}</span></div>
    <div className="cfclear"><b className="cfu">CLEARANCES</b>
      <div className="cfsigns">{sign('School Librarian', !!r.clear_librarian)}{sign('Department Head', !!r.clear_head)}{sign('Cashier', !!r.clear_cashier)}</div></div>
    <div className="cffoot"><span>O.R. Number: {line(r.or_number)}</span><span>Date Issued {line(fmtDate(r.date_issued))}</span><span>To be Released on {line(r.status === 'approved' ? fmtDate(r.release_date) : '')}</span></div>
    <div className="cfsig" style={{ marginTop: 26 }}><div className="cfrule" />RECEIVING CLERK</div>
    <div className="cfcopy"><div>School's Copy<br /><b>ESTI-REG007</b></div><div>GRAC No. {line(r.grac_no)}</div></div>
  </div>;
}

// Small calendar for reserving a date: weekdays only, from the earliest date, not on fully booked days
function ReserveCalendar({ value, min, full, onPick }: { value: string; min: string; full: string[]; onPick: (d: string) => void }) {
  const [m, setM] = useState(() => { const [y, mo] = (value || min).split('-').map(Number); return new Date(y, mo - 1, 1); });
  const first = m.getDay(); const days = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
  const cells: (string | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => `${m.getFullYear()}-${pad(m.getMonth() + 1)}-${pad(i + 1)}`)];
  const bad = (d: string) => { const w = new Date(d + 'T00:00:00').getDay(); return d < min || w === 0 || w === 6 || full.includes(d); };
  return <div className="rescal">
    <div className="calhead"><button type="button" className="sec sm" onClick={() => setM(new Date(m.getFullYear(), m.getMonth() - 1, 1))} aria-label="Previous month"><i className="fa-solid fa-chevron-left" /></button>
      <b>{m.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</b>
      <button type="button" className="sec sm" onClick={() => setM(new Date(m.getFullYear(), m.getMonth() + 1, 1))} aria-label="Next month"><i className="fa-solid fa-chevron-right" /></button></div>
    <div className="calgrid">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => <div key={d} className="caldow">{d}</div>)}
      {cells.map((d, i) => d === null ? <div key={'x' + i} /> : <button type="button" key={d} disabled={bad(d)} style={st(i)} aria-pressed={d === value}
        className={'calday resday' + (d === value ? ' picked' : '') + (!bad(d) ? ' free' : '')} onClick={() => onPick(d)}><span>{Number(d.slice(8))}</span></button>)}</div>
    <div className="callegend"><span><u style={{ background: '#1e7a43' }} />Available</span><span><u style={{ background: '#c0392b' }} />Not available (weekend, too soon or fully booked)</span></div>
  </div>;
}

// Student: fill in the credentials form, reserve a date, then track the request
export function StudentCredentials() {
  const [info, setInfo] = useState<any>(null); const [list, setList] = useState<any[]>([]);
  const [picked, setPicked] = useState<string[]>([]); const [other, setOther] = useState(''); const [purpose, setPurpose] = useState('');
  const [last, setLast] = useState(''); const [tel, setTel] = useState(''); const [address, setAddress] = useState(''); const [date, setDate] = useState(''); const [agree, setAgree] = useState(false);
  const [err, setErr] = useState(''); const [done, setDone] = useState(false); const [busy, setBusy] = useState(false); const [view, setView] = useState<any>(null);
  const load = () => Promise.all([api('/student/credential-items'), api('/student/credentials')]).then(([c, l]) => { setInfo(c); setList(l); }).catch((x: any) => setErr(x.message));
  useEffect(() => { load(); }, []);
  if (!info) return <><h2>Academic Credentials Request</h2>{err ? <div className="err">{err}</div> : <div className="skel panel" />}</>;

  const p = info.profile || {}; const min = ymd(new Date(Date.now() + info.days * 864e5));
  const pending = new Set<string>(list.filter(r => r.status === 'pending').flatMap(r => r.items));
  const toggle = (i: string) => setPicked(picked.includes(i) ? picked.filter(x => x !== i) : [...picked, i]);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(''); setDone(false);
    if (!picked.length) return setErr('Please check at least one credential.');
    if (picked.includes('Others') && !other.trim()) return setErr('Please write the other credential you need.');
    if (!last.trim() || !tel.trim() || !address.trim()) return setErr('Please fill in last attendance in school, telephone number and address.');
    if (!date) return setErr('Please choose a preferred date on the calendar.');
    if (!agree) return setErr('Please tick the box to confirm your signature.');
    setBusy(true);
    try {
      await api('/student/credentials', 'POST', { items: picked, other, purpose, last_attendance: last, tel, address, reservation_date: date });
      setPicked([]); setOther(''); setPurpose(''); setDate(''); setAgree(false); await load(); setDone(true);
    } catch (x: any) { setErr(x.message); }
    setBusy(false);
  };
  const cancel = async (r: any) => { if (window.confirm('Cancel this pending request?')) { try { await api('/student/credentials/' + r.id, 'DELETE'); load(); } catch (x: any) { setErr(x.message); } } };

  return <>
    <h2>Academic Credentials Request</h2>
    {done && <SubmittedDialog onClose={() => setDone(false)} />}
    <form className="credwrap" onSubmit={submit}>
      <div className="panel credpaper anim">
        <div className="credhead"><div><b>Graduates Request for Academic Credentials</b><br /><small>Office of the Registrar · Educational Systems Technological Institute · Form ESTI-REG007</small></div></div>
        <div className="form" style={{ marginTop: 10 }}>
          <div><label>Last name</label><input readOnly value={p.last_name || ''} /></div>
          <div><label>First name</label><input readOnly value={p.first_name || ''} /></div>
          <div><label>Middle name</label><input readOnly value={p.middle_name || ''} /></div>
          <div><label>Student number</label><input readOnly value={p.student_id || ''} /></div>
          <div><label>Course</label><input readOnly value={p.course || ''} /></div>
          <div><label>Date applied</label><input readOnly value={fmtDate(todayStr())} /></div>
          <div><label>Last attendance in school</label><input required value={last} onChange={e => setLast(e.target.value)} maxLength={60} placeholder="e.g. 2nd Semester, SY 2025-2026" /></div>
          <div><label>Tel. number(s)</label><input required value={tel} onChange={e => setTel(e.target.value)} maxLength={60} placeholder="e.g. 0917 123 4567" /></div>
          <div style={{ gridColumn: '1 / -1' }}><label>Address</label><input required value={address} onChange={e => setAddress(e.target.value)} maxLength={255} placeholder="House no., street, barangay, municipality, province" /></div>
        </div>
        <b style={{ display: 'block', marginTop: 18 }}>I wish to obtain the following credentials</b>
        <div className="credgrid">{info.items.map((i: string) => <label key={i} className={'credopt' + (picked.includes(i) ? ' on' : '') + (pending.has(i) ? ' off' : '')}>
          <input type="checkbox" disabled={pending.has(i)} checked={picked.includes(i)} onChange={() => toggle(i)} />
          <span>{i}{pending.has(i) && <small> · request pending</small>}</span></label>)}</div>
        {picked.includes('Others') && <div><label>Please specify (Others)</label><input value={other} maxLength={120} onChange={e => setOther(e.target.value)} placeholder="e.g. CAV" autoFocus /></div>}
        <label>Purpose of the request (optional)</label>
        <input maxLength={255} value={purpose} onChange={e => setPurpose(e.target.value)} placeholder="e.g. Job application, transfer to another school, scholarship" />
      </div>

      <div className="panel resbox anim d1">
        <h3><i className="fa-solid fa-calendar-check" /> Choose your preferred date</h3>
        <p className="resnote"><small>Pick the day you would like to come to the Registrar. Processing takes {info.days / 7} weeks, so the earliest date is <b>{fmtDate(min)}</b>. The Registrar is open Monday to Friday and will confirm your <b>release date</b>, then notify you.</small></p>
        <ReserveCalendar value={date} min={min} full={info.full} onPick={setDate} />
        <div className={'resdate' + (date ? ' set' : '')}>{date ? <><i className="fa-solid fa-circle-check" /> Preferred date: <b>{fmtDate(date)}</b></> : 'No date selected yet'}</div>
        <label className="agree"><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} /> <span>I confirm that the information above is correct. This serves as my signature as applicant.</span></label>
        {err && <div className="err">{err}</div>}
        <button className="full" disabled={busy}><i className="fa-solid fa-paper-plane" /> {busy ? 'Sending…' : `Submit request${picked.length ? ` (${picked.length})` : ''}`}</button>
      </div>
    </form>

    <h3 style={{ margin: '8px 0 10px' }}>My requests</h3>
    {list.map((r, i) => <div className="panel credcard anim" style={{ ...st(i), animationDelay: i * 0.06 + 's' }} key={r.id}>
      <div className="credtop"><div><St s={r.status} /> <small>Requested {new Date(r.created_at).toLocaleDateString()}</small></div>
        <div className="row"><button type="button" className="sec sm" onClick={() => setView(r)}><i className="fa-solid fa-file-lines" /> View form</button>
          {r.status === 'pending' && <button type="button" className="bad sm" onClick={() => cancel(r)}>Cancel</button>}</div></div>
      <div className="credchips">{r.items.map((it: string) => <span key={it} className="chip">{label(r, it)}</span>)}</div>
      {r.status !== 'rejected' && <Tracker r={r} />}
      <div className="credmeta">
        <div><small>Preferred date</small><b>{fmtDate(r.reservation_date)}</b></div>
        <div><small>Release date</small><b><Release r={r} /></b></div>
        {r.total ? <div><small>Assessment</small><b>{peso(r.total)}</b></div> : null}
        {r.status === 'approved' && <div><small>Clearances</small><b className="clrs">
          <span className={r.clear_librarian ? 'y' : ''} title="School Librarian"><i className="fa-solid fa-book" /></span>
          <span className={r.clear_head ? 'y' : ''} title="Department Head"><i className="fa-solid fa-user-tie" /></span>
          <span className={r.clear_cashier ? 'y' : ''} title="Cashier"><i className="fa-solid fa-cash-register" /></span></b></div>}
      </div>
      {r.status === 'rejected' && r.remarks && <div className="rejbox"><b><i className="fa-solid fa-circle-xmark" /> Your request was rejected. Reason{reasonList(r.remarks).length > 1 ? 's' : ''}:</b>
        <ul>{reasonList(r.remarks).map((x, i) => <li key={i}>{x}</li>)}</ul><small>Please fix the above, then submit a new request using the form.</small></div>}
    </div>)}
    {!list.length && <div className="panel">No credential requests yet. Fill in the form above and reserve a date.</div>}

    {view && <div className="modalshade" onClick={() => setView(null)}><div className="modal" onClick={e => e.stopPropagation()}>
      <div className="row noprint" style={{ justifyContent: 'space-between', marginBottom: 10 }}><h3>Credentials request form</h3>
        <div className="row"><button type="button" onClick={printForm}><i className="fa-solid fa-print" /> Print</button><button type="button" className="sec" onClick={() => setView(null)}>Close</button></div></div>
      <CredForm r={view} p={p} />
    </div></div>}
  </>;
}

// Admin: review, assess fees, record clearances, approve or reject credential requests
export function AdminCredentials() {
  const [rows, setRows] = useState<any[]>([]); const [perDay, setPerDay] = useState(20); const [days, setDays] = useState(14); const [filter, setFilter] = useState('pending');
  const [open, setOpen] = useState<any>(null); const [err, setErr] = useState('');
  const load = () => api('/admin/credentials').then(d => { setRows(d.rows); setPerDay(d.per_day); setDays(d.days); }).catch((x: any) => setErr(x.message));
  useEffect(() => { load(); }, []);
  const count = (s: string) => rows.filter(r => s === 'all' || r.status === s).length;
  const slots = (d: string) => rows.filter(r => r.reservation_date === d && r.status !== 'rejected').length;
  const shown = rows.filter(r => filter === 'all' || r.status === filter);
  return <>
    {err && !open && <div className="err">{err}</div>}
    <div className="pills noprint">{['pending', 'approved', 'rejected', 'all'].map(f => <button key={f} type="button" className={f === filter ? 'on' : ''} onClick={() => setFilter(f)}>{f[0].toUpperCase() + f.slice(1)} <small>{count(f)}</small></button>)}</div>
    <div className="panel"><table><thead><tr><th>Student</th><th>Credentials</th><th>Preferred date</th><th>Status</th><th>Release</th><th /></tr></thead><tbody>
      {groupByDay<any>(shown, r => r.created_at, true).map(g => <Fragment key={g.key}>
        <tr className="dategrp"><td colSpan={6}><i className="fa-solid fa-calendar-day" /> Requested {dayLabel(g.key)} <span className="chip">{g.items.length} request{g.items.length === 1 ? '' : 's'}</span></td></tr>
        {g.items.map(x => <tr key={x.id}><td>{x.full_name}<br /><small>{x.student_id} · {x.course}</small></td>
        <td>{x.items.length} item(s)<br /><small>{x.items.map((i: string) => label(x, i)).join(', ')}</small></td>
        <td>{fmtDate(x.reservation_date)}<br /><small>{slots(x.reservation_date)} of {perDay} slots</small></td>
        <td><St s={x.status} /></td><td><Release r={x} /></td>
        <td><button className={x.status === 'pending' ? 'sm' : 'sec sm'} onClick={() => setOpen(x)}>{x.status === 'pending' ? 'Review' : 'Open'}</button></td></tr>)}
      </Fragment>)}
      {!shown.length && <tr><td colSpan={6}>No {filter === 'all' ? '' : filter + ' '}credential requests.</td></tr>}</tbody></table></div>
    {open && <CredReview r={open} days={days} perDay={perDay} slots={slots(open.reservation_date)} onClose={() => setOpen(null)} onDone={() => { setOpen(null); load(); }} onSaved={(n: any) => { setOpen(n); load(); }} />}
  </>;
}

function CredReview({ r, perDay, slots, onClose, onDone, onSaved }: { r: any; days: number; perDay: number; slots: number; onClose: () => void; onDone: () => void; onSaved: (r: any) => void }) {
  const [tab, setTab] = useState<'process' | 'form'>('process');
  const [fees, setFees] = useState<Record<string, string>>(() => Object.fromEntries(r.items.map((i: string) => [i, r.fees?.[i] ? String(r.fees[i]) : ''])));
  const [clr, setClr] = useState({ clear_librarian: !!r.clear_librarian, clear_head: !!r.clear_head, clear_cashier: !!r.clear_cashier });
  const [orn, setOrn] = useState(r.or_number || ''); const [grac, setGrac] = useState(r.grac_no || ''); const [issued, setIssued] = useState(r.date_issued || '');
  const [rel, setRel] = useState(r.release_date || ''); const [rejecting, setRejecting] = useState(false); const [reason, setReason] = useState(''); const [picks, setPicks] = useState<string[]>([]);
  const allReasons = [...picks, reason.trim()].filter(Boolean);
  const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const total = Object.values(fees).reduce<number>((a, v) => a + (Number(v) || 0), 0);
  const payload = () => ({ fees: Object.fromEntries(Object.entries(fees).map(([k, v]) => [k, Number(v) || 0])), ...clr, or_number: orn, grac_no: grac, date_issued: issued || null, release_date: rel || null });
  const send = async (extra: any, done: boolean) => {
    setErr(''); setMsg(''); setBusy(true);
    try {
      await api('/admin/credentials/' + r.id, 'PATCH', { ...payload(), ...extra });
      if (done) return onDone();
      setMsg('Saved.'); onSaved({ ...r, ...payload(), fees: payload().fees, total: total || null, items: r.items });
    } catch (x: any) { setErr(x.message); }
    setBusy(false);
  };
  const pend = r.status === 'pending'; const live = { ...r, fees: payload().fees, total: total || null, ...clr, or_number: orn, grac_no: grac, date_issued: issued, release_date: rel };
  const p = { first_name: r.first_name, last_name: r.last_name, middle_name: r.middle_name, full_name: r.full_name, student_id: r.student_id, course: r.course };

  return <div className="modalshade" onClick={onClose}><div className="modal" style={{ width: 'min(860px,100%)' }} onClick={e => e.stopPropagation()}>
    <div className="row noprint" style={{ justifyContent: 'space-between' }}><h3>Credentials request</h3><button className="sec sm" onClick={onClose}>Close</button></div>
    <p className="noprint"><b>{r.full_name}</b> · {r.student_id} · {r.course} · {r.year_level}<br />
      <small>Requested {new Date(r.created_at).toLocaleString()} · <St s={r.status} /> · Tel. {r.tel || '—'}</small></p>
    <div className="pills noprint"><button type="button" className={tab === 'process' ? 'on' : ''} onClick={() => setTab('process')}><i className="fa-solid fa-clipboard-list" /> Process</button>
      <button type="button" className={tab === 'form' ? 'on' : ''} onClick={() => setTab('form')}><i className="fa-solid fa-file-lines" /> Printable form</button></div>

    {tab === 'form' ? <>
      <div className="row noprint" style={{ marginBottom: 10 }}><button type="button" onClick={printForm}><i className="fa-solid fa-print" /> Print form</button></div>
      <CredForm r={live} p={p} /></> : <div className="noprint">
      <div className="credmeta" style={{ marginBottom: 12 }}>
        <div><small>Preferred date</small><b>{fmtDate(r.reservation_date)}</b></div>
        <div><small>Slots that day</small><b>{slots} of {perDay}</b></div>
        <div><small>Last attendance</small><b>{r.last_attendance || '—'}</b></div>
        <div style={{ flex: '1 1 100%' }}><small>Address</small><b>{r.address || '—'}</b></div></div>
      {r.purpose && <p><b>Purpose:</b> {r.purpose}</p>}
      <b>Assessment (fees)</b>
      <div className="feegrid">{r.items.map((i: string) => <label key={i} className="feerow"><span>{label(r, i)}</span>
        <span className="feein">₱<input type="number" min={0} step="0.01" value={fees[i]} onChange={e => setFees({ ...fees, [i]: e.target.value })} placeholder="0.00" /></span></label>)}
        <div className="feerow total"><span>TOTAL</span><b>{peso(total)}</b></div></div>
      <b style={{ display: 'block', marginTop: 14 }}>Clearances</b>
      <div className="clrrow">{([['clear_librarian', 'School Librarian'], ['clear_head', 'Department Head'], ['clear_cashier', 'Cashier']] as const).map(([k, t]) =>
        <label key={k} className={'credopt' + (clr[k] ? ' on' : '')}><input type="checkbox" checked={clr[k]} onChange={e => setClr({ ...clr, [k]: e.target.checked })} /><span>{t}</span></label>)}</div>
      <div className="form" style={{ marginTop: 10 }}>
        <div><label>O.R. number</label><input value={orn} maxLength={40} onChange={e => setOrn(e.target.value)} /></div>
        <div><label>Date issued</label><input type="date" value={issued} onChange={e => setIssued(e.target.value)} /></div>
        <div><label>To be released on (normally set in Release Schedule)</label><input type="date" value={rel} onChange={e => setRel(e.target.value)} /></div>
        <div><label>GRAC no.</label><input value={grac} maxLength={40} onChange={e => setGrac(e.target.value)} /></div></div>
      {r.status === 'rejected' && <div className="rejbox"><b><i className="fa-solid fa-circle-xmark" /> Rejected. Reason(s) given to the student:</b><ul>{reasonList(r.remarks).map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
      {err && <div className="err">{err}</div>}{msg && <div className="okmsg">{msg}</div>}
      <div className="row" style={{ marginTop: 14, flexWrap: 'wrap' }}>
        <button type="button" className="sec" disabled={busy} onClick={() => send({}, false)}><i className="fa-solid fa-floppy-disk" /> Save details</button>
        {pend && !rejecting && <><button type="button" disabled={busy} onClick={() => send({ status: 'approved' }, true)}><i className="fa-solid fa-check" /> Approve</button>
          <button type="button" className="bad" onClick={() => setRejecting(true)}>Reject…</button></>}</div>
      {pend && rejecting && <div className="rejform"><b><i className="fa-solid fa-triangle-exclamation" /> Why is this request rejected?</b>
        <small style={{ display: 'block', margin: '2px 0 8px' }}>Tick every reason that applies. The student will see them and get a notification.</small>
        <div className="reasons">{REASONS.map(x => <label key={x} className={'credopt' + (picks.includes(x) ? ' on' : '')}><input type="checkbox" checked={picks.includes(x)}
          onChange={() => setPicks(picks.includes(x) ? picks.filter(y => y !== x) : [...picks, x])} /><span>{x}</span></label>)}</div>
        <label>Other reason or extra details (optional if one is ticked)</label>
        <input value={reason} maxLength={200} onChange={e => setReason(e.target.value)} placeholder="e.g. Please bring your clearance form" />
        <div className="row" style={{ marginTop: 10 }}><button type="button" className="bad" disabled={busy || !allReasons.length} onClick={() => send({ status: 'rejected', remarks: allReasons.join('\n') }, true)}><i className="fa-solid fa-ban" /> Confirm rejection ({allReasons.length} reason{allReasons.length === 1 ? '' : 's'})</button>
          <button type="button" className="sec" onClick={() => { setRejecting(false); setErr(''); }}>Cancel</button></div></div>}
    </div>}
  </div></div>;
}
