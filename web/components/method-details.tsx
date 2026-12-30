"use client";

import MethodReports from "./method-reports";
import type { Language } from "../lib/i18n";
import { MethodTags } from "./method-label";
import ResultDialog from "./result-dialog";
import { instanceId, methodIdentity, methodResults } from "../lib/methods";
import { benchmarkHref } from "../lib/overview";
import EvaluationSource from "./evaluation-source";
import { evaluationSource } from "../lib/evaluation-source";
import { formatMeasurement, formatMetric, formatPricing, type Benchmark, type Provider, type Catalog, type Snapshot } from "../lib/results";

export default function MethodDetails({ provider, benchmark, catalog, snapshots = [], showScores = true, current, language = "en", resultId, t, onClose }: { provider: Provider | null; benchmark: Benchmark; catalog?: Catalog; snapshots?: Snapshot[]; showScores?: boolean; current?: boolean; language?: Language; resultId?: string; t: (text: string) => string; onClose: () => void }) {
  if (!provider) return null;
  const source = evaluationSource(resultId, provider.id);
  const identity=catalog?methodIdentity(catalog,provider.id):null;
  const history=catalog?methodResults(catalog,snapshots,provider.id):[];
  const scoredMetrics = benchmark.metrics.filter(metric => {
    const score = provider.scores[metric.id];
    return score !== null && score !== undefined;
  });
  return <ResultDialog className="method-dialog" title={provider.name} closeLabel={t("Close details")} onClose={onClose}>
      {provider.description !== provider.name && <p className="method-description">{t(provider.description)}</p>}
      {identity&&<dl className="method-identity"><div><dt>{t("Method ID")}</dt><dd><code>{identity.id}</code></dd></div><div><dt>{t("Product ID")}</dt><dd><code>{identity.productId}</code></dd></div>
        {resultId&&<div><dt>{t("Test instance ID")}</dt><dd><code>{instanceId(resultId,provider.id)}</code></dd></div>}</dl>}
      {source && <EvaluationSource source={source} t={t}/>}
      {current && resultId && <MethodReports resultId={resultId} providerId={provider.id} language={language} t={t} />}
      {history.length>0&&<section className="method-history"><h3>{t("Published results")}</h3><ul>{history.map(({benchmark,provider,resultId: historyId,version})=><li key={`${benchmark.id}:${provider.id}`}><a href={`${benchmarkHref(benchmark.id)}&version=${version}`}>{benchmark.name} · {t('Results')} {version}</a><span>{provider.name}<MethodTags tags={provider.tags} t={t}/></span>{evaluationSource(historyId,provider.id) && historyId !== resultId && <EvaluationSource source={evaluationSource(historyId,provider.id)!} t={t}/>}</li>)}</ul></section>}
      <dl className="method-meta">{provider.mode && provider.mode !== "Not specified" && <div><dt>{t("Configuration")}</dt><dd>{t(provider.mode)}</dd></div>}{(provider.pricing || provider.billingDescription) && <div><dt>{t("Billing basis")}</dt><dd>{provider.billingDescription ? t(provider.billingDescription) : provider.pricing ? <>{t(formatPricing(provider.pricing))} · {t(provider.pricing.description)}</> : t("Not supplied")}</dd></div>}</dl>
      {showScores&&<dl className="method-metrics">{scoredMetrics.map(metric => {
        const counts = provider.counts?.[metric.id];
        const interval = provider.confidenceIntervals?.[metric.id];
        const converted = metric.displayUnit ? metric.unit !== metric.displayUnit : metric.unit === "ms" || metric.unit === "ratio";
        return <div key={metric.id}><dt>{t(metric.label)}</dt><dd>
          {formatMeasurement(provider.scores[metric.id], metric, counts)}
          {converted && <small>{t("Source value")}: {formatMetric(provider.scores[metric.id], metric.unit, metric.decimals, metric.signed, undefined, "source")}{metric.unit === "ratio" && " (0–1)"}
            {interval && <> · {t("95% confidence interval")}: {formatMetric(interval.lower, metric.unit, metric.decimals, false, undefined, "source")}–{formatMetric(interval.upper, metric.unit, metric.decimals, false, undefined, "source")}</>}
          </small>}
          {metric.unit !== "count" && counts && <small>{t("Count / total")}: {counts.count} / {counts.total}</small>}
          {interval && <small>{t("95% confidence interval")}: {formatMeasurement(interval.lower, metric)}–{formatMeasurement(interval.upper, metric)}</small>}
        </dd></div>;
      })}</dl>}
  </ResultDialog>;
}
