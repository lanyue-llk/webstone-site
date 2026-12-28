import { rankableMetric, compareValues, compareVersions, resolveBenchmark, type Benchmark, type BenchmarkInfo, type Catalog, type Metric, type Provider, type Snapshot } from './results.ts';
import { radarAxes, type Axis } from './radar.ts';
import { methodIdentity } from './methods.ts';

export type ComparisonColumn = { info: BenchmarkInfo; benchmark: Benchmark | null; metric: Metric; snapshot: Snapshot | null };
export type ComparisonRow = { id: string; name: string; results: Record<string, { provider: Provider; variants: Provider[]; column: ComparisonColumn }> };
export function coverage(row: ComparisonRow, columns: ComparisonColumn[]) {
  return columns.filter(column => typeof row.results[column.info.id]?.provider.scores[column.metric.id] === 'number').length;
}
export function orderComparison(rows: ComparisonRow[], column: ComparisonColumn, direction: 'asc'|'desc') {
  return [...rows].sort((a,b) => {
    const left=a.results[column.info.id]?.provider.scores[column.metric.id],right=b.results[column.info.id]?.provider.scores[column.metric.id];
    return compareValues(left,right,direction) || a.name.localeCompare(b.name);
  });
}
export function comparisonColumns(catalog: Catalog, snapshots: Snapshot[], trackId: string, layer: string) {
  const columns: ComparisonColumn[] = catalog.benchmarks.filter(bench => bench.trackId === trackId && (!bench.outputLayer || bench.outputLayer === layer)).map(info => {
    const snapshot = snapshots.filter(s => s.benchmarks.some(b => b.id === info.id)).sort((a,b) => compareVersions(a.version,b.version)).at(-1) ?? null;
    const result = snapshot?.benchmarks.find(b => b.id === info.id);
    const benchmark = result ? resolveBenchmark(catalog,result) : null;
    const definition = benchmark ?? info.definitions.at(-1)!;
    const metric = definition.metrics.find(m => m.id === definition.primaryMetric)!;
    return {info,benchmark,metric,snapshot};
  });
  return columns;
}

export function chartable(column: ComparisonColumn) {
  return column.benchmark && rankableMetric(column.benchmark) &&
    column.benchmark.providers.some(provider=>typeof provider.scores[column.metric.id]==='number');
}

export type Choices = Record<string, Record<string,string>>;
export function trackComparison(catalog: Catalog, snapshots: Snapshot[], trackId: string, layer = 'L1', choices: Choices = {}) {
  const track = catalog.tracks.find(track => track.id === trackId && track.overview);
  if (!track) return null;
  const columns = comparisonColumns(catalog,snapshots,trackId,layer);
  if (!columns.length) return null;
  const grouped = new Map<string,ComparisonRow>();
  for (const column of columns) {
    const id = column.info.id;
    const seen = new Set<string>();
    const measurements = (column.benchmark?.providers ?? []).map(provider => ({provider, method:methodIdentity(catalog,provider.id)}));
    // Catalog order is independent of the scores and the order in each result file.
    measurements.sort((a,b) => catalog.methods.indexOf(a.method) - catalog.methods.indexOf(b.method));
    for (const {provider,method} of measurements) {
      if (seen.has(method.id)) throw new Error(`Ambiguous overview method: ${trackId}/${method.id}/${id}`);
      seen.add(method.id);
      const product = method.productId;
      const row: ComparisonRow = grouped.get(product) ?? {id:product,name:Object.hasOwn(catalog.productNames,product) ? catalog.productNames[product] : method.name,results:{}};
      const cell = row.results[id] ??= {provider,column,variants:[]};
      cell.variants.push(provider);
      if (typeof provider.scores[column.metric.id] === 'number' &&
        (choices[id]?.[product] === provider.id || typeof cell.provider.scores[column.metric.id] !== 'number')) cell.provider = provider;
      grouped.set(product,row);
    }
  }
  const rows = orderComparison([...grouped.values()],columns[0],columns[0].metric.direction);
  const metrics = columns.filter(({benchmark}) => rankableMetric(benchmark??{})).map(({info,metric,benchmark}) => ({...metric,comparisonMode:benchmark?.comparisonMode ?? metric.comparisonMode,id:`${info.id}:${metric.id}`,label:info.name}));
  const providers: Provider[] = rows.map(row => ({
    id:row.id,name:row.name,description:'',passed:null,
    mode:Object.values(row.results).every(cell=>cell.provider.mode==='Subagent')?'Subagent':'',
    tags:[...new Set(Object.values(row.results).flatMap(cell=>cell.provider.tags ?? []))],
    scores:Object.fromEntries(columns.map(column => [`${column.info.id}:${column.metric.id}`,row.results[column.info.id]?.provider.scores[column.metric.id] ?? null])),
  }));
  const first = columns.find(column => column.benchmark)?.benchmark;
  // The empty benchmark still exposes catalog columns; it contains no invented results.
  const profile: Benchmark = {
    ...(first ?? {...columns[0].info,...columns[0].info.definitions.at(-1)!,definitionId:columns[0].info.definitions.at(-1)!.id,taskCount:null,notes:[]}),
    id:`track:${trackId}`,name:track.name,rankable:true,comparisonMode:undefined,primaryMetric:metrics[0]?.id ?? columns[0].metric.id,
    metrics,keyMetricIds:metrics.map(metric=>metric.id),categories:[],providers,providerCount:providers.length,
  };
  return {track,columns,rows,profile};
}

// Preserve each source's units, eligibility and scale. A row supplies its selected
// configuration, even when the same provider has results in several benchmarks.
type ComparisonAxis = Axis & {detail?:{benchmarkId:string; id:string; label:string}};
export function comparisonAxes(profile:Benchmark, columns:ComparisonColumn[], rows:ComparisonRow[]):ComparisonAxis[] {
  const primary = radarAxes(profile);
  if (primary.length>=3) return primary;
  const byId = new Map(rows.map(row=>[row.id,row]));
  return columns.flatMap(({benchmark,info,metric})=>{
    const prefix=columns.length===1 ? '' : info.name+" · ";
    const main=primary.filter(axis=>axis.id===info.id+":"+metric.id)
      .map(axis=>({...axis,label:prefix+metric.label}));
    if (!benchmark) return main;
    const measured = (product:Provider)=>byId.get(product.id)?.results[info.id]?.provider;
    const candidates = radarAxes(benchmark, {overview:true}).filter(axis=>axis.id!==metric.id &&
      rows.some(row=>{
        const provider=row.results[info.id]?.provider;
        return provider && axis.value(provider)!==null;
      }));
    const preferred=candidates.filter(axis=>axis.defaultSelected);
    const regular=preferred.filter(axis=>!axis.reportedTimeNote || benchmark.comparisonMode==="reported");
    const resources=regular.filter(axis=>axis.resource);
    const multiColumnDefaults = [...(resources.length ? resources : regular.slice(0,1)),
      ...preferred.filter(axis=>!regular.includes(axis))];
    const defaults = columns.length===1 ? preferred : multiColumnDefaults;
    return [...main, ...candidates.map((axis):ComparisonAxis=>({
      detail:{benchmarkId:info.id,id:axis.id,label:axis.label},
      ...axis, id:info.id+":"+axis.id, defaultSelected:defaults.includes(axis),
      label:prefix+axis.label,
      value:product=>{const p=measured(product);return p ? axis.value(p) : null;},
      display:product=>{const p=measured(product);return p ? axis.display(p) : "—";},
    }))];
  });
}
