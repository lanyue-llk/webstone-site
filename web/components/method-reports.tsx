import type { Language } from "../lib/i18n";
import { methodReports } from "../lib/overview";

export default function MethodReports({ resultId, providerId, language, t }: {
  resultId: string; providerId: string; language: Language; t: (text: string) => string;
}) {
  const reports = methodReports(resultId, providerId, language);
  if (!reports.length) return null;
  return <section className="method-reports">
    <h3>{t("Reports")}</h3>
    {reports.map(report => <a key={report.id} data-report={report.id} href={report.href}
      hrefLang={report.language} target="_blank" rel="noreferrer">
      {t(report.title)}{report.language !== language && (report.language === "zh" ? " (中文)" : " (English)")} ↗
    </a>)}
  </section>;
}
