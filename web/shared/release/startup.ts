// Install before hydration so an interrupted entry script can recover without React.
export function startupRecovery(site: "webstone" | "livestage") {
  return `
  {
    const buildKey = "${site}-startup-build";
    const exhausted = "${site}-startup-retry";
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
`;
}
