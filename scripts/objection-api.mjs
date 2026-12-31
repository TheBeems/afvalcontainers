import { byId, term } from "../src/bezwaar/decision.js";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import { payload, readAnswer } from "../worker/generation.js";
function key() {
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY;
  try {
    return parseEnv(readFileSync(".env.local", "utf8")).OPENAI_API_KEY;
  } catch {
    return null;
  }
}
export function createHandler({
  getKey = key,
  request = fetch,
  now = Date.now,
} = {}) {
  let calls = [],
    active = false;
  return async function handle(req, res) {
    function send(code, data = {}) {
      res.writeHead(code, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(data));
    }
    const origin = "http://127.0.0.1:" + req.socket.localPort;
    if (
      req.headers.origin !== origin ||
      "http://" + req.headers.host !== origin
    )
      return send(403);
    if (
      req.method !== "POST" ||
      req.headers["content-type"] !== "application/json"
    )
      return send(400);
    if (term(new Date(now())).days < 0) return send(410);
    let body = "",
      data;
    try {
      req.setEncoding("utf8");
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 16000) return send(413);
      }
      data = JSON.parse(body);
    } catch {
      return send(400);
    }
    const { ids, story } = data ?? {};
    if (
      !Array.isArray(ids) ||
      !ids.length ||
      ids.length > 24 ||
      !ids.every((id) => byId.has(id)) ||
      typeof story !== "string" ||
      !story.trim() ||
      story.length > 6000 ||
      Object.keys(data).length !== 2
    )
      return send(400);
    const token = getKey();
    if (!token) return send(503);
    calls = calls.filter((t) => now() - t < 3600000);
    if (
      active ||
      calls.length >= 30 ||
      calls.filter((t) => now() - t < 60000).length >= 4
    )
      return send(429);
    calls.push(now());
    active = true;
    try {
      const result = await request("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(35000),
        body: JSON.stringify(payload(ids,story)),
      });
      if (!result.ok) return send(result.status === 429 ? 429 : 502);
      const answer = await result.json();
      const text = readAnswer(ids, answer);
      return text ? send(200, { text }) : send(502);
    } catch {
      return send(502);
    } finally {
      active = false;
    }
  };
}
