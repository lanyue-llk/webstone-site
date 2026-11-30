"use client";

import Script from "next/script";
import { useEffect, useMemo, useRef, useState } from "react";
import config from "../lib/analytics-config.json";
import { evaluationReports } from "../lib/overview";
import type { Catalog, Snapshot } from "../lib/results";

type Page = { url: string; title: string };
type Payload = Record<string, unknown>;
declare global {
  interface Window {
    umami?: { track: (payload: (defaults: Payload) => Payload) => Promise<unknown> };
  }
}

// Canonical report IDs join translated links and every entry point to one article.
export default function Analytics({ page, catalog, snapshots }: {
  page: Page | null; catalog: Catalog | null; snapshots: Snapshot[];
}) {
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  const lastPage = useRef("");
  const reports = useMemo(() => {
    const links = new Map<string, { id: string; title: string }>();
    if (catalog) for (const language of ["en", "zh"] as const) {
      for (const report of evaluationReports(catalog, snapshots, undefined, language)) {
        const url = new URL(report.href);
        links.set(url.origin + url.pathname, { id: report.source, title: report.title });
      }
    }
    return links;
  }, [catalog, snapshots]);

  useEffect(() => { setEnabled(window.location.hostname === config.hostname); }, []);

  useEffect(() => {
    if (!ready || !page || lastPage.current === page.url) return;
    lastPage.current = page.url;
    // Sorting, versions and language changes are controls within the same page.
    send(defaults => ({ ...defaults, url: page.url, title: page.title }));
  }, [ready, page?.url, page?.title]);

  useEffect(() => {
    if (!ready || !page) return;
    const recordClick = (event: MouseEvent) => {
      if (event.button !== 0 && event.button !== 1) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement)) return;
      const url = new URL(link.href);
      const report = reports.get(url.origin + url.pathname);
      if (!report) return;
      send(defaults => ({ ...defaults, url: page.url, title: page.title,
        name: "report_click", data: { report_id: report.id, report: report.title } }));
    };
    document.addEventListener("click", recordClick, true);
    document.addEventListener("auxclick", recordClick, true);
    return () => {
      document.removeEventListener("click", recordClick, true);
      document.removeEventListener("auxclick", recordClick, true);
    };
  }, [ready, page?.url, page?.title, reports]);

  return enabled && config.websiteId ? <Script
    src="https://cloud.umami.is/script.js"
    data-website-id={config.websiteId}
    data-domains={config.hostname}
    data-auto-track="false"
    onReady={() => setReady(true)}
  /> : null;
}

function send(payload: (defaults: Payload) => Payload) {
  try { window.umami?.track(payload)?.catch(() => {}); } catch { /* Analytics must not interrupt navigation. */ }
}
