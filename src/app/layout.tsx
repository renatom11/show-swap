import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { getCurrentUser } from "@/lib/auth";
import { pendingCountForVendor, unreadCount } from "@/lib/data";
import { signOutAction } from "./account/actions";
import "./globals.css";

const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  axes: ["wdth"],
});

export const metadata: Metadata = {
  title: { default: "ShowSwap: find the card and the booth", template: "%s | ShowSwap" },
  description:
    "See what every vendor is bringing to the card show, find the booth that has your card, and ask them to hold it.",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#15201b" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const user = await getCurrentUser();
  const unread = user ? unreadCount(user.id) : 0;
  const requests = user ? pendingCountForVendor(user.id) : 0;
  return (
    <html lang="en" className={`${archivo.variable} antialiased`}>
      {/* The bottom padding clears the fixed mobile tab bar. */}
      <body className="flex min-h-dvh flex-col pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
        <SiteHeader user={user ? { name: user.name } : null} unread={unread} requests={requests} signOutAction={signOutAction} />
        <main id="main" tabIndex={-1} className="flex-1 outline-none">
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  );
}
