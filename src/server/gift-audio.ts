import { DurableObject } from "cloudflare:workers";
import { greetingSynthesizer, type GiftEnv } from "./gift";
import { releaseGlobalVoice, reserveGlobalVoice } from "./gift-ledger";
import { SerialQueue } from "./serial-queue";

/** One private object per keyed script hash. Creation and verified links can request synthesis. */
export class GiftAudio extends DurableObject<GiftEnv> {
  private queue = new SerialQueue();

  async fetch(request: Request): Promise<Response> {
    return this.queue.run(async () => {
      const sql = this.ctx.storage.sql;
      sql.exec("CREATE TABLE IF NOT EXISTS recording (id INTEGER PRIMARY KEY, mp3 BLOB NOT NULL)");
      if (request.method === "GET") {
        const row = sql.exec<{ mp3: ArrayBuffer }>("SELECT mp3 FROM recording WHERE id=1").toArray()[0];
        return new Response(row?.mp3, { status: row ? 200 : 404 });
      }
      if (request.method !== "POST") return new Response(null, { status: 405 });
      const { language, script, expiresAt } = await request.json() as { language: string; script: string; expiresAt: number };
      // Different links can share a recording and creation requests can arrive out of order.
      const alarm = await this.ctx.storage.getAlarm();
      if (!alarm || expiresAt > alarm) await this.ctx.storage.setAlarm(expiresAt);
      if (sql.exec("SELECT id FROM recording LIMIT 1").toArray().length) return new Response(null, { status: 204 });
      if (!await reserveGlobalVoice(this.env.DB)) return new Response(null, { status: 429 });
      const audio = await greetingSynthesizer(this.env, language, script).catch(() => null);
      // A provider failure does not use up the site-wide daily allowance.
      if (!audio) { await releaseGlobalVoice(this.env.DB).catch(() => {}); return new Response(null, { status: 503 }); }
      sql.exec("INSERT INTO recording VALUES (1, ?)", audio);
      return new Response(null, { status: 201 });
    });
  }

  async alarm() {
    await this.queue.run(() => this.ctx.storage.deleteAll());
  }
}
