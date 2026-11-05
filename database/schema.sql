-- ESTI Grading Management System | MySQL (XAMPP / phpMyAdmin)
-- Import: phpMyAdmin -> Import -> choose this file. (The server also creates this automatically on start.)
CREATE DATABASE IF NOT EXISTS esti_grading;
USE esti_grading;

-- Login accounts. code = School ID (Student ID / Teacher ID) or 'admin'. Password is bcrypt-hashed.
CREATE TABLE IF NOT EXISTS users(
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(30) UNIQUE NOT NULL,
  password VARCHAR(100) NOT NULL,
  role ENUM('admin','teacher','student') NOT NULL
);
-- Student records entered by the admin
CREATE TABLE IF NOT EXISTS students(
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id VARCHAR(30) UNIQUE NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  course VARCHAR(80) NOT NULL,
  department VARCHAR(80) NOT NULL,
  year_level VARCHAR(20) DEFAULT '1st Year'
);
-- Teacher records entered by the admin
CREATE TABLE IF NOT EXISTS teachers(
  id INT AUTO_INCREMENT PRIMARY KEY,
  teacher_id VARCHAR(30) UNIQUE NOT NULL,
  first_name VARCHAR(60),
  last_name VARCHAR(60),
  middle_name VARCHAR(60),
  full_name VARCHAR(160) NOT NULL,
  department VARCHAR(80) NOT NULL,
  position VARCHAR(60) DEFAULT 'Instructor'
);
-- COR / COG requests from students, decided by the admin
CREATE TABLE IF NOT EXISTS requests(
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id VARCHAR(30) NOT NULL,
  type ENUM('COR','COG') NOT NULL,
  status ENUM('pending','approved','rejected') DEFAULT 'pending',
  remarks VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE ON UPDATE CASCADE
  semester ENUM('First Semester','Second Semester','Summer') NULL,
  school_year VARCHAR(9) NULL,
);
-- Grades entered by teachers
CREATE TABLE IF NOT EXISTS grades(
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id VARCHAR(30) NOT NULL,
  subject_code VARCHAR(20) NOT NULL,
  subject_title VARCHAR(120) NOT NULL,
  units INT DEFAULT 3,
  midterm DECIMAL(5,2),
  final DECIMAL(5,2),
  UNIQUE KEY(student_id, subject_code),
  FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE ON UPDATE CASCADE
);
-- Default admin: admin / admin123
INSERT IGNORE INTO users(code,password,role) VALUES('admin','$2a$10$kH2J/UCMjulptj.7Y4rvPux75WO4lmEwqiJVazJQi6D2mWP9TKhR6','admin');

CREATE TABLE IF NOT EXISTS enrollments(
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id VARCHAR(30) NOT NULL,
  subject_code VARCHAR(20) NOT NULL,
  subject_title VARCHAR(120) NOT NULL,
  units INT DEFAULT 3,
  teacher_id VARCHAR(30) NOT NULL,
  evaluated TINYINT(1) DEFAULT 0,
  UNIQUE KEY(student_id, subject_code),
  FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (teacher_id) REFERENCES teachers(teacher_id) ON DELETE CASCADE ON UPDATE CASCADE
);
-- Anonymous: no student_id column on purpose
CREATE TABLE IF NOT EXISTS evaluations(
  id INT AUTO_INCREMENT PRIMARY KEY,
  teacher_id VARCHAR(30) NOT NULL,
  subject_code VARCHAR(20) NOT NULL,
  subject_title VARCHAR(120) NOT NULL,
  r1 TINYINT NOT NULL, r2 TINYINT NOT NULL, r3 TINYINT NOT NULL, r4 TINYINT NOT NULL, r5 TINYINT NOT NULL,
  feedback TEXT,
  submitted_on DATE NOT NULL
);
CREATE TABLE IF NOT EXISTS notifications(
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id VARCHAR(30) NOT NULL,
  request_id INT NULL,
  kind VARCHAR(20) NOT NULL,
  message VARCHAR(500) NOT NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE IF NOT EXISTS credential_requests(
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id VARCHAR(30) NOT NULL,
  items VARCHAR(600) NOT NULL,
  purpose VARCHAR(255) NOT NULL,
  status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  remarks VARCHAR(255) NULL,
  release_date DATE NULL,
  ready_notified TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE ON UPDATE CASCADE
);