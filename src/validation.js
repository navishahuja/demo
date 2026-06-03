const phonePattern = /^[6-9]\d{9}$/;
const pincodePattern = /^\d{6}$/;
const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;
const emailPattern = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function required(value, label) {
  if (value === undefined || value === null || String(value).trim() === '') return `${label} is required`;
  return null;
}

export function validateInvite(body) {
  const errors = [];
  const emailError = required(body.candidateEmail, 'Candidate email');
  if (emailError) errors.push(emailError);
  else if (!emailPattern.test(body.candidateEmail)) errors.push('Candidate email must be valid');
  return errors;
}

export function validatePersonal(body) {
  const errors = ['fullName','dateOfBirth','gender','aadhaarLast4','email','phone','address','city','state','pincode']
    .map((field) => required(body[field], field)).filter(Boolean);
  if (body.email && !emailPattern.test(body.email)) errors.push('email must be valid');
  if (body.phone && !phonePattern.test(body.phone)) errors.push('phone must be a valid Indian mobile number');
  if (body.pincode && !pincodePattern.test(body.pincode)) errors.push('pincode must be 6 digits');
  if (body.dateOfBirth && !isoDatePattern.test(body.dateOfBirth)) errors.push('dateOfBirth must be YYYY-MM-DD');
  if (body.aadhaarLast4 && !/^\d{4}$/.test(body.aadhaarLast4)) errors.push('aadhaarLast4 must be 4 digits');
  return errors;
}

export function validateFamily(body) {
  const errors = ['fatherName','motherName'].map((field) => required(body[field], field)).filter(Boolean);
  if (body.dependents !== undefined && (!Number.isInteger(body.dependents) || body.dependents < 0)) errors.push('dependents must be a non-negative integer');
  if (body.familyPhone && !phonePattern.test(body.familyPhone)) errors.push('familyPhone must be a valid Indian mobile number');
  return errors;
}

export function validateWorkExperience(item) {
  const errors = ['employer','role','startDate'].map((field) => required(item[field], field)).filter(Boolean);
  if (item.startDate && !isoDatePattern.test(item.startDate)) errors.push('startDate must be YYYY-MM-DD');
  if (item.endDate && !isoDatePattern.test(item.endDate)) errors.push('endDate must be YYYY-MM-DD');
  if (item.endDate && item.startDate && item.endDate < item.startDate) errors.push('endDate cannot be before startDate');
  return errors;
}

export function validateEmergency(body) {
  const errors = ['contactName','relationship','phone','address'].map((field) => required(body[field], field)).filter(Boolean);
  if (body.phone && !phonePattern.test(body.phone)) errors.push('phone must be a valid Indian mobile number');
  if (body.alternatePhone && !phonePattern.test(body.alternatePhone)) errors.push('alternatePhone must be a valid Indian mobile number');
  return errors;
}
