import { useState, useEffect, FormEvent, CSSProperties } from 'react';
import { api } from './api';
import { useTerm } from './Term';

export const QUESTIONS = [
  'Shows mastery of the subject',
  'Explains lessons clearly',
  'Is punctual and attends classes',
  'Grades fairly and gives feedback',
  'Treats students with respect and is approachable',
];
const LABELS = ['Poor', 'Fair', 'Good', 'Very Good', 'Excellent'];
const EMOJI = ['😡', '🙁', '😐', '😊', '😍'];
const rating = (n: number) => n >= 4.5 ? 'Outstanding' : n >= 3.5 ? 'Very Satisfactory' : n >= 2.5 ? 'Satisfactory' : n >= 1.5 ? 'Fair' : 'Poor';
const mood = (n: number) =>
  n >= 4.5 ? { emoji: '😍', color: '#1e7a43' } :
  n >= 3.5 ? { emoji: '😊', color: '#6aa84f' } :
  n >= 2.5 ? { emoji: '😐', color: '#e0a800' } :
  n >= 1.5 ? { emoji: '🙁', color: '#e8710a' } :
             { emoji: '😡', color: '#c0392b' };
const fdate = (s?: string | null) => s ? new Date(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
const st = (i: number) => ({ '--i': i } as CSSProperties);

// Group the per-subject rows into one summary per teacher (weighted by number of responses)
function rollup(summary: any[]) {
  const m = new Map<string, any>();
  summary.forEach(s => {
    const n = Number(s.total);
    let t = m.get(s.teacher_id);
    if (!t) { t = { teacher_id: s.teacher_id, full_name: s.full_name, department: s.department, total: 0, sum: 0, q: [0, 0, 0, 0, 0], d: [0, 0, 0, 0, 0], subjects: [] }; m.set(s.teacher_id, t); }
    t.total += n; t.sum += Number(s.overall) * n; t.subjects.push(s);
    for (let i = 0; i < 5; i++) { t.q[i] += Number(s['q' + (i + 1)]) * n; t.d[i] += Number(s['d' + (i + 1)]); }
  });
  return Array.from(m.values()).map(t => ({ ...t, overall: t.sum / t.total, q: t.q.map((x: number) => x / t.total) })).sort((a, b) => b.overall - a.overall);
}

function QBars({ q }: { q: number[] }) {
  return <>{QUESTIONS.map((text, i) => {
    const v = q[i]; const m = mood(v);
    return <div className="evrow" key={i}>
      <div className="evq">{i + 1}. {text}</div>
      <div className="bar" role="img" aria-label={`${text}: ${v.toFixed(2)} out of 5`}><i style={{ width: (v / 5 * 100) + '%', background: m.color }} /></div>
      <div className="evval"><span>{m.emoji}</span> <b>{v.toFixed(2)}</b></div>
    </div>;
  })}</>;
}

function Dist({ d, total }: { d: number[]; total: number }) {
  return <div className="evdist" aria-label="How many students gave each overall rating">
    {[4, 3, 2, 1, 0].map(i => <div key={i} className="evdrow"><span>{EMOJI[i]} {i + 1}</span>
      <div className="bar"><i style={{ width: total ? (d[i] / total * 100) + '%' : '0', background: mood(i + 1).color }} /></div><b>{d[i]}</b></div>)}
  </div>;
}

// Admin (all teachers, with start / end control) and teacher (own results, after the period is closed)
export function EvalReport({ path }: { path: string }) {
  const admin = path.startsWith('/admin');
  const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const term = useTerm(); const [who, setWho] = useState('All');
  const load = (p?: number | null) => api(path + (p ? '?period=' + p : '')).then(r => { setD(r); setWho('All'); }).catch((x: any) => setErr(x.message));
  useEffect(() => { load(); }, [path]);
  if (!d) return err ? <div className="err">{err}</div> : <div className="skel panel" />;

  const act = async (fn: () => Promise<any>, ok: string, reselect: boolean) => {
    setErr(''); setMsg(''); setBusy(true);
    try { await fn(); setMsg(ok); await load(reselect ? null : d.period?.id); } catch (x: any) { setErr(x.message); }
    setBusy(false);
  };
  const open = d.periods.find((p: any) => p.status === 'open'); const cur = d.period;
  const start = (e: FormEvent) => { e.preventDefault(); act(() => api('/admin/eval-periods', 'POST', {}), 'Evaluation started. Students can now submit.', true); };
  const end = () => { if (confirm(`End the evaluation for ${open.label}?\n\nStudents will no longer be able to submit. You can reopen it later if needed.`))
    act(() => api('/admin/eval-periods/' + open.id, 'PATCH', { status: 'closed' }), 'Evaluation ended. The final report is below.', false); };
  const reopen = () => act(() => api('/admin/eval-periods/' + cur.id, 'PATCH', { status: 'open' }), 'Evaluation reopened.', true);

  const teachers = rollup(d.summary);
  const responses = teachers.reduce((a, t) => a + t.total, 0);
  const overall = responses ? teachers.reduce((a, t) => a + t.sum, 0) / responses : 0;
  const school = [0, 1, 2, 3, 4].map(i => responses ? teachers.reduce((a, t) => a + t.q[i] * t.total, 0) / responses : 0);
  const part = cur && d.eligible ? Math.min(100, Math.round(cur.participants / d.eligible * 100)) : 0;
  const commentTeachers = Array.from(new Map<string, string>(d.comments.map((c: any) => [c.teacher_id, c.teacher])).entries());
  const comments = d.comments.filter((c: any) => who === 'All' || c.teacher_id === who);

  const csv = () => {
    const rows = [['Teacher', 'Subject code', 'Subject', 'Responses', ...QUESTIONS.map((_, i) => 'Q' + (i + 1)), 'Overall', 'Rating']];
    d.summary.forEach((s: any) => rows.push([s.full_name, s.subject_code, s.subject_title, s.total, ...[1, 2, 3, 4, 5].map(n => Number(s['q' + n]).toFixed(2)), Number(s.overall).toFixed(2), rating(Number(s.overall))]));
    const text = rows.map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
    a.download = `evaluation-${cur?.label.replace(/[^\w]+/g, '-') || 'report'}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };

  return <>
    {admin && <div className={'panel evctl anim' + (open ? ' live' : '')}>
      <div className="evctlhead">
        <div>
          <span className={'livepill ' + (open ? 'on' : 'off')}><i />{open ? 'EVALUATION OPEN' : 'EVALUATION CLOSED'}</span>
          <h3 style={{ marginTop: 8 }}>{open ? open.label : 'No evaluation is running'}</h3>
          <small>{open ? `Started ${fdate(open.opened_at)}. Students can submit their evaluations now.` : 'Students cannot submit evaluations until you start one.'}</small>
        </div>
        {open && <button className="bad" disabled={busy} onClick={end}>■ End evaluation</button>}
      </div>
      {open && <div style={{ marginTop: 14 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}><small>{open.participants} of {d.eligible} students have submitted</small><small><b>{d.eligible ? Math.min(100, Math.round(open.participants / d.eligible * 100)) : 0}%</b></small></div>
        <div className="bar big"><i style={{ width: (d.eligible ? Math.min(100, open.participants / d.eligible * 100) : 0) + '%', background: 'var(--g5)' }} /></div></div>}
      {!open && <form className="row" style={{ marginTop: 14, flexWrap: 'wrap', gap: 12 }} onSubmit={start}>
        <span className="termchip" style={{ margin: 0 }}><i className="fa-solid fa-calendar-check" /> Active term: <b>{term?.active?.label || '…'}</b></span>
        <button disabled={busy || !term?.active}>▶ Start evaluation for this term</button>
        <small>To evaluate another term, change it in System Setup.</small></form>}
      {err && <div className="err">{err}</div>}{msg && <div className="okmsg">{msg}</div>}
    </div>}
    {!admin && err && <div className="err">{err}</div>}

    {!d.periods.length
      ? <div className="panel emptysem"><div className="emptyico">📊</div><h3>{admin ? 'No evaluation yet' : 'No results yet'}</h3>
          <p>{admin ? 'Start an evaluation above. Results will appear here as students submit.' : 'Your results appear here after the Registrar ends an evaluation period. They stay hidden while students are still submitting, to keep them anonymous.'}</p></div>
      : <>
        <div className="row noprint" style={{ flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
          <b>Evaluation period:</b>
          <div className="pills" style={{ margin: 0 }}>{d.periods.map((p: any) => <button type="button" key={p.id} className={p.id === cur?.id ? 'on' : ''} onClick={() => load(p.id)}>
            <i className={'dot ' + p.status} /> {p.label}</button>)}</div>
          {admin && cur && cur.status === 'closed' && !open && cur.semester !== 'Earlier' && <button type="button" className="sec sm" disabled={busy} onClick={reopen}>Reopen this evaluation</button>}
        </div>

        <div className="evkpis">
          <div className="evkpi anim"><small>Overall average</small><b style={{ color: mood(overall).color }}>{responses ? overall.toFixed(2) : '—'}</b><span>{responses ? mood(overall).emoji + ' ' + rating(overall) : 'No responses yet'}</span></div>
          <div className="evkpi anim d1"><small>Responses</small><b>{responses}</b><span>{cur?.status === 'open' ? 'so far' : 'submitted'}</span></div>
          <div className="evkpi anim d2"><small>Teachers evaluated</small><b>{teachers.length}</b><span>{d.summary.length} subject(s)</span></div>
          {admin && <div className="evkpi anim d3"><small>Student participation</small><b>{part}%</b><span>{cur?.participants || 0} of {d.eligible} students</span></div>}
        </div>
        <p className="evnote"><small>🔒 Anonymous: names and IDs of students are never saved with their answers. {admin && cur?.status === 'open' ? 'You are seeing live results; teachers see theirs only after you end the evaluation.' : ''}</small></p>
        <div className="row noprint" style={{ marginBottom: 12 }}><button type="button" className="sec sm" onClick={() => window.print()}>🖨 Print summary</button>
          {!!d.summary.length && <button type="button" className="sec sm" onClick={csv}>⬇ Download CSV</button>}</div>

        {!d.summary.length
          ? <div className="panel">No evaluations were submitted in this period yet.</div>
          : <>
            {admin && <div className="evtwo">
              <div className="panel anim"><h3>🏆 Ranking</h3>
                <table><thead><tr><th>#</th><th>Teacher</th><th>Responses</th><th>Average</th><th>Rating</th></tr></thead><tbody>
                  {teachers.map((t, i) => <tr key={t.teacher_id}><td>{['🥇', '🥈', '🥉'][i] || i + 1}</td><td><b>{t.full_name}</b><br /><small>{t.department}</small></td><td>{t.total}</td>
                    <td><div className="rankbar"><div className="bar"><i style={{ width: (t.overall / 5 * 100) + '%', background: mood(t.overall).color }} /></div><b style={{ color: mood(t.overall).color }}>{t.overall.toFixed(2)}</b></div></td>
                    <td>{mood(t.overall).emoji} {rating(t.overall)}</td></tr>)}</tbody></table></div>
              <div className="panel anim d1"><h3>📈 All teachers, by question</h3><QBars q={school} /></div>
            </div>}

            {teachers.map((t, ti) => <div className="panel evcard anim" style={st(ti)} key={t.teacher_id}>
              <div className="evhead">
                <div><h3>{t.full_name}</h3><small>{t.department} · {t.total} response(s) · {t.subjects.length} subject(s)</small></div>
                <div className="evscore" style={{ borderColor: mood(t.overall).color }}>
                  <span className="evemoji">{mood(t.overall).emoji}</span><b style={{ color: mood(t.overall).color }}>{t.overall.toFixed(2)}</b><small>{rating(t.overall)}</small></div>
              </div>
              <div className="evtwo" style={{ marginTop: 10 }}>
                <div><b className="evsub">Overall ratings given</b><Dist d={t.d} total={t.total} /></div>
                <div><b className="evsub">By question</b><QBars q={t.q} /></div>
              </div>
              {t.subjects.map((s: any) => <details className="evdet" key={s.subject_code} >
                <summary><b>{s.subject_code}</b> – {s.subject_title} <small>· {s.total} response(s)</small>
                  <span className="evmini" style={{ color: mood(Number(s.overall)).color }}>{mood(Number(s.overall)).emoji} {Number(s.overall).toFixed(2)}</span></summary>
                <QBars q={[1, 2, 3, 4, 5].map(n => Number(s['q' + n]))} />
              </details>)}
            </div>)}
            <p><small>Scale: 😡 1 Poor · 🙁 2 Fair · 😐 3 Good · 😊 4 Very Good · 😍 5 Excellent.</small></p>
          </>}

        <div className="panel anim"><div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0 }}>💬 Comments <span className="chip">{comments.length}</span></h3>
          {admin && commentTeachers.length > 1 && <select className="noprint" style={{ maxWidth: 260 }} value={who} onChange={e => setWho(e.target.value)} aria-label="Filter comments by teacher">
            <option value="All">All teachers</option>{commentTeachers.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>}</div>
          {comments.map((c: any) => <div key={c.id} className="evcomment">
            <span className="evemoji">{mood(Number(c.overall)).emoji}</span>
            <span><b>Anonymous student</b> on <b>{c.teacher}</b> · {c.subject_code} · rating {Number(c.overall).toFixed(2)} · {String(c.submitted_on).slice(0, 10)}<br />{c.feedback}</span></div>)}
          {!comments.length && <p><small>No comments in this period.</small></p>}</div>
      </>}
  </>;
}

// Student: fill in the form, review the answers, then submit (only while the admin has the evaluation open)
export function StudentEval() {
  const [opts, setOpts] = useState<any>({ period: null, teachers: [], subjects: [], done: [] }); const [ready, setReady] = useState(false);
  const [step, setStep] = useState<'form' | 'review' | 'done'>('form');
  const [tid, setTid] = useState(''); const [code, setCode] = useState(''); const [title, setTitle] = useState('');
  const [rt, setRt] = useState<number[]>([0, 0, 0, 0, 0]); const [fb, setFb] = useState(''); const [err, setErr] = useState('');
  const load = () => api('/student/eval-options').then(o => { setOpts(o); setReady(true); }).catch((x: any) => { setErr(x.message); setReady(true); });
  useEffect(() => { load(); }, []);

  const teacher = opts.teachers.find((t: any) => t.teacher_id === tid);
  const mySubjects = opts.subjects.filter((s: any) => s.teacher_id === tid);
  const isDone = (t: string, c: string) => opts.done.some((d: any) => d.teacher_id === t && d.subject_code === c.trim().toUpperCase());
  const answered = rt.filter(Boolean).length;
  const reset = () => { setTid(''); setCode(''); setTitle(''); setRt([0, 0, 0, 0, 0]); setFb(''); setErr(''); setStep('form'); };

  const review = (e: FormEvent) => {
    e.preventDefault(); setErr('');
    if (!tid) return setErr('Please choose a teacher.');
    if (!code.trim() || !title.trim()) return setErr('Please enter the subject code and title.');
    if (isDone(tid, code)) return setErr('You already evaluated this teacher for that subject.');
    if (rt.includes(0)) return setErr('Please answer all ' + QUESTIONS.length + ' questions.');
    setStep('review');
  };
  const submit = async () => {
    setErr('');
    try { await api('/student/evaluations', 'POST', { teacher_id: tid, subject_code: code, subject_title: title, ratings: rt, feedback: fb }); await load(); setStep('done'); }
    catch (x: any) { setErr(x.message); setStep('form'); load(); }
  };

  const stepper = <div className="steps3">{['Fill in', 'Review', 'Done'].map((s, i) => {
    const at = ['form', 'review', 'done'].indexOf(step);
    return <div key={s} className={'s3' + (i === at ? ' on' : i < at ? ' past' : '')}><span>{i < at ? '✓' : i + 1}</span>{s}</div>; })}</div>;

  if (!ready) return <><h2>Teacher Evaluation</h2><div className="skel panel" /></>;

  if (step === 'done') return <><h2>Teacher Evaluation</h2>{stepper}<div className="panel donecard">
    <div className="doneico">✅</div><h3>Thank you!</h3><p>Your evaluation of <b>{teacher?.full_name}</b> was submitted anonymously.</p>
    {opts.period ? <button onClick={reset}>Evaluate another teacher</button> : <p><small>The evaluation period has now ended.</small></p>}</div></>;

  if (!opts.period) return <><h2>Teacher Evaluation</h2><div className="panel emptysem"><div className="emptyico">🔒</div>
    <h3>Evaluation is closed</h3><p>The Registrar has not opened the teacher evaluation right now. You will see an announcement on your dashboard when it opens.</p>
    {err && <div className="err">{err}</div>}</div></>;

  const banner = <div className="evbanner"><span className="livepill on"><i />OPEN</span><span><b>{opts.period.label}</b> · your answers are anonymous</span></div>;

  if (step === 'review') return <><h2>Review your evaluation</h2>{stepper}<div className="panel">
    <p><b>Teacher:</b> {teacher?.full_name} · <b>Subject:</b> {code.toUpperCase()} – {title}</p>
    <table><thead><tr><th>Question</th><th>Your rating</th></tr></thead><tbody>
      {QUESTIONS.map((q, i) => <tr key={i}><td>{i + 1}. {q}</td><td>{EMOJI[rt[i] - 1]} <b>{rt[i]}</b> – {LABELS[rt[i] - 1]}</td></tr>)}</tbody></table>
    <p><b>Comments:</b> {fb || <i>None</i>}</p>
    <p><small>Your evaluation is anonymous. Your name and ID are not saved with your answers. You cannot change it after submitting.</small></p>
    {err && <div className="err" role="alert">{err}</div>}
    <div className="row" style={{ marginTop: 12 }}><button onClick={submit}>Confirm &amp; submit</button><button className="sec" onClick={() => setStep('form')}>Back to edit</button></div></div></>;

  return <><h2>Teacher Evaluation</h2>{stepper}{banner}
    <form className="panel" onSubmit={review}>
      <p><small>The Registrar and the teacher will only see the ratings and comment, never your name or ID.</small></p>
      <div className="form">
        <div><label>Teacher</label><select value={tid} onChange={e => { setTid(e.target.value); setCode(''); setTitle(''); }}>
          <option value="">Choose a teacher…</option>
          {opts.teachers.map((t: any) => <option key={t.teacher_id} value={t.teacher_id}>{t.full_name} ({t.department})</option>)}</select></div>
        <div><label>Subject code</label><input value={code} onChange={e => setCode(e.target.value)} placeholder="e.g. IT201" /></div>
        <div><label>Subject title</label><input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Data Structures" /></div>
      </div>
      {mySubjects.length > 0 && <p className="row" style={{ marginTop: 10, flexWrap: 'wrap' }}><small>Your enrolled subjects with this teacher:</small>
        {mySubjects.map((s: any) => <button type="button" key={s.subject_code} className="sec sm" onClick={() => { setCode(s.subject_code); setTitle(s.subject_title); }}>{s.subject_code} – {s.subject_title}</button>)}</p>}
      <hr style={{ border: 0, borderTop: '1px solid var(--line)', margin: '18px 0' }} />
      <div className="row" style={{ justifyContent: 'space-between' }}><b>Rate the teacher</b><small>{answered} of {QUESTIONS.length} answered</small></div>
      <div className="bar" style={{ margin: '6px 0 4px' }}><i style={{ width: (answered / QUESTIONS.length * 100) + '%', background: 'var(--g5)' }} /></div>
      {QUESTIONS.map((q, i) => <div key={i} className="qblock"><b>{i + 1}. {q}</b>
        <div className="emojirate" role="radiogroup" aria-label={q}>{[1, 2, 3, 4, 5].map(n =>
          <button type="button" key={n} role="radio" aria-checked={rt[i] === n} className={'emo' + (rt[i] === n ? ' on' : '')}
            onClick={() => setRt(rt.map((v, j) => j === i ? n : v))}><span>{EMOJI[n - 1]}</span><small>{n} · {LABELS[n - 1]}</small></button>)}</div></div>)}
      <label>Comments or suggestions (optional)</label><input value={fb} maxLength={1000} onChange={e => setFb(e.target.value)} />
      {err && <div className="err" role="alert">{err}</div>}
      <div style={{ marginTop: 14 }}><button>Review answers</button></div>
    </form>
    {opts.done.length > 0 && <div className="panel"><b>Already evaluated in this period</b>
      <ul>{opts.done.map((d: any) => <li key={d.teacher_id + d.subject_code}>{opts.teachers.find((t: any) => t.teacher_id === d.teacher_id)?.full_name} · {d.subject_code}</li>)}</ul></div>}
  </>;
}
