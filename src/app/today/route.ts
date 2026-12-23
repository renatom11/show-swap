// Where the installed app starts: straight at the show that is on. Without signal the service worker opens the saved copy here.
import { getCurrentUser } from "@/lib/auth";
import { todayPath } from "@/lib/data";

export async function GET(): Promise<Response> {
  const user = await getCurrentUser();
  // Relative: the host the server sees is not always the one the visitor typed.
  return new Response(null, { status: 303, headers: { location: todayPath(user?.id ?? null), "cache-control": "private, no-store" } });
}
