const fs = require("node:fs"),
  path = require("node:path");
const exe = path.resolve(
  ".codex/runtime/node_modules/@cloudflare/workerd-windows-64/bin/workerd.exe",
);
if (process.arch === "arm64" && fs.existsSync(exe))
  process.env.WORKERD_PATH = exe;
const { Miniflare } = require("miniflare");
const script = require("esbuild").buildSync({
  entryPoints: ["worker/index.js"],
  bundle: true,
  format: "esm",
  external: ["cloudflare:workers"],
  write: false,
}).outputFiles[0].text;
const mf = new Miniflare(
  require("miniflare").convertV4MiniflareOptions({
    modules: true,
    script,
    compatibilityDate: "2026-06-01",
    durableObjects: { CAMPAIGN: { className: "Campaign", useSQLite: true } },
    defaultPersistRoot: ".codex/wh-state",
    bindings: {
      MODE: "local",
      ENABLED: "yes",
      HASH_SECRET: process.env.LOCAL_HASH || "loopback-only",
      OPENAI_API_KEY: process.env.OPENAI_API_KEY || "",
    },
  }),
);
mf.ready.then(() => console.log("Worker ready"));
module.exports = async (req, res) => {
  try {
    if (req.headers.host !== "127.0.0.1:8028") throw Error();
    const r = await mf.dispatchFetch("http://127.0.0.1:8028/api/bezwaar", {
      method: req.method,
      headers: req.headers,
      body: req.method === "POST" ? req : undefined,
      duplex: "half",
    });
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(await r.text());
  } catch {
    res.writeHead(503);
    res.end("{}");
  }
};
