"use client";

import MethodReports from "./method-reports";
import type { Language } from "../lib/i18n";
import { MethodTags } from "./method-label";
import ResultDialog from "./result-dialog";
import {canonicalVersion, formatMeasurement, type Catalog} from '../lib/results';
import {instanceId} from '../lib/methods';
import {benchmarkHref} from '../lib/overview';
import {evaluationSource} from '../lib/evaluation-source';
import type {ComparisonRow} from '../lib/track-comparison';
import EvaluationSource from './evaluation-source';

type Props = {
  language: Language; row: ComparisonRow; catalog: Catalog; t: (text:string)=>string;
  onClose: ()=>void;
};

export default function ProductDetails({language,row,catalog,t,onClose}:Props) {
  const cells = Object.values(row.results);
  return <ResultDialog className="method-dialog product-dialog" title={row.name} closeLabel={t("Close details")} onClose={onClose}>
    <div className="method-identity">{t('Product ID')} · <code>{row.productId}</code></div>
    {cells.map(({column,provider:item})=>{
      const {info,snapshot,metric}=column;
      const version=canonicalVersion(snapshot!.version);
      const source=evaluationSource(snapshot!.id,item.id);
      const value=item.scores[metric.id];
      return <fieldset key={info.id} className="method-history">
        <legend><a href={`${benchmarkHref(info.id)}&version=${version}&metric=${metric.id}`}>{info.name} · {version}</a></legend>
        <span>{t(metric.label)}</span>
        <ul><li>
            <label>
              <strong>{item.name.split(' · ').map(t).join(' · ')}<MethodTags tags={item.tags} t={t}/></strong>
              <b>{formatMeasurement(value,metric)}</b>
            </label>
            <div>{t('Method ID')} · <code>{row.id}</code></div>
            <div>{t('Test instance ID')} · <code>{instanceId(snapshot!.id,item.id)}</code></div>
            <div><a href={catalog.providerUrls[item.id]} target="_blank" rel="noreferrer">{t('project')}</a></div>
            <MethodReports resultId={snapshot!.id} providerId={item.id} language={language} t={t} />
            {source&&<EvaluationSource source={source} t={t}/>}
          </li></ul>
      </fieldset>;
    })}
  </ResultDialog>;
}
