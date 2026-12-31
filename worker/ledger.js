const hour = 3600000,
  day = 24 * hour;
// Bedragen in microdollars, tijdelijke sleutels zijn HMAC's.
export class Ledger {
  constructor(storage, limit) {
    this.limit = limit;
    this.storage = storage;
    this.q = (sql, ...args) => storage.sql.exec(sql, ...args).toArray();
    this.q(
      "CREATE TABLE IF NOT EXISTS totals(id INTEGER PRIMARY KEY, spent INTEGER, success INTEGER, failed INTEGER, blocked INTEGER, ms INTEGER, alert INTEGER)",
    );
    this.q("INSERT OR IGNORE INTO totals VALUES(1,0,0,0,0,0,0)");
    this.q(
      "CREATE TABLE IF NOT EXISTS jobs(token TEXT PRIMARY KEY, visitor TEXT, ip TEXT, t INTEGER, held INTEGER, done INTEGER)",
    );
    this.q("CREATE INDEX IF NOT EXISTS expiry ON jobs(t)");
  }
  purge(now) {
    this.q("DELETE FROM jobs WHERE t<=?", now - day);
  }
  stats(now) {
    const [t] = this.q("SELECT * FROM totals");
    const [j] = this.q(
      "SELECT count(*) as attempts24h, count(case when done=1 then 1 end) as completed24h FROM jobs WHERE t>?",
      now - day,
    );
    return { ...t, ...j, limit: this.limit, remaining: this.limit - t.spent };
  }
  reserve({ token, visitor, ip, held }, now) {
    return this.storage.transactionSync(() => {
      this.purge(now);
      const [c] = this.q(
        "SELECT count(*) AS daily,sum(visitor=?) AS personal,sum(t>?) AS hourly,sum(visitor=? AND t>?) AS recent,sum(ip=? AND t>?) AS network,sum(done=0 AND t>?) AS active,sum(visitor=? AND done=0 AND t>?) AS busy FROM jobs",
        visitor,
        now - hour,
        visitor,
        now - hour,
        ip,
        now - hour,
        now - 60000,
        visitor,
        now - 60000,
      );
      const over = this.stats(now).remaining < held;
      if (
        over ||
        c.daily >= 500 ||
        c.personal >= 15 ||
        c.hourly >= 150 ||
        c.recent >= 5 ||
        c.network >= 30 ||
        c.active >= 5 ||
        c.busy ||
        this.q("SELECT 1 FROM jobs WHERE token=?", token).length
      ) {
        this.q("UPDATE totals SET blocked=blocked+1");
        return over ? 503 : 429;
      }
      this.q(
        "INSERT INTO jobs VALUES(?,?,?,?,?,0)",
        token,
        visitor,
        ip,
        now,
        held,
      );
      this.q("UPDATE totals SET spent=spent+?", held);
      return 200;
    });
  }
  settle(token, cost, success, now) {
    this.storage.transactionSync(() => {
      const [job] = this.q(
        "SELECT * FROM jobs WHERE token=? AND done=0",
        token,
      );
      if (!job) return;
      this.q("UPDATE jobs SET done=? WHERE token=?", success ? 1 : 2, token);
      this.q(
        "UPDATE totals SET spent=spent+?,success=success+?,failed=failed+?,ms=ms+?",
        cost === null ? 0 : cost - job.held,
        +success,
        +!success,
        now - job.t,
      );
    });
  }
}
