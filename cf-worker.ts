// The entry point on Cloudflare. The whole Next.js server runs inside one Durable Object, next to its SQLite storage,
// because the data layer is synchronous and that storage is the only synchronous database there. See DEPLOY.md.
// Not type-checked (tsconfig.json leaves it out): it imports the generated .open-next/worker.js.
import "./src/lib/once/put"; // first: the pages read it
import { DurableObject } from "cloudflare:workers";
import build from "./.open-next/assets/BUILD_ID"; // text (rules in wrangler.jsonc), another one with each `npm run cf:build`
import nextServer from "./.open-next/worker.js";
import { installDurableDb } from "./src/lib/db/durable";
import type { RingHost } from "./src/lib/data/ring";
import { continueDemo, prepareDemo } from "./src/lib/demo/live";
import { rollDemoShows } from "./src/lib/demo/seed";
import { sendRings } from "./src/lib/data";

const HOUR_MS = 3600_000;

interface Env {
  APP: DurableObjectNamespace;
  SHOWSWAP_DATABASE: string;
  SHOWSWAP_DEMO?: string;
  SHOWSWAP_OFFLINE?: string;
  DEMO_PASSWORD?: string;
}

export class ShowSwapApp extends DurableObject<Env> {
  private readonly demo: boolean;
  private rolledAt = Date.now();
  private growing: boolean;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.demo = env.SHOWSWAP_DEMO === "1";
    // OpenNext fills this in with the first page. An alarm can wake the server without one, and then no phone would ring (`offlineEnabled`).
    Object.assign(process.env, { NODE_ENV: "production" }, env.SHOWSWAP_OFFLINE ? { SHOWSWAP_OFFLINE: env.SHOWSWAP_OFFLINE } : {});
    installDurableDb(ctx.storage, build.trim());
    this.ringPhones();
    if (this.demo) this.quietly(() => prepareDemo(env.DEMO_PASSWORD, true));
    this.growing = this.demo;
  }

  fetch(request: Request): Promise<Response> {
    if (this.demo && Date.now() - this.rolledAt > HOUR_MS) {
      this.rolledAt = Date.now();
      this.quietly(rollDemoShows);
    }
    // A few hundred of the demo's cards with each request until they are all there. What fails is tried again at the next start.
    if (this.growing) {
      this.growing = false;
      this.quietly(() => { this.growing = continueDemo(this.env.DEMO_PASSWORD); });
    }
    return nextServer.fetch(request, this.env, this.ctx);
  }

  /** Something is due for a phone that rings (src/lib/data/ring-send.ts), and nobody may be looking. One alarm, for the first of all that wait. */
  alarm(): Promise<void> {
    this.alarmAt = 0;
    return sendRings();
  }
  private alarmAt = 0;
  private ringPhones(): void {
    (globalThis as { __showswapRingHost?: RingHost }).__showswapRingHost = {
      // Not part of any answer: the visitor has theirs already.
      soon: (ms) => this.ctx.waitUntil(new Promise((done) => setTimeout(done, ms)).then(sendRings)),
      // Written down only when it changes: each is a row.
      wake: (at) => {
        if (this.alarmAt === at) return;
        this.alarmAt = at;
        this.ctx.waitUntil(this.ctx.storage.setAlarm(at).catch(() => { this.alarmAt = 0; }));
      },
    };
  }

  /** Trouble with the demo data must not take the site down. */
  private quietly(work: () => void): void {
    try {
      work();
    } catch (err) {
      console.error("demo data", err);
    }
  }
}

const entry = {
  fetch(request: Request, env: Env): Promise<Response> {
    return env.APP.get(env.APP.idFromName(env.SHOWSWAP_DATABASE)).fetch(request);
  },
};

export default entry;
