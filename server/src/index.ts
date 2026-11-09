import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import path from 'path';
import fs from 'fs';
import { db, initDb } from './db';

const PROD = process.env.NODE_ENV === 'production';
const SECRET = process.env.JWT_SECRET || 'dev-secret';
if (PROD && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 24 || process.env.JWT_SECRET === 'dev-secret')) {
  console.error('JWT_SECRET is missing or too short. Set a long random value (24+ characters) in server/.env before running in production.'); process.exit(1);
}
const COURSES = ['BS Criminology', 'BS Information Systems', 'BS Computer Science', 'BS Marine Transportation', 'BS Tourism Management'];
const YEARS = ['1st Year', '2nd Year', '3rd Year', '4th Year'];
const SEMESTERS = ['First Semester', 'Second Semester', 'Summer'];
const app = express();
app.set('trust proxy', 1);   // the site runs behind Nginx, so the real visitor IP is used for the login limiter
app.use((_q, res, next) => {   // basic security headers
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Frame-Options', 'SAMEORIGIN'); res.setHeader('Referrer-Policy', 'same-origin');
  if (PROD) res.setHeader('Strict-Transport-Security', 'max-age=15552000'); next();
});
// In production the site and the API share one address, so other websites are not allowed unless CORS_ORIGIN lists them
app.use(cors(PROD ? { origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',').map(x => x.trim()) : false } : undefined));
app.use(express.json({ limit: '1mb' }));

type Role = 'admin' | 'teacher' | 'student';
interface AuthReq extends Request { user?: { code: string; role: Role } }
const w = (fn: (req: AuthReq, res: Response) => Promise<any>) => (req: Request, res: Response, next: NextFunction) =>
  fn(req as AuthReq, res).catch(e => {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'That ID already exists.' });
    console.error(e); res.status(500).json({ error: 'Server error', ...(process.env.NODE_ENV === 'production' ? {} : { detail: e.sqlMessage || e.message }) });
  });
const need = (...roles: Role[]) => (req: AuthReq, res: Response, next: NextFunction) => {
  try {
    const tok = (req.headers.authorization || '').replace('Bearer ', '');
    const u = jwt.verify(tok, SECRET) as AuthReq['user'];
    if (!u || !roles.includes(u.role)) return res.status(403).json({ error: 'Not allowed' });
    req.user = u; next();
  } catch { res.status(401).json({ error: 'Please log in again' }); }
};
const A = need('admin'), T = need('teacher'), S = need('student');

// ---- System Setup: the active academic term. Everything is recorded under it. ----
const termLabel = (t: any) => ({ ...t, label: `${t.semester}, SY ${t.school_year}` });
const activeTerm = async () => {
  const t = ((await db.query('SELECT * FROM academic_terms WHERE is_active=1 ORDER BY id DESC LIMIT 1')) as any)[0][0];
  if (!t) throw new Error('No active term');
  return termLabel(t);
};

// ---- Auth ----
// Too many wrong passwords for the same ID from the same place: wait 15 minutes
const tries = new Map<string, { n: number; since: number }>();
setInterval(() => { const now = Date.now(); for (const [k, v] of tries) if (now - v.since > 15 * 60e3) tries.delete(k); }, 5 * 60e3).unref();
app.post('/api/login', w(async (req, res) => {
  const { code, password } = req.body;
  const key = `${req.ip}|${String(code || '').toLowerCase()}`; const t = tries.get(key);
  if (t && t.n >= 8 && Date.now() - t.since < 15 * 60e3) return res.status(429).json({ error: 'Too many wrong attempts. Please wait 15 minutes and try again.' });
  const [rows]: any = await db.query('SELECT * FROM users WHERE code=?', [code]);
  const u = rows[0];
  if (!u || !(await bcrypt.compare(password || '', u.password))) {
    const cur = tries.get(key); tries.set(key, cur && Date.now() - cur.since < 15 * 60e3 ? { n: cur.n + 1, since: cur.since } : { n: 1, since: Date.now() });
    return res.status(401).json({ error: 'Wrong ID or password' });
  }
  tries.delete(key);
  let name = 'Registrar';
  if (u.role !== 'admin') {
    const tbl = u.role === 'student' ? 'students WHERE student_id' : 'teachers WHERE teacher_id';
    const rec = (await db.query(`SELECT full_name FROM ${tbl}=?`, [u.code]) as any)[0][0];
    if (!rec) return res.status(401).json({ error: 'No record found for this ID. Please contact the Registrar.' });
    name = rec.full_name;
  }
  res.json({ token: jwt.sign({ code: u.code, role: u.role }, SECRET, { expiresIn: '8h' }), user: { code: u.code, role: u.role, name } });
}));

app.post('/api/change-password', need('admin', 'teacher', 'student'), w(async (req, res) => {
  const current = String(req.body.current || ''), pw = String(req.body.password || '');
  const [rows]: any = await db.query('SELECT password FROM users WHERE code=?', [req.user!.code]);
  if (!rows.length || !(await bcrypt.compare(current, rows[0].password))) return res.status(400).json({ error: 'Your current password is wrong.' });
  if (pw.length < 6) return res.status(400).json({ error: 'The new password must be at least 6 characters.' });
  if (pw === current) return res.status(400).json({ error: 'Please choose a password that is different from your current one.' });
  await db.query('UPDATE users SET password=? WHERE code=?', [await bcrypt.hash(pw, 10), req.user!.code]);
  res.json({ ok: true });
}));

// ---- Admin: stats ----
app.get('/api/admin/stats', A, w(async (_q, res) => {
  const c = async (s: string) => ((await db.query(s)) as any)[0][0].n;
  res.json({ students: await c('SELECT COUNT(*) n FROM students'), teachers: await c('SELECT COUNT(*) n FROM teachers'),
    pending: await c(`SELECT COUNT(*) n FROM requests WHERE status='pending'`) });
}));

// ---- Admin: students (subjects are chosen with checkboxes when adding) ----
// Assessment (tuition, misc, discounts, surcharge) is part of the student's information, one set per semester and school year.
// It is printed automatically on the Registration Form (COR).
const FEE_KEYS = ['tuition', 'misc', 'disc_tf', 'disc_misc', 'surcharge'];
const cleanFees = (x: any) => { const f: Record<string, number> = {}; for (const k of FEE_KEYS) { const n = Number(x?.[k]); f[k] = isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; } return f; };
const saveAssessment = (sid: string, sem: string, sy: string, x: any) => { const f = cleanFees(x); return db.query(
  `INSERT INTO student_assessments(student_id,semester,school_year,tuition,misc,disc_tf,disc_misc,surcharge) VALUES(?,?,?,?,?,?,?,?)
   ON DUPLICATE KEY UPDATE tuition=VALUES(tuition), misc=VALUES(misc), disc_tf=VALUES(disc_tf), disc_misc=VALUES(disc_misc), surcharge=VALUES(surcharge)`,
  [sid, sem, sy, f.tuition, f.misc, f.disc_tf, f.disc_misc, f.surcharge]); };
const getAssessment = async (sid: string, sem: any, sy: any, fallback = false) => {
  const t = sem && sy ? { semester: sem, school_year: sy } : await activeTerm();
  let [rows]: any = await db.query('SELECT tuition, misc, disc_tf, disc_misc, surcharge FROM student_assessments WHERE student_id=? AND semester=? AND school_year=?', [sid, t.semester, t.school_year]);
  if (!rows.length && fallback)   // the form's own term has no assessment: use the newest one entered for this student
    [rows] = await db.query(`SELECT tuition, misc, disc_tf, disc_misc, surcharge FROM student_assessments WHERE student_id=? ORDER BY school_year DESC, FIELD(semester,'Summer','Second Semester','First Semester') LIMIT 1`, [sid]);
  return rows[0] ? Object.fromEntries(Object.entries(rows[0]).map(([k, v]) => [k, Number(v)])) : null;
};
const pickTerm = async (id: any) => {
  if (id) { const t = ((await db.query('SELECT * FROM academic_terms WHERE id=?', [id])) as any)[0][0]; if (t) return termLabel(t); }
  return activeTerm();
};
app.get('/api/admin/students', A, w(async (_q, res) => {
  const t = await activeTerm();
  res.json((await db.query(
    `SELECT s.*, a.tuition, a.misc, a.disc_tf, a.disc_misc, a.surcharge,
       (a.tuition + a.misc - a.disc_tf - a.disc_misc + a.surcharge) total_assessment
     FROM students s LEFT JOIN student_assessments a ON a.student_id=s.student_id AND a.semester=? AND a.school_year=? ORDER BY s.full_name`, [t.semester, t.school_year]) as any)[0]);
}));
app.get('/api/admin/students/:id/assessment', A, w(async (req, res) => {
  const t = await pickTerm(req.query.term);
  const terms = ((await db.query('SELECT id, semester, school_year, is_active FROM academic_terms ORDER BY school_year DESC, FIELD(semester,\'Summer\',\'Second Semester\',\'First Semester\')')) as any)[0].map(termLabel);
  res.json({ term: t.label, term_id: t.id, terms, fees: await getAssessment(req.params.id, t.semester, t.school_year) });
}));
app.put('/api/admin/students/:id/assessment', A, w(async (req, res) => {
  const [s]: any = await db.query('SELECT student_id FROM students WHERE student_id=?', [req.params.id]);
  if (!s.length) return res.status(404).json({ error: 'Student not found.' });
  const t = await pickTerm(req.body.term_id);
  await saveAssessment(req.params.id, t.semester, t.school_year, req.body.fees);
  res.json({ ok: true });
}));
app.post('/api/admin/students', A, w(async (req, res) => {
  const { student_id, course } = req.body;
  const first = String(req.body.first_name || '').trim(), last = String(req.body.last_name || '').trim(), mid = String(req.body.middle_name || '').trim();
  if (!student_id || !first || !last || !course) return res.status(400).json({ error: 'Fill in all required fields.' });
  if (!COURSES.includes(course)) return res.status(400).json({ error: 'Please choose a course from the list.' });
  const yl = YEARS.includes(req.body.year_level) ? req.body.year_level : '1st Year';
  const pw = String(req.body.password || student_id);
  if (pw.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  const ids: number[] = Array.isArray(req.body.subject_ids) ? req.body.subject_ids.map(Number).filter(Number.isInteger) : [];
  const full_name = `${first}${mid ? ' ' + mid[0].toUpperCase() + '.' : ''} ${last}`;
  await db.query('INSERT INTO students(student_id,first_name,last_name,middle_name,full_name,course,year_level) VALUES(?,?,?,?,?,?,?)',
    [student_id, first, last, mid || null, full_name, course, yl]);
  await db.query(`INSERT INTO users(code,password,role) VALUES(?,?,'student')`, [student_id, await bcrypt.hash(pw, 10)]);
  let enrolled = 0; const term = await activeTerm();
  if (ids.length) {
    const [r]: any = await db.query(
      `INSERT IGNORE INTO enrollments(student_id,subject_code,subject_title,units,teacher_id,semester,school_year)
       SELECT ?,subject_code,subject_title,units,teacher_id,semester,school_year FROM subjects WHERE id IN (?) AND course=? AND year_level=? AND semester=? AND school_year=?`,
      [student_id, ids, course, yl, term.semester, term.school_year]);
    enrolled = r.affectedRows;
  }
  if (req.body.fees && Object.values(cleanFees(req.body.fees)).some(v => v > 0)) await saveAssessment(student_id, term.semester, term.school_year, req.body.fees);
  res.json({ ok: true, enrolled });
}));
app.delete('/api/admin/students/:id', A, w(async (req, res) => {
  for (const t of ['grades', 'requests', 'enrollments', 'eval_done', 'notifications', 'student_assessments']) await db.query(`DELETE FROM ${t} WHERE student_id=?`, [req.params.id]);
  await db.query('DELETE FROM students WHERE student_id=?', [req.params.id]);
  await db.query(`DELETE FROM users WHERE code=? AND role='student'`, [req.params.id]);
  res.json({ ok: true });
}));

// ---- Admin: teachers ----
app.get('/api/admin/teachers', A, w(async (_q, res) => res.json((await db.query('SELECT * FROM teachers ORDER BY full_name') as any)[0])));
app.post('/api/admin/teachers', A, w(async (req, res) => {
  const { teacher_id, department, position } = req.body;
  const first = String(req.body.first_name || '').trim(), last = String(req.body.last_name || '').trim(), mid = String(req.body.middle_name || '').trim();
  const tid = String(teacher_id || '').trim();
  const full_name = (first && last)
    ? `${first}${mid ? ' ' + mid[0].toUpperCase() + '.' : ''} ${last}`
    : String(req.body.full_name || '').trim();
  if (!tid || !full_name || !department) return res.status(400).json({ error: 'Fill in Teacher ID, last name, first name and department.' });
  const pw = String(req.body.password || tid);
  if (pw.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  await db.query('INSERT INTO teachers(teacher_id,first_name,last_name,middle_name,full_name,department,position) VALUES(?,?,?,?,?,?,?)',
    [tid, first || null, last || null, mid || null, full_name, department, position || 'Instructor']);
  await db.query(`INSERT INTO users(code,password,role) VALUES(?,?,'teacher')`, [tid, await bcrypt.hash(pw, 10)]);
  res.json({ ok: true });
}));
app.delete('/api/admin/teachers/:id', A, w(async (req, res) => {
  await db.query('UPDATE enrollments SET teacher_id=NULL WHERE teacher_id=?', [req.params.id]);
  await db.query('UPDATE subjects SET teacher_id=NULL WHERE teacher_id=?', [req.params.id]);
  await db.query('DELETE FROM teachers WHERE teacher_id=?', [req.params.id]);
  await db.query(`DELETE FROM users WHERE code=? AND role='teacher'`, [req.params.id]);
  res.json({ ok: true });
}));

app.post('/api/admin/reset-password/:code', A, w(async (req, res) => {
  await db.query(`UPDATE users SET password=? WHERE code=? AND role<>'admin'`, [await bcrypt.hash(req.params.code, 10), req.params.code]);
  res.json({ ok: true });
}));

// ---- Admin: Add / Remove Subject (per course, year level and semester) ----
app.get('/api/admin/subjects', A, w(async (_q, res) => {
  const t = await activeTerm();
  res.json((await db.query(
    `SELECT s.*, t.full_name teacher_name FROM subjects s LEFT JOIN teachers t ON t.teacher_id=s.teacher_id
     WHERE s.semester=? AND s.school_year=? ORDER BY s.course, s.year_level, s.subject_code`, [t.semester, t.school_year]) as any)[0]);
}));
app.post('/api/admin/subjects', A, w(async (req, res) => {
  const { course, year_level } = req.body;
  const term = await activeTerm();   // subjects are always recorded in the active semester and school year
  const code = String(req.body.subject_code || '').trim().toUpperCase();
  const title = String(req.body.subject_title || '').trim();
  const units = Number(req.body.units) || 3;
  if (!COURSES.includes(course) || !YEARS.includes(year_level) || !code || !title)
    return res.status(400).json({ error: 'Fill in course, year level, subject code and title.' });
  const [dup]: any = await db.query('SELECT id FROM subjects WHERE course=? AND year_level=? AND semester=? AND school_year=? AND subject_code=?', [course, year_level, term.semester, term.school_year, code]);
  if (dup.length) return res.status(409).json({ error: `That subject code is already listed for this course and year level in ${term.label}.` });
  const clip = (v: any, n: number) => String(v || '').trim().slice(0, n) || null;
  await db.query('INSERT INTO subjects(course,year_level,semester,school_year,subject_code,subject_title,units,teacher_id,days,time_slot,room) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
    [course, year_level, term.semester, term.school_year, code, title, units, req.body.teacher_id || null, clip(req.body.days, 30), clip(req.body.time_slot, 40), clip(req.body.room, 30)]);
  res.json({ ok: true });
}));
// Assign (or unassign) the teacher of one subject. Students already enrolled in it are updated too, so their subject list shows the teacher.
app.patch('/api/admin/subjects/:id', A, w(async (req, res) => {
  const [rows]: any = await db.query('SELECT * FROM subjects WHERE id=?', [req.params.id]);
  if (!rows.length) return res.status(404).json({ error: 'Subject not found.' });
  const s = rows[0];
  const tid = String(req.body.teacher_id || '').trim() || null;
  if (tid) {
    const [t]: any = await db.query('SELECT teacher_id FROM teachers WHERE teacher_id=?', [tid]);
    if (!t.length) return res.status(404).json({ error: 'Teacher not found.' });
  }
  await db.query('UPDATE subjects SET teacher_id=? WHERE id=?', [tid, s.id]);
  await db.query(
    `UPDATE enrollments e JOIN students st ON st.student_id=e.student_id SET e.teacher_id=?
     WHERE e.subject_code=? AND e.semester=? AND e.school_year=? AND st.course=? AND st.year_level=?`,
    [tid, s.subject_code, s.semester, s.school_year, s.course, s.year_level]);
  res.json({ ok: true });
}));
app.delete('/api/admin/subjects/:id', A, w(async (req, res) => {
  await db.query('DELETE FROM subjects WHERE id=?', [req.params.id]);   // only removes it from the subject list
  res.json({ ok: true });
}));
app.delete('/api/admin/subjects/:id', A, w(async (req, res) => {
  const [rows]: any = await db.query('SELECT * FROM subjects WHERE id=?', [req.params.id]);
  if (rows.length) {
    const s = rows[0];
    await db.query(`DELETE e FROM enrollments e JOIN students st ON st.student_id=e.student_id
      WHERE e.subject_code=? AND e.semester=? AND st.course=? AND st.year_level=?`, [s.subject_code, s.semester, s.course, s.year_level]);
    await db.query('DELETE FROM subjects WHERE id=?', [req.params.id]);
  }
  res.json({ ok: true });
}));

// ---- Admin: COR / COG requests ----
app.get('/api/admin/requests', A, w(async (_q, res) => res.json((await db.query(
  `SELECT r.*, s.full_name, s.course FROM requests r JOIN students s ON s.student_id=r.student_id ORDER BY r.created_at DESC, r.id DESC`) as any)[0])));
// Enrolled subjects of a student for one semester and school year, with the class schedule (for the Registration Form)
const corSubjects = async (course: string, year: string, sid: string, sem: any, sy: any) => ((await db.query(
  `SELECT e.subject_code, e.subject_title, e.units, e.semester, t.full_name teacher_name, sj.days, sj.time_slot, sj.room FROM enrollments e
   LEFT JOIN teachers t ON t.teacher_id=e.teacher_id
   LEFT JOIN subjects sj ON sj.subject_code=e.subject_code AND sj.semester=e.semester AND sj.school_year=e.school_year AND sj.course=? AND sj.year_level=?
   WHERE e.student_id=? AND (? IS NULL OR (e.semester=? AND e.school_year=?)) ORDER BY e.subject_code`,
  [course, year, sid, sem, sem, sy])) as any)[0];
const gradeRows = async (sid: string, sem: any, sy: any) => ((await db.query(
  'SELECT id, subject_code, subject_title, units, prelim, midterm, final, completion, final_grade, remarks FROM grades WHERE student_id=? AND submitted_at IS NOT NULL AND (? IS NULL OR (semester=? AND school_year=?)) ORDER BY subject_code',
  [sid, sem, sem, sy])) as any)[0];
const REQ_COLS = `r.*, DATE_FORMAT(r.issued_on,'%Y-%m-%d') issued_on`;
const STUDENT_COLS = 'student_id, first_name, last_name, middle_name, full_name, course, year_level';

app.get('/api/admin/requests/:id/review', A, w(async (req, res) => {
  const [rows]: any = await db.query(
    `SELECT ${REQ_COLS}, s.full_name, s.first_name, s.last_name, s.middle_name, s.course, s.year_level FROM requests r JOIN students s ON s.student_id=r.student_id WHERE r.id=?`, [req.params.id]);
  if (!rows.length) return res.status(404).json({ error: 'Request not found.' });
  const r = rows[0];
  res.json({ request: { ...r, fees: await getAssessment(r.student_id, r.semester, r.school_year, true) }, subjects: await corSubjects(r.course, r.year_level, r.student_id, r.semester, r.school_year), grades: await gradeRows(r.student_id, r.semester, r.school_year) });
}));

// Decide a request and/or fill in the registrar's part of the document (assessment, document number, date)
app.patch('/api/admin/requests/:id', A, w(async (req, res) => {
  const b = req.body; const status = b.status; const remarks = String(b.remarks || '').trim();
  const [rows]: any = await db.query('SELECT * FROM requests WHERE id=?', [req.params.id]);
  if (!rows.length) return res.status(404).json({ error: 'Request not found.' });
  const r = rows[0]; const sets: string[] = []; const vals: any[] = [];
  if (b.fees && Object.values(cleanFees(b.fees)).some(v => v > 0)) {   // the assessment belongs to the student's information for that term
    const at = r.semester ? { semester: r.semester, school_year: r.school_year } : await activeTerm();
    await saveAssessment(r.student_id, at.semester, at.school_year, b.fees);
  }
  let docNo = String(b.doc_no || '').trim().slice(0, 30);
  if ('doc_no' in b && docNo) { sets.push('doc_no=?'); vals.push(docNo); }
  if (b.issued_on) { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.issued_on))) return res.status(400).json({ error: 'Please use a valid date.' }); sets.push('issued_on=?'); vals.push(b.issued_on); }
  if (status !== undefined) {
    if (!['approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'Invalid status' });
    if (status === 'rejected' && remarks.length < 3) return res.status(400).json({ error: 'Please write the reason for rejecting this request.' });
    if (r.status !== 'pending') return res.status(409).json({ error: 'This request was already decided.' });
    sets.push('status=?', 'remarks=?'); vals.push(status, status === 'rejected' ? remarks : null);
    if (status === 'approved') {
      if (!b.issued_on) sets.push('issued_on=CURDATE()');
      if (!docNo && !r.doc_no) { sets.push('doc_no=?'); vals.push(`${String(new Date().getFullYear()).slice(2)}-${String(r.id).padStart(5, '0')}`); }   // RF No. / CGNo. is generated when left blank
    }
  }
  if (sets.length) await db.query(`UPDATE requests SET ${sets.join(', ')} WHERE id=?`, [...vals, r.id]);
  if (status !== undefined) {
    const term = r.semester ? ` for ${r.semester}, SY ${r.school_year}` : '';
    const msg = status === 'approved'
      ? `Your ${r.type} request${term} was approved. You can now view and print it.`
      : `Your ${r.type} request${term} was rejected. Reason: ${remarks}`;
    await db.query('INSERT INTO notifications(student_id,request_id,kind,message) VALUES(?,?,?,?)', [r.student_id, r.id, status, msg]);
  }
  res.json({ ok: true });
}));

// Student: the approved Registration Form (COR) and Copy of Grades (COG) with everything printed on them
const approvedDoc = (type: 'COR' | 'COG') => w(async (req, res) => {
  const q = req.query.request || null;
  const [rq]: any = await db.query(`SELECT ${REQ_COLS} FROM requests r WHERE r.student_id=? AND r.type=? AND r.status='approved' AND (? IS NULL OR r.id=?) ORDER BY r.id DESC LIMIT 1`, [req.user!.code, type, q, q]);
  if (!rq.length) return res.status(403).json({ error: `Your ${type} request has not been approved yet.` });
  const r = rq[0];
  const [[student]]: any = await db.query(`SELECT ${STUDENT_COLS} FROM students WHERE student_id=?`, [req.user!.code]);
  res.json(type === 'COR'
    ? { request: { ...r, fees: await getAssessment(student.student_id, r.semester, r.school_year, true) }, student, subjects: await corSubjects(student.course, student.year_level, student.student_id, r.semester, r.school_year) }
    : { request: r, student, grades: await gradeRows(student.student_id, r.semester, r.school_year) });
});
app.get('/api/student/cor', S, approvedDoc('COR'));
app.get('/api/student/cog', S, approvedDoc('COG'));

// ---- Teacher: class grade sheet. Grades are on a 100% scale. Submitting locks the sheet: it can no longer be edited or returned. ----
const GRADE_PASS = 75;
const gnum = (v: any) => (v === '' || v === null || v === undefined) ? null : Number(v);
const gok = (v: number | null) => v === null || (Number.isFinite(v) && v >= 0 && v <= 100);
// Final grade = average of Prelim, Midterm and Final. A blank term (late grade) is replaced by the Completion grade.
const computeFinal = (g: { prelim: number | null; midterm: number | null; final: number | null; completion: number | null }) => {
  const parts = [g.prelim, g.midterm, g.final].map(v => v ?? g.completion);
  return parts.some(v => v === null) ? null : Math.round(((parts as number[]).reduce((x, y) => x + y, 0) / 3) * 100) / 100;
};
const myClass = async (req: AuthReq, id: any) => {
  const t = await activeTerm();
  const [r]: any = await db.query('SELECT * FROM subjects WHERE id=? AND teacher_id=? AND semester=? AND school_year=?', [id, req.user!.code, t.semester, t.school_year]);
  return r[0] || null;
};
const roster = async (s: any) => ((await db.query(
  `SELECT st.student_id, st.first_name, st.last_name, st.middle_name, st.full_name, g.prelim, g.midterm, g.final, g.completion, g.final_grade, g.remarks
   FROM enrollments e JOIN students st ON st.student_id=e.student_id
   LEFT JOIN grades g ON g.student_id=e.student_id AND g.subject_code=e.subject_code AND g.semester=e.semester AND g.school_year=e.school_year
   WHERE e.subject_code=? AND e.semester=? AND e.school_year=? AND st.course=? AND st.year_level=?
   ORDER BY COALESCE(st.last_name, st.full_name), st.first_name, st.full_name`,
  [s.subject_code, s.semester, s.school_year, s.course, s.year_level])) as any)[0];
const sheetOf = async (s: any) => {
  const [sub]: any = await db.query('SELECT submitted_at FROM grade_submissions WHERE subject_id=?', [s.id]);
  return { subject: s, locked: !!sub.length, submitted_at: sub[0]?.submitted_at || null, students: await roster(s) };
};
// parse and check the grades sent by the teacher; returns clean rows
const cleanSheet = (body: any, ids: Set<string>) => {
  const out: any[] = [];
  for (const x of Array.isArray(body.grades) ? body.grades : []) {
    if (!ids.has(String(x.student_id))) continue;
    const g = { student_id: String(x.student_id), prelim: gnum(x.prelim), midterm: gnum(x.midterm), final: gnum(x.final), completion: gnum(x.completion) };
    if (![g.prelim, g.midterm, g.final, g.completion].every(gok)) throw Object.assign(new Error('Grades must be numbers from 0 to 100.'), { status: 400 });
    if (g.prelim !== null && g.midterm !== null && g.final !== null) g.completion = null;   // completion is only used to fill a blank term
    out.push(g);
  }
  return out;
};
const upsertGrade = (conn: any, s: any, g: any, final_grade: number | null, remarks: string | null, submit: boolean) => conn.query(
  `INSERT INTO grades(student_id,subject_code,subject_title,units,semester,school_year,prelim,midterm,final,completion,final_grade,remarks,submitted_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,${submit ? 'NOW()' : 'NULL'})
   ON DUPLICATE KEY UPDATE subject_title=VALUES(subject_title), units=VALUES(units), prelim=VALUES(prelim), midterm=VALUES(midterm), final=VALUES(final), completion=VALUES(completion),
     final_grade=VALUES(final_grade), remarks=VALUES(remarks), submitted_at=VALUES(submitted_at)`,
  [g.student_id, s.subject_code, s.subject_title, s.units, s.semester, s.school_year, g.prelim, g.midterm, g.final, g.completion, final_grade, remarks]);

app.get('/api/teacher/class-grades/:id', T, w(async (req, res) => {
  const s = await myClass(req, req.params.id);
  if (!s) return res.status(404).json({ error: 'That subject is not assigned to you in the active term.' });
  res.json(await sheetOf(s));
}));
app.put('/api/teacher/class-grades/:id', T, w(async (req, res) => {   // save a draft
  const s = await myClass(req, req.params.id);
  if (!s) return res.status(404).json({ error: 'That subject is not assigned to you in the active term.' });
  const sheet = await sheetOf(s);
  if (sheet.locked) return res.status(409).json({ error: 'These grades were already submitted. They can no longer be edited.' });
  let rows: any[];
  try { rows = cleanSheet(req.body, new Set(sheet.students.map((x: any) => x.student_id))); } catch (e: any) { return res.status(e.status || 500).json({ error: e.message }); }
  for (const g of rows) await upsertGrade(db, s, g, null, null, false);
  res.json({ ok: true });
}));
app.post('/api/teacher/class-grades/:id/submit', T, w(async (req, res) => {
  if (req.body.confirmed !== 2) return res.status(400).json({ error: 'Please confirm twice before submitting.' });
  const s = await myClass(req, req.params.id);
  if (!s) return res.status(404).json({ error: 'That subject is not assigned to you in the active term.' });
  const sheet = await sheetOf(s);
  if (sheet.locked) return res.status(409).json({ error: 'These grades were already submitted.' });
  if (!sheet.students.length) return res.status(400).json({ error: 'No students are enrolled in this subject.' });
  let rows: any[];
  try { rows = cleanSheet(req.body, new Set(sheet.students.map((x: any) => x.student_id))); } catch (e: any) { return res.status(e.status || 500).json({ error: e.message }); }
  const byId = new Map(rows.map(g => [g.student_id, g]));
  const missing = sheet.students.filter((st: any) => { const g = byId.get(st.student_id); return !g || computeFinal(g) === null; });
  if (missing.length) return res.status(400).json({ error: `${missing.length} student(s) still have missing grades (${missing.slice(0, 3).map((m: any) => m.full_name).join(', ')}${missing.length > 3 ? ', …' : ''}). Enter every term, or a completion grade for a late grade.` });
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    for (const g of rows) { const f = computeFinal(g)!; await upsertGrade(conn, s, g, f, f >= GRADE_PASS ? 'Passed' : 'Failed', true); }
    await conn.query('INSERT INTO grade_submissions(subject_id,teacher_id,submitted_at) VALUES(?,?,NOW())', [s.id, req.user!.code]);
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
  res.json({ ok: true });
}));

// Teacher: the subjects assigned to this teacher (code, course, year level, semester) with the names of the students enrolled in each
app.get('/api/teacher/classes', T, w(async (req, res) => {
  const term = await activeTerm();
  const [subs]: any = await db.query(
    `SELECT id, course, year_level, semester, school_year, subject_code, subject_title, units FROM subjects WHERE teacher_id=? AND semester=? AND school_year=?
     ORDER BY course, year_level, subject_code`, [req.user!.code, term.semester, term.school_year]);
  const out: any[] = [];
  const [subm]: any = await db.query('SELECT subject_id FROM grade_submissions');
  const done = new Set(subm.map((x: any) => x.subject_id));
  for (const s of subs) {
    const [students]: any = await db.query(
      `SELECT st.student_id, st.full_name FROM enrollments e JOIN students st ON st.student_id=e.student_id
       WHERE e.subject_code=? AND e.semester=? AND e.school_year=? AND st.course=? AND st.year_level=? ORDER BY st.full_name`,
      [s.subject_code, s.semester, s.school_year, s.course, s.year_level]);
    out.push({ ...s, students, submitted: done.has(s.id) });
  }
  res.json(out);
}));

// ---- Teacher evaluation: the admin starts and ends evaluation periods; reports are anonymous ----
const periodLabel = (p: any) => p.semester === 'Earlier' ? 'Earlier evaluations' : `${p.semester}, SY ${p.school_year}`;
const withLabel = (p: any) => ({ ...p, label: periodLabel(p) });
const openPeriod = async () => { const p = ((await db.query(`SELECT * FROM eval_periods WHERE status='open' ORDER BY id DESC LIMIT 1`)) as any)[0][0]; return p ? withLabel(p) : null; };
const periodRows = async () => ((await db.query(
  `SELECT p.*, (SELECT COUNT(*) FROM evaluations e WHERE e.period_id=p.id) responses,
          (SELECT COUNT(DISTINCT d.student_id) FROM eval_done d WHERE d.period_id=p.id) participants
   FROM eval_periods p ORDER BY p.id DESC`)) as any)[0].map(withLabel);
const postNews = (title: string, body: string) => db.query('INSERT INTO announcements(title,body) VALUES(?,?)', [title, body]);

const evalSummary = async (periodId: number, teacherId?: string) => {
  const where = 'WHERE e.period_id=?' + (teacherId ? ' AND e.teacher_id=?' : '');
  const p: any[] = teacherId ? [periodId, teacherId] : [periodId];
  const avg = '(e.r1+e.r2+e.r3+e.r4+e.r5)/5';
  const [summary]: any = await db.query(
    `SELECT t.teacher_id, t.full_name, t.department, e.subject_code, e.subject_title, COUNT(*) total,
       AVG(e.r1) q1, AVG(e.r2) q2, AVG(e.r3) q3, AVG(e.r4) q4, AVG(e.r5) q5, AVG(${avg}) overall,
       SUM(ROUND(${avg})=1) d1, SUM(ROUND(${avg})=2) d2, SUM(ROUND(${avg})=3) d3, SUM(ROUND(${avg})=4) d4, SUM(ROUND(${avg})=5) d5
     FROM evaluations e JOIN teachers t ON t.teacher_id=e.teacher_id ${where}
     GROUP BY t.teacher_id, t.full_name, t.department, e.subject_code, e.subject_title ORDER BY t.full_name, e.subject_code`, p);
  const [comments]: any = await db.query(
    `SELECT e.id, t.teacher_id, t.full_name teacher, e.subject_code, e.subject_title, ROUND(${avg},2) overall, e.feedback, e.submitted_on
     FROM evaluations e JOIN teachers t ON t.teacher_id=e.teacher_id ${where} AND e.feedback <> ''
     ORDER BY e.submitted_on DESC, e.id DESC`, p);
  return { summary, comments };
};
// teachers only see closed periods, so a teacher cannot work out who wrote a comment while students are still submitting
const evalReport = async (periodQ: any, teacherId?: string) => {
  const all = await periodRows();
  const periods = teacherId ? all.filter((x: any) => x.status === 'closed') : all;
  const want = Number(periodQ);
  const period = periods.find((x: any) => x.id === want) || periods.find((x: any) => x.status === 'open') || periods[0] || null;
  const eligible = ((await db.query('SELECT COUNT(DISTINCT student_id) n FROM enrollments WHERE teacher_id IS NOT NULL')) as any)[0][0].n;
  if (!period) return { periods, period: null, summary: [], comments: [], eligible };
  return { periods, period, eligible, ...(await evalSummary(period.id, teacherId)) };
};
app.get('/api/admin/evaluations', A, w(async (req, res) => res.json(await evalReport(req.query.period))));
app.get('/api/teacher/evaluations', T, w(async (req, res) => res.json(await evalReport(req.query.period, req.user!.code))));

app.post('/api/admin/eval-periods', A, w(async (req, res) => {
  const term = await activeTerm(); const semester = term.semester, school_year = term.school_year;   // an evaluation always runs for the active term
  const open = await openPeriod();
  if (open) return res.status(409).json({ error: `An evaluation is already open (${open.label}). End it first.` });
  const [dup]: any = await db.query('SELECT id FROM eval_periods WHERE semester=? AND school_year=?', [semester, school_year]);
  if (dup.length) return res.status(409).json({ error: 'That evaluation period already exists. Select it in the list and press Reopen.' });
  await db.query('INSERT INTO eval_periods(semester,school_year) VALUES(?,?)', [semester, school_year]);
  await postNews('Teacher evaluation is now open', `The teacher evaluation for ${semester}, SY ${school_year} is open. Please open the Evaluation page and rate your teachers. Your answers are anonymous.`);
  res.json({ ok: true });
}));
app.patch('/api/admin/eval-periods/:id', A, w(async (req, res) => {
  const [rows]: any = await db.query('SELECT * FROM eval_periods WHERE id=?', [req.params.id]);
  if (!rows.length) return res.status(404).json({ error: 'Evaluation period not found.' });
  const per = rows[0]; const status = req.body.status;
  if (!['open', 'closed'].includes(status)) return res.status(400).json({ error: 'Invalid status' });
  if (per.status === status) return res.json({ ok: true });
  if (status === 'open') {
    if (per.semester === 'Earlier') return res.status(400).json({ error: 'Earlier evaluations cannot be reopened.' });
    const at = await activeTerm();
    if (per.semester !== at.semester || per.school_year !== at.school_year) return res.status(409).json({ error: 'That evaluation belongs to a past term. Only the active term can run an evaluation.' });
    const open = await openPeriod();
    if (open) return res.status(409).json({ error: `An evaluation is already open (${open.label}). End it first.` });
    await db.query(`UPDATE eval_periods SET status='open', closed_at=NULL WHERE id=?`, [per.id]);
    await postNews('Teacher evaluation is open again', `The teacher evaluation for ${per.semester}, SY ${per.school_year} was reopened. Please finish your evaluation.`);
  } else {
    await db.query(`UPDATE eval_periods SET status='closed', closed_at=NOW() WHERE id=?`, [per.id]);
    await postNews('Teacher evaluation is closed', `The teacher evaluation for ${per.semester}, SY ${per.school_year} has ended. Thank you to everyone who took part.`);
  }
  res.json({ ok: true });
}));

// ---- Student ----
app.get('/api/student/me', S, w(async (req, res) => res.json((await db.query('SELECT * FROM students WHERE student_id=?', [req.user!.code]) as any)[0][0])));
app.get('/api/student/requests', S, w(async (req, res) => res.json((await db.query('SELECT * FROM requests WHERE student_id=? ORDER BY created_at DESC', [req.user!.code]) as any)[0])));
app.post('/api/student/requests', S, w(async (req, res) => {
  const { type, semester, school_year } = req.body;
  if (!['COR', 'COG'].includes(type)) return res.status(400).json({ error: 'Invalid type' });
  if (!SEMESTERS.includes(semester)) return res.status(400).json({ error: 'Please choose a semester.' });
  const m = /^(\d{4})-(\d{4})$/.exec(String(school_year || ''));
  if (!m || Number(m[2]) !== Number(m[1]) + 1) return res.status(400).json({ error: 'Please choose a school year.' });
  const [known]: any = await db.query('SELECT id FROM academic_terms WHERE semester=? AND school_year=?', [semester, school_year]);
  if (!known.length) return res.status(400).json({ error: 'That semester and school year is not available. Please choose from the list.' });
  const [p]: any = await db.query(
    `SELECT id FROM requests WHERE student_id=? AND type=? AND semester=? AND school_year=? AND status='pending'`,
    [req.user!.code, type, semester, school_year]);
  if (p.length) return res.status(409).json({ error: `You already have a pending ${type} request for ${semester}, SY ${school_year}.` });
  await db.query('INSERT INTO requests(student_id,type,semester,school_year) VALUES(?,?,?,?)', [req.user!.code, type, semester, school_year]);
  res.json({ ok: true });
}));
app.get('/api/student/grades', S, w(async (req, res) => {
  const [oks]: any = await db.query(
    `SELECT * FROM requests WHERE student_id=? AND type='COG' AND status='approved' AND (? IS NULL OR id=?) ORDER BY created_at DESC, id DESC LIMIT 1`,
    [req.user!.code, req.query.request || null, req.query.request || null]);
  if (!oks.length) return res.status(403).json({ error: 'Your COG request has not been approved yet.' });
  const r = oks[0];   // only the semester and school year that this COG was approved for
  res.json((await db.query('SELECT * FROM grades WHERE student_id=? AND submitted_at IS NOT NULL AND (? IS NULL OR (semester=? AND school_year=?)) ORDER BY subject_code',
    [req.user!.code, r.semester, r.semester, r.school_year]) as any)[0]);
}));
app.get('/api/student/enrollments', S, w(async (req, res) => {
  const t = await activeTerm();   // the student's subjects for the active semester and school year
  res.json((await db.query(
    `SELECT e.id, e.subject_code, e.subject_title, e.units, e.semester, e.school_year, t.full_name teacher_name
     FROM enrollments e LEFT JOIN teachers t ON t.teacher_id=e.teacher_id WHERE e.student_id=? AND e.semester=? AND e.school_year=? ORDER BY e.subject_code`,
    [req.user!.code, t.semester, t.school_year]) as any)[0]);
}));

app.get('/api/student/eval-options', S, w(async (req, res) => {
  const teachers = (await db.query('SELECT teacher_id, full_name, department FROM teachers ORDER BY full_name') as any)[0];
  const at = await activeTerm();
  const subjects = (await db.query('SELECT subject_code, subject_title, teacher_id FROM enrollments WHERE student_id=? AND semester=? AND school_year=?', [req.user!.code, at.semester, at.school_year]) as any)[0];
  const period = await openPeriod();
  const done = period ? (await db.query('SELECT teacher_id, subject_code FROM eval_done WHERE student_id=? AND period_id=?', [req.user!.code, period.id]) as any)[0] : [];
  res.json({ period, teachers, subjects, done });
}));
app.post('/api/student/evaluations', S, w(async (req, res) => {
  const { teacher_id, subject_code, subject_title, ratings, feedback } = req.body;
  if (!teacher_id || !String(subject_code || '').trim() || !String(subject_title || '').trim())
    return res.status(400).json({ error: 'Choose a teacher and enter the subject.' });
  if (!Array.isArray(ratings) || ratings.length !== 5 || !ratings.every((n: any) => Number.isInteger(n) && n >= 1 && n <= 5))
    return res.status(400).json({ error: 'Please answer every question.' });
  const period = await openPeriod();
  if (!period) return res.status(403).json({ error: 'Teacher evaluation is closed right now. Please wait until the Registrar opens it.' });
  const code = String(subject_code).trim().toUpperCase();
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [t]: any = await conn.query('SELECT teacher_id FROM teachers WHERE teacher_id=?', [teacher_id]);
    if (!t.length) { await conn.rollback(); return res.status(404).json({ error: 'Teacher not found.' }); }
    try {
      // Only blocks repeats. It is NOT linked to the answers.
      await conn.query('INSERT INTO eval_done(student_id,teacher_id,subject_code,period_id) VALUES(?,?,?,?)', [req.user!.code, teacher_id, code, period.id]);
    } catch (e: any) {
      await conn.rollback();
      if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'You already evaluated this teacher for that subject.' });
      throw e;
    }
    await conn.query(`INSERT INTO evaluations(teacher_id,subject_code,subject_title,r1,r2,r3,r4,r5,feedback,submitted_on,period_id) VALUES(?,?,?,?,?,?,?,?,?,CURDATE(),?)`,
      [teacher_id, code, String(subject_title).trim(), ...ratings, String(feedback || '').slice(0, 1000), period.id]);
    await conn.commit();
    res.json({ ok: true });
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
}));
app.get('/api/student/notifications', S, w(async (req, res) => res.json((await db.query(
  'SELECT id, request_id, kind, message, is_read, created_at FROM notifications WHERE student_id=? ORDER BY created_at DESC, id DESC LIMIT 30',
  [req.user!.code]) as any)[0])));
app.post('/api/student/notifications/read', S, w(async (req, res) => {
  if (req.body.id) await db.query('UPDATE notifications SET is_read=1 WHERE id=? AND student_id=?', [req.body.id, req.user!.code]);
  else await db.query('UPDATE notifications SET is_read=1 WHERE student_id=?', [req.user!.code]);
  res.json({ ok: true });
}));

// ---- Announcements and academic calendar (admin writes, everyone reads) ----
const ANY = need('admin', 'teacher', 'student');
const CATEGORIES = ['class', 'exam', 'holiday', 'event', 'deadline'];

app.get('/api/announcements', ANY, w(async (_q, res) => res.json((await db.query(
  'SELECT id, title, body, created_at FROM announcements ORDER BY created_at DESC, id DESC LIMIT 50') as any)[0])));
app.post('/api/admin/announcements', A, w(async (req, res) => {
  const title = String(req.body.title || '').trim(), body = String(req.body.body || '').trim();
  if (!title || !body) return res.status(400).json({ error: 'Write a title and a message.' });
  await db.query('INSERT INTO announcements(title,body) VALUES(?,?)', [title.slice(0, 150), body.slice(0, 2000)]);
  res.json({ ok: true });
}));
app.delete('/api/admin/announcements/:id', A, w(async (req, res) => {
  await db.query('DELETE FROM announcements WHERE id=?', [req.params.id]); res.json({ ok: true });
}));

app.get('/api/calendar', ANY, w(async (_q, res) => res.json((await db.query(
  `SELECT id, title, category, DATE_FORMAT(event_date,'%Y-%m-%d') AS event_date, DATE_FORMAT(end_date,'%Y-%m-%d') AS end_date
   FROM calendar_events ORDER BY calendar_events.event_date, id`) as any)[0])));
const readEvent = (body: any) => {
  const title = String(body.title || '').trim(); const date = String(body.event_date || '').slice(0, 10); const end = String(body.end_date || '').slice(0, 10) || null;
  const category = CATEGORIES.includes(body.category) ? body.category : 'event';
  const okDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
  if (!title || !okDate(date)) return { error: 'Enter an event title and a date.' };
  if (end && (!okDate(end) || end < date)) return { error: 'The end date must be on or after the start date.' };
  return { title: title.slice(0, 150), date, end, category };
};
app.post('/api/admin/calendar', A, w(async (req, res) => {
  const e: any = readEvent(req.body); if (e.error) return res.status(400).json({ error: e.error });
  await db.query('INSERT INTO calendar_events(title,event_date,end_date,category) VALUES(?,?,?,?)', [e.title, e.date, e.end, e.category]);
  res.json({ ok: true });
}));
app.put('/api/admin/calendar/:id', A, w(async (req, res) => {   // edit an event that is already on the calendar
  const e: any = readEvent(req.body); if (e.error) return res.status(400).json({ error: e.error });
  const [r]: any = await db.query('UPDATE calendar_events SET title=?, event_date=?, end_date=?, category=? WHERE id=?', [e.title, e.date, e.end, e.category, req.params.id]);
  if (!r.affectedRows) return res.status(404).json({ error: 'Event not found.' });
  res.json({ ok: true });
}));
app.delete('/api/admin/calendar/:id', A, w(async (req, res) => {
  await db.query('DELETE FROM calendar_events WHERE id=?', [req.params.id]); res.json({ ok: true });
}));

// ---- Academic credentials: the "Graduates Request for Academic Credentials" form with a reserved date (ESTI-REG007) ----
const CRED_ITEMS = ['Official Transcript of Records', 'Diploma', 'List of Graduates', 'Basic Safety Course Certificate/Marine', 'Certificate of Grades',
  'OJT Certificate/Marine', 'Certificate of Graduation', 'Certificate of Good Moral', 'Authentication of Credentials', 'Others'];
const CRED_TABLE = `CREATE TABLE IF NOT EXISTS academic_credential_requests(id INT AUTO_INCREMENT PRIMARY KEY, student_id VARCHAR(30) NOT NULL, items TEXT NOT NULL, other_text VARCHAR(120) NULL, purpose VARCHAR(255) NULL, last_attendance VARCHAR(60) NULL, tel VARCHAR(60) NULL, address VARCHAR(255) NULL, reservation_date DATE NOT NULL, status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending', remarks TEXT NULL, release_date DATE NULL, released_at DATETIME NULL, release_note VARCHAR(255) NULL, fees TEXT NULL, total DECIMAL(10,2) NULL, or_number VARCHAR(40) NULL, date_issued DATE NULL, grac_no VARCHAR(40) NULL, clear_librarian TINYINT(1) NOT NULL DEFAULT 0, clear_head TINYINT(1) NOT NULL DEFAULT 0, clear_cashier TINYINT(1) NOT NULL DEFAULT 0, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)`;
const ASSESS_TABLE = `CREATE TABLE IF NOT EXISTS student_assessments(id INT AUTO_INCREMENT PRIMARY KEY, student_id VARCHAR(30) NOT NULL, semester VARCHAR(20) NOT NULL, school_year VARCHAR(9) NOT NULL,
  tuition DECIMAL(10,2) NOT NULL DEFAULT 0, misc DECIMAL(10,2) NOT NULL DEFAULT 0, disc_tf DECIMAL(10,2) NOT NULL DEFAULT 0, disc_misc DECIMAL(10,2) NOT NULL DEFAULT 0, surcharge DECIMAL(10,2) NOT NULL DEFAULT 0,
  UNIQUE KEY uq_assess(student_id, semester, school_year))`;
const GRADE_SUB_TABLE = `CREATE TABLE IF NOT EXISTS grade_submissions(id INT AUTO_INCREMENT PRIMARY KEY, subject_id INT NOT NULL, teacher_id VARCHAR(30) NOT NULL, submitted_at DATETIME NOT NULL, UNIQUE KEY uq_gsub(subject_id))`;
const CRED_DAYS = 14;      // processing time before a reserved date can be used
const CRED_PER_DAY = 20;   // how many reservations the Registrar accepts per day
const pad2 = (n: number) => String(n).padStart(2, '0');
const ymdOf = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const CRED_COLS = `c.id, c.student_id, c.items, c.other_text, c.purpose, c.last_attendance, c.tel, c.address,
  DATE_FORMAT(c.reservation_date,'%Y-%m-%d') reservation_date, c.status, c.remarks, DATE_FORMAT(c.release_date,'%Y-%m-%d') release_date, DATE_FORMAT(c.released_at,'%Y-%m-%d') released_at, c.release_note,
  c.fees, c.total, c.or_number, DATE_FORMAT(c.date_issued,'%Y-%m-%d') date_issued, c.grac_no, c.clear_librarian, c.clear_head, c.clear_cashier, c.created_at`;
const credOut = (r: any) => ({ ...r, items: JSON.parse(r.items || '[]'), fees: r.fees ? JSON.parse(r.fees) : {} });

app.get('/api/student/credential-items', S, w(async (req, res) => {
  const [[profile]]: any = await db.query('SELECT student_id, first_name, last_name, middle_name, full_name, course, year_level FROM students WHERE student_id=?', [req.user!.code]);
  const [full]: any = await db.query(
    `SELECT DATE_FORMAT(reservation_date,'%Y-%m-%d') d FROM academic_credential_requests WHERE status<>'rejected' AND reservation_date>=CURDATE()
     GROUP BY DATE_FORMAT(reservation_date,'%Y-%m-%d') HAVING COUNT(*)>=?`, [CRED_PER_DAY]);
  res.json({ items: CRED_ITEMS, days: CRED_DAYS, per_day: CRED_PER_DAY, full: full.map((x: any) => x.d), profile });
}));
app.get('/api/student/credentials', S, w(async (req, res) => {
  const [rows]: any = await db.query(`SELECT ${CRED_COLS} FROM academic_credential_requests c WHERE c.student_id=? ORDER BY c.id DESC`, [req.user!.code]);
  res.json(rows.map(credOut));
}));
app.post('/api/student/credentials', S, w(async (req, res) => {
  const b = req.body;
  const list: string[] = Array.isArray(b.items) ? b.items.filter((i: any) => CRED_ITEMS.includes(i)) : [];
  if (!list.length) return res.status(400).json({ error: 'Please check at least one credential.' });
  const other = String(b.other || '').trim().slice(0, 120);
  if (list.includes('Others') && !other) return res.status(400).json({ error: 'Please write the other credential you need.' });
  const tel = String(b.tel || '').trim().slice(0, 60), address = String(b.address || '').trim().slice(0, 255), last = String(b.last_attendance || '').trim().slice(0, 60);
  if (!last || !tel || !address) return res.status(400).json({ error: 'Please fill in last attendance in school, telephone number and address.' });
  const date = String(b.reservation_date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: 'Please choose a reservation date.' });
  const d = new Date(date + 'T00:00:00'); const min = new Date(); min.setHours(0, 0, 0, 0); min.setDate(min.getDate() + CRED_DAYS);
  if (isNaN(d.getTime()) || d < min) return res.status(400).json({ error: `The earliest reservation date is ${ymdOf(min)}. Processing takes ${CRED_DAYS / 7} weeks.` });
  if (d.getDay() === 0 || d.getDay() === 6) return res.status(400).json({ error: 'The Registrar is open Monday to Friday. Please choose a weekday.' });
  const [[cnt]]: any = await db.query(`SELECT COUNT(*) n FROM academic_credential_requests WHERE reservation_date=? AND status<>'rejected'`, [date]);
  if (cnt.n >= CRED_PER_DAY) return res.status(409).json({ error: 'That date is fully booked. Please choose another date.' });
  const [pend]: any = await db.query(`SELECT items FROM academic_credential_requests WHERE student_id=? AND status='pending'`, [req.user!.code]);
  const taken = new Set<string>(pend.flatMap((p: any) => JSON.parse(p.items)));
  const dupe = list.find(i => i !== 'Others' && taken.has(i));
  if (dupe) return res.status(409).json({ error: `You already have a pending request for ${dupe}.` });
  await db.query(
    `INSERT INTO academic_credential_requests(student_id,items,other_text,purpose,last_attendance,tel,address,reservation_date) VALUES(?,?,?,?,?,?,?,?)`,
    [req.user!.code, JSON.stringify(list), other || null, String(b.purpose || '').trim().slice(0, 255), last, tel, address, date]);
  res.json({ ok: true });
}));
app.delete('/api/student/credentials/:id', S, w(async (req, res) => {
  const [r]: any = await db.query(`DELETE FROM academic_credential_requests WHERE id=? AND student_id=? AND status='pending'`, [req.params.id, req.user!.code]);
  if (!r.affectedRows) return res.status(409).json({ error: 'Only a pending request can be cancelled.' });
  res.json({ ok: true });
}));

app.get('/api/admin/credentials', A, w(async (_q, res) => {
  const [rows]: any = await db.query(
    `SELECT ${CRED_COLS}, st.full_name, st.first_name, st.last_name, st.middle_name, st.course, st.year_level
     FROM academic_credential_requests c LEFT JOIN students st ON st.student_id=c.student_id ORDER BY c.status='pending' DESC, c.reservation_date, c.id DESC`);
  res.json({ rows: rows.map(credOut), days: CRED_DAYS, per_day: CRED_PER_DAY });
}));
// Registrar side of the form: decision, assessment (fees), clearances, O.R. number, dates and GRAC number
app.patch('/api/admin/credentials/:id', A, w(async (req, res) => {
  const [rows]: any = await db.query(`SELECT *, DATE_FORMAT(reservation_date,'%Y-%m-%d') rdate FROM academic_credential_requests WHERE id=?`, [req.params.id]);
  if (!rows.length) return res.status(404).json({ error: 'Request not found.' });
  const r = rows[0]; const b = req.body; const items: string[] = JSON.parse(r.items || '[]');
  const sets: string[] = []; const vals: any[] = []; const isDate = (v: any) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
  if (b.fees && typeof b.fees === 'object') {
    const fees: Record<string, number> = {}; let total = 0;
    for (const k of Object.keys(b.fees)) { const n = Number(b.fees[k]); if (items.includes(k) && isFinite(n) && n > 0) { fees[k] = Math.round(n * 100) / 100; total += fees[k]; } }
    sets.push('fees=?', 'total=?'); vals.push(JSON.stringify(fees), Object.keys(fees).length ? Math.round(total * 100) / 100 : null);
  }
  for (const k of ['or_number', 'grac_no']) if (k in b) { sets.push(`${k}=?`); vals.push(String(b[k] || '').trim().slice(0, 40) || null); }
  for (const k of ['date_issued', 'release_date']) if (k in b) {
    if (b[k] && !isDate(b[k])) return res.status(400).json({ error: 'Please use a valid date.' });
    sets.push(`${k}=?`); vals.push(b[k] || null);
  }
  for (const k of ['clear_librarian', 'clear_head', 'clear_cashier']) if (k in b) { sets.push(`${k}=?`); vals.push(b[k] ? 1 : 0); }
  let note = '';
  if (b.status && b.status !== r.status) {
    if (r.status !== 'pending') return res.status(409).json({ error: 'This request was already decided.' });
    if (b.status === 'approved') {
      sets.push(`status='approved'`);   // the release date is scheduled later by the Registrar (Release Schedule)
      note = isDate(b.release_date)
        ? `Your request for academic credentials was approved. It will be released on ${b.release_date}.`
        : 'Your request for academic credentials was verified and approved. It is now being processed. The Registrar will notify you of your release date.';
    } else if (b.status === 'rejected') {
      const why = String(b.remarks || '').trim();
      if (why.length < 3) return res.status(400).json({ error: 'Please give at least one reason for the rejection.' });
      sets.push(`status='rejected'`, 'remarks=?'); vals.push(why.slice(0, 1000));   // one reason per line
      const reasons = why.split('\n').map(x => x.trim()).filter(Boolean);
      note = `Your request for academic credentials was rejected. Reason${reasons.length > 1 ? 's' : ''}: ${reasons.join('; ')}`;
    } else return res.status(400).json({ error: 'Invalid status.' });
  }
  if (!sets.length) return res.json({ ok: true });
  await db.query(`UPDATE academic_credential_requests SET ${sets.join(', ')} WHERE id=?`, [...vals, r.id]);
  if (note) await db.query(`INSERT INTO notifications(student_id,request_id,kind,message) VALUES(?,NULL,?,?)`, [r.student_id, b.status, note.slice(0, 500)]);
  res.json({ ok: true });
}));

// Release Schedule (Registrar): set the release date of approved requests, then mark them as released
const credList = (r: any) => (JSON.parse(r.items || '[]') as string[]).map(i => i === 'Others' && r.other_text ? r.other_text : i).join(', ');
app.post('/api/admin/credentials/schedule', A, w(async (req, res) => {
  const ids: number[] = (Array.isArray(req.body.ids) ? req.body.ids : []).map(Number).filter((n: number) => Number.isInteger(n));
  const date = String(req.body.release_date || ''); const note = String(req.body.note || '').trim().slice(0, 255);
  if (!ids.length) return res.status(400).json({ error: 'Select at least one request.' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: 'Please choose a release date.' });
  const d = new Date(date + 'T00:00:00'); const today = new Date(); today.setHours(0, 0, 0, 0);
  if (isNaN(d.getTime()) || d < today) return res.status(400).json({ error: 'The release date cannot be in the past.' });
  if (d.getDay() === 0 || d.getDay() === 6) return res.status(400).json({ error: 'The Registrar is open Monday to Friday. Please choose a weekday.' });
  const [rows]: any = await db.query(`SELECT id, student_id, items, other_text, DATE_FORMAT(release_date,'%Y-%m-%d') rdate, released_at FROM academic_credential_requests WHERE id IN (?) AND status='approved'`, [ids]);
  if (!rows.length) return res.status(400).json({ error: 'Only approved requests can be scheduled for release.' });
  if (rows.some((r: any) => r.released_at)) return res.status(409).json({ error: 'A request that was already released cannot be rescheduled.' });
  const [[cnt]]: any = await db.query(`SELECT COUNT(*) n FROM academic_credential_requests WHERE release_date=? AND status='approved' AND id NOT IN (?)`, [date, rows.map((r: any) => r.id)]);
  if (cnt.n + rows.length > CRED_PER_DAY) return res.status(409).json({ error: `That date can take only ${Math.max(0, CRED_PER_DAY - cnt.n)} more release(s). The limit is ${CRED_PER_DAY} a day.` });
  await db.query('UPDATE academic_credential_requests SET release_date=?, release_note=? WHERE id IN (?)', [date, note || null, rows.map((r: any) => r.id)]);
  for (const r of rows) {
    const msg = (r.rdate && r.rdate !== date
      ? `The release of your academic credentials (${credList(r)}) was moved to ${date}.`
      : `Your academic credentials (${credList(r)}) are scheduled for release on ${date}.`) + (note ? ` ${note}` : '');
    await db.query('INSERT INTO notifications(student_id,request_id,kind,message) VALUES(?,NULL,?,?)', [r.student_id, 'approved', msg.slice(0, 500)]);
  }
  res.json({ ok: true, scheduled: rows.length });
}));
app.post('/api/admin/credentials/:id/release', A, w(async (req, res) => {
  const [rows]: any = await db.query(`SELECT * FROM academic_credential_requests WHERE id=? AND status='approved'`, [req.params.id]);
  if (!rows.length) return res.status(404).json({ error: 'Approved request not found.' });
  const r = rows[0]; if (r.released_at) return res.json({ ok: true });
  await db.query('UPDATE academic_credential_requests SET released_at=NOW(), release_date=COALESCE(release_date, CURDATE()) WHERE id=?', [r.id]);
  await db.query('INSERT INTO notifications(student_id,request_id,kind,message) VALUES(?,NULL,?,?)', [r.student_id, 'approved', `Your requested academic credentials (${credList(r)}) have been released. Thank you!`.slice(0, 500)]);
  res.json({ ok: true });
}));
app.post('/api/admin/credentials/:id/unrelease', A, w(async (req, res) => {   // undo a release marked by mistake
  await db.query('UPDATE academic_credential_requests SET released_at=NULL WHERE id=?', [req.params.id]);
  res.json({ ok: true });
}));

// ---- System Setup: choose and activate the semester and school year ----
const termRows = async () => ((await db.query(
  `SELECT t.*,
     (SELECT COUNT(*) FROM subjects s WHERE s.semester=t.semester AND s.school_year=t.school_year) subjects,
     (SELECT COUNT(DISTINCT e.student_id) FROM enrollments e WHERE e.semester=t.semester AND e.school_year=t.school_year) students,
     (SELECT COUNT(*) FROM grades g WHERE g.semester=t.semester AND g.school_year=t.school_year) grades,
     (SELECT COUNT(*) FROM eval_periods p WHERE p.semester=t.semester AND p.school_year=t.school_year) evaluations
   FROM academic_terms t ORDER BY t.school_year DESC, FIELD(t.semester,'Summer','Second Semester','First Semester')`)) as any)[0].map(termLabel);

app.get('/api/term', ANY, w(async (_q, res) => {
  const rows = await termRows();
  res.json({ active: rows.find((t: any) => t.is_active) || null, terms: rows.map((t: any) => ({ id: t.id, semester: t.semester, school_year: t.school_year, label: t.label, is_active: !!t.is_active })) });
}));
app.get('/api/admin/terms', A, w(async (_q, res) => {
  const rows = await termRows();
  res.json({ active: rows.find((t: any) => t.is_active) || null, terms: rows, openEvaluation: await openPeriod() });
}));
app.post('/api/admin/terms/activate', A, w(async (req, res) => {
  let t: any;
  if (req.body.id) { t = ((await db.query('SELECT * FROM academic_terms WHERE id=?', [req.body.id])) as any)[0][0]; if (!t) return res.status(404).json({ error: 'Term not found.' }); }
  else {
    const { semester, school_year } = req.body;
    if (!SEMESTERS.includes(semester)) return res.status(400).json({ error: 'Please choose a semester.' });
    const m = /^(\d{4})-(\d{4})$/.exec(String(school_year || ''));
    if (!m || Number(m[2]) !== Number(m[1]) + 1) return res.status(400).json({ error: 'Please choose a school year.' });
    await db.query('INSERT IGNORE INTO academic_terms(semester,school_year) VALUES(?,?)', [semester, school_year]);
    t = ((await db.query('SELECT * FROM academic_terms WHERE semester=? AND school_year=?', [semester, school_year])) as any)[0][0];
  }
  if (t.is_active) return res.json({ ok: true, unchanged: true });
  const open = await openPeriod();
  if (open) return res.status(409).json({ error: `A teacher evaluation is still open (${open.label}). End it in Evaluations before changing the term.` });
  await db.query('UPDATE academic_terms SET is_active=0');
  await db.query('UPDATE academic_terms SET is_active=1, activated_at=NOW() WHERE id=?', [t.id]);
  await postNews('New academic term', `The system now uses ${t.semester}, SY ${t.school_year}. Subjects, enrollments and grades are recorded for this term.`);
  res.json({ ok: true });
}));
app.delete('/api/admin/terms/:id', A, w(async (req, res) => {
  const rows = await termRows(); const t = rows.find((x: any) => String(x.id) === req.params.id);
  if (!t) return res.status(404).json({ error: 'Term not found.' });
  if (t.is_active) return res.status(409).json({ error: 'The active term cannot be removed.' });
  if (t.subjects || t.students || t.grades || t.evaluations) return res.status(409).json({ error: 'This term already has records, so it cannot be removed.' });
  await db.query('DELETE FROM academic_terms WHERE id=?', [t.id]);
  res.json({ ok: true });
}));

// Serve the built website (client/dist) from the same server, so one address does everything
const DIST = process.env.CLIENT_DIST || path.resolve(process.cwd(), '../client/dist');
if (fs.existsSync(path.join(DIST, 'index.html'))) {
  app.use('/assets', express.static(path.join(DIST, 'assets'), { maxAge: '1y', immutable: true }));
  app.use(express.static(DIST, { setHeaders: (res, file) => { if (/(index\.html|sw\.js|manifest\.webmanifest)$/.test(file)) res.setHeader('Cache-Control', 'no-cache'); } }));
  app.use((req, res, next) => req.method === 'GET' && !req.path.startsWith('/api') ? res.sendFile(path.join(DIST, 'index.html')) : next());
  console.log('Serving the website from', DIST);
}

initDb().then(async () => {
  if (PROD) {   // remind the owner to change the first admin password
    try { const [a]: any = await db.query(`SELECT password FROM users WHERE role='admin' LIMIT 1`); if (a[0] && await bcrypt.compare('admin123', a[0].password)) console.warn('WARNING: the admin password is still "admin123". Log in and change it now.'); } catch { /* ignore */ }
  }
  for (const q of [CRED_TABLE, ASSESS_TABLE, GRADE_SUB_TABLE]) { try { await db.query(q); } catch (e: any) { console.error('[startup] could not create a table:', e.sqlMessage || e.message); } }   // a problem here must not stop the server
  try { await db.query('ALTER TABLE academic_credential_requests MODIFY remarks TEXT NULL'); } catch { /* already done */ }
  let oldGrades = false;   // grades entered before the class grade sheet existed count as submitted
  for (const q of ['ALTER TABLE grades ADD COLUMN prelim DECIMAL(5,2) NULL', 'ALTER TABLE grades ADD COLUMN completion DECIMAL(5,2) NULL', 'ALTER TABLE grades ADD COLUMN final_grade DECIMAL(5,2) NULL',
    'ALTER TABLE grades ADD COLUMN remarks VARCHAR(10) NULL', 'ALTER TABLE grades ADD COLUMN submitted_at DATETIME NULL']) {
    try { await db.query(q); if (q.includes('submitted_at')) oldGrades = true; } catch { /* already added */ }
  }
  if (oldGrades) await db.query(`UPDATE grades SET final_grade = CASE WHEN midterm IS NOT NULL AND final IS NOT NULL THEN ROUND((midterm+final)/2,2) ELSE COALESCE(final, midterm) END,
    remarks = IF(final_grade >= 75, 'Passed', 'Failed'), submitted_at = NOW() WHERE midterm IS NOT NULL OR final IS NOT NULL`);
  for (const q of ['ALTER TABLE academic_credential_requests ADD COLUMN released_at DATETIME NULL', 'ALTER TABLE academic_credential_requests ADD COLUMN release_note VARCHAR(255) NULL',
    'ALTER TABLE subjects ADD COLUMN days VARCHAR(30) NULL', 'ALTER TABLE subjects ADD COLUMN time_slot VARCHAR(40) NULL', 'ALTER TABLE subjects ADD COLUMN room VARCHAR(30) NULL',
    'ALTER TABLE requests ADD COLUMN fees TEXT NULL', 'ALTER TABLE requests ADD COLUMN doc_no VARCHAR(30) NULL', 'ALTER TABLE requests ADD COLUMN issued_on DATE NULL']) {
    try { await db.query(q); } catch { /* already added */ }
  } app.listen(process.env.PORT || 4000, () => console.log('ESTI API running on :' + (process.env.PORT || 4000))); })
  .catch(e => { console.error('Database error – is MySQL running in XAMPP?', e.message); process.exit(1); });