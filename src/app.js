import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { all, execSql, get, openDatabase, q, runMigrations } from './db.js';
import { mockAadhaarKyc } from './kycProvider.js';
import { validateEmergency, validateFamily, validateInvite, validatePersonal, validateWorkExperience } from './validation.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, '..', 'public');

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}
function parseBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => { data += chunk; });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); } });
  });
}
function sendErrors(res, errors) { json(res, 400, { errors }); }
function route(method, pattern, handler) { return { method, pattern, handler }; }
function match(pattern, pathname) {
  const keys = [];
  const re = new RegExp(`^${pattern.replaceAll('/', '\\/').replace(/:([A-Za-z0-9_]+)/g, (_, key) => { keys.push(key); return '([^/]+)'; })}$`);
  const m = pathname.match(re);
  if (!m) return null;
  return Object.fromEntries(keys.map((key, i) => [key, decodeURIComponent(m[i + 1])]));
}
function applicationByToken(db, token) {
  return get(db, `SELECT a.*, i.token, i.candidate_email, i.candidate_name, i.expires_at FROM applications a JOIN invite_links i ON i.id = a.invite_id WHERE i.token = ${q(token)};`);
}
function ensureDraft(res, appRow) {
  if (!appRow) { json(res, 404, { error: 'Application not found' }); return false; }
  if (!['draft', 'correction_requested'].includes(appRow.status)) { json(res, 409, { error: 'Application is not editable' }); return false; }
  return true;
}
function collectApplication(db, id) {
  const application = get(db, `SELECT a.*, i.candidate_email, i.candidate_name, i.token FROM applications a JOIN invite_links i ON i.id=a.invite_id WHERE a.id=${q(id)};`);
  if (!application) return null;
  return {
    ...application,
    kyc: get(db, `SELECT * FROM kyc_verifications WHERE application_id=${q(id)};`) || null,
    personal: get(db, `SELECT * FROM personal_details WHERE application_id=${q(id)};`) || null,
    family: get(db, `SELECT * FROM family_details WHERE application_id=${q(id)};`) || null,
    workExperience: all(db, `SELECT * FROM work_experiences WHERE application_id=${q(id)} ORDER BY start_date DESC;`),
    emergencyContact: get(db, `SELECT * FROM emergency_contacts WHERE application_id=${q(id)};`) || null
  };
}
function staticFile(res, pathname) {
  const file = pathname === '/' || pathname.startsWith('/invite/') || pathname.startsWith('/admin') ? 'index.html' : pathname.slice(1);
  const full = path.normalize(path.join(publicDir, file));
  if (!full.startsWith(publicDir) || !fs.existsSync(full)) return false;
  const type = full.endsWith('.css') ? 'text/css' : full.endsWith('.js') ? 'text/javascript' : 'text/html';
  res.writeHead(200, { 'Content-Type': type });
  fs.createReadStream(full).pipe(res);
  return true;
}

export function createApp({ db = openDatabase() } = {}) {
  runMigrations(db);
  const routes = [
    route('POST', '/api/admin/invites', async (req, res) => {
      const body = await parseBody(req); const errors = validateInvite(body); if (errors.length) return sendErrors(res, errors);
      const token = crypto.randomBytes(18).toString('base64url');
      const expiresAt = body.expiresAt || new Date(Date.now() + 14 * 86400000).toISOString();
      execSql(db, `INSERT INTO invite_links (token, candidate_email, candidate_name, expires_at) VALUES (${q(token)}, ${q(body.candidateEmail)}, ${q(body.candidateName)}, ${q(expiresAt)});
        INSERT INTO applications (invite_id) VALUES ((SELECT id FROM invite_links WHERE token=${q(token)}));`);
      json(res, 201, { token, inviteUrl: `/invite/${token}`, expiresAt });
    }),
    route('GET', '/api/invites/:token', async (_req, res, p) => {
      const invite = get(db, `SELECT * FROM invite_links WHERE token=${q(p.token)};`);
      if (!invite) return json(res, 404, { error: 'Invite not found' });
      if (new Date(invite.expires_at) < new Date()) return json(res, 410, { error: 'Invite has expired' });
      if (invite.status === 'created') execSql(db, `UPDATE invite_links SET status='opened', opened_at=CURRENT_TIMESTAMP WHERE id=${q(invite.id)};`);
      const appRow = applicationByToken(db, p.token);
      json(res, 200, { token: invite.token, candidateEmail: invite.candidate_email, candidateName: invite.candidate_name, applicationId: appRow.id, status: appRow.status });
    }),
    route('POST', '/api/invites/:token/kyc', async (req, res, p) => {
      const appRow = applicationByToken(db, p.token); if (!ensureDraft(res, appRow)) return;
      let kyc; try { kyc = mockAadhaarKyc(await parseBody(req)); } catch (e) { return json(res, e.status || 500, { error: e.message }); }
      execSql(db, `INSERT INTO kyc_verifications (application_id, aadhaar_last4, verified_name, verified_dob, verified_gender, verified_address, locked_fields)
        VALUES (${q(appRow.id)}, ${q(kyc.aadhaarLast4)}, ${q(kyc.verifiedName)}, ${q(kyc.verifiedDob)}, ${q(kyc.verifiedGender)}, ${q(kyc.verifiedAddress)}, ${q(JSON.stringify(kyc.lockedFields))})
        ON CONFLICT(application_id) DO UPDATE SET aadhaar_last4=excluded.aadhaar_last4, verified_name=excluded.verified_name, verified_dob=excluded.verified_dob, verified_gender=excluded.verified_gender, verified_address=excluded.verified_address, locked_fields=excluded.locked_fields, verified_at=CURRENT_TIMESTAMP;`);
      json(res, 200, kyc);
    }),
    route('PUT', '/api/invites/:token/personal', async (req, res, p) => {
      const appRow = applicationByToken(db, p.token); if (!ensureDraft(res, appRow)) return;
      const kyc = get(db, `SELECT * FROM kyc_verifications WHERE application_id=${q(appRow.id)};`); if (!kyc) return json(res, 400, { error: 'Complete KYC before personal details' });
      const body = { ...(await parseBody(req)), fullName: kyc.verified_name, dateOfBirth: kyc.verified_dob, gender: kyc.verified_gender, aadhaarLast4: kyc.aadhaar_last4, address: kyc.verified_address };
      const errors = validatePersonal(body); if (errors.length) return sendErrors(res, errors);
      execSql(db, `INSERT INTO personal_details (application_id, full_name, date_of_birth, gender, aadhaar_last4, email, phone, address, city, state, pincode)
        VALUES (${q(appRow.id)},${q(body.fullName)},${q(body.dateOfBirth)},${q(body.gender)},${q(body.aadhaarLast4)},${q(body.email)},${q(body.phone)},${q(body.address)},${q(body.city)},${q(body.state)},${q(body.pincode)})
        ON CONFLICT(application_id) DO UPDATE SET full_name=excluded.full_name,date_of_birth=excluded.date_of_birth,gender=excluded.gender,aadhaar_last4=excluded.aadhaar_last4,email=excluded.email,phone=excluded.phone,address=excluded.address,city=excluded.city,state=excluded.state,pincode=excluded.pincode,updated_at=CURRENT_TIMESTAMP;`);
      json(res, 200, { ...body, lockedFields: JSON.parse(kyc.locked_fields) });
    }),
    route('PUT', '/api/invites/:token/family', async (req, res, p) => {
      const appRow = applicationByToken(db, p.token); if (!ensureDraft(res, appRow)) return;
      const body = await parseBody(req); body.dependents = Number(body.dependents || 0); const errors = validateFamily(body); if (errors.length) return sendErrors(res, errors);
      execSql(db, `INSERT INTO family_details (application_id, father_name, mother_name, spouse_name, dependents, family_phone) VALUES (${q(appRow.id)},${q(body.fatherName)},${q(body.motherName)},${q(body.spouseName)},${q(body.dependents)},${q(body.familyPhone)}) ON CONFLICT(application_id) DO UPDATE SET father_name=excluded.father_name,mother_name=excluded.mother_name,spouse_name=excluded.spouse_name,dependents=excluded.dependents,family_phone=excluded.family_phone,updated_at=CURRENT_TIMESTAMP;`);
      json(res, 200, body);
    }),
    route('PUT', '/api/invites/:token/work-experience', async (req, res, p) => {
      const appRow = applicationByToken(db, p.token); if (!ensureDraft(res, appRow)) return;
      const body = await parseBody(req); const experiences = Array.isArray(body.experiences) ? body.experiences : []; const errors = experiences.flatMap(validateWorkExperience); if (errors.length) return sendErrors(res, errors);
      const inserts = experiences.map((e) => `INSERT INTO work_experiences (application_id, employer, role, start_date, end_date, responsibilities) VALUES (${q(appRow.id)},${q(e.employer)},${q(e.role)},${q(e.startDate)},${q(e.endDate)},${q(e.responsibilities)});`).join('\n');
      execSql(db, `DELETE FROM work_experiences WHERE application_id=${q(appRow.id)};\n${inserts}`); json(res, 200, { experiences });
    }),
    route('PUT', '/api/invites/:token/emergency-contact', async (req, res, p) => {
      const appRow = applicationByToken(db, p.token); if (!ensureDraft(res, appRow)) return;
      const body = await parseBody(req); const errors = validateEmergency(body); if (errors.length) return sendErrors(res, errors);
      execSql(db, `INSERT INTO emergency_contacts (application_id, contact_name, relationship, phone, alternate_phone, address) VALUES (${q(appRow.id)},${q(body.contactName)},${q(body.relationship)},${q(body.phone)},${q(body.alternatePhone)},${q(body.address)}) ON CONFLICT(application_id) DO UPDATE SET contact_name=excluded.contact_name,relationship=excluded.relationship,phone=excluded.phone,alternate_phone=excluded.alternate_phone,address=excluded.address,updated_at=CURRENT_TIMESTAMP;`); json(res, 200, body);
    }),
    route('POST', '/api/invites/:token/submit', async (req, res, p) => {
      const appRow = applicationByToken(db, p.token); if (!ensureDraft(res, appRow)) return; const body = await parseBody(req); const appData = collectApplication(db, appRow.id);
      const missing = []; if (!appData.kyc) missing.push('kyc'); if (!appData.personal) missing.push('personal details'); if (!appData.family) missing.push('family details'); if (!appData.emergencyContact) missing.push('emergency contact'); if (!body.declarationAccepted) missing.push('declaration acceptance');
      if (missing.length) return sendErrors(res, [`Missing required sections: ${missing.join(', ')}`]);
      execSql(db, `UPDATE applications SET status='submitted', declaration_accepted=1, submitted_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP WHERE id=${q(appRow.id)}; UPDATE invite_links SET status='submitted' WHERE token=${q(p.token)};`); json(res, 200, { status: 'submitted', applicationId: appRow.id });
    }),
    route('GET', '/api/admin/applications', async (_req, res) => json(res, 200, { applications: all(db, `SELECT a.id, a.status, a.submitted_at, a.reviewed_at, i.candidate_email, i.candidate_name FROM applications a JOIN invite_links i ON i.id=a.invite_id ORDER BY a.updated_at DESC;`) })),
    route('GET', '/api/admin/applications/:id', async (_req, res, p) => { const data = collectApplication(db, p.id); if (!data) return json(res, 404, { error: 'Application not found' }); json(res, 200, data); }),
    route('POST', '/api/admin/applications/:id/decision', async (req, res, p) => {
      const body = await parseBody(req); if (!['approved','rejected','correction_requested'].includes(body.decision)) return sendErrors(res, ['decision must be approved, rejected, or correction_requested']); if (body.decision === 'correction_requested' && !body.message) return sendErrors(res, ['message is required when requesting correction']);
      const exists = get(db, `SELECT id FROM applications WHERE id=${q(p.id)};`); if (!exists) return json(res, 404, { error: 'Application not found' });
      execSql(db, `UPDATE applications SET status=${q(body.decision)}, correction_message=${q(body.message)}, reviewed_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP WHERE id=${q(p.id)};`); json(res, 200, { status: body.decision, message: body.message || null });
    })
  ];
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      for (const r of routes) { const params = req.method === r.method && match(r.pattern, url.pathname); if (params) return r.handler(req, res, params); }
      if (!url.pathname.startsWith('/api/') && staticFile(res, url.pathname)) return;
      json(res, 404, { error: 'Not found' });
    } catch (e) { json(res, 500, { error: e.message }); }
  });
  server.locals = { db };
  return server;
}
