import type { MetadataRoute } from "next";

/**
 * Lets people add BOSS-HR to their phone's home screen and open it full
 * screen, like an app. It opens on the clock-in page, the most common thing
 * done from a phone. Installed this way it also opens with no signal
 * (public/sw.js) and can receive notifications; on an iPhone, notifications
 * work only from the installed app. Phones want PNG icons: the maskable one
 * is cropped to the launcher's shape, the SVG is for everything else.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "BOSS-HR",
    short_name: "BOSS-HR",
    description: "Clock in, approvals, leave, payslips and notifications from your phone",
    start_url: "/me/clock",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#3b2416",
    icons: [
      { src: "/pwa/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/pwa/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
  };
}
