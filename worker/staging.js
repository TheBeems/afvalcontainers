import { createRemoteJWKSet, jwtVerify } from "jose";
import { handle } from "./request.js";

const issuers = new Map();
function keys(issuer) {
  if (!issuers.has(issuer)) {
    issuers.set(issuer, createRemoteJWKSet(new URL(issuer + "/cdn-cgi/access/certs")));
  }
  return issuers.get(issuer);
}

export async function staging(req, env, resolve = keys) {
  const url = new URL(req.url);
  const { ACCESS_ISSUER: issuer, ACCESS_AUD: audience } = env;
  const token = req.headers.get("Cf-Access-Jwt-Assertion");
  const deny = () => new Response(null, { status: 403, headers: {"Cache-Control":"no-store"} });
  if (env.MODE !== "staging" || !env.ASSETS || !token || !audience ||
      url.origin !== env.ORIGIN || !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer)) return deny();
  try {
    const {payload} = await jwtVerify(token, resolve(issuer), {
      issuer, audience, algorithms: ["RS256"], requiredClaims: ["exp","sub","email"],
    });
    if (!env.TEST_EMAIL || payload.email !== env.TEST_EMAIL) return deny();
  } catch {
    return deny();
  }
  if (url.pathname === "/beheer" || url.pathname.startsWith("/api/")) return handle(req,env);
  if (!["GET","HEAD"].includes(req.method)) return deny();
  const clean = new Headers(req.headers);
  for (const h of ["cookie","authorization","cf-access-jwt-assertion"]) clean.delete(h);
  const asset = await env.ASSETS.fetch(new Request(req,{headers:clean}));
  const response = new Response(asset.body,asset);
  response.headers.set("Cache-Control","private, no-store");
  response.headers.set("X-Robots-Tag","noindex, nofollow, noarchive");
  return response;
}
