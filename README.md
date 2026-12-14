# ÖDO — Student Advising Automation

**English** · [Türkçe](README.tr.md)

ÖDO (*Öğrenci Danışmanlık Otomasyonu*) is a full-stack web application that digitizes the paper-based academic advising and scholarship evaluation processes of a university. Students, academic advisors and department heads each get their own panel; student and staff records are synchronized from the university's information system, while ÖDO manages everything around advising: information forms, appointments, meetings, documents, scholarships, reports and consent records.

> **Data notice:** every person and number in this repository is **synthetic**. There are no real student records. Nothing is ever hard-deleted: every `DELETE` request to the API returns `405`.

## Tech stack

| Layer | Technologies |
|---|---|
| Backend | Node.js 22, Express 5, MongoDB 7 (Mongoose, replica set for transactions), JWT, bcrypt, zod, helmet, express-rate-limit, Nodemailer |
| Frontend | React 18, Vite 6, Tailwind CSS v4, React Router 7 |
| Infrastructure | Docker Compose (MongoDB, one-time data restore, API, web server) |
| Testing | 41 API test suites (~1,400 assertions) on an isolated test database, 38 browser scenarios with Puppeteer and axe-core accessibility checks |

## Roles

| Role | What they can do |
|---|---|
| **Student** | Fill in the information form, book appointments with their advisor, follow meetings, upload documents, manage KVKK (GDPR-equivalent) consents |
| **Advisor** | Manage their students, record meetings and meeting forms, set weekly office hours, evaluate scholarship applications, request documents, produce reports |
| **Department head** | Read-only oversight of *their own department only*: all students, advisors, reports, office-hour schedules, academic terms, graduate archive, university connection and audit history |

Accounts and passwords come from the university's system, so the application has no sign-up or password change. A department head uses the same account to sign in as either *Advisor* or *Department head* and can switch between the two panels while signed in.

## Key features

- **University integration** through a provider layer (`backend/src/integration/`): a real Selçuk University test API adapter and a mock university service with the same contract, plus a nightly synchronization job. The expected API contract is documented in [`UNIVERSITE_API.md`](UNIVERSITE_API.md).
- **Advising workflow:** appointment slots generated from each advisor's office hours, in-person / online (https-only meeting links) / phone meetings, and a structured meeting form exported as PDF.
- **Scholarship evaluation** with a priority score whose family-income brackets are defined relative to the national net minimum wage, so they update when the wage changes.
- **KVKK consent gate:** students read the privacy notice and decide on explicit consents at first sign-in; staff accept a confidentiality commitment. Decisions are stored in an append-only, versioned consent record, and data without consent is hidden from staff.
- **Advanced filter** (e.g. *age > 20*, *GPA ≥ 3.5*, *birthplace = Konya*) with up to 10 conditions on a server-side field whitelist that respects consents.
- **Document system:** categories with upload windows, advisor document requests and review.
- **Academic terms and archives:** automatic terms, guarded term transitions that can be undone within 7 days, read-only term archives and a graduate archive.
- **Dependency-free exports:** PDF generation with TrueType font subsetting for Turkish characters, and an `.xlsx` writer that never writes cells as formulas.
- **Audit trail:** record views and changes are written to an operation history.

## Security

Attack tests run with `npm run test:security` against the isolated test database.

| Concern | Measure |
|---|---|
| Network | MongoDB and the API listen on `127.0.0.1` by default |
| Brute force | 10 failed logins per IP + email and 50 per IP in 15 minutes → `429` |
| User enumeration | Identical error message, and a bcrypt comparison even for unknown emails |
| Sessions | JWT (HS256), 8 hours; role and department-head status are re-read from the database on every request |
| Injection | Keys containing `$` or `.` are rejected, Mongoose `sanitizeFilter`, zod validation on every input |
| Rate limiting | 300 requests per minute per authenticated user; notification-producing actions 20 per hour |
| Authorization | Department heads see only their own department; documents are visible only to the student's advisor |
| Secrets | Passwords saved from the admin panel are encrypted at rest |
| HTTP headers | helmet: CSP, `frame-ancestors 'none'`, `nosniff`, `X-Powered-By` disabled |
| Production mode | No demo data is loaded, and the server refuses to start if a known demo account exists |

## Getting started

### Option 1: Docker (recommended)

Only Docker is required.

```bash
docker compose up --build
```

Open **http://localhost:8080**. On first start the demo database (`data/ods.archive.gz`) is restored automatically. On Windows you can also use `BASLAT-DOCKER.bat` / `DURDUR-DOCKER.bat`. A step-by-step guide in Turkish and Arabic is in [`BASLAT.md`](BASLAT.md).

### Option 2: Manual development setup

Requirements: Node.js 22+, Docker (only for MongoDB).

```bash
# MongoDB as a single-node replica set (needed for transactions)
docker run -d --name ods-mongo -p 127.0.0.1:27017:27017 -v ods-mongo-data:/data/db mongo:7 --replSet rs0 --bind_ip_all
docker exec ods-mongo mongosh --quiet --eval "rs.initiate({_id:'rs0',members:[{_id:0,host:'127.0.0.1:27017'}]})"   # first time only

# API — http://localhost:5000
cd backend
npm install
cp .env.example .env        # set MONGO_URI and JWT_SECRET (at least 32 characters)
npm start                   # or: npm run dev

# Web — http://localhost:5173 (proxies /api to port 5000)
cd ../frontend
npm install
npm run dev
```

On an empty database the API seeds the demo data on first start. On Windows, `start.bat` / `stop.bat` start and stop everything.

### Demo accounts

Password for all accounts: `Demo1234`

| Role | Email |
|---|---|
| Department head | `bolumbaskani@ods.edu.tr` |
| Advisor | `danisman@ods.edu.tr`, `danisman2@ods.edu.tr` |
| Student | `ogrenci@ods.edu.tr` (complete profile), `ogrenci2@ods.edu.tr` (empty profile), `ogrenci3@ods.edu.tr` (no consent yet) |

Full list: [`TEST_HESAPLARI.md`](TEST_HESAPLARI.md).

## Tests

```bash
cd backend && npm run test:all             # API test suites on an isolated ods_test database (port 5055)
cd e2e && npm install && npm run smoke     # browser tests with a real Google Chrome (ports 5055 and 5175)
```

The tests never touch the demo database (`ods`). Run test files only through these commands.

## Project structure

```
backend/
├── src/
│   ├── app.js, server.js, seed.js
│   ├── config/         database, campus time, privacy notice, terms, scholarship scoring
│   ├── controllers/    auth, student, advisor, admin, notifications
│   ├── dictionary/     labels for coded fields
│   ├── integration/    university API client, Selçuk adapter, mock service
│   ├── middlewares/    authentication, security, error handling
│   ├── models/         33 Mongoose models
│   ├── policies/       department-head access scope
│   ├── routes/         26 route modules
│   ├── services/       business rules
│   ├── utils/          PDF and Excel writers, image checks, helpers
│   └── validation/     zod schemas
├── scripts/            seeding, migrations, university sync, reports
└── tests/              API and security test suites
frontend/src/
├── api/, context/
├── components/         layout, dialogs, icons, design primitives
└── pages/              login, student/, advisor/, admin/, shared/
e2e/                    browser scenarios
docs/                   requirement log, handover notes, official unit report
```

## API overview

Protected endpoints expect `Authorization: Bearer <token>`. Admin endpoints are limited to the department head's own department.

| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/login` · `GET /api/auth/me` · `POST /api/auth/switch-role` |
| Student | `/api/students/me/home` · `form` (draft, `submit`) · `documents` · `submissions` |
| Advisor | `/api/danisman/my-students` (list, selection, PDF, Excel) · `students/:id` · `scholarship` · `reports` · `office-hours` · `documents` |
| Advising | `/api/advising/home` · `meetings` · `records` · `meeting-requests` · `appointments` · `slots` · `meetings/:id/form.pdf` |
| Department head | `/api/admin/home` · `directory` · `advisor-directory` · `reports` · `operations` · `university` · `terms` · `consents` · `office-hours` |
| Consent | `GET/POST /api/consents/me` |
| General | `GET /api/health` · `/api/meta` · `/api/photos` · `/api/notifications` |

The Turkish README contains the complete endpoint list and per-feature notes.

## Status

This version is meant for **evaluation**. Before using it with real student data it needs at least HTTPS, database authentication, a production web server with security headers, regular backups, legal approval of the privacy notice, and permission to use the university's logo and photos.
