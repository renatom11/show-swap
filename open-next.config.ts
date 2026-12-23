import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Every page is rendered per request, so no incremental cache (R2, KV) is configured.
export default defineCloudflareConfig({});
