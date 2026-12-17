import type { MetadataRoute } from "next";

// Makes the site installable as a phone app ("Add to Home Screen").
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Hilhi Youth Basketball",
    short_name: "Hilhi Hoops",
    description:
      "Hilhi Youth Basketball — live scores, schedules, tournaments, camps and registration.",
    start_url: "/?source=app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#080D1A",
    theme_color: "#080D1A",
    categories: ["sports"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Live Scores", short_name: "Scores", url: "/tournaments", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Register", url: "/register", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Camp Schedule", short_name: "Camp", url: "/camp-schedule", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
