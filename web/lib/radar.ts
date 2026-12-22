import { categoryRate, qualityMetrics, qualityScale } from "./comparisons.ts";
import { rankableMetric, comparableMetric, formatMetric, type Benchmark, type Metric, type Provider } from "./results.ts";

type Bounds = [number, number];
export type Axis = {
  resource?: boolean;
  reportedTimeNote?: string;
  defaultSelected: boolean;
  id: string;
  label: string;
  value: (provider: Provider) => Bounds | null;
  display: (provider: Provider) => string;
};

function point(value: number | null | undefined): Bounds | null {
  return value === null || value === undefined ? null : [value, value];
}

function metricAxis(metric: Metric, keyIds: Set<string>): Axis {
  return {
    defaultSelected: keyIds.has(metric.id),
    id: metric.id,
    label: metric.label,
    reportedTimeNote: metric.reportedTimeNote,
    value: provider => point(provider.scores[metric.id]),
    display: provider => formatMetric(provider.scores[metric.id], metric.unit, metric.decimals),
  };
}

function resourceAxis(axis: Axis, providers: Provider[]): Axis | null {
  const values = providers.flatMap(provider => axis.value(provider) ?? []);
  if (!values.length) return null;
  if (values.some(value=>value<0 || !Number.isFinite(value))) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const scale = (value: number) => {
    if (min > 0) return min / value;
    if (max > 0) return 1 - value / max;
    return 1;
  };

  return {
    ...axis, resource:true,
    value(provider) {
      const bounds = axis.value(provider);
      return bounds ? [scale(bounds[1]), scale(bounds[0])] : null;
    },
  };
}

export function radarAxes(benchmark: Benchmark, { overview = false } = {}): Axis[] {
  const keyIds = new Set(benchmark.keyMetricIds ?? [benchmark.primaryMetric]);
  const comparable = (metric: Metric, reportedTime = false) => metric.direction==="asc" && !metric.signed && (reportedTime && overview ? rankableMetric(benchmark) : comparableMetric(benchmark, reportedTime ? undefined : metric)) && metric.highlightBest !== false;
  const categories: Axis[] = benchmark.categories.filter(category => rankableMetric(benchmark) && category.total > 0 &&
    benchmark.providers.some(provider => typeof provider.categoryPassed?.[category.id] === "number")).map(category => ({
    defaultSelected: false,
    id: `category:${category.id}`,
    label: category.name,
    value: provider => point(categoryRate(provider, category.id, category.total)),
    display: provider => {
      const passed = provider.categoryPassed?.[category.id];
      return typeof passed === "number" ? `${(passed / category.total * 100).toFixed(1)}%` : "—";
    },
  }));

  const hasValues = (metric: Metric) => benchmark.providers.some(provider => typeof provider.scores[metric.id] === "number");
  const quality = qualityMetrics(benchmark).filter(metric => rankableMetric(benchmark) && metric.highlightBest !== false && hasValues(metric))
    .sort((a, b) => Number(b.id === benchmark.primaryMetric) - Number(a.id === benchmark.primaryMetric));
  const timing = benchmark.metrics.filter(metric => ["ms", "seconds"].includes(metric.unit) &&
    comparable(metric, !!metric.reportedTimeNote?.trim()) && hasValues(metric));
  const cost = benchmark.metrics.find(metric => metric.unit === "usd" && metric.measuredCost === true && comparable(metric) && hasValues(metric));
  const resources: Axis[] = [
    ...timing.map(metric => metricAxis(metric, keyIds)),
    ...benchmark.metrics.filter(metric => metric.unit === "mib" && comparable(metric) && hasValues(metric)).map(metric => metricAxis(metric, keyIds)),
  ];

  if (cost) resources.push(metricAxis(cost,keyIds));

  const axes = [
    ...quality.map(metric => {
      const axis = metricAxis(metric, keyIds);
      return { ...axis, value: (provider: Provider) => {
        const score = provider.scores[metric.id];
        return typeof score === "number" ? point(score / qualityScale(metric)) : null;
      } };
    }),
    ...categories,
    ...resources.flatMap(axis => resourceAxis(axis, benchmark.providers) ?? []),
  ];
  const selected = new Set(axes.filter(axis => axis.defaultSelected).map(axis => axis.id));
  if (selected.size < 3 && categories.length) {
    categories.forEach(axis => selected.add(axis.id));
  }
  for (const axis of axes) {
    if (selected.size >= 3) break;
    if (!/p50|p95/i.test(axis.id)) selected.add(axis.id);
  }
  // Contrast typical and slow requests when the benchmark also has a quality measure.
  if (selected.size === 2 && quality.length && timing.some(metric=>selected.has(metric.id) && !/p50|p95/i.test(metric.id))) {
    const tail = axes.find(axis => axis.resource && /p95/i.test(axis.id) && !selected.has(axis.id));
    if (tail) selected.add(tail.id);
  }
  return axes.map(axis => ({ ...axis, defaultSelected: selected.has(axis.id) }));
}
