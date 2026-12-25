/** The way to a booth in words (src/app/shows/[slug]/way). The same name wherever it is offered, and only where the map has the booth. */
export const HOW_TO_WALK = "How to walk there";
export const wayHref = (slug: string, booth: string) => `/shows/${slug}/way?to=${encodeURIComponent(booth)}`;
