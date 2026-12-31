const local = location.hostname === "127.0.0.1";
const config = document.querySelector("meta[name=bezwaar-api]")?.dataset;
export const available = local || Boolean(config?.origin && config?.sitekey);
let loading,
  visitor = crypto.randomUUID();
function challenge() {
  const host = document.getElementById("verification");
  host.hidden = false;
  const slot = document.createElement("div");
  host.prepend(slot);
  return new Promise((resolve, reject) => {
    let widget,
      finished = false;
    const finish = (token) => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      if (widget !== undefined) window.turnstile.remove(widget);
      slot.remove();
      host.hidden = true;
      token ? resolve(token) : reject(Error("403"));
    };
    const timeout = setTimeout(() => finish(), 90000);
    host.querySelector("button").onclick = () => finish();
    loading ??= new Promise((ok, fail) => {
      const script = document.createElement("script");
      script.src =
        "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.onload = ok;
      script.onerror = () => {
        loading = null;
        fail();
      };
      document.head.append(script);
    });
    loading
      .then(() => {
        if (!finished)
          widget = window.turnstile.render(slot, {
            sitekey: config.sitekey,
            action: "bezwaar",
            language: "nl",
            size: "flexible",
            callback: finish,
            "error-callback": () => finish(),
            "expired-callback": () => finish(),
          });
      })
      .catch(() => finish());
  });
}
export async function generate(ids, story) {
  if (!available) throw Error("503");
  const body = { ids, story };
  if (!local || location.port === "8028") {
    try {
      visitor = localStorage.getItem("wh-ai") || visitor;
      localStorage.setItem("wh-ai", visitor);
    } catch {}
    body.visitor = visitor;
    body.token = local ? crypto.randomUUID() : await challenge();
  }
  return fetch((local ? "" : config.origin) + "/api/bezwaar", {
    method: "POST",
    credentials: "same-origin",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(47000),
  });
}
