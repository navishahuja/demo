import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db.js';

async function testServer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'enrolment-'));
  const db = openDatabase(path.join(dir, 'test.db'));
  const server = createApp({ db });
  await new Promise((resolve) => server.listen(0, resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  async function api(method, route, body) {
    const res = await fetch(`${base}${route}`, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const data = await res.json();
    return { status: res.status, body: data };
  }
  return { api, close: () => new Promise((resolve) => server.close(resolve)), db };
}
async function expect(api, method, route, body, status) {
  const res = await api(method, route, body);
  assert.equal(res.status, status, `${method} ${route} returned ${res.status}: ${JSON.stringify(res.body)}`);
  return res;
}
async function completeApplication(api) {
  const invite = await expect(api, 'POST', '/api/admin/invites', { candidateEmail: 'candidate@example.com', candidateName: 'Candidate One' }, 201);
  const token = invite.body.token;
  await expect(api, 'GET', `/api/invites/${token}`, undefined, 200);
  const kyc = await expect(api, 'POST', `/api/invites/${token}/kyc`, { aadhaarLast4: '6789' }, 200);
  await expect(api, 'PUT', `/api/invites/${token}/personal`, {
    fullName: 'Tampered Name', dateOfBirth: '2000-01-01', gender: 'Male', aadhaarLast4: '0000', address: 'Tampered address',
    email: 'candidate@example.com', phone: '9876543210', city: 'Bengaluru', state: 'Karnataka', pincode: '560001'
  }, 200);
  await expect(api, 'PUT', `/api/invites/${token}/family`, { fatherName: 'Ramesh Sharma', motherName: 'Kavita Sharma', dependents: 1, familyPhone: '9876543211' }, 200);
  await expect(api, 'PUT', `/api/invites/${token}/work-experience`, { experiences: [{ employer: 'Acme Ltd', role: 'Associate', startDate: '2022-01-01', endDate: '2024-01-01', responsibilities: 'Operations' }] }, 200);
  await expect(api, 'PUT', `/api/invites/${token}/emergency-contact`, { contactName: 'Ramesh Sharma', relationship: 'Father', phone: '9876543212', address: 'Home address' }, 200);
  return { token, kyc: kyc.body };
}

test('admin creates invite and candidate opens it', async () => {
  const { api, close } = await testServer();
  try {
    const invite = await expect(api, 'POST', '/api/admin/invites', { candidateEmail: 'candidate@example.com' }, 201);
    assert.ok(invite.body.token);
    const opened = await expect(api, 'GET', `/api/invites/${invite.body.token}`, undefined, 200);
    assert.equal(opened.body.candidateEmail, 'candidate@example.com');
  } finally { await close(); }
});

test('mock KYC locks Aadhaar verified personal fields', async () => {
  const { api, close } = await testServer();
  try {
    const { token, kyc } = await completeApplication(api);
    const detail = await expect(api, 'GET', '/api/admin/applications/1', undefined, 200);
    assert.equal(kyc.verifiedName, 'Asha Sharma');
    assert.equal(detail.body.personal.full_name, 'Asha Sharma');
    assert.equal(detail.body.personal.aadhaar_last4, '6789');
    assert.equal(detail.body.personal.address, kyc.verifiedAddress);
    assert.notEqual(detail.body.personal.full_name, 'Tampered Name');
    await expect(api, 'POST', `/api/invites/${token}/submit`, { declarationAccepted: true }, 200);
  } finally { await close(); }
});

test('submission requires mandatory sections and declaration', async () => {
  const { api, close } = await testServer();
  try {
    const invite = await expect(api, 'POST', '/api/admin/invites', { candidateEmail: 'candidate@example.com' }, 201);
    const result = await expect(api, 'POST', `/api/invites/${invite.body.token}/submit`, { declarationAccepted: false }, 400);
    assert.match(result.body.errors[0], /Missing required sections/);
  } finally { await close(); }
});

test('admin lists, views, and decides submitted applications', async () => {
  const { api, close } = await testServer();
  try {
    const { token } = await completeApplication(api);
    await expect(api, 'POST', `/api/invites/${token}/submit`, { declarationAccepted: true }, 200);
    const list = await expect(api, 'GET', '/api/admin/applications', undefined, 200);
    assert.equal(list.body.applications[0].status, 'submitted');
    const approved = await expect(api, 'POST', '/api/admin/applications/1/decision', { decision: 'approved' }, 200);
    assert.equal(approved.body.status, 'approved');
    const detail = await expect(api, 'GET', '/api/admin/applications/1', undefined, 200);
    assert.equal(detail.body.status, 'approved');
  } finally { await close(); }
});
