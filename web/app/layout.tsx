import type { Metadata } from "next";
import { BUILT_AT } from "../lib/release.generated";
import "./globals.css";

export const metadata: Metadata = {
  title: "Webstone",
  icons: { icon: [{ url: "/brand/stone-32.png", sizes: "32x32", type: "image/png" }, { url: "/brand/stone-64.png", sizes: "64x64", type: "image/png" }, { url: "/brand/stone-192.png", sizes: "192x192", type: "image/png" }], apple: "/brand/stone-180.png" },
  description: "Find the right tools for your agent to browse the web.",
};

// Install before hydration so an interrupted entry script can recover without React.
const startup = `
  {
    const buildKey = "webstone-startup-build";
    const exhausted = "webstone-startup-retry";
    const build = document.currentScript.dataset.build;
    let failed = false;
    function recover(event) {
      const node = event.target;
      const src = node instanceof HTMLScriptElement ? node.src :
        node instanceof HTMLLinkElement && node.rel === "stylesheet" ? node.href : "";
      if (failed || !src.startsWith(location.origin + "/_next/static/")) return;
      failed = true;
      try {
        // During a rollout the reload can get a different HTML build whose
        // chunks are already gone. Allow one handoff, even if builds alternate.
        // Older exports treat any value in the original key as exhausted.
        const previous = sessionStorage.getItem(buildKey);
        if (previous === build || sessionStorage.getItem(exhausted)) return;
        if (previous) sessionStorage.setItem(exhausted, "1");
        else sessionStorage.setItem(buildKey, build);
        location.reload();
      } catch {}
    }
    addEventListener("error", recover, true);
    addEventListener("load", () => {
      removeEventListener("error", recover, true);
      if (!failed) try {
        sessionStorage.removeItem(buildKey);
        sessionStorage.removeItem(exhausted);
      } catch {}
    }, {once: true});
  }

  // The static export can paint long before the application scripts arrive.
  {
    const root = document.documentElement;
    const mobile = matchMedia("(max-width: 760px)");
    const listeners = new AbortController();
    const options = {capture: true, signal: listeners.signal};
    const pending = new Map();
    let menu;
    const closeMenu = () => {
      if (!menu) return;
      delete root.dataset.menu;
      menu.setAttribute("aria-expanded", "false");
      menu.closest(".main-shell").inert = false;
      menu.focus({preventScroll: true});
      menu = null;
    };
    mobile.addEventListener("change", closeMenu, options);
    addEventListener("keydown", event => {
      if (event.key !== "Escape" || !menu) return;
      const details = document.querySelector(".sidebar details[open]");
      if (details) details.open = false;
      else closeMenu();
    }, options);
    addEventListener("click", event => {
      if (!(event.target instanceof Element)) return;
      if (menu && !event.target.closest(".sidebar")) {
        event.preventDefault();
        event.stopPropagation();
        closeMenu();
        return;
      }
      const button = event.target.closest("button");
      if (!button || button.disabled) return;
      if (button.matches(".mobile-menu")) {
        event.stopPropagation();
        menu = button;
        root.dataset.menu = "";
        menu.setAttribute("aria-expanded", "true");
        menu.closest(".main-shell").inert = true;
        document.querySelector(".sidebar .brand").focus();
        return;
      }
      // Keep the latest choice per control. Links and native disclosures work as-is.
      const control = button.closest(".language-control, .report-pagination, .publication-filters, .prompt-panel");
      if (!control && !button.matches(".example-open")) return;
      event.stopPropagation();
      pending.set(control ?? "example", button);
      if (button.hasAttribute("data-prompt")) {
        // Clipboard permission can expire before hydration. Never retry a write.
        try {
          button.earlyCopy = navigator.clipboard.writeText(button.dataset.prompt).then(() => true, () => false);
        } catch { button.earlyCopy = Promise.resolve(false); }
      }
    }, options);
    addEventListener("webstone-ready", () => {
      listeners.abort();
      const trigger = menu;
      closeMenu();
      trigger?.click();
      for (const button of pending.values()) if (button.isConnected) button.click();
    }, {once: true});
  }
`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning>
    <head><script id="startup-recovery" data-build={BUILT_AT} dangerouslySetInnerHTML={{__html: startup}} /></head>
    <body>{children}</body>
  </html>;
}
