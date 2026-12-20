const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough, Readable } = require('node:stream');
const { createApp } = require('../src/server');
const { resetInMemoryStore } = require('../src/services/hospitalStore');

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

test('GET /api/hospitals/:id returns full hospital detail and nearby shelters', async () => {
  resetInMemoryStore();
  const app = createApp();
  const res = await invokeApp(app, { url: '/api/hospitals/hosp_1?lat=22.54&lng=88.35' });
  assert.equal(res.status, 200);
  assert.equal(res.json.hospital.hospitalId, 'hosp_1');
  assert.equal(typeof res.json.hospital.availableBeds, 'number');
  assert.equal(typeof res.json.hospital.waitingBeds, 'number');
  assert.equal(typeof res.json.hospital.nextDischargeMins, 'number');
  assert.equal(typeof res.json.hospital.receptionPhone, 'string');
  assert.ok(Array.isArray(res.json.hospital.lockedBeds));
  assert.ok(Array.isArray(res.json.hospital.allocatedBeds));
  assert.ok(Array.isArray(res.json.lodges));
  assert.ok(res.json.lodges.length > 0);
});

test('POST /api/hospitals/:id/book-bed locks a bed and release-bed restores availability', async () => {
  resetInMemoryStore();
  const app = createApp();

  const before = await invokeApp(app, { url: '/api/hospitals/hosp_1' });
  const initialAvailable = before.json.hospital.availableBeds;
  const initialCardiac = before.json.hospital.specialties.cardiac.bedsAvailable;

  const booked = await invokeApp(app, {
    method: 'POST',
    url: '/api/hospitals/hosp_1/book-bed',
    body: { specialty: 'cardiac' },
  });
  assert.equal(booked.status, 201);
  assert.match(booked.json.bedId, /^JS-[A-Z0-9]{4}$/);
  assert.ok(Date.parse(booked.json.expiresAt) > Date.now());
  assert.equal(booked.json.hospital.availableBeds, initialAvailable - 1);
  assert.equal(booked.json.hospital.specialties.cardiac.bedsAvailable, initialCardiac - 1);
  assert.equal(booked.json.hospital.lockedBeds.length, 1);
  assert.equal(booked.json.hospital.lockedBeds[0].status, 'LOCKED');

  const released = await invokeApp(app, {
    method: 'POST',
    url: '/api/hospitals/hosp_1/release-bed',
    body: { bedId: booked.json.bedId },
  });
  assert.equal(released.status, 200);
  assert.equal(released.json.released, true);
  assert.equal(released.json.hospital.availableBeds, initialAvailable);
  assert.equal(released.json.hospital.specialties.cardiac.bedsAvailable, initialCardiac);
  assert.equal(released.json.hospital.lockedBeds.length, 0);
});

test('GET /api/hospitals/:id automatically releases expired locks', async () => {
  resetInMemoryStore();
  const app = createApp();

  const booked = await invokeApp(app, {
    method: 'POST',
    url: '/api/hospitals/hosp_2/book-bed',
    body: { specialty: 'neuro' },
  });
  const afterBookAvailable = booked.json.hospital.availableBeds;

  const detailRes = await invokeApp(app, { url: '/api/hospitals/hosp_2' });
  assert.equal(detailRes.json.hospital.lockedBeds.length, 1);

  const realNow = Date.now;
  Date.now = () => realNow() + 21 * 60 * 1000;
  try {
    const expiredCheck = await invokeApp(app, { url: '/api/hospitals/hosp_2' });
    assert.equal(expiredCheck.status, 200);
    assert.equal(expiredCheck.json.hospital.lockedBeds.length, 0);
    assert.equal(expiredCheck.json.hospital.availableBeds, afterBookAvailable + 1);
  } finally {
    Date.now = realNow;
  }
});

test('GET /api/hospitals supports all 14 curated cities within 20km and bed booking works via :ninId/book', async () => {
  resetInMemoryStore();
  const app = createApp();

  // Patna coordinates from 14-city govt dataset
  const res = await invokeApp(app, {
    url: '/api/hospitals?lat=25.5941&lng=85.1376&city=Patna',
  });
  assert.equal(res.status, 200);
  assert.ok(res.json.hospitals.length >= 4 && res.json.hospitals.length <= 15);
  assert.ok(res.json.hospitals.every((h) => h.city === 'patna'));
  assert.ok(res.json.hospitals.every((h) => typeof h.distanceKm === 'number' && h.distanceKm <= 20));
  assert.ok(res.json.hospitals[0].distanceKm <= res.json.hospitals[1].distanceKm);

  const chosenNin = res.json.hospitals[0].NINId;
  const booked = await invokeApp(app, {
    method: 'POST',
    url: `/api/hospitals/${encodeURIComponent(chosenNin)}/book`,
    body: { specialty: 'trauma' },
  });
  assert.equal(booked.status, 201);
  assert.match(booked.json.bedId, /^JS-[A-Z0-9]{4}$/);

  const detail = await invokeApp(app, { url: `/api/hospitals/${encodeURIComponent(chosenNin)}` });
  assert.equal(detail.status, 200);
  assert.equal(detail.json.hospital.lockedBeds.length, 1);
});

test('GET /api/hospitals returns Dhanbad hospitals with valid bedTypes and waitlist invariants', async () => {
  resetInMemoryStore();
  const app = createApp();

  const res = await invokeApp(app, {
    url: '/api/hospitals?lat=23.7957&lng=86.4304&city=Dhanbad',
  });
  assert.equal(res.status, 200);
  assert.ok(res.json.hospitals.length >= 4);

  for (const hospital of res.json.hospitals) {
    assert.ok(hospital.bedTypes);
    for (const key of ['emergency', 'icu', 'normal']) {
      const bt = hospital.bedTypes[key];
      assert.ok(bt);
      if (bt.available > 0) {
        assert.equal(bt.waiting, 0);
      } else {
        assert.ok(bt.waiting >= 1);
      }
    }
  }
});

test('POST /api/hospitals/:id/waitlist enforces available === 0 and issues queue token', async () => {
  resetInMemoryStore();
  const app = createApp();

  // hosp_5 has cardiac bedsAvailable === 0
  const before = await invokeApp(app, { url: '/api/hospitals/hosp_5' });
  const initialWaiting = before.json.hospital.specialties.cardiac.waiting;
  assert.equal(before.json.hospital.specialties.cardiac.bedsAvailable, 0);
  assert.ok(initialWaiting >= 1);

  const waitRes = await invokeApp(app, {
    method: 'POST',
    url: '/api/hospitals/hosp_5/waitlist',
    body: { specialty: 'cardiac' },
  });
  assert.equal(waitRes.status, 201);
  assert.match(waitRes.json.token, /^WL-\d{3}$/);
  assert.equal(waitRes.json.position, initialWaiting + 1);
  assert.equal(waitRes.json.hospital.specialties.cardiac.waiting, initialWaiting + 1);

  // Reject waitlist when beds are available (hosp_5 trauma has bedsAvailable > 0)
  const rejectRes = await invokeApp(app, {
    method: 'POST',
    url: '/api/hospitals/hosp_5/waitlist',
    body: { specialty: 'trauma' },
  });
  assert.equal(rejectRes.status, 409);
});

test('GET /api/hospitals returns 10 to 15 hospitals for Kolkata (merged seeded + discovery) without duplicates', async () => {
  resetInMemoryStore();
  const app = createApp();

  const res = await invokeApp(app, {
    url: '/api/hospitals?lat=22.54&lng=88.35&city=Kolkata',
  });
  assert.equal(res.status, 200);
  assert.ok(res.json.hospitals.length >= 10 && res.json.hospitals.length <= 15);
  assert.ok(res.json.hospitals.some((h) => h.hospitalId.startsWith('hosp_') && h.verified === true));

  const names = res.json.hospitals.map((h) => h.name.toLowerCase());
  assert.equal(new Set(names).size, names.length);

  for (let i = 1; i < res.json.hospitals.length; i += 1) {
    assert.ok(res.json.hospitals[i - 1].distanceKm <= res.json.hospitals[i].distanceKm);
  }
});

test('GET /api/hospitals serves all 14 curated cities within 20km with valid counts and doctors', async () => {
  resetInMemoryStore();
  const { CITY_CENTER_COORDS, SUPPORTED_CITIES } = require('../src/data/govtHospitalsSeed');
  const app = createApp();

  for (const city of SUPPORTED_CITIES) {
    const coords = CITY_CENTER_COORDS[city];
    const res = await invokeApp(app, {
      url: `/api/hospitals?lat=${coords.lat}&lng=${coords.lng}&city=${encodeURIComponent(city)}`,
    });
    assert.equal(res.status, 200);
    assert.ok(
      res.json.hospitals.length >= 4 && res.json.hospitals.length <= 15,
      `${city} returned ${res.json.hospitals.length} hospitals`
    );
    for (const h of res.json.hospitals) {
      assert.match(h.NINId, /^\d{10}$/);
      assert.ok(h.totalDoctors >= 10 && h.totalDoctors <= 12);
      assert.ok([10, 15, 20].includes(h.totalBeds));
      assert.equal(h.available + h.allocated + h.locked, h.totalBeds);
      assert.ok(h.distanceKm <= 20);
    }
  }
});

test('Staff portal allocate-bed and staff-status endpoints require auth and update locked/allocated beds and metrics', async () => {
  resetInMemoryStore();
  const { INITIAL_STAFF_SEED_PASSWORD } = require('../src/services/hospitalStaffService');
  const app = createApp();

  const beforeDetail = await invokeApp(app, { url: '/api/hospitals/hosp_1' });
  const initialAllocatedCount = beforeDetail.json.hospital.allocated;

  const booked = await invokeApp(app, {
    method: 'POST',
    url: '/api/hospitals/hosp_1/book-bed',
    body: { specialty: 'cardiac' },
  });
  assert.equal(booked.status, 201);
  const bedId = booked.json.bedId;

  // Unauthenticated attempts must be rejected
  const unauthAlloc = await invokeApp(app, {
    method: 'POST',
    url: '/api/hospitals/hosp_1/allocate-bed',
    body: { bedId },
  });
  assert.equal(unauthAlloc.status, 401);

  const unauthUpdate = await invokeApp(app, {
    method: 'PATCH',
    url: '/api/hospitals/hosp_1/staff-status',
    body: { availableBeds: 12, waitingBeds: 0, nextDischargeMins: 10 },
  });
  assert.equal(unauthUpdate.status, 401);

  // Login as authorized SSKM (hosp_1) staff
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
  const setCookie = loginRes.headers['set-cookie'];
  const cookieHeader = Array.isArray(setCookie)
    ? setCookie[0].split(';')[0]
    : String(setCookie || '').split(';')[0];
  assert.ok(cookieHeader.startsWith('jeevansetu_staff_session='));

  const alloc = await invokeApp(app, {
    method: 'POST',
    url: '/api/hospitals/hosp_1/allocate-bed',
    headers: { cookie: cookieHeader },
    body: { bedId },
  });
  assert.equal(alloc.status, 200);
  assert.equal(alloc.json.allocated, true);
  assert.equal(alloc.json.hospital.lockedBeds.length, 0);
  assert.equal(alloc.json.hospital.allocated, initialAllocatedCount + 1);
  assert.ok(
    alloc.json.hospital.allocatedBeds.some((b) => b.bedId === bedId && b.status === 'ALLOCATED')
  );

  const staffUpdate = await invokeApp(app, {
    method: 'PATCH',
    url: '/api/hospitals/hosp_1/staff-status',
    headers: { cookie: cookieHeader },
    body: { availableBeds: 12, waitingBeds: 0, nextDischargeMins: 10 },
  });
  assert.equal(staffUpdate.status, 200);
  assert.equal(staffUpdate.json.hospital.availableBeds, 12);
  assert.equal(staffUpdate.json.hospital.waitingBeds, 0);
  assert.equal(staffUpdate.json.hospital.nextDischargeMins, 10);
});

test('1:1:3 bed ratio, deterministic NINId, and strict userId -> patientId lifecycle on book/release/logout', async () => {
  const jwt = require('jsonwebtoken');
  const config = require('../src/config');
  const {
    buildInitialBedsForHospital,
    generateNinId,
  } = require('../src/services/hospitalStore');
  const {
    getUserById,
    resetMemoryUsers,
    upsertUserOnLogin,
  } = require('../src/services/userService');

  resetInMemoryStore();
  resetMemoryUsers();

  const ninA = generateNinId('kolkata', 'SSKM Hospital (IPGMER)');
  const ninB = generateNinId('Kolkata', 'SSKM Hospital (IPGMER)');
  assert.match(ninA, /^\d{10}$/);
  assert.equal(ninA, ninB);

  for (const size of [10, 15, 20]) {
    const beds = buildInitialBedsForHospital({
      NINId: ninA,
      city: 'kolkata',
      totalBedsOverride: size,
    });
    assert.equal(beds.length, size);
    assert.equal(beds.filter((b) => b.bedType === 'emergency').length, Math.floor(size / 5));
    assert.equal(beds.filter((b) => b.bedType === 'icu').length, Math.floor(size / 5));
    assert.equal(beds.filter((b) => b.bedType === 'normal').length, size - 2 * Math.floor(size / 5));
    for (const bed of beds) {
      const trueStates = [bed.available, bed.locked, bed.allocated].filter(Boolean).length;
      assert.equal(trueStates, 1);
      if (bed.allocated) {
        assert.ok(bed.dischargeTimeMins >= 10 && bed.dischargeTimeMins <= 60);
      } else {
        assert.equal(bed.dischargeTimeMins, null);
      }
    }
  }

  // Sign-in keeps patientId, linkedNINId, and activeBooking omitted
  const user = await upsertUserOnLogin({
    userId: 'google-user-99',
    email: 'shreya@example.com',
    name: 'Shreya',
  });
  assert.equal(user.patientId, undefined);
  assert.equal(user.linkedNINId, undefined);
  assert.equal(user.activeBooking, undefined);

  const sessionToken = jwt.sign(
    { sub: 'google-user-99', email: 'shreya@example.com', name: 'Shreya', givenName: 'Shreya' },
    config.sessionSecret,
    { expiresIn: '1h' }
  );
  const cookieHeader = `${config.sessionCookieName}=${sessionToken}`;
  const app = createApp();

  const beforeBook = await invokeApp(app, { url: '/api/hospitals/hosp_1' });
  const initialAvail = beforeBook.json.hospital.availableBeds;

  // Book bed sets patientId, linkedNINId, activeBooking
  const booked = await invokeApp(app, {
    method: 'POST',
    url: '/api/hospitals/hosp_1/book-bed',
    headers: { cookie: cookieHeader },
    body: { specialty: 'cardiac' },
  });
  assert.equal(booked.status, 201);
  assert.match(booked.json.patientId, /^C\d{4}$/);
  assert.equal(getUserById('google-user-99').patientId, booked.json.patientId);
  assert.equal(getUserById('google-user-99').linkedNINId, beforeBook.json.hospital.NINId);
  assert.equal(getUserById('google-user-99').activeBooking.bed_id, booked.json.bed_id);

  // Release bed clears patientId, linkedNINId, and activeBooking from user
  const released = await invokeApp(app, {
    method: 'POST',
    url: '/api/hospitals/hosp_1/release-bed',
    headers: { cookie: cookieHeader },
    body: { bedId: booked.json.bedId },
  });
  assert.equal(released.status, 200);
  assert.equal(released.json.released, true);
  assert.equal(getUserById('google-user-99').patientId, undefined);
  assert.equal(getUserById('google-user-99').linkedNINId, undefined);
  assert.equal(getUserById('google-user-99').activeBooking, undefined);

  // Book again (General -> E0001) and verify sign-out releases lock & deletes user
  const bookedGeneral = await invokeApp(app, {
    method: 'POST',
    url: `/api/hospitals/${encodeURIComponent(beforeBook.json.hospital.NINId)}/book`,
    headers: { cookie: cookieHeader },
    body: { bedType: 'emergency' },
  });
  assert.equal(bookedGeneral.status, 201);
  assert.match(bookedGeneral.json.patientId, /^E\d{4}$/);

  const logoutRes = await invokeApp(app, {
    method: 'POST',
    url: '/api/auth/logout',
    headers: { cookie: cookieHeader },
    body: { hospitalId: 'hosp_1', bedId: bookedGeneral.json.bedId },
  });
  assert.equal(logoutRes.status, 200);
  assert.equal(logoutRes.json.ok, true);
  assert.equal(logoutRes.json.deleted, false);

  const preservedUser = getUserById('google-user-99');
  assert.ok(preservedUser);
  assert.equal(preservedUser.name, 'Shreya');
  assert.equal(preservedUser.email, 'shreya@example.com');
  assert.equal(preservedUser.authProvider, 'google');
  assert.ok(preservedUser.lastLoginAt);
  assert.ok(preservedUser.updatedAt);

  const ALLOWED_USER_COLS = new Set([
    'userId',
    'activeBooking',
    'authProvider',
    'createdAt',
    'email',
    'familyName',
    'givenName',
    'id',
    'lastLoginAt',
    'linkedNINId',
    'name',
    'patientId',
    'phone',
    'picture',
    'updatedAt',
  ]);
  for (const key of Object.keys(preservedUser)) {
    assert.ok(ALLOWED_USER_COLS.has(key), `Unexpected JeevanSetu_Users attribute: ${key}`);
  }

  const afterLogout = await invokeApp(app, { url: '/api/hospitals/hosp_1' });
  assert.equal(afterLogout.json.hospital.availableBeds, initialAvail);
  assert.equal(afterLogout.json.hospital.lockedBeds.length, 0);
});

test('GET /api/hospitals/cities returns deduplicated, alphabetically sorted DB cities', async () => {
  const app = createApp();
  const res = await invokeApp(app, { url: '/api/hospitals/cities' });
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.json.cities));
  assert.ok(res.json.cities.length > 0);

  const labels = res.json.cities.map((c) => c.label);
  const sortedLabels = [...labels].sort((a, b) => a.localeCompare(b));
  assert.deepEqual(labels, sortedLabels);

  const kolkata = res.json.cities.find((c) => c.value === 'kolkata');
  assert.deepEqual(kolkata, { value: 'kolkata', label: 'Kolkata' });
});
