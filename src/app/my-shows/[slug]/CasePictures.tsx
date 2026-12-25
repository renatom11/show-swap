import { Tabs } from "@/components/ui";

/** What the three pages are together, and the one line in the menu of a case (./caseTop). */
export const PICTURES = "Pictures of my case";
/** On top of each of the three: the other two are one tap away. */
export function CasePictures({ slug, at }: { slug: string; at: "photo" | "glass" | "post" }) {
  return <Tabs label={PICTURES} current={at} className="mb-4" items={([["photo", "Photo"], ["glass", "Lay it out"], ["post", "To post"]] as const).map(([key, label]) => ({ key, label, href: `/my-shows/${slug}/${key}` }))} />;
}
