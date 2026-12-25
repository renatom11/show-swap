import type { MetadataRoute } from "next";
import { isDemoSite } from "@/lib/demo/site";

// The demo setting is read while running, not at build time.
export const dynamic = "force-dynamic";

/** Only for whoever is signed in, or for the one person who was given the link. */
const PRIVATE = [
  "/account", "/alerts", "/api/", "/cards", "/desk", "/dev/", "/eyes", "/handover/", "/in$", "/in/", "/inbox", "/missing/", "/my-shows", "/pocket", "/reservations", "/seen", "/sets", "/signin", "/signup", "/stamp/", "/taste", "/today",
  "/trades", "/wants", "/shows/*/edit", "/shows/*/day", "/shows/*/walk", "/shows/*/loops", "/shows/*/together", "/shows/*/along", "/shows/*/trade-up", "/shows/*/post", "/shows/*/sign", "/shows/*/slips", "/shows/*/knock", "/shows/new",
];
/** Any number of addresses for the same cards: searched, filtered, sorted, page by page. And the pictures for messages, which are drawn when asked for. */
const ENDLESS = ["/shows?", "/shows/*?", "/search", "/preview/"];
/** On the free plan somebody who reads thousands of card pages takes the day's rows from the visitors. The show pages can still be read, and say that they are not to be listed. */
const DEMO = ["/shows/*/cards/", "/shows/*/trail/"];

/**
 * What fetches a page and its picture because somebody put the link in a message. Meta says that its fetcher keeps to this file except for
 * safety checks, Slack that its does not read it, and the others say nothing, so all of them are named: a group of its own is the only one a
 * robot goes by. iMessage calls itself facebookexternalhit and Twitterbot, Signal WhatsApp.
 */
const MESSENGERS = [
  "facebookexternalhit", "Facebot", "meta-externalfetcher", "WhatsApp", "Twitterbot", "LinkedInBot", "Slackbot", "Slackbot-LinkExpanding", "Slack-ImgProxy", "Discordbot", "TelegramBot", "SkypeUriPreview", "redditbot",
  "Pinterestbot", "Iframely", "Mastodon", "Cardyb",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: MESSENGERS, allow: "/" },
      { userAgent: "*", allow: "/", disallow: [...PRIVATE, ...ENDLESS, ...(isDemoSite() ? DEMO : [])] },
    ],
  };
}
