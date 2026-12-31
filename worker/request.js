import { byId, term } from "../src/bezwaar/decision.js";
import { payload, readAnswer } from "./generation.js";
const encode = (v) => new TextEncoder().encode(v);
const localOrigin = "http://127.0.0.1:8028";
async function parse(req) {
  const reader = req.body?.getReader();
  if (!reader) return null;
  let bytes = 0;
  const chunks = [];
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > 32768) {
      await reader.cancel();
      return false;
    }
    chunks.push(value);
  }
  return JSON.parse(await new Blob(chunks).text());
}
export async function handle(req, env) {
  const url = new URL(req.url);
  const headers = { "Cache-Control": "no-store", Vary: "Origin" };
  const reply = (status, data = {}) => Response.json(data, { status, headers });
  const ledger = () => env.CAMPAIGN.getByName("wh-2026");
  try {
    if (
      url.pathname === "/beheer" &&
      req.method === "GET" &&
      env.ADMIN_TOKEN?.length >= 32 &&
      req.headers.get("authorization") === "Bearer " + env.ADMIN_TOKEN
    )
      return reply(200, await ledger().stats());
    if (url.pathname !== "/api/bezwaar" || url.search) return reply(404);
    const local = env.MODE === "local" && url.origin === localOrigin;
    const origin = local ? localOrigin : env.ORIGIN;
    if (
      !origin ||
      req.headers.get("origin") !== origin ||
      (!local && !origin.startsWith("https://"))
    )
      return reply(403);
    headers["Access-Control-Allow-Origin"] = origin;
    if (req.method === "OPTIONS")
      return new Response(null, {
        status: 204,
        headers: {
          ...headers,
          "Access-Control-Allow-Methods": "POST",
          "Access-Control-Allow-Headers": "Content-Type",
        },
      });
    if (
      req.method !== "POST" ||
      req.headers.get("content-type") !== "application/json"
    )
      return reply(400);
    if (term(new Date()).days < 0) return reply(410);
    if (
      env.ENABLED !== "yes" ||
      !env.OPENAI_API_KEY ||
      !env.HASH_SECRET ||
      (!local &&
        (!env.TURNSTILE_SECRET ||
          !["production", "staging"].includes(env.MODE)))
    )
      return reply(503);
    const body = await parse(req).catch(() => null);
    if (body === false) return reply(413);
    const { ids, story, token, visitor } = body || {};
    if (
      !Array.isArray(ids) ||
      !ids.length ||
      ids.length > 24 ||
      new Set(ids).size !== ids.length ||
      !ids.every((id) => byId.has(id)) ||
      typeof story !== "string" ||
      story.length > 6000 ||
      !story.trim() ||
      Object.keys(body).length !== 4 ||
      typeof visitor !== "string" ||
      !/^[-a-f0-9]{36}$/.test(visitor) ||
      typeof token !== "string" ||
      !token ||
      token.length > 2048
    )
      return reply(400);
    const ip = local ? "loopback" : req.headers.get("CF-Connecting-IP");
    if (!ip) return reply(403);
    if (!local) {
      const r = await fetch(
        "https://challenges.cloudflare.com/turnstile/v0/siteverify",
        {
          method: "POST",
          body: new URLSearchParams({
            secret: env.TURNSTILE_SECRET,
            response: token,
          }),
          signal: AbortSignal.timeout(7000),
        },
      );
      const check = await r.json();
      if (
        !r.ok ||
        check.success !== true ||
        check.hostname !== new URL(origin).hostname ||
        check.action !== "bezwaar"
      )
        return reply(403);
    }
    const key = await crypto.subtle.importKey(
      "raw",
      encode(env.HASH_SECRET),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const hash = async (s) =>
      btoa(
        String.fromCharCode(
          ...new Uint8Array(await crypto.subtle.sign("HMAC", key, encode(s))),
        ),
      );
    const data = payload(ids, story);
    // Bovengrens van één token per UTF-8-byte plus protocolruimte, standaardtarief.
    const held = Math.ceil(
      (encode(data.instructions + data.input).length + 1024) * 0.75 +
        data.max_output_tokens * 4.5,
    );
    const job = {
      token: await hash("t" + token),
      visitor: await hash("v" + visitor),
      ip: await hash("i" + ip),
      held,
    };
    const status = await ledger().reserve(job);
    if (status !== 200) return reply(status);
    let text,
      cost = null;
    try {
      if (term(new Date()).days < 0) return reply(410);
      const response = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        redirect: "manual",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + env.OPENAI_API_KEY,
        },
        body: JSON.stringify(data),
        signal: AbortSignal.timeout(35000),
      });
      if (!response.ok) return reply(502);
      const answer = await response.json();
      const { input_tokens: i, output_tokens: o } = answer.usage || {};
      if ([i, o].every((n) => Number.isSafeInteger(n) && n >= 0))
        cost = Math.ceil(i * 0.75 + o * 4.5);
      text = readAnswer(ids, answer);
      return text ? reply(200, { text }) : reply(502);
    } finally {
      await ledger().settle(job.token, cost, Boolean(text));
    }
  } catch {
    return reply(503);
  }
}

