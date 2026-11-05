-- ESTI Grading Management System – MySQL schema
-- Import in phpMyAdmin (http://localhost/phpmyadmin → Import) or: mysql -u root < esti_grading.sql
-- (The server also creates all of this automatically on first start.)
CREATE DATABASE IF NOT EXISTS esti_grading;
USE esti_grading;

CREATE TABLE IF NOT EXISTS users(
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(30) UNIQUE NOT NULL,            -- login ID: Student ID / Teacher ID / admin username
  password VARCHAR(100) NOT NULL,              -- bcrypt hash, set by the admin
  role ENUM('admin','teacher','student') NOT NULL);
CREATE TABLE IF NOT EXISTS students(
  id INT AUTO_INCREMENT PRIMARY KEY, student_id VARCHAR(30) UNIQUE NOT NULL, full_name VARCHAR(120) NOT NULL,
  course VARCHAR(80) NOT NULL, department VARCHAR(80) NOT NULL, year_level VARCHAR(20) DEFAULT '1st Year');
CREATE TABLE IF NOT EXISTS teachers(
  id INT AUTO_INCREMENT PRIMARY KEY, teacher_id VARCHAR(30) UNIQUE NOT NULL, full_name VARCHAR(120) NOT NULL,
  department VARCHAR(80) NOT NULL, position VARCHAR(60) DEFAULT 'Instructor');
CREATE TABLE IF NOT EXISTS requests(
  id INT AUTO_INCREMENT PRIMARY KEY, student_id VARCHAR(30) NOT NULL, type ENUM('COR','COG') NOT NULL,
  status ENUM('pending','approved','rejected') DEFAULT 'pending', remarks VARCHAR(255), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS grades(
  id INT AUTO_INCREMENT PRIMARY KEY, student_id VARCHAR(30) NOT NULL, subject_code VARCHAR(20) NOT NULL,
  subject_title VARCHAR(120) NOT NULL, units INT DEFAULT 3, midterm DECIMAL(5,2), final DECIMAL(5,2),
  UNIQUE KEY(student_id, subject_code));

-- Default admin: username admin / password admin123 (change after first login)
INSERT IGNORE INTO users(code,password,role) VALUES('admin','$2a$10$YL8TD8yEYJQRDOm.NoyJG.ZV6HQwArwXrXvYLx5f8NdHGni0BmuZe','admin');
