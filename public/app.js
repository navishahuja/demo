const app = document.querySelector('#app');
let state = { token: location.pathname.startsWith('/invite/') ? location.pathname.split('/').pop() : null, invite: null, kyc: null, step: 0 };
const steps = ['Landing', 'KYC', 'Personal', 'Family', 'Work', 'Emergency', 'Declaration', 'Review'];

async function api(path, options = {}) {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...options });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || (data.errors || []).join('; ') || 'Request failed');
  return data;
}
const formData = (form) => Object.fromEntries(new FormData(form).entries());
const field = (name, label, value = '', attrs = '') => `<label>${label}<input name="${name}" value="${value ?? ''}" ${attrs}></label>`;
const nav = () => `<div class="steps">${steps.map((s,i)=>`<span class="step ${i===state.step?'active':''}">${i+1}. ${s}</span>`).join('')}</div>`;
function showError(err) { document.querySelector('#message').innerHTML = `<div class="error">${err.message}</div>`; }

async function renderInvite() {
  try { state.invite = await api(`/api/invites/${state.token}`); } catch (e) { app.innerHTML = `<div class="card error">${e.message}</div>`; return; }
  renderStep();
}
function renderStep() {
  app.innerHTML = `<div id="message"></div>${nav()}<section class="card" id="panel"></section>`;
  [landing, kycStep, personalStep, familyStep, workStep, emergencyStep, declarationStep, reviewStep][state.step]();
}
function landing() {
  panel.innerHTML = `<h2>Welcome ${state.invite.candidateName || state.invite.candidateEmail}</h2><p>Use this invite to complete your enrolment application.</p><button id="next">Start application</button>`;
  next.onclick = () => { state.step = 1; renderStep(); };
}
function kycStep() {
  panel.innerHTML = `<h2>Mock Aadhaar KYC</h2><p>Phase 1 uses a mock KYC provider. Verified Aadhaar fields are locked in later steps.</p><form id="f" class="grid">${field('aadhaarLast4','Aadhaar last 4 digits','1234','maxlength="4" pattern="\\d{4}"')}<div><button>Verify KYC</button></div></form>`;
  f.onsubmit = async (e) => { e.preventDefault(); try { state.kyc = await api(`/api/invites/${state.token}/kyc`, { method:'POST', body:JSON.stringify(formData(f)) }); state.step=2; renderStep(); } catch(err){showError(err);} };
}
function personalStep() {
  const k = state.kyc || {}; panel.innerHTML = `<h2>Personal details</h2><form id="f" class="grid">
    ${field('fullName','Full name',k.verifiedName,'readonly')}${field('dateOfBirth','Date of birth',k.verifiedDob,'readonly')}${field('gender','Gender',k.verifiedGender,'readonly')}${field('aadhaarLast4','Aadhaar last 4',k.aadhaarLast4,'readonly')}
    ${field('email','Email',state.invite.candidateEmail,'type="email" required')}${field('phone','Mobile phone','','required')}${field('city','City','','required')}${field('state','State','','required')}${field('pincode','Pincode','','required pattern="\\d{6}"')}
    <label style="grid-column:1/-1">KYC address<textarea name="address" readonly>${k.verifiedAddress || ''}</textarea></label><div><button>Save and continue</button></div></form>`;
  f.onsubmit = async (e)=>{e.preventDefault(); try{await api(`/api/invites/${state.token}/personal`,{method:'PUT',body:JSON.stringify(formData(f))}); state.step=3; renderStep();}catch(err){showError(err);}};
}
function familyStep() {
  panel.innerHTML = `<h2>Family details</h2><form id="f" class="grid">${field('fatherName','Father name','','required')}${field('motherName','Mother name','','required')}${field('spouseName','Spouse name')}${field('dependents','Number of dependents','0','type="number" min="0"')}${field('familyPhone','Family phone')}<div><button>Save and continue</button></div></form>`;
  f.onsubmit = async (e)=>{e.preventDefault(); const d=formData(f); d.dependents=Number(d.dependents||0); try{await api(`/api/invites/${state.token}/family`,{method:'PUT',body:JSON.stringify(d)}); state.step=4; renderStep();}catch(err){showError(err);}};
}
function workStep() {
  panel.innerHTML = `<h2>Work experience</h2><p>Add one recent job, or leave blank if fresher.</p><form id="f" class="grid">${field('employer','Employer')}${field('role','Role')}${field('startDate','Start date','','type="date"')}${field('endDate','End date','','type="date"')}<label style="grid-column:1/-1">Responsibilities<textarea name="responsibilities"></textarea></label><div><button>Save and continue</button></div></form>`;
  f.onsubmit = async (e)=>{e.preventDefault(); const d=formData(f); const experiences=d.employer?[d]:[]; try{await api(`/api/invites/${state.token}/work-experience`,{method:'PUT',body:JSON.stringify({experiences})}); state.step=5; renderStep();}catch(err){showError(err);}};
}
function emergencyStep() {
  panel.innerHTML = `<h2>Emergency contact</h2><form id="f" class="grid">${field('contactName','Contact name','','required')}${field('relationship','Relationship','','required')}${field('phone','Phone','','required')}${field('alternatePhone','Alternate phone')}<label style="grid-column:1/-1">Address<textarea name="address" required></textarea></label><div><button>Save and continue</button></div></form>`;
  f.onsubmit = async (e)=>{e.preventDefault(); try{await api(`/api/invites/${state.token}/emergency-contact`,{method:'PUT',body:JSON.stringify(formData(f))}); state.step=6; renderStep();}catch(err){showError(err);}};
}
function declarationStep() {
  panel.innerHTML = `<h2>Declaration and undertaking</h2><p>I confirm the information provided is true and I consent to verification for enrolment processing.</p><label><input id="accept" type="checkbox"> I accept the declaration</label><button id="next">Continue to review</button>`;
  next.onclick = () => { if (!accept.checked) return showError(new Error('Accept the declaration to continue')); state.declarationAccepted = true; state.step=7; renderStep(); };
}
function reviewStep() {
  panel.innerHTML = `<h2>Review and submit</h2><p>Submit your completed application for admin review.</p><button id="submit" class="good">Submit application</button>`;
  submit.onclick = async()=>{try{const out=await api(`/api/invites/${state.token}/submit`,{method:'POST',body:JSON.stringify({declarationAccepted:true})}); panel.innerHTML=`<div class="success">Application #${out.applicationId} submitted.</div>`;}catch(err){showError(err);}};
}

async function renderAdmin() {
  app.innerHTML = `<section class="card"><h2>Create invite</h2><form id="inviteForm" class="grid">${field('candidateEmail','Candidate email','','type="email" required')}${field('candidateName','Candidate name')}<div><button>Create invite</button></div></form><div id="created"></div></section><section class="card"><h2>Applications</h2><div id="list">Loading...</div></section><section id="detail" class="card" hidden></section>`;
  inviteForm.onsubmit = async(e)=>{e.preventDefault(); try{const out=await api('/api/admin/invites',{method:'POST',body:JSON.stringify(formData(inviteForm))}); created.innerHTML=`<p class="success">Invite: <a href="${out.inviteUrl}">${location.origin}${out.inviteUrl}</a></p>`; await loadList();}catch(err){created.innerHTML=`<p class="error">${err.message}</p>`;}};
  await loadList();
}
async function loadList(){ const data=await api('/api/admin/applications'); list.innerHTML=`<table><tr><th>ID</th><th>Candidate</th><th>Status</th><th>Submitted</th><th></th></tr>${data.applications.map(a=>`<tr><td>${a.id}</td><td>${a.candidate_name||a.candidate_email}</td><td>${a.status}</td><td>${a.submitted_at||''}</td><td><button data-id="${a.id}">View</button></td></tr>`).join('')}</table>`; list.querySelectorAll('button').forEach(b=>b.onclick=()=>viewApp(b.dataset.id)); }
async function viewApp(id){ const data=await api(`/api/admin/applications/${id}`); detail.hidden=false; detail.innerHTML=`<h2>Application #${id}</h2><pre>${JSON.stringify(data,null,2)}</pre><button class="good" data-d="approved">Approve</button><button class="danger" data-d="rejected">Reject</button><button class="secondary" data-d="correction_requested">Request correction</button>`; detail.querySelectorAll('button').forEach(b=>b.onclick=async()=>{const message=b.dataset.d==='correction_requested'?prompt('Correction message')||'Please correct the highlighted details.':null; await api(`/api/admin/applications/${id}/decision`,{method:'POST',body:JSON.stringify({decision:b.dataset.d,message})}); await loadList(); await viewApp(id);}); }

if (state.token) renderInvite(); else renderAdmin();
