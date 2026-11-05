import { useState, useEffect, FormEvent, CSSProperties } from 'react';
import { api } from './api';
import { SEMESTERS } from './Subjects';

const schoolYears = () => { const y = new Date().getFullYear(); return [y - 2, y - 1, y, y + 1].map(n => `${n}-${n + 1}`); };
const fdate = (s?: string | null) => s ? new Date(s).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }) : '—';
const st = (i: number) => ({ '--i': i } as CSSProperties);

// Admin: choose the semester and school year the whole system works in
export function SystemSetup() {
  const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [ok, setOk] = useState(''); const [busy, setBusy] = useState(false);
  const [sem, setSem] = useState(SEMESTERS[0]); const [sy, setSy] = useState(''); const [confirm, setConfirm] = useState<any>(null);
  const load = () => api('/admin/terms').then(r => { setD(r); if (!sy) setSy(r.active?.school_year || schoolYears()[2]); }).catch((x: any) => setErr(x.message));
  useEffect(() => { load(); }, []);
  if (!d) return <><h2>System Setup</h2>{err ? <div className="err">{err}</div> : <div className="skel panel" />}</>;

  const a = d.active; const years = Array.from(new Set([...schoolYears(), ...d.terms.map((t: any) => t.school_year)])).sort();
  const same = a && a.semester === sem && a.school_year === sy;
  const existing = d.terms.find((t: any) => t.semester === sem && t.school_year === sy);

  const ask = (e: FormEvent) => { e.preventDefault(); setErr(''); setOk(''); if (same) return setOk('That term is already active.'); setConfirm({ semester: sem, school_year: sy, label: `${sem}, SY ${sy}`, existing }); };
  const activate = async (body: any, label: string) => {
    setBusy(true); setErr(''); setOk('');
    try { await api('/admin/terms/activate', 'POST', body); setOk(`${label} is now the active term.`); setConfirm(null); await load(); window.dispatchEvent(new Event('term-changed')); }
    catch (x: any) { setErr(x.message); setConfirm(null); }
    setBusy(false);
  };
  const remove = async (t: any) => { if (window.confirm(`Remove the empty term ${t.label}?`)) { try { await api('/admin/terms/' + t.id, 'DELETE'); load(); } catch (x: any) { setErr(x.message); } } };

  return <>
    <h2>System Setup</h2>
    <div className="hero panel anim termhero">
      <span className="orb o1" /><span className="orb o2" />
      <div className="termico"><i className="fa-solid fa-calendar-check" aria-hidden="true" /></div>
      <div className="herotext"><small>ACTIVE TERM</small><h3>{a?.semester}</h3><small>School year {a?.school_year} · active since {fdate(a?.activated_at)}</small></div>
      <div className="infogrid">
        <div style={st(0)}><small>Subjects</small><b>{a?.subjects ?? 0}</b></div>
        <div style={st(1)}><small>Students enrolled</small><b>{a?.students ?? 0}</b></div>
        <div style={st(2)}><small>Grades recorded</small><b>{a?.grades ?? 0}</b></div>
      </div>
    </div>

    <div className="evtwo">
      <form className="panel anim d1" onSubmit={ask}>
        <h3><i className="fa-solid fa-sliders" aria-hidden="true" /> Choose the semester and school year</h3>
        <div className="form" style={{ marginTop: 8 }}>
          <div><label>Semester</label><select value={sem} onChange={e => setSem(e.target.value)}>{SEMESTERS.map(s => <option key={s}>{s}</option>)}</select></div>
          <div><label>School year</label><select value={sy} onChange={e => setSy(e.target.value)}>{years.map(y => <option key={y as string}>{y as string}</option>)}</select></div>
          <button disabled={busy || !!same}><i className="fa-solid fa-power-off" aria-hidden="true" /> {same ? 'Already active' : existing ? 'Switch to this term' : 'Create and activate'}</button>
        </div>
        <p className="termnote"><small>{same ? 'This is the term the system is using now.' : existing ? 'This term already has records. Switching back brings them up again.' : 'This is a new term. It starts empty, ready for new subjects, enrollments and grades.'}</small></p>
        {err && <div className="err">{err}</div>}{ok && <div className="okmsg">{ok}</div>}
      </form>

      <div className="panel anim d2 terminfo">
        <h3><i className="fa-solid fa-circle-info" aria-hidden="true" /> What the active term does</h3>
        <ul>
          <li><i className="fa-solid fa-book-open" /> <span><b>Subjects</b> you add are saved to the active semester and school year only.</span></li>
          <li><i className="fa-solid fa-user-graduate" /> <span><b>New students</b> are enrolled in the active term's subjects.</span></li>
          <li><i className="fa-solid fa-pen-to-square" /> <span><b>Grades</b> teachers enter are recorded for the active term.</span></li>
          <li><i className="fa-solid fa-chalkboard-user" /> <span><b>Teachers and students</b> see only the classes and subjects of the active term.</span></li>
          <li><i className="fa-solid fa-clipboard-check" /> <span><b>Teacher evaluations</b> run for the active term.</span></li>
          <li><i className="fa-solid fa-box-archive" /> <span>Earlier terms are <b>kept safely</b>. Nothing is deleted when you switch.</span></li>
        </ul>
      </div>
    </div>

    <div className="panel anim d3">
      <h3><i className="fa-solid fa-clock-rotate-left" aria-hidden="true" /> All terms</h3>
      <table><thead><tr><th>Semester</th><th>School year</th><th>Subjects</th><th>Students</th><th>Grades</th><th>Status</th><th /></tr></thead><tbody>
        {d.terms.map((t: any, i: number) => <tr key={t.id} className="subrow" style={{ animationDelay: i * 0.05 + 's' }}>
          <td><b>{t.semester}</b></td><td>{t.school_year}</td><td>{t.subjects}</td><td>{t.students}</td><td>{t.grades}</td>
          <td>{t.is_active ? <span className="livepill on"><i />ACTIVE</span> : <span className="livepill off">Archived</span>}</td>
          <td className="row">{!t.is_active && <button className="sec sm" disabled={busy} onClick={() => setConfirm({ id: t.id, label: t.label, existing: t })}>Activate</button>}
            {!t.is_active && !t.subjects && !t.students && !t.grades && !t.evaluations && <button className="bad sm" onClick={() => remove(t)} aria-label={'Remove ' + t.label}><i className="fa-solid fa-trash" /></button>}</td></tr>)}
      </tbody></table>
    </div>

    {confirm && <div className="modalshade" onClick={() => setConfirm(null)}><div className="modal" style={{ width: 'min(520px,100%)' }} onClick={e => e.stopPropagation()}>
      <h3><i className="fa-solid fa-triangle-exclamation" style={{ color: '#e0a800' }} aria-hidden="true" /> Change the active term?</h3>
      <p>The system will switch from <b>{a?.label}</b> to <b>{confirm.label}</b>.</p>
      <ul className="confirmlist">
        <li>New subjects, enrollments and grades will be recorded under <b>{confirm.label}</b>.</li>
        <li>Teachers and students will see only the classes and subjects of that term.</li>
        <li>Records of <b>{a?.label}</b> are kept and can be activated again at any time.</li>
      </ul>
      {d.openEvaluation && <div className="err">A teacher evaluation is still open ({d.openEvaluation.label}). End it in Evaluations first.</div>}
      <div className="row" style={{ marginTop: 14 }}>
        <button disabled={busy || !!d.openEvaluation} onClick={() => activate(confirm.id ? { id: confirm.id } : { semester: confirm.semester, school_year: confirm.school_year }, confirm.label)}>{busy ? 'Switching…' : 'Yes, activate ' + confirm.label}</button>
        <button className="sec" onClick={() => setConfirm(null)}>Cancel</button></div>
    </div></div>}
  </>;
}
