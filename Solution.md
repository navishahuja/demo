# Seagull Security Services Pvt. Ltd. — Online Admission/Enrolment Platform Blueprint

## 1) Complete Online Form Design

### UX style
- **Modern, mobile-first, multilingual (EN/HI/MR)**, card-based layout.
- **Progress stepper**: `Verification → Phase 1 → Phase 2 → Phase 3 → Review & Submit`.
- Sticky **Save Draft** and **Next** actions.
- Inline validation + field-level helper text.
- All Aadhaar-verified fields shown with a **"Verified" lock icon** and marked read-only.

---

### Entry screen (secure link)
- Candidate receives one-time secure link: `https://admission.seagullsecurity.in/a/{token}`.
- Link validity: e.g., 7 days, one device binding after first access.
- Screen asks candidate to choose verification method:
  1. UIDAI OTP eKYC (through licensed KUA/AUA aggregator)
  2. VID-based eKYC
  3. Offline Aadhaar XML (user uploads ZIP + share code)
  4. DigiLocker document-based KYC fallback

> No direct fetch by Aadhaar number alone. Consent + OTP/approved flow mandatory.

---

### Phase 1: Personal Details

#### Auto fields
- **Serial Number**: auto-generated (`SS-1001`, `SS-1002`, ...)
- **Date**: auto-set to current date (server time, IST)

#### Aadhaar-verified read-only fields
- Full Name
- Father’s/Care-of Name (if available)
- Date of Birth
- Gender (if available)
- Permanent Address line(s)
- State
- District
- PIN Code
- Photograph (if provider legally shares)

#### Editable fields
- Identification Mark
- Education Qualification
- Other Qualification (Diploma / Computer / ITI / custom)
- Mobile Number (primary + optional secondary)
- Height
- Weight
- Temporary Address in Pune:
  - Colony name, lane no, house no/survey no
  - Post office, police station, taluka, district, pin
  - Owner name, owner mobile
- Marital status
- Number of children (conditional when married)

---

### Phase 2: Family Background & Work Experience

#### Family Background (repeatable rows)
- Family Member Name
- Relation
- Profession

#### Referred By
- Referrer 1 name/contact
- Referrer 2 name/contact

#### Work Experience (repeatable rows)
- Previous Company Name
- Position Held
- Period From
- Period To
- Salary Per Month
- Reason for Leaving

#### Emergency Contact
- Contact Person Name
- Relation
- Full Address
- Mobile Number

#### Police / Prosecution
- Question: **Have you ever been arrested or prosecuted by police?**
- Yes/No toggle
- If Yes → mandatory details text area

---

### Phase 3: Undertaking / Declaration
- Full undertaking text shown in readable typography.
- Mandatory checkboxes:
  - `I have read and understood the above undertaking.`
  - `I confirm that the information provided by me is true and correct.`
- Language understood selector:
  - Marathi / Hindi / English
- Digital consent capture:
  - Timestamp + IP + device fingerprint hash + OTP confirmation.
- Applicant signature:
  - Draw signature pad OR upload signature image OR Aadhaar eSign provider flow.

---

### Review & Submit
- Read-only summary with edit links per phase.
- Final submit triggers:
  - Immutable snapshot creation
  - PDF generation
  - Candidate acknowledgement with Application ID + serial number

---

## 2) Recommended User Flow

1. HR creates admission invite.
2. System sends secure unique link (SMS/Email/WhatsApp).
3. Candidate opens link → verifies identity through approved KYC path.
4. eKYC response parsed; verified fields locked.
5. Candidate completes Phase 1, Phase 2, Phase 3.
6. Candidate signs and submits.
7. System generates PDF + audit trail.
8. Admin reviews application in back office.
9. Admin can Approve / Request Correction / Reject.
10. Status notifications sent to candidate.

State machine:
- `INVITED → LINK_OPENED → KYC_VERIFIED → DRAFT → SUBMITTED → UNDER_REVIEW → APPROVED/REJECTED/CORRECTION_REQUESTED`

---

## 3) Database Table Structure (Suggested)

```sql
-- 1. Invite and token management
CREATE TABLE admission_invites (
  id BIGSERIAL PRIMARY KEY,
  invite_uuid UUID NOT NULL UNIQUE,
  candidate_mobile VARCHAR(15),
  candidate_email VARCHAR(255),
  token_hash TEXT NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  max_attempts INT DEFAULT 5,
  used_attempts INT DEFAULT 0,
  status VARCHAR(30) NOT NULL DEFAULT 'INVITED',
  created_by BIGINT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- 2. Application master
CREATE TABLE applications (
  id BIGSERIAL PRIMARY KEY,
  application_no VARCHAR(30) NOT NULL UNIQUE, -- e.g. SS-1001
  invite_id BIGINT REFERENCES admission_invites(id),
  application_date DATE NOT NULL,
  phase_status VARCHAR(30) NOT NULL DEFAULT 'DRAFT',
  kyc_status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
  review_status VARCHAR(30) NOT NULL DEFAULT 'UNDER_REVIEW',
  submitted_at TIMESTAMP,
  approved_at TIMESTAMP,
  rejected_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- 3. KYC details (store minimum, encrypted)
CREATE TABLE application_kyc (
  id BIGSERIAL PRIMARY KEY,
  application_id BIGINT NOT NULL REFERENCES applications(id),
  kyc_provider VARCHAR(50) NOT NULL,
  kyc_mode VARCHAR(30) NOT NULL, -- OTP, VID, XML, DIGILOCKER
  reference_id VARCHAR(100),
  aadhaar_last4 VARCHAR(4),
  full_name TEXT,
  dob DATE,
  gender VARCHAR(20),
  care_of_name TEXT,
  perm_address_line1 TEXT,
  perm_address_line2 TEXT,
  state VARCHAR(80),
  district VARCHAR(80),
  pin_code VARCHAR(10),
  photo_url TEXT,
  raw_response_encrypted BYTEA,
  consent_text_version VARCHAR(20),
  consent_timestamp TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- 4. Personal details (editable + derived)
CREATE TABLE application_personal_details (
  id BIGSERIAL PRIMARY KEY,
  application_id BIGINT NOT NULL UNIQUE REFERENCES applications(id),
  identification_mark TEXT,
  education_qualification TEXT,
  other_qualification TEXT,
  mobile_primary VARCHAR(15),
  mobile_secondary VARCHAR(15),
  height_cm NUMERIC(5,2),
  weight_kg NUMERIC(5,2),
  marital_status VARCHAR(20),
  children_count INT,
  temp_colony_name TEXT,
  temp_lane_no TEXT,
  temp_house_no TEXT,
  temp_post_office TEXT,
  temp_police_station TEXT,
  temp_taluka TEXT,
  temp_district TEXT,
  temp_pin_code VARCHAR(10),
  owner_name TEXT,
  owner_mobile VARCHAR(15),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- 5. Family background rows
CREATE TABLE application_family_members (
  id BIGSERIAL PRIMARY KEY,
  application_id BIGINT NOT NULL REFERENCES applications(id),
  member_name TEXT NOT NULL,
  relation TEXT NOT NULL,
  profession TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- 6. Referrals
CREATE TABLE application_referrals (
  id BIGSERIAL PRIMARY KEY,
  application_id BIGINT NOT NULL REFERENCES applications(id),
  ref_name TEXT,
  ref_contact VARCHAR(20)
);

-- 7. Work experience rows
CREATE TABLE application_work_experiences (
  id BIGSERIAL PRIMARY KEY,
  application_id BIGINT NOT NULL REFERENCES applications(id),
  company_name TEXT,
  position_held TEXT,
  period_from DATE,
  period_to DATE,
  salary_per_month NUMERIC(12,2),
  reason_for_leaving TEXT
);

-- 8. Emergency contact
CREATE TABLE application_emergency_contacts (
  id BIGSERIAL PRIMARY KEY,
  application_id BIGINT NOT NULL UNIQUE REFERENCES applications(id),
  contact_name TEXT,
  relation TEXT,
  address TEXT,
  mobile VARCHAR(15)
);

-- 9. Police declaration
CREATE TABLE application_police_declarations (
  id BIGSERIAL PRIMARY KEY,
  application_id BIGINT NOT NULL UNIQUE REFERENCES applications(id),
  arrested_or_prosecuted BOOLEAN NOT NULL,
  details TEXT
);

-- 10. Undertaking acceptance + signature
CREATE TABLE application_undertakings (
  id BIGSERIAL PRIMARY KEY,
  application_id BIGINT NOT NULL UNIQUE REFERENCES applications(id),
  undertaking_version VARCHAR(20) NOT NULL,
  understood_checkbox BOOLEAN NOT NULL,
  truth_checkbox BOOLEAN NOT NULL,
  language_understood VARCHAR(20) NOT NULL,
  consent_timestamp TIMESTAMP NOT NULL,
  consent_ip INET,
  consent_user_agent TEXT,
  consent_device_hash TEXT,
  signature_type VARCHAR(20), -- DRAWN/UPLOADED/ESIGN
  signature_file_url TEXT,
  esign_txn_id TEXT
);

-- 11. Office use only
CREATE TABLE application_office_use (
  id BIGSERIAL PRIMARY KEY,
  application_id BIGINT NOT NULL UNIQUE REFERENCES applications(id),
  interviewed_by TEXT,
  recommendation TEXT,
  left_hand_fingerprints_file_url TEXT,
  right_hand_fingerprints_file_url TEXT,
  witness_signature_file_url TEXT,
  reviewer_signature_file_url TEXT,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- 12. Audit log
CREATE TABLE application_audit_logs (
  id BIGSERIAL PRIMARY KEY,
  application_id BIGINT REFERENCES applications(id),
  actor_type VARCHAR(20), -- CANDIDATE, ADMIN, SYSTEM
  actor_id VARCHAR(100),
  action VARCHAR(100),
  before_json JSONB,
  after_json JSONB,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
```

---

## 4) API Design (REST Example)

### Public candidate APIs
- `POST /v1/admission/verify-link`
  - Input: token
  - Output: link validity, masked candidate info

- `POST /v1/kyc/initiate`
  - Input: method (`OTP`, `VID`, `XML`, `DIGILOCKER`), consent flag
  - Output: redirect/session id/provider transaction id

- `POST /v1/kyc/complete`
  - Input: provider callback payload / OTP ref
  - Output: extracted profile + lock metadata

- `GET /v1/applications/{id}/phase-1`
- `PUT /v1/applications/{id}/phase-1`
- `GET /v1/applications/{id}/phase-2`
- `PUT /v1/applications/{id}/phase-2`
- `GET /v1/applications/{id}/phase-3`
- `PUT /v1/applications/{id}/phase-3`

- `POST /v1/applications/{id}/submit`
  - Validates all mandatory fields, creates immutable snapshot, triggers PDF

- `GET /v1/applications/{id}/pdf`

### Admin APIs
- `GET /v1/admin/applications?status=UNDER_REVIEW`
- `GET /v1/admin/applications/{id}`
- `POST /v1/admin/applications/{id}/approve`
- `POST /v1/admin/applications/{id}/reject`
- `POST /v1/admin/applications/{id}/request-correction`
- `PUT /v1/admin/applications/{id}/office-use`

### Webhook APIs
- `POST /v1/webhooks/kyc-provider`
- `POST /v1/webhooks/esign-provider`

---

## 5) Frontend Page Structure

- `/a/:token` → Link verification page
- `/a/:token/kyc` → Aadhaar/VID/XML/DigiLocker method selection
- `/a/:token/phase-1` → Personal details
- `/a/:token/phase-2` → Family + experience + emergency + police
- `/a/:token/phase-3` → Undertaking + consent + signature
- `/a/:token/review` → Final review
- `/a/:token/success` → Submitted acknowledgement

Admin:
- `/admin/login`
- `/admin/applications`
- `/admin/applications/:id`
- `/admin/applications/:id/office-use`

UI components:
- Read-only verified field component (`VerifiedField`)
- Repeatable table sections
- Signature pad component
- Consent modal + versioned text viewer

---

## 6) Backend Service Design

Recommended modular services:
1. **Identity & Access Service**
   - Token validation, session management, rate limiting
2. **KYC Orchestration Service**
   - Integrates with licensed KYC providers
   - Standardizes response into internal schema
3. **Application Service**
   - Phase data persistence, validations, business rules
4. **Document Service**
   - PDF generation + storage + checksums
5. **Review Workflow Service**
   - Admin queue, approve/reject/correction lifecycle
6. **Audit & Compliance Service**
   - Immutable logs, retention policies, traceability

Tech stack example:
- Backend: Node.js (NestJS) or Java Spring Boot
- DB: PostgreSQL + encryption at rest
- Queue: RabbitMQ/SQS for async jobs (PDF, notifications)
- Object storage: S3-compatible bucket with private ACL

---

## 7) Aadhaar/eKYC Integration Approach (Compliant)

### Important compliance notes
- Use only **UIDAI-approved AUA/KUA/licensed aggregator**.
- Never build a direct unofficial Aadhaar lookup.
- Store only minimum KYC attributes needed for employment process.
- Avoid storing full Aadhaar number; keep masked/last4 and tokenized reference.

### Supported flows
1. **OTP eKYC via licensed partner** (best UX)
2. **VID-based eKYC** (privacy friendly)
3. **Offline Aadhaar XML** (no live OTP dependency)
4. **DigiLocker KYC fallback** for identity/address evidence

### Data locking rules implementation
- Backend maintains a `field_source` map:
  - `AADHAAR_VERIFIED` => locked from UI and API update rejection.
  - `USER_INPUT` => editable.
- Attempt to modify locked fields returns `422` with reason.

---

## 8) Undertaking & Digital Signature Handling Options

### Option A (Good baseline)
- Drawn signature on canvas + consent checkboxes + OTP confirmation.
- Capture metadata (timestamp/IP/device hash).

### Option B (Stronger legal posture)
- Integrate **Aadhaar eSign** or licensed electronic signature provider.
- Store signed document hash + provider transaction ID + certificate metadata.

### Option C (Hybrid)
- Candidate draws signature now.
- HR final onboarding triggers eSign for final employment package.

Recommended: **Option B or C** for higher evidentiary value.

---

## 9) PDF Generation Approach

### Strategy
- Generate canonical HTML template matching paper form semantics.
- Server-side render with data and locked-field indicators.
- Convert via headless Chromium or wkhtmltopdf.
- Embed:
  - Candidate photo/signature
  - Undertaking acceptance flags
  - Submission timestamp
  - Application number / QR code
  - Hash of JSON snapshot

### Storage
- Save PDF in object storage private bucket.
- Save checksum (SHA-256) in DB to detect tampering.

---

## 10) Admin Review & Approval Flow

1. Admin opens application queue.
2. Review screen shows:
   - Verified identity data
   - User-entered fields
   - Risk indicators (police declaration = yes, missing experience, etc.)
3. Admin fills **Office Use Only** fields:
   - Interviewed by
   - Recommendation
   - Fingerprint uploads (if required operationally)
4. Decision:
   - Approve → final status + onboarding trigger
   - Request correction → candidate re-open limited editable fields
   - Reject → mandatory reason + notification

Role-based access:
- Recruiter: view + request correction
- Reviewer: approve/reject
- Compliance officer: audit log access

---

## 11) Security & Compliance Checklist

### Application security
- HTTPS everywhere, HSTS, TLS 1.2+
- Signed, short-lived admission tokens
- Rate limiting + bot protection for verification endpoints
- CSRF protection, secure cookies, SameSite=strict
- Input validation + server-side schema validation
- Strict RBAC for admin actions

### Data protection
- Encrypt PII columns (application-level or DB-level)
- Encrypt backups
- Store only masked Aadhaar (`XXXX-XXXX-1234`) or last4
- Separate key management (KMS/HSM)
- Data retention policy + auto purge jobs

### Audit/compliance
- Immutable audit trail for every update
- Consent text versioning
- Consent timestamp/IP/user-agent evidence
- Periodic access log review
- DLP controls for exports/downloads

### Legal/process
- Validate final design with legal counsel against current UIDAI, IT Act, DPDP and state labor requirements.
- Execute DPA/contracts with KYC and eSign providers.
- Include grievance/contact info and privacy notice in the form.

---

## 12) Suggested Validation Rules (Key Examples)
- Mobile numbers: Indian 10-digit format validation.
- DOB: age boundary check based on role policy.
- `children_count` required only if marital_status = married.
- If police declaration = yes, details mandatory min length.
- Work period `from <= to`.
- At least one emergency mobile required.
- Undertaking checkboxes mandatory before submit.

---

## 13) Suggested Implementation Phases
1. **MVP (2–4 weeks)**
   - Invite links, KYC integration (one provider), 3 phases, submit, admin review
2. **Compliance hardening**
   - Enhanced audit, eSign, retention automation, security testing
3. **Operational scaling**
   - Multi-branch workflows, analytics dashboard, bilingual UX improvements

