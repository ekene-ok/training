// Six Week Reset reminders
// At 6 pm Toronto time on each compulsory workout day, sends a push to his phone
// if that day's workout has not been marked complete in the app.

const DEFAULT_MESSAGE = "You fat bastard, move your body or you just might die";
const SEND_HOUR = 18; // 6 pm, America/Toronto
const CONTACT = "https://ekene-ok.github.io/training/";
const ORIGINS = ["https://ekene-ok.github.io", "http://localhost:8767"];

// Compulsory workouts only (bonus sessions never trigger a reminder)
const SCHEDULE = {
  "2026-12-15": { t: "Strength A", m: 35 },
  "2026-12-17": { t: "Strength B", m: 35 },
  "2026-12-19": { t: "Full body circuit", m: 30 },
  "2026-12-21": { t: "Strength A", m: 35 },
  "2026-12-23": { t: "Strength B", m: 35 },
  "2026-12-26": { t: "Full body circuit", m: 35 },
  "2026-12-28": { t: "Strength A", m: 35 },
  "2026-12-30": { t: "Strength B", m: 35 },
  "2027-01-02": { t: "Full body circuit", m: 35 },
  "2027-01-04": { t: "Strength A", m: 40 },
  "2027-01-06": { t: "Strength B", m: 40 },
  "2027-01-08": { t: "Full body circuit", m: 40 },
  "2027-01-11": { t: "Strength A", m: 40 },
  "2027-01-13": { t: "Strength B", m: 40 },
  "2027-01-15": { t: "Full body circuit", m: 45 },
  "2027-01-18": { t: "Strength A", m: 40 },
  "2027-01-20": { t: "Strength B", m: 40 },
  "2027-01-22": { t: "Full body circuit", m: 45 }
};

const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const ub64 = (s) => { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); };
const cat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out; };

export function toronto(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

// VAPID keys are made once and kept in KV, so there are no keys to copy around
export async function vapidKeys(env) {
  let v = await env.REMIND.get("vapid", "json");
  if (!v) {
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    v = { priv: await crypto.subtle.exportKey("jwk", kp.privateKey), pub: b64u(await crypto.subtle.exportKey("raw", kp.publicKey)) };
    await env.REMIND.put("vapid", JSON.stringify(v));
  }
  return v;
}

export async function vapidHeader(endpoint, v) {
  const head = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: CONTACT })));
  const key = await crypto.subtle.importKey("jwk", v.priv, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(`${head}.${body}`));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${v.pub}`;
}

// Web Push message encryption (RFC 8291, aes128gcm)
export async function encrypt(sub, text) {
  const ua = ub64(sub.keys.p256dh), auth = ub64(sub.keys.auth);
  const eph = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const as = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, eph.privateKey, 256));
  const hkdf = async (salt, ikm, info, len) => {
    const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, len * 8));
  };
  const ikm = await hkdf(auth, shared, cat(enc.encode("WebPush: info\0"), ua, as), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, cat(enc.encode(text), new Uint8Array([2]))));
  const head = new Uint8Array(21);
  head.set(salt, 0);
  new DataView(head.buffer).setUint32(16, 4096);
  head[20] = as.length;
  return cat(head, as, ct);
}

async function pushAll(env, data) {
  const v = await vapidKeys(env);
  const subs = (await env.REMIND.get("subs", "json")) || [];
  const keep = [], results = [];
  for (const s of subs) {
    const r = await fetch(s.endpoint, {
      method: "POST",
      headers: { Authorization: await vapidHeader(s.endpoint, v), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "14400", Urgency: "high" },
      body: await encrypt(s, JSON.stringify(data)),
    });
    results.push(r.status);
    if (r.status !== 404 && r.status !== 410) keep.push(s); // 404 or 410 means the phone unsubscribed
  }
  if (keep.length !== subs.length) await env.REMIND.put("subs", JSON.stringify(keep));
  return results;
}

export async function check(env, now = new Date(), force = false) {
  const { date, hour } = toronto(now);
  if (!force && hour !== SEND_HOUR) return { skipped: "not 6 pm in Toronto", date, hour };
  const s = SCHEDULE[date];
  if (!s) return { skipped: "no compulsory workout today", date };
  if (await env.REMIND.get("done:" + date)) return { skipped: "already done", date };
  const message = env.MESSAGE || DEFAULT_MESSAGE;
  return { date, sent: await pushAll(env, { title: `${s.t}, ${s.m} min`, body: message, tag: "reset-" + date }) };
}

function cors(req) {
  const o = req.headers.get("Origin");
  return { "Access-Control-Allow-Origin": ORIGINS.includes(o) ? o : ORIGINS[0], "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, X-Reset-Key", Vary: "Origin" };
}

export default {
  async fetch(req, env) {
    const h = cors(req);
    const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...h, "Content-Type": "application/json" } });
    if (req.method === "OPTIONS") return new Response(null, { headers: h });
    const path = new URL(req.url).pathname;
    if (path === "/vapid") return json({ key: (await vapidKeys(env)).pub });
    if (!env.APP_KEY || req.headers.get("X-Reset-Key") !== env.APP_KEY) return json({ error: "wrong code" }, 401);
    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};

    if (path === "/subscribe" && body.subscription?.endpoint) {
      const subs = ((await env.REMIND.get("subs", "json")) || []).filter((s) => s.endpoint !== body.subscription.endpoint);
      subs.push(body.subscription);
      await env.REMIND.put("subs", JSON.stringify(subs));
      return json({ ok: true, phones: subs.length });
    }
    if (path === "/unsubscribe" && body.endpoint) {
      const subs = ((await env.REMIND.get("subs", "json")) || []).filter((s) => s.endpoint !== body.endpoint);
      await env.REMIND.put("subs", JSON.stringify(subs));
      return json({ ok: true, phones: subs.length });
    }
    if (path === "/done" && Array.isArray(body.done)) {
      // The app sends every completed compulsory date, so this always matches the phone
      const done = new Set(body.done.filter((d) => SCHEDULE[d]));
      for (const d of Object.keys(SCHEDULE)) {
        if (done.has(d)) await env.REMIND.put("done:" + d, "1", { expirationTtl: 60 * 60 * 24 * 60 });
        else await env.REMIND.delete("done:" + d);
      }
      return json({ ok: true, done: done.size });
    }
    if (path === "/test") {
      const message = env.MESSAGE || DEFAULT_MESSAGE;
      return json({ sent: await pushAll(env, { title: "Test reminder, Six Week Reset", body: message, tag: "reset-test" }) });
    }
    if (path === "/check") {
      // Runs the real 6 pm check right now, for testing: sends only if today has a compulsory workout that is not done
      return json(await check(env, new Date(), true));
    }
    if (path === "/status") {
      const { date } = toronto();
      return json({ today: date, workout: SCHEDULE[date] || null, doneToday: !!(await env.REMIND.get("done:" + date)), phones: ((await env.REMIND.get("subs", "json")) || []).length });
    }
    return json({ error: "not found" }, 404);
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(check(env));
  },
};
