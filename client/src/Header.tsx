import { useState, useEffect, useRef, ReactNode, FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { api, User } from './api';
import { useTerm } from './Term';

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
const ago = (s: string) => {
  const d = (Date.now() - new Date(s).getTime()) / 1000; if (isNaN(d)) return '';
  if (d < 60) return 'Just now'; if (d < 3600) return Math.floor(d / 60) + ' min ago'; if (d < 86400) return Math.floor(d / 3600) + ' hr ago';
  if (d < 604800) return Math.floor(d / 86400) + ' day(s) ago'; return new Date(s).toLocaleDateString();
};
const KIND: Record<string, { icon: string; color: string }> = {
  approved: { icon: 'fa-circle-check', color: '#1e7a43' }, rejected: { icon: 'fa-circle-xmark', color: '#c0392b' },
  pending: { icon: 'fa-hourglass-half', color: '#e0a800' }, info: { icon: 'fa-circle-info', color: '#2b6cb0' },
};

export type Notif = { id: number | string; kind: string; message: string; created_at: string; unread: boolean; target?: 'docs' | 'cred' };

// The bell: rings while something is unread, with a pop-up list that can be filtered to unread only
function BellView({ items, title, emptyText, footer, onPick, onMarkAll, onFooter }:
  { items: Notif[]; title: string; emptyText: string; footer: string; onPick: (n: Notif) => void; onMarkAll?: () => void; onFooter: () => void }) {
  const [open, setOpen] = useState(false); const [only, setOnly] = useState(false);
  const unread = items.filter(n => n.unread).length;
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [open]);
  const shown = only ? items.filter(n => n.unread) : items;
  return <span className="bellwrap">
    <button type="button" className={'bellbtn' + (unread ? ' ring' : '') + (open ? ' open' : '')} onClick={() => setOpen(!open)} aria-haspopup="dialog" aria-expanded={open}
      aria-label={`${title}, ${unread} unread`}>
      <i className="fa-solid fa-bell" aria-hidden="true" />{unread > 0 && <i className="belln">{unread > 9 ? '9+' : unread}</i>}</button>
    {open && <>
      <div className="bellshade" onClick={() => setOpen(false)} />
      <div className="notif" role="dialog" aria-label={title}>
        <div className="notifhead">
          <div className="row"><b>{title}</b>{unread > 0 && <span className="chip" style={{ margin: 0 }}>{unread} new</span>}</div>
          {onMarkAll && unread > 0 && <button type="button" className="sec sm" onClick={onMarkAll}><i className="fa-solid fa-check-double" aria-hidden="true" /> Mark all read</button>}
        </div>
        <div className="notiftabs">
          <button type="button" className={!only ? 'on' : ''} onClick={() => setOnly(false)}>All <small>{items.length}</small></button>
          <button type="button" className={only ? 'on' : ''} onClick={() => setOnly(true)}>Unread <small>{unread}</small></button>
        </div>
        <div className="notiflist">
          {shown.map((n, i) => { const k = KIND[n.kind] || KIND.info;
            return <div key={n.id} className={'notifitem' + (n.unread ? ' unread' : '')} style={{ animationDelay: Math.min(i, 8) * 0.04 + 's' }} onClick={() => { setOpen(false); onPick(n); }}>
              <span className="nicon" style={{ background: k.color }}><i className={'fa-solid ' + k.icon} aria-hidden="true" /></span>
              <div className="ntext"><div>{n.message}</div><small><i className="fa-regular fa-clock" aria-hidden="true" /> {ago(n.created_at)}</small></div>
              {n.unread && <i className="ndot" aria-label="Unread" />}</div>; })}
          {!shown.length && <div className="notifempty"><i className="fa-regular fa-bell-slash" aria-hidden="true" /><p>{only ? 'No unread notifications.' : emptyText}</p></div>}
        </div>
        <button type="button" className="notiffoot" onClick={() => { setOpen(false); onFooter(); }}>{footer} <i className="fa-solid fa-arrow-right" aria-hidden="true" /></button>
      </div></>}
  </span>;
}

// Student: notifications about approved / rejected requests
export function StudentBell({ onOpen }: { onOpen: (target?: 'cred') => void }) {
  const [list, setList] = useState<any[]>([]);
  const load = () => api('/student/notifications').then(setList).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, []);
  const items: Notif[] = list.map(n => ({ id: n.id, kind: n.kind, message: n.message, created_at: n.created_at, unread: !n.is_read }));
  return <BellView items={items} title="Notifications" emptyText="You're all caught up. No notifications yet." footer="Go to Requests"
    onFooter={onOpen} onMarkAll={async () => { await api('/student/notifications/read', 'POST', {}); load(); }}
    onPick={async n => { if (n.unread) await api('/student/notifications/read', 'POST', { id: n.id }); load(); onOpen(/academic credentials/i.test(n.message) ? 'cred' : undefined); }} />;
}

// Admin: pending COR / COG and academic credentials requests waiting for review. A pop-up tells the admin when a new one arrives.
export function AdminBell({ reqs, onOpen }: { reqs: any[]; onOpen: (target: 'docs' | 'cred') => void }) {
  const [cred, setCred] = useState<any[]>([]); const [toast, setToast] = useState(''); const seen = useRef<Set<number> | null>(null);
  useEffect(() => {
    const load = () => api('/admin/credentials').then(d => {
      const pend = d.rows.filter((r: any) => r.status === 'pending'); setCred(d.rows);
      if (seen.current) { const fresh = pend.find((r: any) => !seen.current!.has(r.id)); if (fresh) { setToast(`New academic credentials request from ${fresh.full_name}`); setTimeout(() => setToast(''), 8000); } }
      seen.current = new Set(pend.map((r: any) => r.id));
    }).catch(() => {});
    load(); const t = setInterval(load, 15000); return () => clearInterval(t);
  }, []);
  const docs: Notif[] = reqs.filter(r => r.status === 'pending').map(r => ({
    id: 'd' + r.id, kind: 'pending', unread: true, created_at: r.created_at, target: 'docs' as const,
    message: `${r.full_name} requested a ${r.type === 'COR' ? 'Certificate of Registration' : 'Certificate of Grades'}` }));
  const creds: Notif[] = cred.filter(r => r.status === 'pending').map(r => ({
    id: 'c' + r.id, kind: 'pending', unread: true, created_at: r.created_at, target: 'cred' as const,
    message: `${r.full_name} requested academic credentials: ${r.items.join(', ')}. Preferred date: ${String(r.reservation_date || '').slice(0, 10)}` }));
  const items = [...docs, ...creds].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).slice(0, 30);
  return <>
    <BellView items={items} title="Pending requests" emptyText="No requests are waiting for review." footer="Review requests"
      onFooter={() => onOpen(creds.length && !docs.length ? 'cred' : 'docs')} onPick={n => onOpen(n.target || 'docs')} />
    {toast && <div className="toastnew" role="status" onClick={() => { setToast(''); onOpen('cred'); }}><i className="fa-solid fa-bell" aria-hidden="true" /> {toast}<small>Click to review</small></div>}
  </>;
}

const ROLE: Record<string, { label: string; icon: string }> = {
  admin: { label: 'Administrator', icon: 'fa-user-shield' }, teacher: { label: 'Teacher', icon: 'fa-chalkboard-user' }, student: { label: 'Student', icon: 'fa-user-graduate' },
};

// Welcome header: greeting, date and time, bell and a profile menu
export function TopBar({ user, section, onLogout, bell }: { user: User; section: string; onLogout: () => void; bell?: ReactNode }) {
  const [now, setNow] = useState(new Date()); const [menu, setMenu] = useState(false); const [pwOpen, setPwOpen] = useState(false); const term = useTerm();
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30000); return () => clearInterval(t); }, []);
  const role = ROLE[user.role]; const initial = (user.name || '?').trim().charAt(0).toUpperCase();
  return <header className="top topbar">
    <div className="tbl">
      <div className="crumb"><i className={'fa-solid ' + role.icon} aria-hidden="true" /> {role.label} <i className="fa-solid fa-chevron-right" aria-hidden="true" /> <b>{section}</b></div>
      <div className="tbgreet">{greeting()}, <b>{user.name}</b></div>
      <div className="tbtime"><i className="fa-regular fa-calendar" aria-hidden="true" /> {now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
        <span className="tbsep" /><i className="fa-regular fa-clock" aria-hidden="true" /> {now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</div>
    </div>
    <div className="topr">
      {term?.active && <span className="termpill" title="The semester and school year the system is using"><i className="fa-solid fa-calendar-check" aria-hidden="true" /><span><small>Active term</small><b>{term.active.semester} · SY {term.active.school_year}</b></span></span>}
      {bell}
      <span className="bellwrap">
        <button type="button" className={'userchip' + (menu ? ' open' : '')} onClick={() => setMenu(!menu)} aria-haspopup="menu" aria-expanded={menu}>
          <span className="uav">{initial}</span>
          <span className="utext"><b>{user.name}</b><small>{role.label} · {user.code}</small></span>
          <i className="fa-solid fa-chevron-down uchev" aria-hidden="true" /></button>
        {menu && <>
          <div className="bellshade" onClick={() => setMenu(false)} />
          <div className="usermenu" role="menu">
            <div className="umhead"><span className="uav big">{initial}</span><div><b>{user.name}</b><br /><small>{user.code}</small><br /><span className="rolepill"><i className={'fa-solid ' + role.icon} aria-hidden="true" /> {role.label}</span></div></div>
            <button type="button" role="menuitem" onClick={() => { setMenu(false); setPwOpen(true); }}><i className="fa-solid fa-key" aria-hidden="true" /> Change password</button>
            <button type="button" role="menuitem" className="danger" onClick={onLogout}><i className="fa-solid fa-right-from-bracket" aria-hidden="true" /> Logout</button>
          </div></>}
      </span>
    </div>
    {pwOpen && createPortal(<ChangePassword user={user} onClose={() => setPwOpen(false)} />, document.body)}
  </header>;
}

// Change password: current password, new password and confirmation
function ChangePassword({ user, onClose }: { user: User; onClose: () => void }) {
  const [cur, setCur] = useState(''); const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('');
  const [show, setShow] = useState(false); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [done, setDone] = useState(false);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);
  useEffect(() => { if (done) { const t = setTimeout(onClose, 1800); return () => clearTimeout(t); } }, [done]);
  const long = pw.length >= 6, differs = !!pw && pw !== cur, match = !!pw2 && pw === pw2;
  const score = (pw.length >= 6 ? 1 : 0) + (pw.length >= 10 ? 1 : 0) + (/[A-Z]/.test(pw) && /[a-z]/.test(pw) ? 1 : 0) + (/\d/.test(pw) ? 1 : 0) + (/[^A-Za-z0-9]/.test(pw) ? 1 : 0);
  const level = !pw ? 0 : score <= 1 ? 1 : score <= 3 ? 2 : 3; const levelName = ['', 'Weak', 'Good', 'Strong'][level]; const levelColor = ['#d5e2d8', '#c0392b', '#e0a800', '#1e7a43'][level];
  const ok = !!cur && long && differs && match;
  const submit = async (e: FormEvent) => {
    e.preventDefault(); if (!ok) return; setErr(''); setBusy(true);
    try { await api('/change-password', 'POST', { current: cur, password: pw }); setDone(true); } catch (x: any) { setErr(x.message); }
    setBusy(false);
  };
  const field = (label: string, v: string, set: (s: string) => void, auto?: string, focus?: boolean) => <div><label>{label}</label>
    <div className="pwfield"><input type={show ? 'text' : 'password'} value={v} onChange={e => set(e.target.value)} autoComplete={auto} autoFocus={focus} required />
      <button type="button" className="pweye" onClick={() => setShow(!show)} aria-label={show ? 'Hide passwords' : 'Show passwords'}><i className={'fa-solid ' + (show ? 'fa-eye-slash' : 'fa-eye')} aria-hidden="true" /></button></div></div>;
  const rule = (on: boolean, text: string) => <li className={on ? 'on' : ''}><i className={'fa-solid ' + (on ? 'fa-circle-check' : 'fa-circle')} aria-hidden="true" /> {text}</li>;
  return <div className="modalshade" onClick={onClose}><div className="modal pwmodal" role="dialog" aria-label="Change password" onClick={e => e.stopPropagation()}>
    {done ? <div className="pwdone"><i className="fa-solid fa-circle-check" aria-hidden="true" /><h3>Password changed</h3><p>Use your new password the next time you log in.</p></div> : <form onSubmit={submit}>
      <div className="row" style={{ justifyContent: 'space-between' }}><h3><i className="fa-solid fa-key" aria-hidden="true" /> Change password</h3><button type="button" className="sec sm" onClick={onClose} aria-label="Close"><i className="fa-solid fa-xmark" /></button></div>
      <p><small>Signed in as <b>{user.name}</b> ({user.code}).</small></p>
      {field('Current password', cur, setCur, 'current-password', true)}
      {field('New password', pw, setPw, 'new-password')}
      <div className="pwmeter" aria-hidden="true"><div><i style={{ width: (level / 3 * 100) + '%', background: levelColor }} /></div><small style={{ color: levelColor }}>{levelName}</small></div>
      {field('Confirm new password', pw2, setPw2, 'new-password')}
      <ul className="pwrules">{rule(long, 'At least 6 characters')}{rule(differs, 'Different from your current password')}{rule(match, 'Both new passwords match')}</ul>
      {err && <div className="err" role="alert">{err}</div>}
      <div className="row" style={{ marginTop: 14 }}><button disabled={!ok || busy}><i className="fa-solid fa-lock" aria-hidden="true" /> {busy ? 'Saving…' : 'Change password'}</button><button type="button" className="sec" onClick={onClose}>Cancel</button></div>
    </form>}
  </div></div>;
}
