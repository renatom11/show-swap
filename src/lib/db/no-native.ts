// Stands in for better-sqlite3 in the Cloudflare build (next.config.ts and wrangler.jsonc), where native modules
// cannot load. Never constructed: the Durable Object installs its database before any request is served.
export default class Database {
  constructor() {
    throw new Error("better-sqlite3 is not available on Cloudflare, and the Durable Object has not installed a database");
  }
}
