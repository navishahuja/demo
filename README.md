# Online Enrolment Form MVP

Phase 1 implements a working online enrolment application with invite links, mock Aadhaar KYC, candidate multi-step data capture, submission, and admin review.

## Features

- SQLite database migrations for invite links, applications, KYC, personal details, family details, work experience, emergency contacts, and review status.
- Backend APIs for candidate and admin workflows.
- Mock Aadhaar KYC provider that returns sample verified data and locks Aadhaar-verified fields.
- Browser frontend with invite landing, KYC, personal details, family details, work experience, emergency contact, declaration, review/submit, and admin pages.
- Validation for required fields, email, Indian mobile numbers, pincodes, Aadhaar last four digits, dates, and review decisions.
- API tests covering invite creation, KYC locking, required submission sections, and admin decisions.

## Requirements

- Node.js 20+
- npm

## Setup

```bash
npm install
npm run migrate
npm start
```

The app starts at <http://localhost:3000> by default. Use `PORT=4000 npm start` to change the port.

## Running in development

```bash
npm run dev
```

The default database file is `data/enrolment.db`. Override it with `DB_PATH=/path/to/file.db npm start`.

## Running tests

```bash
npm test
```

## Workflow

1. Open <http://localhost:3000/admin>.
2. Create an invite for a candidate.
3. Open the generated invite URL.
4. Complete mock KYC using any four Aadhaar digits, for example `1234`.
5. Complete the multi-step enrolment form and submit the application.
6. Return to the admin page to list, view, approve, reject, or request correction.

## API overview

### Admin

- `POST /api/admin/invites` creates an invite link.
- `GET /api/admin/applications` lists applications.
- `GET /api/admin/applications/:id` views all application details.
- `POST /api/admin/applications/:id/decision` approves, rejects, or requests correction.

### Candidate invite

- `GET /api/invites/:token` opens an invite link.
- `POST /api/invites/:token/kyc` performs mock Aadhaar KYC.
- `PUT /api/invites/:token/personal` saves personal details while enforcing KYC locks.
- `PUT /api/invites/:token/family` saves family details.
- `PUT /api/invites/:token/work-experience` saves work experience entries.
- `PUT /api/invites/:token/emergency-contact` saves emergency contact details.
- `POST /api/invites/:token/submit` submits the application with declaration acceptance.
