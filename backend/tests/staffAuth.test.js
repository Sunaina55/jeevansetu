const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough, Readable } = require('node:stream');
const jwt = require('jsonwebtoken');
const config = require('../src/config');
const { createApp } = require('../src/server');
const { resetInMemoryStore } = require('../src/services/hospitalStore');
const {
  INITIAL_STAFF_SEED_PASSWORD,
  getStaffRecordById,
  resetStaffStore,
} = require('../src/services/hospitalStaffService');
const { hashPassword, verifyPassword } = require('../src/utils/password');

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

test('Password hashing uses salted scrypt and never stores plain-text passwords', async () => {
  await resetStaffStore();
  const h1 = await hashPassword('StrongPass!123');
  const h2 = await hashPassword('StrongPass!123');

  assert.ok(h1.startsWith('scrypt$'));
  assert.notEqual(h1, h2); // unique random salt per hash
  assert.equal(await verifyPassword('StrongPass!123', h1), true);
  assert.equal(await verifyPassword('WrongPass!123', h1), false);
  assert.equal(await verifyPassword('StrongPass!123', 'StrongPass!123'), false);

  const seeded = await getStaffRecordById('staff_sskm_01');
  assert.ok(seeded.passwordHash.startsWith('scrypt$'));
  assert.notEqual(seeded.passwordHash, INITIAL_STAFF_SEED_PASSWORD);
});

test('GET /api/staff-auth/hospitals lists registered hospitals without leaking uniqueHospitalId', async () => {
  await resetStaffStore();
  const app = createApp();
  const res = await invokeApp(app, { url: '/api/staff-auth/hospitals' });

  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.json.hospitals));
  assert.equal(res.json.hospitals.length, 6);
  for (const h of res.json.hospitals) {
    assert.ok(h.hospitalId);
    assert.ok(h.hospitalName);
    assert.equal(h.status, 'ACTIVE');
    assert.equal(h.uniqueHospitalId, undefined);
  }
  assert.ok(res.json.registrationNotice);
  assert.ok(res.json.adminContact?.email);
});

test('Staff login succeeds with matching hospital, unique ID, email/username, and password and sets HttpOnly cookie', async () => {
  await resetStaffStore();
  resetInMemoryStore();
  const app = createApp();

  const loginRes = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/login',
    body: {
      hospitalId: 'hosp_1',
      uniqueHospitalId: 'js-hosp-sskm-001', // case-insensitive check
      identifier: 'sskm.desk', // username login check
      password: INITIAL_STAFF_SEED_PASSWORD,
    },
  });

  assert.equal(loginRes.status, 200);
  assert.equal(loginRes.json.authenticated, true);
  assert.equal(loginRes.json.staff.hospitalId, 'hosp_1');
  assert.equal(loginRes.json.staff.passwordHash, undefined);
  assert.equal(loginRes.json.hospital.uniqueHospitalId, 'JS-HOSP-SSKM-001');
  assert.ok(loginRes.json.expiresAt);

  const rawCookie = Array.isArray(loginRes.headers['set-cookie'])
    ? loginRes.headers['set-cookie'][0]
    : String(loginRes.headers['set-cookie']);
  assert.ok(rawCookie.includes('HttpOnly'));
  assert.ok(rawCookie.includes('SameSite=Lax'));

  const cookie = extractCookie(loginRes, config.staffSessionCookieName);
  const meRes = await invokeApp(app, {
    url: '/api/staff-auth/me',
    headers: { cookie },
  });
  assert.equal(meRes.status, 200);
  assert.equal(meRes.json.authenticated, true);
  assert.equal(meRes.json.staff.staffId, 'staff_sskm_01');
  assert.equal(meRes.json.staff.passwordHash, undefined);

  const hospRes = await invokeApp(app, {
    url: '/api/staff-auth/hospital',
    headers: { cookie },
  });
  assert.equal(hospRes.status, 200);
  assert.equal(hospRes.json.hospital.hospitalId, 'hosp_1');
});

test('Staff login rejects invalid password, wrong uniqueHospitalId, and mismatched hospital/staff binding', async () => {
  await resetStaffStore();
  const app = createApp();

  // Wrong password
  const badPass = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/login',
    body: {
      hospitalId: 'hosp_1',
      uniqueHospitalId: 'JS-HOSP-SSKM-001',
      identifier: 'desk@sskm.jeevansetu.in',
      password: 'WrongPassword!',
    },
  });
  assert.equal(badPass.status, 401);

  // Wrong unique hospital ID for selected hospital (using Apollo's ID for SSKM)
  const wrongUniqueId = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/login',
    body: {
      hospitalId: 'hosp_1',
      uniqueHospitalId: 'JS-HOSP-APOL-002',
      identifier: 'desk@sskm.jeevansetu.in',
      password: INITIAL_STAFF_SEED_PASSWORD,
    },
  });
  assert.equal(wrongUniqueId.status, 401);

  // Valid Apollo hospital + valid Apollo unique ID, but SSKM staff account
  const crossHospitalLogin = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/login',
    body: {
      hospitalId: 'hosp_2',
      uniqueHospitalId: 'JS-HOSP-APOL-002',
      identifier: 'desk@sskm.jeevansetu.in',
      password: INITIAL_STAFF_SEED_PASSWORD,
    },
  });
  assert.equal(crossHospitalLogin.status, 401);

  // Missing fields
  const missing = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/login',
    body: {
      hospitalId: 'hosp_1',
      identifier: 'desk@sskm.jeevansetu.in',
    },
  });
  assert.equal(missing.status, 400);
});

test('Unauthorized requests and patient OAuth tokens cannot access protected staff routes', async () => {
  await resetStaffStore();
  const app = createApp();

  const noCookieMe = await invokeApp(app, { url: '/api/staff-auth/me' });
  assert.equal(noCookieMe.status, 401);

  const noCookieHosp = await invokeApp(app, { url: '/api/staff-auth/hospital' });
  assert.equal(noCookieHosp.status, 401);

  // Patient JWT placed in staff cookie must be rejected
  const patientToken = jwt.sign(
    { sub: 'google-user-123', email: 'patient@example.com', name: 'Patient' },
    config.sessionSecret,
    { expiresIn: '1h' }
  );
  const forged = await invokeApp(app, {
    url: '/api/staff-auth/me',
    headers: { cookie: `${config.staffSessionCookieName}=${patientToken}` },
  });
  assert.equal(forged.status, 401);

  // Expired staff JWT must be rejected
  const expiredToken = jwt.sign(
    {
      typ: 'hospital_staff',
      sub: 'staff_sskm_01',
      hospitalId: 'hosp_1',
      role: 'ADMIN',
    },
    config.sessionSecret,
    { expiresIn: -10 }
  );
  const expiredRes = await invokeApp(app, {
    url: '/api/staff-auth/hospital',
    headers: { cookie: `${config.staffSessionCookieName}=${expiredToken}` },
  });
  assert.equal(expiredRes.status, 401);
  assert.equal(expiredRes.json.error, 'staff_session_expired');
});

test('Cross-hospital isolation blocks staff of hosp_1 from modifying hosp_2', async () => {
  await resetStaffStore();
  resetInMemoryStore();
  const app = createApp();

  const loginRes = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/login',
    body: {
      hospitalId: 'hosp_1',
      uniqueHospitalId: 'JS-HOSP-SSKM-001',
      identifier: 'desk@sskm.jeevansetu.in',
      password: INITIAL_STAFF_SEED_PASSWORD,
    },
  });
  assert.equal(loginRes.status, 200);
  const cookie = extractCookie(loginRes, config.staffSessionCookieName);

  // Attempt to mutate hosp_2 capacity as hosp_1 staff -> 403 Forbidden
  const crossUpdate = await invokeApp(app, {
    method: 'PATCH',
    url: '/api/hospitals/hosp_2/staff-status',
    headers: { cookie },
    body: { availableBeds: 99 },
  });
  assert.equal(crossUpdate.status, 403);
  assert.equal(crossUpdate.json.error, 'forbidden_hospital_access');

  // Attempt to allocate a bed at hosp_2 as hosp_1 staff -> 403 Forbidden
  const crossAlloc = await invokeApp(app, {
    method: 'POST',
    url: '/api/hospitals/hosp_2/allocate-bed',
    headers: { cookie },
    body: { bedId: 'JS-ABCD' },
  });
  assert.equal(crossAlloc.status, 403);
  assert.equal(crossAlloc.json.error, 'forbidden_hospital_access');

  // Logout clears the session cookie
  const logoutRes = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/logout',
    headers: { cookie },
  });
  assert.equal(logoutRes.status, 200);
  const clearedCookie = Array.isArray(logoutRes.headers['set-cookie'])
    ? logoutRes.headers['set-cookie'][0]
    : String(logoutRes.headers['set-cookie']);
  assert.ok(clearedCookie.includes(`${config.staffSessionCookieName}=;`));
});

test('Staff login verifies manually entered hospitalName matches the supplied uniqueHospitalId', async () => {
  await resetStaffStore();
  const app = createApp();

  // Exact name (case/whitespace normalized) succeeds
  const validRes = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/login',
    body: {
      hospitalName: '  sskm hospital (ipgmer) ',
      uniqueHospitalId: 'JS-HOSP-SSKM-001',
      identifier: 'desk@sskm.jeevansetu.in',
      password: INITIAL_STAFF_SEED_PASSWORD,
    },
  });
  assert.equal(validRes.status, 200);
  assert.equal(validRes.json.authenticated, true);
  assert.equal(validRes.json.hospital.hospitalId, 'hosp_1');

  // Arbitrary / mismatched hospital name fails even with valid ID, email, and password
  const fakeNameRes = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/login',
    body: {
      hospitalName: 'Apollo Multispeciality Hospitals',
      uniqueHospitalId: 'JS-HOSP-SSKM-001',
      identifier: 'desk@sskm.jeevansetu.in',
      password: INITIAL_STAFF_SEED_PASSWORD,
    },
  });
  assert.equal(fakeNameRes.status, 401);

  const arbitraryRes = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/login',
    body: {
      hospitalName: 'Fake Bypass Hospital',
      uniqueHospitalId: 'JS-HOSP-SSKM-001',
      identifier: 'desk@sskm.jeevansetu.in',
      password: INITIAL_STAFF_SEED_PASSWORD,
    },
  });
  assert.equal(arbitraryRes.status, 401);

  // Missing both hospitalName and hospitalId fails with 400
  const missingNameRes = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/login',
    body: {
      uniqueHospitalId: 'JS-HOSP-SSKM-001',
      identifier: 'desk@sskm.jeevansetu.in',
      password: INITIAL_STAFF_SEED_PASSWORD,
    },
  });
  assert.equal(missingNameRes.status, 400);
});

test('Existing-hospital staff registration generates secure random JS-CITY-XXXX ID without modifying hospital', async () => {
  await resetStaffStore();
  const app = createApp();

  const regRes = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/register-existing',
    body: {
      hospitalId: 'hosp_1',
      licenceNumber: 'WB-CEA-2026-8899',
      staffName: 'Dr. Kavita Roy',
      staffEmail: 'kavita.roy@sskm.jeevansetu.in',
      password: 'StrongPassword!99',
      confirmPassword: 'StrongPassword!99',
    },
  });
  assert.equal(regRes.status, 201);
  assert.equal(regRes.json.registered, true);
  assert.match(regRes.json.staffLoginId, /^JS-[A-Z]{3}-\d{4}$/);
  assert.equal(regRes.json.hospitalId, 'hosp_1');
  assert.equal(regRes.json.staffEmail, 'kavita.roy@sskm.jeevansetu.in');
  assert.equal(regRes.json.passwordHash, undefined);

  // Duplicate email is rejected
  const dupRes = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/register-existing',
    body: {
      hospitalId: 'hosp_1',
      licenceNumber: 'WB-CEA-2026-8899',
      staffEmail: 'kavita.roy@sskm.jeevansetu.in',
      password: 'StrongPassword!99',
      confirmPassword: 'StrongPassword!99',
    },
  });
  assert.equal(dupRes.status, 409);

  // Unknown hospital is rejected
  const missingHosp = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/register-existing',
    body: {
      hospitalId: 'hosp_does_not_exist',
      licenceNumber: 'WB-CEA-2026-8899',
      staffEmail: 'new@unknown.org',
      password: 'StrongPassword!99',
      confirmPassword: 'StrongPassword!99',
    },
  });
  assert.equal(missingHosp.status, 404);

  // Can log in using the generated staffLoginId as identifier
  const loginRes = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/login',
    body: {
      hospitalName: 'SSKM Hospital (IPGMER)',
      uniqueHospitalId: 'JS-HOSP-SSKM-001',
      identifier: regRes.json.staffLoginId,
      password: 'StrongPassword!99',
    },
  });
  assert.equal(loginRes.status, 200);
  assert.equal(loginRes.json.authenticated, true);
  assert.equal(loginRes.json.staff.hospitalId, 'hosp_1');
});

test('POST /api/staff-auth/forgot-password returns generic non-enumerating confirmation', async () => {
  await resetStaffStore();
  const app = createApp();

  const known = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/forgot-password',
    body: { email: 'desk@sskm.jeevansetu.in', uniqueHospitalId: 'JS-HOSP-SSKM-001' },
  });
  const unknown = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/forgot-password',
    body: { email: 'nobody@unknown.org' },
  });

  assert.equal(known.status, 200);
  assert.equal(unknown.status, 200);
  assert.equal(known.json.message, unknown.json.message);
});
