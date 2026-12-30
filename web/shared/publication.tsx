import { ArrowRight, ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";

type Entry = {
  source: string;
  href: string;
  language?: string;
  title: string;
  summary: string;
};

type Props = {
  id: string;
  track?: string;
  topic: ReactNode;
  entries: Entry[];
  date: string;
  publishedAt?: string;
  official?: boolean;
  originalLanguage?: string;
  benchmarks: { name: string; href: string }[];
  t: (label: string) => string;
};

export function PublicationCard({ id, track, topic, entries, date, publishedAt, official, originalLanguage, benchmarks, t }: Props) {
  const titles = entries.map(entry => entry.title.split(/\s*·\s*/));
  const heading = titles[0].slice(0, -1).join(" · ");
  const compact = entries.length > 1 && heading && titles.every(parts => parts.slice(0, -1).join(" · ") === heading);
  return <article className="article-card" data-report={id} data-track={track}>
    {topic}
    <h3>
      {compact && heading}
      <span className={entries.length > 1 ? "report-scopes" : undefined}>
        {entries.map((entry, index) => {
          const title = compact ? titles[index].at(-1)! : entry.title;
          // Keep the last word with the link arrow.
          const end = title.match(/(?:[!-~]+|.)$/u)?.[0] ?? "";
          return <a key={entry.source} data-report={entry.source} href={entry.href} hrefLang={entry.language} target="_blank" rel="noreferrer">
            {compact && <span className="sr-only">{heading} · </span>}
            {title.slice(0, title.length - end.length)}<span className="article-title-end">{end}{"\u00a0"}<ArrowUpRight size={15} aria-hidden="true" /></span>
            <span className="sr-only"> ({t("opens in a new tab")})</span>
          </a>;
        })}
      </span>
    </h3>
    <p>{[...new Set(entries.map(entry => entry.summary))].join(" ")}</p>
    <div className="article-date">
      {official && <strong>{t("Official report")} · </strong>}
      {t("Published")} <time dateTime={publishedAt ?? date}>{date}</time>
      {originalLanguage && (originalLanguage === "zh" ? " · 中文" : " · English")}
    </div>
    <div className="article-tags">
      <span className="article-related-label">{t("Benchmarks")}</span>
      {benchmarks.map(bench => <a key={bench.href} href={bench.href}>{bench.name} <ArrowRight size={12} aria-hidden="true" /></a>)}
    </div>
  </article>;
}
