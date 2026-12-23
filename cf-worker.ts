// The entry point on Cloudflare. The whole Next.js server runs inside one Durable Object, next to its SQLite storage,
// because the data layer is synchronous and that storage is the only synchronous database there. See DEPLOY.md.
// Not type-checked (tsconfig.json leaves it out): it imports the generated .open-next/worker.js.
import "./src/lib/once/put"; // first: the pages read it
import { DurableObject } from "cloudflare:workers";
import build from "./.open-next/assets/BUILD_ID"; // text (rules in wrangler.jsonc), another one with each `npm run cf:build`
import nextServer from "./.open-next/worker.js";
import { installDurableDb } from "./src/lib/db/durable";
import { continueDemo, prepareDemo } from "./src/lib/demo/live";
import { rollDemoShows } from "./src/lib/demo/seed";

const HOUR_MS = 3600_000;

interface Env {
  APP: DurableObjectNamespace;
  SHOWSWAP_DATABASE: string;
  SHOWSWAP_DEMO?: string;
  DEMO_PASSWORD?: string;
}

export class ShowSwapApp extends DurableObject<Env> {
  private readonly demo: boolean;
  private rolledAt = Date.now();
  private growing: boolean;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.demo = env.SHOWSWAP_DEMO === "1";
    installDurableDb(ctx.storage, build.trim());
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
