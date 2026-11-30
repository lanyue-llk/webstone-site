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
  const ready = useRef(false);
  const pending = useRef<Payload[]>([]);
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

  function flush() {
    if (!ready.current) return;
    for (const payload of pending.current.splice(0)) send(defaults => ({ ...defaults, ...payload }));
  }

  function record(payload: Payload) {
    // Bound memory when a privacy tool or network failure blocks the tracker.
    if (pending.current.length < 50) pending.current.push(payload);
    flush();
  }

  useEffect(() => { setEnabled(window.location.hostname === config.hostname); }, []);

  useEffect(() => {
    if (!enabled || !page || lastPage.current === page.url) return;
    lastPage.current = page.url;
    // Sorting, versions and language changes are controls within the same page.
    record({ url: page.url, title: page.title });
  }, [enabled, page?.url, page?.title]);

  useEffect(() => {
    if (!enabled || !page) return;
    const recordClick = (event: MouseEvent) => {
      if (event.button !== 0 && event.button !== 1) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement)) return;
      const url = new URL(link.href);
      const report = reports.get(url.origin + url.pathname);
      if (!report) return;
      record({ url: page.url, title: page.title,
        name: "report_click", data: { report_id: report.id, report: report.title } });
    };
    document.addEventListener("click", recordClick, true);
    document.addEventListener("auxclick", recordClick, true);
    return () => {
      document.removeEventListener("click", recordClick, true);
      document.removeEventListener("auxclick", recordClick, true);
    };
  }, [enabled, page?.url, page?.title, reports]);

  return enabled && config.websiteId ? <Script
    src="https://cloud.umami.is/script.js"
    data-website-id={config.websiteId}
    data-domains={config.hostname}
    data-auto-track="false"
    onReady={() => { ready.current = true; flush(); }}
  /> : null;
}

function send(payload: (defaults: Payload) => Payload) {
  try { window.umami?.track(payload)?.catch(() => {}); } catch { /* Analytics must not interrupt navigation. */ }
}
