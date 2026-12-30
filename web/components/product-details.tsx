"use client";

import MethodReports from "./method-reports";
import type { Language } from "../lib/i18n";
import { MethodTags } from "./method-label";
import ResultDialog from "./result-dialog";
import {canonicalVersion, formatMeasurement, type Catalog} from '../lib/results';
import {instanceId,methodIdentity} from '../lib/methods';
import {benchmarkHref} from '../lib/overview';
import {evaluationSource} from '../lib/evaluation-source';
import type {ComparisonRow} from '../lib/track-comparison';
import EvaluationSource from './evaluation-source';

type Props = {
  language: Language; row: ComparisonRow; catalog: Catalog; t: (text:string)=>string;
  onChoose: (benchmark:string,provider:string)=>void; onClose: ()=>void;
};

export default function ProductDetails({language,row,catalog,t,onChoose,onClose}:Props) {
  const cells = Object.values(row.results);
  return <ResultDialog className="method-dialog product-dialog" title={row.name} closeLabel={t("Close details")} onClose={onClose}>
    <div className="method-identity">{t('Product ID')} · <code>{row.id}</code></div>
    {cells.some(cell=>cell.variants.length>1)&&<p>{t('Choose a configuration for each benchmark. The table and charts start with the first scored configuration in the catalog.')}</p>}
    {cells.map(({column,provider,variants})=>{
      const {info,snapshot,metric}=column;
      const version=canonicalVersion(snapshot!.version);
      return <fieldset key={info.id} className="method-history">
        <legend><a href={`${benchmarkHref(info.id)}&version=${version}&metric=${metric.id}`}>{info.name} · {version}</a></legend>
        <span>{t(metric.label)}</span>
        <ul>{variants.map(item=>{
          const source=evaluationSource(snapshot!.id,item.id);
          const value=item.scores[metric.id];
          return <li key={item.id}>
            <label>
              {variants.length>1&&<input type="radio" name={info.id} checked={provider.id===item.id} disabled={typeof value!=='number'} onChange={()=>onChoose(info.id,item.id)}/>}
              <strong>{item.name.split(' · ').map(t).join(' · ')}<MethodTags tags={item.tags} t={t}/></strong>
              <b>{formatMeasurement(value,metric)}</b>
            </label>
            <div>{t('Method ID')} · <code>{methodIdentity(catalog,item.id).id}</code></div>
            <div>{t('Test instance ID')} · <code>{instanceId(snapshot!.id,item.id)}</code></div>
            <div><a href={catalog.providerUrls[item.id]} target="_blank" rel="noreferrer">{t('project')}</a></div>
            <MethodReports resultId={snapshot!.id} providerId={item.id} language={language} t={t} />
            {source&&<EvaluationSource source={source} t={t}/>}
          </li>;
        })}</ul>
      </fieldset>;
    })}
  </ResultDialog>;
}
