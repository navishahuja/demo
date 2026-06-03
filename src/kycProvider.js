export function mockAadhaarKyc({ aadhaarLast4 = '1234' } = {}) {
  if (!/^\d{4}$/.test(aadhaarLast4)) {
    const error = new Error('Aadhaar last 4 digits must be supplied for mock verification');
    error.status = 400;
    throw error;
  }
  return {
    aadhaarLast4,
    verifiedName: 'Asha Sharma',
    verifiedDob: '1995-08-15',
    verifiedGender: 'Female',
    verifiedAddress: '221B MG Road, Bengaluru, Karnataka 560001',
    lockedFields: ['fullName', 'dateOfBirth', 'gender', 'aadhaarLast4', 'address']
  };
}
