"use client";

import { useState } from 'react';
import { ArrowUpRight, FileText, SlidersHorizontal } from 'lucide-react';
import { rankableMetric, bestValueLabel, canonicalVersion, formatMeasurement, type Catalog, type Snapshot } from '../lib/results';
import { comparisonAxes, chartable, coverage, trackComparison, type Choices, type ComparisonRow } from '../lib/track-comparison';
import { benchmarkHref } from '../lib/overview';
import Insights from './insights';
import InfoTooltip from './info-tooltip';
import ProductDetails from './product-details';
import MethodCell, {methodCaption} from './method-label';
import {evaluationOrigin,evaluationSource} from '../lib/evaluation-source';
import {tableComparison} from '../lib/table-comparison';
import ResultsTable, {type TableColumn} from './results-table';

type Props = {language?: "en" | "zh"; scopeControl?: React.ReactNode; catalog:Catalog; snapshots:Snapshot[]; trackId:string; layer:string; t:(text:string)=>string;};

export default function TrackResults({language = "en",scopeControl,catalog,snapshots,trackId,layer,t}:Props) {
  const [choices,setChoices]=useState<Choices>({});
  const comparison = trackComparison(catalog,snapshots,trackId,layer,choices);
  const [sort,setSort] = useState<{id:string;direction:'asc'|'desc'}|null>(null);
  const [metricIds,setMetricIds] = useState<string[]|null>(null);
  const [compact,setCompact]=useState(comparison?.columns.length===1);
  const [completeOnly,setCompleteOnly] = useState(false);
  const [selected,setSelected] = useState<string|null>(null);
  if (!comparison) return <p>{t('No results for this benchmark')}</p>;
  const {columns,rows,profile} = comparison;
  const filtered=rows.filter(row=>!completeOnly||coverage(row,columns)===columns.length);
  const partial = rows.some(row=>coverage(row,columns)<columns.length);
  const chartColumns = columns.filter(chartable);

  const axes=comparisonAxes(profile,chartColumns,rows);
  const details=axes.filter(axis=>(metricIds?.includes(axis.id) ?? axis.defaultSelected) &&
    axis.detail);
  const byId = new Map(profile.providers.map(provider=>[provider.id,provider]));
  const canCompact=details.length>0 || columns.length>1 && rows.some(row=>Object.values(row.results).some(
    cell=>cell.variants.length>1 || methodCaption(cell.provider,row.name,trackId,t)));
  const grouped=!compact && details.length>0;
  const groups=columns.map(col=>{
    const name=col.info.name;
    const link=<a className="overview-benchmark-link" href={`${benchmarkHref(col.info.id)}${col.snapshot?'&version='+canonicalVersion(col.snapshot.version):''}`}><span>{grouped?name:t(col.metric.label)}</span><ArrowUpRight size={11} aria-hidden="true"/></a>;
    const primary:TableColumn<ComparisonRow>={
      id:`benchmark:${col.info.id}`,label:grouped?t(col.metric.label):name,direction:col.metric.direction,value:row=>row.results[col.info.id]?.provider.scores[col.metric.id],rankable:rankableMetric(col.benchmark??{}),
      highlight:rankableMetric(col.benchmark??{}),winnerLabel:t(bestValueLabel(col.benchmark??{},col.metric.direction,col.metric)),
      details:<InfoTooltip label={`${col.info.name} · ${col.snapshot?canonicalVersion(col.snapshot.version):t('No published results')}`} description={t(col.metric.description??'')} sources={[{label:t('Evaluation report'),url:col.benchmark?.reportUrl??col.info.reportUrl}]} sourcesLabel={t('Reports')} detailsLabel={t('details')}/>,
      after:grouped?undefined:link,
      render:row=>{
        const cell=row.results[col.info.id],value=cell?.provider.scores[col.metric.id];
        if(typeof value!=='number')return '—';
        const name=cell.provider.name;
        const source=evaluationSource(col.snapshot?.id,cell.provider.id);
        const config=methodCaption(cell.provider,row.name,trackId,t);
        return <>
          {source && <InfoTooltip icon={FileText} label={row.name+' · '+col.info.name} detailsLabel={t('Evaluation source')}
            description={source.publisher+' · '+t(evaluationOrigin(source))} sourcesLabel={t('Evaluation source')}
            sources={source.links.map(link=>({label:t(link.label),url:link.url}))}/>}
          <a href={`${benchmarkHref(col.info.id)}&version=${canonicalVersion(col.snapshot!.version)}&metric=${col.metric.id}`} title={name} aria-label={`${name} · ${formatMeasurement(value,col.metric)}`}>{formatMeasurement(value,col.metric)}</a>
          {(!compact || columns.length===1) && (cell.variants.length>1?<button className="config-choice" aria-haspopup="dialog" onClick={()=>setSelected(row.id)} aria-label={`${row.name} · ${col.info.name} · ${t('Configuration')} · ${name}`}><SlidersHorizontal size={12}/>{config || (name===row.name?t('Default'):name)} ({cell.variants.length})</button>
            :config&&<small className="measured-configuration">{config}</small>)}
        </>;
      },
    };
    const measures=(grouped?details:[]).filter(axis=>axis.detail?.benchmarkId===col.info.id).map((axis):TableColumn<ComparisonRow>=>{
      const {id,label}=axis.detail!;
      const metric=col.benchmark!.metrics.find(item=>item.id===id);
      const category=col.benchmark!.categories.find(item=>'category:'+item.id===id);
      const description=metric?.description??category?.criterion;
      const direction=metric?.direction??'desc';
      return {
        id:'measure:'+axis.id,label:t(label),direction,
        details:description && <InfoTooltip label={name+' · '+t(label)} description={t(description)} detailsLabel={t('details')}/>,
        value:row=>metric ? row.results[col.info.id]?.provider.scores[id] : axis.value(byId.get(row.id)!)?.[0],
        winnerLabel:t(bestValueLabel(col.benchmark!,direction,metric)),
        render:row=>axis.display(byId.get(row.id)!),
      };
    });
    return {id:col.info.id,heading:link,span:1+measures.length,columns:[primary,...measures]};
  });
  const tableColumns=groups.flatMap(group=>group.columns);
  const current=tableColumns.find(column=>column.id===sort?.id);
  const direction=current && sort ? sort.direction : tableColumns[0].direction;
  const sortId=current?.id??tableColumns[0].id;
  const tie=(a:ComparisonRow,b:ComparisonRow)=>a.name.localeCompare(b.name);
  const {ordered}=tableComparison(filtered,tableColumns,sortId,direction,tie);
  const providers = ordered.filter(row=>coverage(row,chartColumns)>0).flatMap(row=>byId.get(row.id) ?? []);
  const product=rows.find(row=>row.id===selected);
  return <>
    <ResultsTable caption={`${comparison.track.name} ${t('Overview')}`} rows={filtered} columns={tableColumns}
      groups={grouped?groups:undefined} sortId={sortId} direction={direction} onSort={(id,direction)=>setSort({id,direction})} identity={`${trackId}:${layer}`} overview t={t} tie={tie}
      empty={t(completeOnly?'No products have results for every benchmark.':'No published results')}
      summary={<>{ordered.length} {t(ordered.length===1?'product':'products')} · {columns.length} {t(columns.length===1?'benchmark':'benchmarks')}
        {canCompact && <button className="toggle-measures" aria-expanded={!compact} onClick={()=>{
          if(sort?.id.startsWith('measure:'))setSort(null);
          setCompact(!compact);
        }}>{t(compact?'Show details':columns.length===1?'Hide extra columns':'Scores only')}</button>}
      </>}
      controls={partial && <>
          <button aria-pressed={!completeOnly} onClick={()=>setCompleteOnly(false)}>{t('All products')}</button>
          <button aria-pressed={completeOnly} onClick={()=>setCompleteOnly(true)}>{t('All benchmarks')}</button>
      </>}
      method={row=><MethodCell id={row.id} name={row.name} mode={byId.get(row.id)?.mode} tags={byId.get(row.id)?.tags} t={t} onOpen={()=>setSelected(row.id)}>
        {columns.length>1&&<small className="method-coverage">{coverage(row,columns)}/{columns.length} {t('benchmarks')}</small>}
      </MethodCell>}
    />
    {chartColumns.length>0 && (providers.length
      ? <Insights scopeControl={scopeControl} benchmark={{...profile,providers,providerCount:providers.length}} overview chartAxes={axes} onMetricsChange={ids=>{
        setMetricIds(ids);
        if(axes.some(axis=>axis.detail && ids.includes(axis.id)))setCompact(false);
        if(sort?.id.startsWith('measure:') && !ids.some(id=>'measure:'+id===sort.id))setSort(null);
      }} t={t}/>
      : <p id="charts" role="status">{t('No products have results for every benchmark.')}</p>)}
    {product&&<ProductDetails language={language} row={product} catalog={catalog} t={t} onClose={()=>setSelected(null)}
      onChoose={(benchmark,provider)=>setChoices(previous=>({...previous,[benchmark]:{...previous[benchmark],[product.id]:provider}}))}/>}
  </>;
}
