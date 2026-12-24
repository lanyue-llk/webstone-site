import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Webstone",
  icons: { icon: [{ url: "/brand/stone-32.png", sizes: "32x32", type: "image/png" }, { url: "/brand/stone-64.png", sizes: "64x64", type: "image/png" }, { url: "/brand/stone-192.png", sizes: "192x192", type: "image/png" }], apple: "/brand/stone-180.png" },
  description: "Find the right tools for your agent to browse the web.",
};

// Install before hydration so an interrupted entry script can recover without React.
const recoverStartup = `
  {
    const key = "webstone-startup-retry";
    let failed = false;
    function recover(event) {
      const node = event.target;
      const src = node instanceof HTMLScriptElement ? node.src :
        node instanceof HTMLLinkElement && node.rel === "stylesheet" ? node.href : "";
      if (failed || !src.startsWith(location.origin + "/_next/static/")) return;
      failed = true;
      try {
        if (sessionStorage.getItem(key)) return;
        sessionStorage.setItem(key, "1");
        location.reload();
      } catch {}
    }
    addEventListener("error", recover, true);
    addEventListener("load", () => {
      removeEventListener("error", recover, true);
      if (!failed) try { sessionStorage.removeItem(key); } catch {}
    }, {once: true});
  }
`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning>
    <head><script id="startup-recovery" dangerouslySetInnerHTML={{__html: recoverStartup}} /></head>
    <body>{children}</body>
  </html>;
}
