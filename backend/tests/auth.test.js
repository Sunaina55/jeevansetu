const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough, Readable } = require('node:stream');
const config = require('../src/config');
const { createApp } = require('../src/server');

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

test('GET /api/health returns ok', async () => {
  const app = createApp();
  const res = await invokeApp(app, { url: '/api/health' });
  assert.equal(res.status, 200);
  assert.equal(res.json.status, 'ok');
});

test('GET /api/auth/me returns 401 when unauthenticated', async () => {
  const app = createApp();
  const res = await invokeApp(app, { url: '/api/auth/me' });
  assert.equal(res.status, 401);
  assert.equal(res.json.authenticated, false);
});

test('GET /api/auth/config never exposes secret and reports status', async () => {
  const app = createApp();
  const res = await invokeApp(app, { url: '/api/auth/config' });
  assert.equal(res.status, 200);
  assert.equal(typeof res.json.googleConfigured, 'boolean');
  assert.equal(res.json.googleClientSecret, undefined);
});

test('GET /api/auth/google enforces prompt=select_account and CSRF state when configured', async () => {
  const prevId = config.googleClientId;
  const prevSecret = config.googleClientSecret;
  config.googleClientId = 'test-client-id.apps.googleusercontent.com';
  config.googleClientSecret = 'test-client-secret';

  try {
    const app = createApp();
    const res = await invokeApp(app, { url: '/api/auth/google?format=json' });
    assert.equal(res.status, 200);
    const authUrl = new URL(res.json.url);
    assert.equal(authUrl.origin, 'https://accounts.google.com');
    assert.equal(authUrl.searchParams.get('prompt'), 'select_account');
    assert.ok(authUrl.searchParams.get('state'));
  } finally {
    config.googleClientId = prevId;
    config.googleClientSecret = prevSecret;
  }
});

test('GET /api/auth/google/callback handles user cancellation cleanly', async () => {
  const app = createApp();
  const res = await invokeApp(app, { url: '/api/auth/google/callback?error=access_denied' });
  assert.equal(res.status, 302);
  assert.ok(String(res.headers.location).includes('auth_error=cancelled'));
});

test('GET /api/auth/google/callback rejects mismatched CSRF state', async () => {
  const app = createApp();
  const res = await invokeApp(app, {
    url: '/api/auth/google/callback?code=fake&state=wrong',
    headers: { cookie: 'jeevansetu_oauth_state=expected' },
  });
  assert.equal(res.status, 302);
  assert.ok(String(res.headers.location).includes('auth_error=invalid_state'));
});

test('GET /api/auth/me automatically backfills missing profile fields using only 15 allowed columns', async () => {
  const jwt = require('jsonwebtoken');
  const { getUserById, resetMemoryUsers } = require('../src/services/userService');

  resetMemoryUsers();
  const token = jwt.sign(
    {
      sub: 'google-backfill-1',
      email: 'backfill@example.com',
      name: 'Aarav Sen',
      givenName: 'Aarav',
      familyName: 'Sen',
      picture: 'https://example.com/avatar.png',
    },
    config.sessionSecret,
    { expiresIn: '1h' }
  );

  const app = createApp();
  const res = await invokeApp(app, {
    url: '/api/auth/me',
    headers: { cookie: `${config.sessionCookieName}=${token}` },
  });
  assert.equal(res.status, 200);
  assert.equal(res.json.authenticated, true);
  assert.equal(res.json.user.name, 'Aarav Sen');
  assert.equal(res.json.user.email, 'backfill@example.com');

  const stored = getUserById('google-backfill-1');
  assert.ok(stored);
  assert.equal(stored.name, 'Aarav Sen');
  assert.equal(stored.email, 'backfill@example.com');
  assert.equal(stored.givenName, 'Aarav');
  assert.equal(stored.familyName, 'Sen');
  assert.equal(stored.authProvider, 'google');
  assert.equal(stored.id, 'google-backfill-1');
});
