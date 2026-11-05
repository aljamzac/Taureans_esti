import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
dotenv.config();
const { DB_HOST = 'localhost', DB_USER = 'root', DB_PASS = '', DB_NAME = 'esti_grading' } = process.env;
export let db: mysql.Pool;

export async function initDb() {
  const c = await mysql.createConnection({ host: DB_HOST, user: DB_USER, password: DB_PASS });
  await c.query(`CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\``);
  await c.end();
  db = mysql.createPool({ host: DB_HOST, user: DB_USER, password: DB_PASS, database: DB_NAME });
  const t = [
    `CREATE TABLE IF NOT EXISTS users(id INT AUTO_INCREMENT PRIMARY KEY, code VARCHAR(30) UNIQUE NOT NULL, password VARCHAR(100) NOT NULL, role ENUM('admin','teacher','student') NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS students(id INT AUTO_INCREMENT PRIMARY KEY, student_id VARCHAR(30) UNIQUE NOT NULL, first_name VARCHAR(60), last_name VARCHAR(60), middle_name VARCHAR(60), full_name VARCHAR(160) NOT NULL, course VARCHAR(80) NOT NULL, year_level VARCHAR(20) DEFAULT '1st Year')`,
    `CREATE TABLE IF NOT EXISTS teachers(id INT AUTO_INCREMENT PRIMARY KEY, teacher_id VARCHAR(30) UNIQUE NOT NULL, first_name VARCHAR(60), last_name VARCHAR(60), middle_name VARCHAR(60), full_name VARCHAR(160) NOT NULL, department VARCHAR(80) NOT NULL, position VARCHAR(60) DEFAULT 'Instructor')`,
    `CREATE TABLE IF NOT EXISTS requests(id INT AUTO_INCREMENT PRIMARY KEY, student_id VARCHAR(30) NOT NULL, type ENUM('COR','COG') NOT NULL, semester VARCHAR(20) NULL, school_year VARCHAR(9) NULL, status ENUM('pending','approved','rejected') DEFAULT 'pending', remarks VARCHAR(255), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS grades(id INT AUTO_INCREMENT PRIMARY KEY, student_id VARCHAR(30) NOT NULL, subject_code VARCHAR(20) NOT NULL, subject_title VARCHAR(120) NOT NULL, units INT DEFAULT 3, midterm DECIMAL(5,2), final DECIMAL(5,2), semester VARCHAR(20) NULL, school_year VARCHAR(9) NULL, UNIQUE KEY uq_grade(student_id, subject_code, semester, school_year))`,
    `CREATE TABLE IF NOT EXISTS academic_terms(id INT AUTO_INCREMENT PRIMARY KEY, semester VARCHAR(20) NOT NULL, school_year VARCHAR(9) NOT NULL, is_active TINYINT(1) NOT NULL DEFAULT 0, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, activated_at DATETIME NULL, UNIQUE KEY uq_term(semester, school_year))`,
    `CREATE TABLE IF NOT EXISTS subjects(id INT AUTO_INCREMENT PRIMARY KEY, course VARCHAR(80) NOT NULL, year_level VARCHAR(20) NOT NULL, semester VARCHAR(20) NOT NULL DEFAULT 'First Semester', subject_code VARCHAR(20) NOT NULL, subject_title VARCHAR(120) NOT NULL, units INT DEFAULT 3, teacher_id VARCHAR(30) NULL, school_year VARCHAR(9) NULL, UNIQUE KEY uq_subject_term(course, year_level, semester, school_year, subject_code))`,
    `CREATE TABLE IF NOT EXISTS enrollments(id INT AUTO_INCREMENT PRIMARY KEY, student_id VARCHAR(30) NOT NULL, subject_code VARCHAR(20) NOT NULL, subject_title VARCHAR(120) NOT NULL, units INT DEFAULT 3, teacher_id VARCHAR(30) NULL, semester VARCHAR(20) NOT NULL DEFAULT 'First Semester', evaluated TINYINT(1) DEFAULT 0, school_year VARCHAR(9) NULL, UNIQUE KEY uq_enroll(student_id, subject_code, semester, school_year))`,
    `CREATE TABLE IF NOT EXISTS evaluations(id INT AUTO_INCREMENT PRIMARY KEY, teacher_id VARCHAR(30) NOT NULL, subject_code VARCHAR(20) NOT NULL, subject_title VARCHAR(120) NOT NULL, r1 TINYINT NOT NULL, r2 TINYINT NOT NULL, r3 TINYINT NOT NULL, r4 TINYINT NOT NULL, r5 TINYINT NOT NULL, feedback TEXT, submitted_on DATE NOT NULL, period_id INT NULL)`,
    `CREATE TABLE IF NOT EXISTS eval_done(id INT AUTO_INCREMENT PRIMARY KEY, student_id VARCHAR(30) NOT NULL, teacher_id VARCHAR(30) NOT NULL, subject_code VARCHAR(20) NOT NULL, period_id INT NULL, UNIQUE KEY uq_done(student_id, teacher_id, subject_code, period_id))`,
    `CREATE TABLE IF NOT EXISTS eval_periods(id INT AUTO_INCREMENT PRIMARY KEY, semester VARCHAR(20) NOT NULL, school_year VARCHAR(9) NOT NULL, status ENUM('open','closed') NOT NULL DEFAULT 'open', opened_at DATETIME DEFAULT CURRENT_TIMESTAMP, closed_at DATETIME NULL)`,
    `CREATE TABLE IF NOT EXISTS notifications(id INT AUTO_INCREMENT PRIMARY KEY, student_id VARCHAR(30) NOT NULL, request_id INT NULL, kind VARCHAR(20) NOT NULL, message VARCHAR(500) NOT NULL, is_read TINYINT(1) NOT NULL DEFAULT 0, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS announcements(id INT AUTO_INCREMENT PRIMARY KEY, title VARCHAR(150) NOT NULL, body TEXT NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS calendar_events(id INT AUTO_INCREMENT PRIMARY KEY, title VARCHAR(150) NOT NULL, event_date DATE NOT NULL, end_date DATE NULL, category VARCHAR(20) NOT NULL DEFAULT 'event')`,
  ];
  for (const q of t) await db.query(q);
  // Upgrade older databases (errors are ignored when the change was already made)
  const upgrades = [
    `ALTER TABLE students ADD COLUMN first_name VARCHAR(60) NULL`,
    `ALTER TABLE students ADD COLUMN last_name VARCHAR(60) NULL`,
    `ALTER TABLE students ADD COLUMN middle_name VARCHAR(60) NULL`,
    `ALTER TABLE students MODIFY department VARCHAR(80) NULL`,
    `ALTER TABLE enrollments MODIFY teacher_id VARCHAR(30) NULL`,
    `ALTER TABLE enrollments ADD COLUMN semester VARCHAR(20) NOT NULL DEFAULT 'First Semester'`,
    `ALTER TABLE subjects ADD COLUMN semester VARCHAR(20) NOT NULL DEFAULT 'First Semester'`,
    `ALTER TABLE subjects DROP INDEX course`,
    `ALTER TABLE teachers ADD COLUMN first_name VARCHAR(60) NULL`,
    `ALTER TABLE teachers ADD COLUMN last_name VARCHAR(60) NULL`,
    `ALTER TABLE teachers ADD COLUMN middle_name VARCHAR(60) NULL`,
    `ALTER TABLE requests ADD COLUMN semester VARCHAR(20) NULL`,
    `ALTER TABLE requests ADD COLUMN school_year VARCHAR(9) NULL`,
    `ALTER TABLE subjects ADD COLUMN school_year VARCHAR(9) NULL`,
    `ALTER TABLE subjects ADD UNIQUE KEY uq_subject_term(course, year_level, semester, school_year, subject_code)`,
    `ALTER TABLE subjects DROP INDEX uq_subject`,
    `ALTER TABLE enrollments ADD COLUMN school_year VARCHAR(9) NULL`,
    `ALTER TABLE enrollments ADD UNIQUE KEY uq_enroll(student_id, subject_code, semester, school_year)`,
    `ALTER TABLE enrollments DROP INDEX student_id`,
    `ALTER TABLE grades ADD COLUMN semester VARCHAR(20) NULL`,
    `ALTER TABLE grades ADD COLUMN school_year VARCHAR(9) NULL`,
    `ALTER TABLE grades ADD UNIQUE KEY uq_grade(student_id, subject_code, semester, school_year)`,
    `ALTER TABLE grades DROP INDEX student_id`,
    `ALTER TABLE evaluations ADD COLUMN period_id INT NULL`,
    `ALTER TABLE eval_done ADD COLUMN period_id INT NULL`,
    `ALTER TABLE eval_done DROP INDEX student_id`,
    `ALTER TABLE eval_done ADD UNIQUE KEY uq_done(student_id, teacher_id, subject_code, period_id)`,
  ];
  for (const q of upgrades) { try { await db.query(q); } catch { /* already applied */ } }
  // System Setup: there is always one active academic term. Older data is placed in it.
  const [hasActive]: any = await db.query('SELECT id FROM academic_terms WHERE is_active=1 LIMIT 1');
  if (!hasActive.length) {
    const [sub]: any = await db.query('SELECT semester FROM subjects ORDER BY id LIMIT 1');
    const d = new Date(); const m = d.getMonth() + 1;
    const guess = m >= 6 && m <= 10 ? 'First Semester' : (m === 11 || m <= 3) ? 'Second Semester' : 'Summer';
    const y0 = m >= 6 ? d.getFullYear() : d.getFullYear() - 1;
    await db.query(`INSERT INTO academic_terms(semester,school_year,is_active,activated_at) VALUES(?,?,1,NOW()) ON DUPLICATE KEY UPDATE is_active=1, activated_at=NOW()`,
      [sub[0]?.semester || guess, `${y0}-${y0 + 1}`]);
  }
  const [[act]]: any = await db.query('SELECT * FROM academic_terms WHERE is_active=1 LIMIT 1');
  await db.query('UPDATE subjects SET school_year=? WHERE school_year IS NULL', [act.school_year]);
  await db.query('UPDATE enrollments SET school_year=? WHERE school_year IS NULL', [act.school_year]);
  await db.query(`UPDATE grades g LEFT JOIN enrollments e ON e.student_id=g.student_id AND e.subject_code=g.subject_code
    SET g.semester=COALESCE(e.semester, ?), g.school_year=COALESCE(e.school_year, ?) WHERE g.school_year IS NULL`, [act.semester, act.school_year]);
  await db.query(`INSERT IGNORE INTO academic_terms(semester,school_year) SELECT DISTINCT semester, school_year FROM requests WHERE semester IS NOT NULL AND school_year IS NOT NULL`);
  await db.query(`INSERT IGNORE INTO academic_terms(semester,school_year) SELECT DISTINCT semester, school_year FROM eval_periods WHERE semester<>'Earlier'`);
  // Evaluations made before evaluation periods existed go into one closed "Earlier evaluations" period
  const [old]: any = await db.query(`SELECT id FROM evaluations WHERE period_id IS NULL LIMIT 1`);
  if (old.length) {
    const [ins]: any = await db.query(`INSERT INTO eval_periods(semester,school_year,status,closed_at) VALUES('Earlier','-','closed',NOW())`);
    await db.query(`UPDATE evaluations SET period_id=? WHERE period_id IS NULL`, [ins.insertId]);
    await db.query(`UPDATE eval_done SET period_id=? WHERE period_id IS NULL`, [ins.insertId]);
  }
  const [r]: any = await db.query(`SELECT id FROM users WHERE role='admin' LIMIT 1`);
  if (!r.length) await db.query(`INSERT INTO users(code,password,role) VALUES('admin',?,'admin')`, [await bcrypt.hash('admin123', 10)]);
}