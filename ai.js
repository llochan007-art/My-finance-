const PROJECT_ID = 'my-finance-a73ea';
const ALLOWED_ORIGIN = 'https://llochan007-art.github.io';
const MODELS = ['gemini-3.8-flash', 'gemini-3.5-flash-lite'];
const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

let keyCache = { keys: null, at: 0 };
const hits = new Map();

const cors = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Vary': 'Origin'
};
const reply = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status,
  headers: Object.assign({ 'Content-Type': 'application/json' }, cors)
});
const b64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

// Checks that the token was really issued by Firebase for your project
async function verify(token) {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('bad token');
  const header = JSON.parse(new TextDecoder().decode(b64(parts[0])));
  const payload = JSON.parse(new TextDecoder().decode(b64(parts[1])));
  const now = Math.floor(Date.now() / 1000);
  if (header.alg !== 'RS256') throw new Error('bad algorithm');
  if (payload.aud !== PROJECT_ID || payload.iss !== 'https://securetoken.google.com/' + PROJECT_ID) throw new Error('wrong project');
  if (!payload.sub || payload.exp < now || payload.iat > now + 60) throw new Error('expired');
  if (!keyCache.keys || now - keyCache.at > 3600) {
    const res = await fetch(JWKS_URL);
    keyCache = { keys: (await res.json()).keys, at: now };
  }
  const jwk = keyCache.keys.find(k => k.kid === header.kid);
  if (!jwk) throw new Error('unknown key');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
  if (!ok) throw new Error('bad signature');
  return payload;
}

// At most 10 questions a minute for each person
function tooFast(uid) {
  const now = Date.now();
  const list = (hits.get(uid) || []).filter(t => now - t < 60000);
  list.push(now);
  hits.set(uid, list);
  return list.length > 10;
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'POST') return reply({ error: 'Use POST.' }, 405);
    if (request.headers.get('Origin') !== ALLOWED_ORIGIN) return reply({ error: 'Not allowed.' }, 403);

    let user;
    try {
      user = await verify((request.headers.get('Authorization') || '').replace(/^Bearer /, ''));
    } catch (e) {
      return reply({ error: 'Please log in again.' }, 401);
    }
    if (tooFast(user.sub)) return reply({ error: 'Too many questions. Wait a minute and try again.' }, 429);

    let body;
    try { body = await request.json(); } catch (e) { return reply({ error: 'Bad request.' }, 400); }
    if (JSON.stringify(body).length > 40000 || !Array.isArray(body.contents)) return reply({ error: 'That question is too long.' }, 413);
    const payload = { systemInstruction: body.systemInstruction, contents: body.contents };

    for (const model of MODELS) {
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const parts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
        return reply({ answer: parts.map(p => p.text || '').join('') });
      }
      console.log(model, res.status, JSON.stringify(data.error || {}));
      if (res.status === 429) return reply({ error: 'The free AI limit is used up for now. Try again later.' }, 429);
    }
    return reply({ error: 'The assistant is not available right now.' }, 502);
  }
};
