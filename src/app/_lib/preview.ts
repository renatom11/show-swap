// What a link to a page of ours shows in messages. The picture is drawn by /preview/[kind]/[file].
import type { Metadata } from "next";
import { headers } from "next/headers";
import { pictureVersion, type PreviewKind } from "@/lib/data";
import { siteOrigin } from "@/lib/origin";

export async function linkPreview(kind: PreviewKind, id: number, page: { title: string; description: string; url: string; alt: string }): Promise<Metadata> {
  const origin = siteOrigin(await headers());
  if (!origin) return {};
  const image = { url: `/preview/${kind}/${id}.png?v=${pictureVersion(kind, id)}`, width: 1200, height: 630, alt: page.alt };
  const { title, description, url } = page;
  return {
    metadataBase: new URL(origin),
    openGraph: { type: "website", siteName: "ShowSwap", title, description, url, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}
