# ESTI College Grading Management System
Educational Systems Technological Institute – Murallon, Boac, Marinduque

Stack: Node.js + Express + TypeScript + MySQL (XAMPP) | React + TypeScript (Vite)

## Setup (Windows / XAMPP)
1. Open **XAMPP Control Panel** -> Start **MySQL** (Apache not needed).
2. Open a terminal in the **esti** folder (the one that contains `server`, `client`, `database`, and this README).
3. Run once:  `npm run install:all`
4. Run:       `npm run dev`   (starts the API on :4000 and the website on :5173)
5. Open http://localhost:5173

Or run them separately: `cd server` then `npm install` then `npm run dev`; and in a second terminal `cd client` then `npm install` then `npm run dev`.
No `.env` file is needed for default XAMPP (user `root`, empty password). To change it, copy `server/.env.example` to `server/.env` (Windows: `copy .env.example .env`).

## Database
`database/schema.sql` holds the full MySQL schema. Optional: import it in phpMyAdmin (http://localhost/phpmyadmin → Import).
The server also creates the same database `esti_grading` automatically, so either way works.

## Logins
- Admin:   `admin` / `admin123`  (change after first login)
- Student/Teacher: log in with the **Student ID / Teacher ID and password the admin entered** when adding them.
  Only accounts created by the admin can log in. Admin can reset passwords from the tables.

## Database
`database/esti_grading.sql` – import via phpMyAdmin (Import tab) or let the server create it automatically.
Tables: users, students, teachers, requests, grades.

## Flow
- Admin: add students (ID, name, course, department, year), add teachers, approve/reject COR & COG requests.
- Teacher: select a student and enter midterm/final grades.
- Student: request COR/COG; once approved, view and print the document.
