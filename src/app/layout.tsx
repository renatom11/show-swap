import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import { cookies, headers } from "next/headers";
import Link from "@/components/Link";
import { Suspense } from "react";
import { Aloud } from "@/components/aloud";
import { PocketGuard } from "@/components/pocket/PocketGuard";
import { GoingBar } from "@/components/GoingBar";
import { LineStrip } from "@/components/line/LineStrip";
import { SignalStrip } from "@/components/signal/SignalStrip";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { WordLine } from "@/components/word/WordLine";
import { StoryStrip } from "@/components/story/StoryStrip";
import { getCurrentUser } from "@/lib/auth";
import { newsOf, notesOff, pauseOf, pendingCountForVendor } from "@/lib/data";
import { isDemoSite, usableDemoPassword } from "@/lib/demo/site";
import { storyFor } from "@/lib/demo/story";
import { SHELL_HEADER } from "@/lib/pocket/names";
import { offlineEnabled } from "@/lib/pocket/worker";
import { OK_COOKIE, onlyThose, readOk } from "@/lib/word";
import { signOutAction } from "./account/actions";
import "./globals.css";

const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  axes: ["wdth"],
  // Its own stand-ins, one for each width we use, are in globals.css.
  adjustFontFallback: false,
});

const metadata: Metadata = {
  title: { default: "ShowSwap: find the card and the booth", template: "%s | ShowSwap" },
  description:
    "See what every vendor is bringing to the card show, find the booth that has your card, and ask them to hold it.",
  icons: { icon: "/icon.svg", apple: "/icons/apple-180.png" },
  appleWebApp: { title: "ShowSwap", statusBarStyle: "default" },
};

/** A function, so the demo setting is read while running rather than at build time. */
export function generateMetadata(): Metadata {
  return isDemoSite() ? { ...metadata, robots: { index: false, follow: false } } : metadata;
}

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#15201b" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // The service worker is fetching the page it shows when there is no signal: nobody's name, and no links that need a network.
  const shell = (await headers()).has(SHELL_HEADER);
  const user = shell ? null : await getCurrentUser();
  const news = user && newsOf(user.id), unread = news?.unread ?? 0, alerts = news?.alerts ?? 0;
  const away = news?.word ? readOk((await cookies()).get(OK_COOKIE)?.value) : [], word = onlyThose(news?.word, (w) => !away.includes(w.id));
  const requests = user ? pendingCountForVendor(user.id) : 0;
  const story = storyFor(user?.email), told = story && { story: story.key, who: story.who, steps: story.steps };
  return (
    <html lang="en" className={`${archivo.variable} antialiased`}>
      {/* The bottom padding clears the fixed mobile tab bar. */}
      <body className="flex min-h-dvh flex-col pb-[calc(var(--tabs-h)+env(safe-area-inset-bottom))] md:pb-0">
        <Aloud />
        {!shell && <PocketGuard who={user?.id ?? null} on={offlineEnabled()} />}
        {!shell && <SiteHeader user={user ? { name: user.name } : null} unread={unread} requests={requests} alerts={alerts} signOutAction={signOutAction} />}
        {!shell && <Suspense><GoingBar /></Suspense>}
        <SignalStrip who={shell ? undefined : user?.id ?? null} />
        {user && news && <LineStrip who={user.id} news={news} />}
        {user && <Suspense><WordLine of={null} first={word} calm={word !== null && notesOff(user.id, word.slug)} /></Suspense>}
        {user && pauseOf(user.id) && (
          <p className="border-b border-line bg-reserved-bg px-4 py-2 text-center text-sm text-reserved-fg">
            <strong>Your account is paused.</strong> <Link href="/account" className="font-bold underline underline-offset-4">What that means</Link>
          </p>
        )}
        {isDemoSite() && (
          <p className="border-b border-line bg-sunken px-4 py-2 text-center text-sm text-muted">
            <strong className="text-ink">Demo data.</strong> The shows and vendors are made up. Other visitors can see what you add, and it may be cleared.{!story && usableDemoPassword(process.env.DEMO_PASSWORD) && <> <Link href="/#demo-doors" className="font-bold text-ink underline underline-offset-4">See a show day in two minutes</Link></>}
          </p>
        )}
        {told && <Suspense><StoryStrip {...told} /></Suspense>}
        <main id="main" tabIndex={-1} className="flex-1 outline-none">
          {children}
        </main>
        {told && <Suspense><StoryStrip {...told} foot /></Suspense>}
        {!shell && <SiteFooter />}
      </body>
    </html>
  );
}
