// The visitor's phone asks here every few seconds whether the list it is showing has changed. It gets a version, no cards.
import { toId } from "@/app/cards/_lib/options";
import { getCurrentUser } from "@/lib/auth";
import { myTable, tableVersion } from "@/lib/data";

export async function GET(_request: Request, { params }: { params: Promise<{ showVendorId: string }> }): Promise<Response> {
  const user = await getCurrentUser();
  const v = user ? tableVersion([myTable(user.id, toId((await params).showVendorId) ?? 0)]) : "";
  return Response.json({ v }, { headers: { "cache-control": "no-store" } });
}
