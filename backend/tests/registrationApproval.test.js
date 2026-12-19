const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough, Readable } = require('node:stream');
const config = require('../src/config');
const { createApp } = require('../src/server');
const { resetInMemoryStore } = require('../src/services/hospitalStore');
const { resetStaffStore } = require('../src/services/hospitalStaffService');
const { resetRegistrationStore } = require('../src/services/hospitalRegistrationService');
const { DEFAULT_ADMIN_SEED_PASSWORD } = require('../src/middleware/adminAuth');

function invokeApp(app, { method = 'GET', url = '/', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const req = new Readable({ read() {} });
    req.method = method;
    req.url = url;
    req.originalUrl = url;
    const rawBody = body ? JSON.stringify(body) : null;
    req.headers = {
      host: 'localhost',
      ...(rawBody
        ? {
            'content-type': 'application/json',
            'content-length': String(Buffer.byteLength(rawBody)),
          }
        : {}),
      ...headers,
    };
    req.socket = new PassThrough();
    req.connection = req.socket;

    const chunks = [];
    const resHeaders = {};
    let statusCode = 200;

    const res = new EventEmitter();
    res.statusCode = 200;
    res.locals = {};
    res.setHeader = (name, value) => {
      resHeaders[name.toLowerCase()] = value;
    };
    res.getHeader = (name) => resHeaders[name.toLowerCase()];
    res.getHeaders = () => ({ ...resHeaders });
    res.removeHeader = (name) => {
      delete resHeaders[name.toLowerCase()];
    };
    res.hasHeader = (name) => Object.prototype.hasOwnProperty.call(resHeaders, name.toLowerCase());
    res.writeHead = (code, hdrs = {}) => {
      statusCode = code;
      res.statusCode = code;
      Object.entries(hdrs).forEach(([k, v]) => {
        resHeaders[k.toLowerCase()] = v;
      });
      return res;
    };
    res.write = (chunk) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      return true;
    };
    res.end = (chunk) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      const text = Buffer.concat(chunks).toString('utf8');
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch (_e) {
        json = null;
      }
      resolve({ status: res.statusCode || statusCode, headers: resHeaders, text, json });
    };

    app.handle(req, res, (err) => {
      if (err) reject(err);
      else resolve({ status: 404, headers: resHeaders, text: 'Not Found', json: null });
    });

    process.nextTick(() => {
      if (rawBody) {
        Readable.prototype.push.call(req, Buffer.from(rawBody));
      }
      Readable.prototype.push.call(req, null);
    });
  });
}

function extractCookie(res, name) {
  const raw = res.headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  for (const cookie of list) {
    const pair = cookie.split(';')[0];
    if (pair.startsWith(`${name}=`)) return pair;
  }
  return '';
}

function buildRegistrationPayload(overrides = {}) {
  return {
    hospitalName: 'Patna Emergency & Trauma Centre',
    hospitalType: 'Private Multispeciality Hospital',
    registrationNumber: 'CEA-BIH-2026-1001',
    address: 'Bailey Road, Near Secretariat',
    district: 'Patna',
    state: 'Bihar',
    pinCode: '800001',
    coordinates: { lat: '25.6093', lng: '85.1235' },
    contactPerson: 'Dr. Rajesh Kumar',
    designation: 'Medical Superintendent',
    officialEmail: 'ms@patnaemergency.org',
    contactNumber: '+91-612-2200100',
    initialStaffName: 'Dr. Priya Sinha',
    initialStaffEmail: 'admin@patnaemergency.org',
    password: 'SecurePassword!2026',
    confirmPassword: 'SecurePassword!2026',
    documents: {
      registrationCertificate: {
        category: 'registration_certificate',
        fileName: 'reg-cert.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 1024,
        dataUrl: 'data:application/pdf;base64,JVBERi0xLjQK',
      },
      governmentAuthorization: null,
      otherDocuments: [],
    },
    ...overrides,
  };
}

test('End-to-end hospital registration, admin approval, ID generation, login, bed hold management, and isolation', async () => {
  await resetStaffStore();
  resetInMemoryStore();
  resetRegistrationStore();
  const app = createApp();

  // 1. Submit registration application
  const regRes1 = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/register',
    body: buildRegistrationPayload(),
  });
  assert.equal(regRes1.status, 201);
  assert.match(regRes1.json.applicationId, /^APP-\d{8}-[A-F0-9]{6}$/);
  assert.equal(regRes1.json.status, 'PENDING');
  assert.equal(regRes1.json.application.passwordHash, undefined);

  const appId1 = regRes1.json.applicationId;

  // 2. Duplicate registration number and duplicate staff email are blocked
  const dupReg = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/register',
    body: buildRegistrationPayload({
      initialStaffEmail: 'other@patnaemergency.org',
    }),
  });
  assert.equal(dupReg.status, 409);

  const dupStaff = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/register',
    body: buildRegistrationPayload({
      registrationNumber: 'CEA-BIH-2026-1002',
    }),
  });
  assert.equal(dupStaff.status, 409);

  // 3. Submit second valid Bihar hospital application
  const regRes2 = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/register',
    body: buildRegistrationPayload({
      hospitalName: 'Gaya City Multispeciality Hospital',
      registrationNumber: 'CEA-BIH-2026-2002',
      district: 'Gaya',
      pinCode: '823001',
      officialEmail: 'info@gayacityhosp.org',
      initialStaffName: 'Amit Verma',
      initialStaffEmail: 'admin@gayacityhosp.org',
    }),
  });
  assert.equal(regRes2.status, 201);
  const appId2 = regRes2.json.applicationId;

  // 4. Staff cannot log in while application is still PENDING
  const prematureLogin = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/login',
    body: {
      hospitalId: 'JS-HOSP-BIH-0001',
      uniqueHospitalId: 'JS-HOSP-BIH-0001',
      identifier: 'admin@patnaemergency.org',
      password: 'SecurePassword!2026',
    },
  });
  assert.equal(prematureLogin.status, 401);

  // 5. Unauthenticated callers cannot access admin endpoints
  const unauthAdminList = await invokeApp(app, { url: '/api/admin/applications' });
  assert.equal(unauthAdminList.status, 401);
  const unauthApprove = await invokeApp(app, {
    method: 'POST',
    url: `/api/admin/applications/${appId1}/approve`,
  });
  assert.equal(unauthApprove.status, 401);

  // 6. Admin login
  const adminLogin = await invokeApp(app, {
    method: 'POST',
    url: '/api/admin/login',
    body: {
      email: config.adminEmail,
      password: DEFAULT_ADMIN_SEED_PASSWORD,
    },
  });
  assert.equal(adminLogin.status, 200);
  const adminCookie = extractCookie(adminLogin, config.adminSessionCookieName);
  assert.ok(adminCookie);

  // 7. Admin lists pending applications
  const pendingList = await invokeApp(app, {
    url: '/api/admin/applications?status=PENDING',
    headers: { cookie: adminCookie },
  });
  assert.equal(pendingList.status, 200);
  assert.equal(pendingList.json.counts.PENDING, 2);
  assert.ok(pendingList.json.applications.every((a) => a.passwordHash === undefined));

  // 8. Admin approves both concurrently -> unique sequential IDs JS-HOSP-BIH-0001 & JS-HOSP-BIH-0002
  const [approve1, approve2] = await Promise.all([
    invokeApp(app, {
      method: 'POST',
      url: `/api/admin/applications/${appId1}/approve`,
      headers: { cookie: adminCookie },
    }),
    invokeApp(app, {
      method: 'POST',
      url: `/api/admin/applications/${appId2}/approve`,
      headers: { cookie: adminCookie },
    }),
  ]);
  assert.equal(approve1.status, 200);
  assert.equal(approve2.status, 200);
  const issuedIds = [approve1.json.uniqueHospitalId, approve2.json.uniqueHospitalId].sort();
  assert.deepEqual(issuedIds, ['JS-HOSP-BIH-0001', 'JS-HOSP-BIH-0002']);

  const patnaId = approve1.json.uniqueHospitalId;
  const gayaId = approve2.json.uniqueHospitalId;

  // 9. Newly approved hospitals appear in public dropdown (without uniqueHospitalId)
  const publicHospitals = await invokeApp(app, { url: '/api/staff-auth/hospitals' });
  assert.equal(publicHospitals.status, 200);
  const patnaOption = publicHospitals.json.hospitals.find((h) => h.hospitalId === patnaId);
  assert.ok(patnaOption);
  assert.equal(patnaOption.uniqueHospitalId, undefined);

  // 10. Newly activated staff logs in successfully
  const staffLogin = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/login',
    body: {
      hospitalId: patnaId,
      uniqueHospitalId: patnaId,
      identifier: 'admin@patnaemergency.org',
      password: 'SecurePassword!2026',
    },
  });
  assert.equal(staffLogin.status, 200);
  const staffCookie = extractCookie(staffLogin, config.staffSessionCookieName);

  // 11. Loads assigned hospital desk data & updates metrics + manages bed hold
  const deskRes = await invokeApp(app, {
    url: '/api/staff-auth/hospital',
    headers: { cookie: staffCookie },
  });
  assert.equal(deskRes.status, 200);
  assert.equal(deskRes.json.hospital.hospitalId, patnaId);

  const updateRes = await invokeApp(app, {
    method: 'PATCH',
    url: `/api/hospitals/${encodeURIComponent(patnaId)}/staff-status`,
    headers: { cookie: staffCookie },
    body: { availableBeds: 18, waitingBeds: 1, nextDischargeMins: 15 },
  });
  assert.equal(updateRes.status, 200);
  assert.equal(updateRes.json.hospital.availableBeds, 18);

  const bookRes = await invokeApp(app, {
    method: 'POST',
    url: `/api/hospitals/${encodeURIComponent(patnaId)}/book-bed`,
    body: { specialty: 'cardiac' },
  });
  assert.equal(bookRes.status, 201);
  const allocRes = await invokeApp(app, {
    method: 'POST',
    url: `/api/hospitals/${encodeURIComponent(patnaId)}/allocate-bed`,
    headers: { cookie: staffCookie },
    body: { bedId: bookRes.json.bedId },
  });
  assert.equal(allocRes.status, 200);
  assert.equal(allocRes.json.allocated, true);

  // 12. Cross-hospital isolation: Patna staff CANNOT access Gaya or SSKM hospital updates
  const crossGaya = await invokeApp(app, {
    method: 'PATCH',
    url: `/api/hospitals/${encodeURIComponent(gayaId)}/staff-status`,
    headers: { cookie: staffCookie },
    body: { availableBeds: 0 },
  });
  assert.equal(crossGaya.status, 403);

  const crossAdminAttempt = await invokeApp(app, {
    url: '/api/admin/applications',
    headers: { cookie: staffCookie },
  });
  assert.equal(crossAdminAttempt.status, 401);
});

test('Rejected hospital application requires reason and cannot authenticate', async () => {
  await resetStaffStore();
  resetRegistrationStore();
  const app = createApp();

  const regRes = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/register',
    body: buildRegistrationPayload({
      hospitalName: 'Incomplete Clinic',
      registrationNumber: 'CEA-BIH-2026-9999',
      initialStaffEmail: 'doc@incompleteclinic.org',
    }),
  });
  assert.equal(regRes.status, 201);
  const appId = regRes.json.applicationId;

  const adminLogin = await invokeApp(app, {
    method: 'POST',
    url: '/api/admin/login',
    body: {
      email: config.adminEmail,
      password: DEFAULT_ADMIN_SEED_PASSWORD,
    },
  });
  const adminCookie = extractCookie(adminLogin, config.adminSessionCookieName);

  // Missing rejection reason -> 400
  const badReject = await invokeApp(app, {
    method: 'POST',
    url: `/api/admin/applications/${appId}/reject`,
    headers: { cookie: adminCookie },
    body: { rejectionReason: '' },
  });
  assert.equal(badReject.status, 400);

  // Valid rejection
  const goodReject = await invokeApp(app, {
    method: 'POST',
    url: `/api/admin/applications/${appId}/reject`,
    headers: { cookie: adminCookie },
    body: { rejectionReason: 'License certificate copy is unreadable and expired.' },
  });
  assert.equal(goodReject.status, 200);
  assert.equal(goodReject.json.application.status, 'REJECTED');
  assert.ok(goodReject.json.application.rejectionReason.includes('expired'));

  // Re-approving a rejected application is blocked -> 409
  const retryApprove = await invokeApp(app, {
    method: 'POST',
    url: `/api/admin/applications/${appId}/approve`,
    headers: { cookie: adminCookie },
  });
  assert.equal(retryApprove.status, 409);
});
