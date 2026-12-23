/* mock_supabase.mjs — local stand-in for the real Supabase project so the
   Y/N app can be driven end-to-end in a browser without touching the real
   project. Modes via env:
     MOCK_RLS_INSERT=deny|allow   profiles insert blocked (user's current state) or allowed
     MOCK_WITH_FRIENDS=0|1         my_friends returns rows
   The mock mimics GoTrue auth + PostgREST endpoints just closely enough
   for supabase-js v2 (auth flows, profiles select/insert, rpcs). */

import http from 'node:http';
import crypto from 'node:crypto';

const PORT = Number(process.env.MOCK_PORT || 5174);
const RLS_INSERT = process.env.MOCK_RLS_INSERT === 'allow' ? 'allow' : 'deny';
const WITH_FRIENDS = process.env.MOCK_WITH_FRIENDS === '1';

const users = new Map(); // email -> user
const profiles = new Map(); // uuid -> profile row

const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const nowIso = () => new Date().toISOString();

function makeJwt(user) {
  const head = b64u({ alg: 'HS256', typ: 'JWT' });
  const body = b64u({
    sub: user.id,
    email: user.email,
    role: 'authenticated',
    aud: 'authenticated',
    exp: Math.floor(Date.now() / 1000) + 86400,
    iat: Math.floor(Date.now() / 1000),
  });
  return `${head}.${body}.sig`;
}
const userJson = (u) => ({
  id: u.id,
  aud: 'authenticated',
  role: 'authenticated',
  email: u.email,
  email_confirmed_at: u.created,
  confirmed_at: u.created,
  phone: '',
  user_metadata: u.metadata,
  app_metadata: { provider: 'email', providers: ['email'] },
  created_at: u.created,
  updated_at: u.created,
});
const sessionJson = (u) => ({
  access_token: makeJwt(u),
  token_type: 'bearer',
  expires_in: 86400,
  refresh_token: `rt_${u.id}`,
  user: userJson(u),
});

/* a couple of pre-seeded friends to exercise the sidebar / friends list */
const FRIENDS = [
  {
    id: crypto.randomUUID(),
    username: 'maya',
    display_name: 'Maya',
    avatar_id: 2,
    avatar_color: 3,
    last_seen_at: new Date().toISOString(),
    streak: 2,
  },
  {
    id: crypto.randomUUID(),
    username: 'kenji',
    display_name: 'Kenji',
    avatar_id: 5,
    avatar_color: 1,
    last_seen_at: new Date(Date.now() - 3600_000).toISOString(),
    streak: 0,
  },
];

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
  'Access-Control-Allow-Headers':
    'authorization, apikey, content-type, x-client-info, x-supabase-api-version, accept-profile, content-profile, prefer, range',
  'Access-Control-Expose-Headers': 'Content-Range',
};

function send(res, status, body, extra = {}) {
  const headers = { ...CORS, 'Content-Type': 'application/json', ...extra };
  res.writeHead(status, headers);
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve) => {
    let b = '';
    req.on('data', (c) => (b += c));
    req.on('end', () => {
      try {
        resolve(b ? JSON.parse(b) : {});
      } catch {
        resolve({});
      }
    });
  });
}

function bearerUser(req) {
  const h = req.headers.authorization || '';
  const tok = h.replace(/^Bearer /, '');
  if (!tok || !tok.includes('.')) return null;
  try {
    const payload = JSON.parse(Buffer.from(tok.split('.')[1], 'base64url').toString());
    for (const u of users.values()) if (u.id === payload.sub) return u;
  } catch {
    /* fallthrough */
  }
  return null;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const path = url.pathname;
  if (req.method === 'OPTIONS') return send(res, 204, '');

  /* ── auth (GoTrue) ─────────────────────────────────────────── */
  if (path === '/auth/v1/token' && req.method === 'POST') {
    const grant = url.searchParams.get('grant_type');
    const body = await readBody(req);
    if (grant === 'password') {
      const u = users.get(body.email);
      if (!u || u.password !== body.password) {
        return send(res, 400, {
          error: 'invalid_grant',
          error_description: 'Email or password is incorrect.',
          code: 400,
          msg: 'Email or password is incorrect.',
        });
      }
      return send(res, 200, sessionJson(u));
    }
    if (grant === 'refresh_token') {
      for (const u of users.values())
        if (`rt_${u.id}` === body.refresh_token) return send(res, 200, sessionJson(u));
      return send(res, 400, { error: 'invalid_grant', error_description: 'Invalid Refresh Token' });
    }
    return send(res, 400, { error: 'unsupported' });
  }

  if (path === '/auth/v1/signup' && req.method === 'POST') {
    const body = await readBody(req);
    if (users.has(body.email)) {
      return send(res, 400, {
        code: 400,
        error_code: 'user_already_exists',
        msg: 'User already registered',
        error: 'user_already_exists',
        error_description: 'User already registered',
      });
    }
    const u = {
      id: crypto.randomUUID(),
      email: body.email,
      password: body.password,
      metadata: body.data ?? {},
      created: nowIso(),
    };
    users.set(body.email, u);
    return send(res, 200, sessionJson(u));
  }

  if (path === '/auth/v1/user' && req.method === 'GET') {
    const u = bearerUser(req);
    if (!u) return send(res, 401, { code: 401, msg: 'Invalid token', error: 'Invalid token' });
    return send(res, 200, userJson(u));
  }

  if (path === '/auth/v1/logout' && req.method === 'POST') return send(res, 204, '');

  /* ── PostgREST ─────────────────────────────────────────────── */
  if (path.startsWith('/rest/v1/')) {
    const table = path.replace('/rest/v1/', '').split('?')[0];
    const accept = String(req.headers.accept || '');
    const single = accept.includes('vnd.pgrst.object');

    if (table === 'profiles' && req.method === 'GET') {
      let rows = [...profiles.values(), ...(WITH_FRIENDS ? FRIENDS : [])];
      const id = url.searchParams.get('id');
      if (id) {
        const want = id.replace(/^eq\./, '');
        rows = rows.filter((r) => r.id === want);
      }
      if (single) return send(res, 200, rows[0] ?? null);
      return send(res, 200, rows);
    }

    if (table === 'profiles' && (req.method === 'POST' || req.method === 'PATCH')) {
      if (RLS_INSERT === 'deny' && req.method === 'POST') {
        return send(res, 403, {
          code: '42501',
          details: null,
          hint: null,
          message: 'new row violates row-level security policy for table "profiles"',
          error: 'new row violates row-level security policy for table "profiles"',
        });
      }
      const body = await readBody(req);
      const row = Array.isArray(body) ? body[0] : body;
      profiles.set(row.id, {
        settings: { sound: false, haptics: true, motion: 'auto', theme: 'dark' },
        created_at: nowIso(),
        last_seen_at: nowIso(),
        timezone: 'UTC',
        ...row,
      });
      return send(res, 201, '[]');
    }

    if (table.startsWith('rpc/')) {
      const fn = table.slice(4);
      const body = await readBody(req);
      if (fn === 'heartbeat') return send(res, 200, 'null');
      if (fn === 'search_players') {
        const q = String(body.query ?? '').toLowerCase();
        const rows = [...profiles.values()]
          .filter((r) => String(r.username).startsWith(q))
          .concat(
            WITH_FRIENDS
              ? FRIENDS.filter((f) => f.username.startsWith(q)).map((f) => ({
                  username: f.username,
                  display_name: f.display_name,
                  avatar_id: f.avatar_id,
                  avatar_color: f.avatar_color,
                }))
              : []
          )
          .map((r) => ({
            username: r.username,
            display_name: r.display_name,
            avatar_id: r.avatar_id,
            avatar_color: r.avatar_color,
          }));
        return send(res, 200, rows.slice(0, 5));
      }
      if (fn === 'my_friends') {
        if (WITH_FRIENDS) return send(res, 200, FRIENDS);
        return send(res, 200, []);
      }
      if (fn === 'my_requests') return send(res, 200, []);
      if (fn === 'create_match') return send(res, 200, `"${crypto.randomUUID()}"`);
      return send(res, 200, 'null');
    }

    /* matches, messages, threads, daily_activity, queue … */
    if (single) return send(res, 200, null);
    return send(res, 200, []);
  }

  /* realtime websocket upgrade and anything else: empty ok */
  return send(res, 200, '[]');
});

server.listen(PORT, '127.0.0.1', () =>
  console.log(`mock supabase on :${PORT}  rls_insert=${RLS_INSERT} friends=${WITH_FRIENDS}`)
);
