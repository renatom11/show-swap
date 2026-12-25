// In a vendor's inbox: which one of a dozen lines of a card somebody asks about. Whoever asks reads nothing of it.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
const at = vi.hoisted(() => ({ me: null as unknown }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }), usePathname: () => "/inbox", useSearchParams: () => new URLSearchParams(), notFound: () => { throw new Error("404"); } }));
vi.mock("@/lib/auth", async (real) => ({ ...(await real<object>()), requireUser: async () => at.me, getCurrentUser: async () => at.me }));
import { addCardsToCase, createShow, getCase, getOrCreateThread, blockPerson, listThreads, needsNoAnswer, registerForShow, unblockPerson, unreadCount, saveImport, sendMessage, moveToTable } from "@/lib/data";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import { showToday } from "@/lib/format";
import type { User } from "@/lib/types";
import ThreadPage from "./[threadId]/page";
import InboxPage from "./page";

let sam: User, kevin: User, thread: number;
beforeEach(() => {
  freshDb();
  [sam, kevin] = ["Sams Card Shop", "Kevin"].map((n) => makeUser(n));
  const show = createShow(makeUser("Org").id, { name: "Hall", starts_on: showToday(null) }).id, reg = registerForShow(sam.id, show, "E01, E02, E03").id;
  addCardsToCase(sam.id, show, saveImport(sam.id, "generic", [imported({ name: "Bulbasaur", card_number: "166/165", condition: "LP", sku: "SKU-10027", place: "Binder 2" } as never)]).cardIds);
  const [card] = getCase(reg);
  moveToTable(sam.id, [card.show_card_id], "E02");
  thread = getOrCreateThread(kevin.id, sam.id, { showCardId: card.show_card_id }).id;
  sendMessage(kevin.id, thread, "Is there whitening?");
});
const words = (page: React.ReactElement) => renderToStaticMarkup(page).replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const inbox = async (me: User) => { at.me = me; return words(await InboxPage()); };
const chat = async (me: User) => { at.me = me; return words(await ThreadPage({ params: Promise.resolve({ threadId: String(thread) }), searchParams: Promise.resolve({}) } as never)); };

it("names condition, SKU, table and binder to the vendor, in the list and in the conversation, and never to the customer", async () => {
  const which = "LP · SKU-10027 · Table E02 · Binder 2";
  expect(await inbox(sam)).toContain(which);
  expect(await chat(sam)).toContain(which);
  for (const page of [await inbox(kevin), await chat(kevin)]) expect(page).not.toMatch(/SKU-10027|Binder 2|No answer needed|Not answered/);
});
it("says in both that a question was read and not answered, until it is or needs none", async () => {
  expect(await inbox(sam)).not.toContain("Not answered yet");
  expect(await chat(sam)).toContain("No answer needed");
  expect(await inbox(sam)).toContain("Not answered yet");
  needsNoAnswer(sam.id, thread);
  expect(await inbox(sam) + await chat(sam)).not.toMatch(/Not answered yet|No answer needed/);
});
it("does not show somebody they blocked as waiting, read or not, and does again once they are unblocked", async () => {
  // From a hold, a table's page or Account: the conversation was never opened.
  expect(unreadCount(sam.id)).toBe(1);
  blockPerson(sam.id, kevin.id);
  expect([unreadCount(sam.id), listThreads(sam.id)[0].unread]).toEqual([0, 0]);
  expect(await inbox(sam)).toContain("Kevin");
  expect(await inbox(sam)).not.toMatch(/unread|Not answered yet/);
  unblockPerson(sam.id, kevin.id);
  expect(unreadCount(sam.id)).toBe(1);
  expect(await chat(sam)).toContain("No answer needed");
  expect(await inbox(sam)).toContain("Not answered yet");
  // And from the conversation itself.
  blockPerson(sam.id, kevin.id);
  expect(await inbox(sam) + await chat(sam)).not.toMatch(/Not answered yet|No answer needed/);
  unblockPerson(sam.id, kevin.id);
  expect(await inbox(sam)).toContain("Not answered yet");
});
