// Every address that takes a body stops reading in time, whatever the sender says about its size. A new route is tried here by itself.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createShow, registerForShow, todayIso } from "@/lib/data";
import { freshDb, makeUser } from "@/lib/data/testkit";
import type { User } from "@/lib/types";

const auth = vi.hoisted(() => ({ user: null as User | null }));
vi.mock("@/lib/auth", async (real) => ({ ...(await real<object>()), getCurrentUser: async () => auth.user, requireUser: async () => auth.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, set: () => {} }) }));
vi.mock("next/server", async (real) => ({ ...(await real<object>()), after: () => {} }));

const SRC = join(process.cwd(), "src/app");
const files = (dir: string): string[] => readdirSync(join(SRC, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}/${e.name}`) : e.name === "route.ts" ? [`${dir}/route.ts`] : []));
const POSTS = files(".").filter((f) => /export (async function|const) (POST|PUT|PATCH|DELETE)\b/.test(readFileSync(join(SRC, f), "utf8")));
/** A file, or pictures. Everything else is taps and lines. */
const LARGE: Record<string, number> = { "./cards/import/preview/route.ts": 5e6, "./cards/import/save/route.ts": 5e6, "./eyes/[id]/answer/route.ts": 5e6 };
let slug = "";
beforeEach(() => {
  freshDb();
  const user = makeUser("Vic"), show = createShow(user.id, { name: "Hall", starts_on: todayIso() });
  registerForShow(user.id, show.id, "A1");
  auth.user = user; slug = show.slug;
});

describe("an address that takes a body", () => {
  it("is found", () => expect(POSTS.length).toBeGreaterThan(14));
  it.each(POSTS)("%s stops reading", async (file) => {
    const most = LARGE[file] ?? 600_000, piece = new TextEncoder().encode(`{"who":${auth.user!.id},"x":"${"x".repeat(16_000)}",`.padEnd(16_384, " "));
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({ pull(c) { if (sent > most * 3) return c.close(); sent += piece.length; c.enqueue(piece); } });
    const { POST } = (await import(/* @vite-ignore */ join(SRC, file))) as { POST: (r: Request, c: object) => Promise<Response> };
    const r = await POST(new Request("http://x/", { method: "POST", headers: { "sec-fetch-site": "same-origin", "content-type": "application/json" }, body, duplex: "half" } as RequestInit), { params: Promise.resolve({ slug, id: "1", file: "new" }) });
    expect(sent, "bytes read").toBeLessThan(most);
    expect(sent, "it did read").toBeGreaterThan(0);
    expect(r.status).toBe(413);
  });
});
