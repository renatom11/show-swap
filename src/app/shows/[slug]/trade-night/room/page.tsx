import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { RoomScreen } from "@/components/trade-night/RoomScreen";
import { withWord } from "@/components/word/with-word";
import { requireUser } from "@/lib/auth";
import { getNight, getNightRoom, getShowBySlug } from "@/lib/data";
import { siteOrigin } from "@/lib/origin";
import { NightControls } from "../OrganizerDesk";

type Props = { params: Promise<{ slug: string }> };
export const metadata: Metadata = { title: "Trade night, big screen", robots: { index: false } };

/** For a television or a projector in the room. The organizer's own page: it has the buttons, and names only of those who agreed. */
async function RoomPage({ params }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const here = `/shows/${show.slug}/trade-night`;
  const user = await requireUser(`${here}/room`);
  if (show.organizer_id !== user.id || !getNight(show.id, null)) redirect(here);
  const { night: info, tables, waiting, v } = getNightRoom(user.id, show.id);
  const origin = siteOrigin(await headers());
  return (
    <RoomScreen
      href={`/shows/${show.slug}/live?of=night&room`} back={here} title={`Trade night, ${show.name}`} v={`r${v}`} left={info.left} running={info.state !== "paused" && info.state !== "soon" && info.state !== "over"}
      state={info.state} round={info.round} rounds={info.rounds} tables={tables} waiting={waiting} join={origin ? `${origin.replace(/^https?:\/\//, "")}${here}` : ""}
      controls={<NightControls showId={show.id} info={info} />}
    />
  );
}

export default withWord(RoomPage);
