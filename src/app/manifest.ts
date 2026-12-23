import type { MetadataRoute } from "next";

/** Colours are --surface and --bg of the light theme; the layout's viewport gives browsers the dark ones. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "ShowSwap",
    short_name: "ShowSwap",
    description: "Find the card and the booth. A saved show opens without signal.",
    start_url: "/today",
    scope: "/",
    display: "standalone",
    background_color: "#eef1ec",
    theme_color: "#ffffff",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icons/192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Shows", url: "/shows" },
      { name: "Saved on this phone", url: "/pocket" },
    ],
  };
}
