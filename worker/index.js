import { DurableObject } from "cloudflare:workers";
import { Ledger } from "./ledger.js";
import { handle } from "./request.js";
export class Campaign extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.db = new Ledger(
      ctx.storage,
      env.MODE === "production" ? 25000000 : 1000000,
    );
  }
  async alarm() {
    this.db.purge(Date.now());
    if (this.db.stats(Date.now()).attempts24h)
      await this.ctx.storage.setAlarm(Date.now() + 3600000);
  }
  stats() {
    return this.db.stats(Date.now());
  }
  async reserve(job) {
    if (!(await this.ctx.storage.getAlarm()))
      await this.ctx.storage.setAlarm(Date.now() + 3600000);
    const status = this.db.reserve(job, Date.now());
    if (status === 503) this.notify(true);
    return status;
  }
  settle(token, cost, ok) {
    this.db.settle(token, cost, ok, Date.now());
    this.notify(false);
  }
  notify(empty) {
    const stats = this.stats();
    const threshold = empty
      ? 25
      : [22.5, 20, 15, 10].find((x) => stats.spent >= x * 1e6);
    if (!threshold || threshold <= stats.alert || !this.env.ALERT_URL) return;
    this.db.q("UPDATE totals SET alert=?", threshold);
    this.ctx.waitUntil(
      fetch(this.env.ALERT_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ threshold, spent: stats.spent / 1e6 }),
        redirect: "manual",
        signal: AbortSignal.timeout(5000),
      })
        .then((r) => {
          if (!r.ok) throw Error();
        })
        .catch(() =>
          this.db.q(
            "UPDATE totals SET alert=? WHERE alert=?",
            stats.alert,
            threshold,
          ),
        ),
    );
  }
}
import { staging } from "./staging.js";
export default {
  fetch(req, env) {
    return env.MODE === "staging" || env.ASSETS
      ? staging(req, env)
      : handle(req, env);
  },
};

