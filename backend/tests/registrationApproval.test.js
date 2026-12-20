const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough, Readable } = require('node:stream');
const config = require('../src/config');
const { createApp } = require('../src/server');
const { resetInMemoryStore } = require('../src/services/hospitalStore');
const { resetStaffStore } = require('../src/services/hospitalStaffService');
const { resetRegistrationStore } = require('../src/services/hospitalRegistrationService');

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
    ...overrides,
  };
}

test('Direct hospital registration generates unique ID, activates hospital & staff immediately, and allows login', async () => {
  await resetStaffStore();
  resetInMemoryStore();
  resetRegistrationStore();
  const app = createApp();

  // 1. Register two Bihar hospitals concurrently -> unique sequential IDs
  const [regRes1, regRes2] = await Promise.all([
    invokeApp(app, {
      method: 'POST',
      url: '/api/staff-auth/register',
      body: buildRegistrationPayload(),
    }),
    invokeApp(app, {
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
    }),
  ]);

  assert.equal(regRes1.status, 201);
  assert.equal(regRes2.status, 201);
  assert.equal(regRes1.json.registered, true);
  assert.equal(regRes1.json.status, 'ACTIVE');
  assert.equal(regRes1.json.hospitalName, 'Patna Emergency & Trauma Centre');
  assert.equal(regRes1.json.staffEmail, 'admin@patnaemergency.org');

  const issuedIds = [regRes1.json.uniqueHospitalId, regRes2.json.uniqueHospitalId].sort();
  assert.deepEqual(issuedIds, ['JS-HOSP-BIH-0001', 'JS-HOSP-BIH-0002']);

  const patnaId = regRes1.json.uniqueHospitalId;
  const gayaId = regRes2.json.uniqueHospitalId;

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
      registrationNumber: 'CEA-BIH-2026-3003',
    }),
  });
  assert.equal(dupStaff.status, 409);

  // 3. Login immediately without admin approval using all 4 credentials
  const staffLogin = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/login',
    body: {
      hospitalName: 'Patna Emergency & Trauma Centre',
      uniqueHospitalId: patnaId,
      identifier: 'admin@patnaemergency.org',
      password: 'SecurePassword!2026',
    },
  });
  assert.equal(staffLogin.status, 200);
  assert.equal(staffLogin.json.authenticated, true);
  const staffCookie = extractCookie(staffLogin, config.staffSessionCookieName);
  assert.ok(staffCookie);

  // 4. Invalid hospital name / password rejected
  const badName = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/login',
    body: {
      hospitalName: 'Wrong Hospital Name',
      uniqueHospitalId: patnaId,
      identifier: 'admin@patnaemergency.org',
      password: 'SecurePassword!2026',
    },
  });
  assert.equal(badName.status, 401);

  const badPass = await invokeApp(app, {
    method: 'POST',
    url: '/api/staff-auth/login',
    body: {
      hospitalName: 'Patna Emergency & Trauma Centre',
      uniqueHospitalId: patnaId,
      identifier: 'admin@patnaemergency.org',
      password: 'WrongPassword!',
    },
  });
  assert.equal(badPass.status, 401);

  // 5. Loads assigned hospital desk data & updates metrics + manages bed hold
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

  // 6. Common user books a bed; staff desk sees it, rejects one, and confirms another
  const beforeBookBeds = updateRes.json.hospital.availableBeds;
  const bookToReject = await invokeApp(app, {
    method: 'POST',
    url: `/api/hospitals/${encodeURIComponent(patnaId)}/book-bed`,
    body: { bedType: 'icu' },
  });
  assert.equal(bookToReject.status, 201);
  assert.equal(bookToReject.json.hospital.availableBeds, beforeBookBeds - 1);

  const staffDeskWithHold = await invokeApp(app, {
    url: '/api/staff-auth/hospital',
    headers: { cookie: staffCookie },
  });
  assert.equal(staffDeskWithHold.status, 200);
  assert.equal(staffDeskWithHold.json.hospital.lockedBeds.length, 1);
  assert.equal(staffDeskWithHold.json.hospital.lockedBeds[0].bedId, bookToReject.json.bedId);

  // Rejecting releases the bed and restores availability
  const rejectRes = await invokeApp(app, {
    method: 'POST',
    url: `/api/hospitals/${encodeURIComponent(patnaId)}/reject-bed`,
    headers: { cookie: staffCookie },
    body: { bedId: bookToReject.json.bedId, reason: 'ICU temporarily full' },
  });
  assert.equal(rejectRes.status, 200);
  assert.equal(rejectRes.json.rejected, true);
  assert.equal(rejectRes.json.hospital.availableBeds, beforeBookBeds);
  assert.equal(rejectRes.json.hospital.lockedBeds.length, 0);

  // Booking again and confirming moves to ALLOCATED and blocks double confirmation
  const bookToConfirm = await invokeApp(app, {
    method: 'POST',
    url: `/api/hospitals/${encodeURIComponent(patnaId)}/book-bed`,
    body: { bedType: 'icu' },
  });
  assert.equal(bookToConfirm.status, 201);
  const confirmRes = await invokeApp(app, {
    method: 'POST',
    url: `/api/hospitals/${encodeURIComponent(patnaId)}/allocate-bed`,
    headers: { cookie: staffCookie },
    body: { bedId: bookToConfirm.json.bedId },
  });
  assert.equal(confirmRes.status, 200);
  assert.equal(confirmRes.json.allocated, true);
  assert.equal(confirmRes.json.hospital.availableBeds, beforeBookBeds - 1);
  assert.ok(
    confirmRes.json.hospital.allocatedBeds.some(
      (b) => b.bedId === bookToConfirm.json.bedId && b.status === 'ALLOCATED'
    )
  );

  const doubleConfirm = await invokeApp(app, {
    method: 'POST',
    url: `/api/hospitals/${encodeURIComponent(patnaId)}/allocate-bed`,
    headers: { cookie: staffCookie },
    body: { bedId: bookToConfirm.json.bedId },
  });
  assert.equal(doubleConfirm.status, 404);

  // 7. Cross-hospital isolation: Patna staff CANNOT access Gaya updates or reject-bed
  const crossGaya = await invokeApp(app, {
    method: 'PATCH',
    url: `/api/hospitals/${encodeURIComponent(gayaId)}/staff-status`,
    headers: { cookie: staffCookie },
    body: { availableBeds: 0 },
  });
  assert.equal(crossGaya.status, 403);

  const crossReject = await invokeApp(app, {
    method: 'POST',
    url: `/api/hospitals/${encodeURIComponent(gayaId)}/reject-bed`,
    headers: { cookie: staffCookie },
    body: { bedId: 'JS-FAKE' },
  });
  assert.equal(crossReject.status, 403);

  // 8. Admin Portal routes are no longer mounted
  const adminRemoved = await invokeApp(app, { url: '/api/admin/applications' });
  assert.equal(adminRemoved.status, 404);
});
