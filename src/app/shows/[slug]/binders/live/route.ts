// While two people compare binders, both phones ask here every four seconds whether anything has moved. A version, no names and no cards.
import { getCurrentUser } from "@/lib/auth";
import { binderNews } from "@/lib/data";

export async function GET(): Promise<Response> {
  const user = await getCurrentUser();
  return Response.json({ v: user ? binderNews(user.id) : "" }, { headers: { "cache-control": "no-store" } });
}
