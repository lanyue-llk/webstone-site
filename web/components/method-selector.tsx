"use client";

import { MethodTags } from "./method-label";
import { useState } from 'react';
import type { Provider } from '../lib/results';

const colors = ['#2149b8','#b54906','#117237','#873bb1','#b32257','#776100','#006d80','#543a25','#484184','#8c2828','#516726','#465362'];
export function methodColor(index: number) {
  return index < colors.length ? colors[index] : `hsl(${(index*137.508)%360} 58% 36%)`;
}
export default function MethodSelector({providers,hidden,onChange,t,coverage,products,colors: colorMap}: {
  providers: Pick<Provider,'id'|'name'|'tags'>[];hidden:string[];onChange:(ids:string[])=>void;t:(text:string)=>string;
  products?: boolean;coverage?: Record<string,string>;colors?:Record<string,string>;
}) {
  const [query,setQuery]=useState('');
  const displayName=(provider: Pick<Provider,'name'>)=>provider.name.split(' · ').map(t).join(' · ');
  const term=query.trim().toLowerCase();
  const matches=providers.filter(provider=>[provider.name,displayName(provider)].some(name=>name.toLowerCase().includes(term)));
  return <div className="method-selector">
    <label className="method-search">{t(products?'Find a product':'Find a method')}<input value={query} onChange={event=>setQuery(event.currentTarget.value)} type="search"/></label>
    <div className="method-selection-actions">
      <button disabled={!matches.length} onClick={()=>onChange(hidden.filter(id=>!matches.some(provider=>provider.id===id)))}>{t(term?'Select matches':'Select all')}</button>
      <button disabled={!matches.length} onClick={()=>onChange([...new Set([...hidden,...matches.map(provider=>provider.id)])])}>{t(term?'Clear matches':'Clear')}</button>
    </div>
    <div className="radar-legend" role="group" aria-label={t(products?'Products to compare':'Methods to compare')}>
      {matches.map(provider=><label key={provider.id} data-method={provider.id} style={{color:colorMap?.[provider.id]??methodColor(providers.findIndex(item=>item.id===provider.id))}}>
        <input type="checkbox" checked={!hidden.includes(provider.id)} onChange={event=>onChange(event.currentTarget.checked?hidden.filter(id=>id!==provider.id):[...hidden,provider.id])}/>
        <span>{displayName(provider)}<MethodTags tags={provider.tags} t={t}/>{coverage?.[provider.id]&&<small> · {coverage[provider.id]}</small>}</span>
      </label>)}
      {matches.length===0&&<p role="status">{t(products?'No matching products':'No matching methods')}</p>}
    </div>
  </div>;
}
