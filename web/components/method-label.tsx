import type { CSSProperties, ReactNode } from 'react';
import { ArrowUpRight, ChevronRight } from 'lucide-react';
import { providerColors } from '../lib/presentation';

import { methodTags } from '../lib/method-tags.mjs';
import type { Provider, MethodTag } from '../lib/results';

function splitMethod(name: string) {
  const separator = name.includes(' · ') ? ' · ' : ' + ';
  const [product,...parts] = name.split(separator);
  const detail = parts.join(separator);
  return {product, detail:/not disclosed/i.test(detail) ? '' : detail};
}

export function methodCaption(provider: Provider, product: string, track: string, t: (text:string)=>string) {
  const {name} = provider;
  if (name === product) return "";
  const {detail} = splitMethod(name);
  // Some catalog labels include a deployment qualifier absent from the measured name.
  const prefix = name.startsWith(product+' ') ? product : product.replace(/ \([^)]+\)$/, '');
  const suffix = name.startsWith(prefix+' ') ? name.slice(prefix.length+1) : '';
  if (track === 'webfetch-api') return t(detail);
  if (track === 'captcha') return '';
  if (track === 'webextract') return t((detail || suffix).replace(/^Open source \/ /,''));
  if (track === 'websearch') return t(detail || name.split(' / ')[1] || '');
  if (track === 'browser-use' && name !== product && !suffix) return detail || name;
  if (/^(?:v?\d|nightly |Beta\b)/i.test(suffix)) return suffix.split(' · ').map(t).join(' · ');
  return t(detail);
}

export function MethodTags({tags, t}: {tags?: MethodTag[]; t:(text:string)=>string}) {
  return tags?.map(tag => <span key={tag} className="method-tag" data-tag={tag}>{t(methodTags[tag].label)}</span>);
}

function MethodLabel({name,t,children,tags,note}:{name:string;note?:string;t:(text:string)=>string;children?:ReactNode;tags?:MethodTag[]}) {
  const {product,detail}=splitMethod(name);
  const subtitle=t(detail);
  return <span className="provider-label" title={name}>
    <span className="method-title"><strong>{product}</strong><MethodTags tags={tags} t={t}/></span>
    {(subtitle || note) && <small className={note ? 'execution-caption' : undefined}>
      {subtitle}{note && <sub>{note}</sub>}
    </small>}
    {children}
  </span>;
}

type CellProps = {
  id: string;
  name: string;
  tags?: MethodTag[];
  mode?: string;
  project?: string;
  onOpen: () => void;
  children?: ReactNode;
  t: (text: string) => string;
};

export default function MethodCell({id,name,tags,mode,project,onOpen,children,t}: CellProps) {
  const note = mode==='Subagent' ? t('Subagent') : undefined;
  const identity = <>
    <span className={`provider-mark ${id}`} style={{'--provider-color':providerColors[id] ?? '#64748b'} as CSSProperties} aria-hidden="true">{name[0]}</span>
    <MethodLabel name={name} note={note} tags={tags} t={t}>{children}</MethodLabel>
  </>;
  const accessibleName = [name,...(tags ?? []).map(tag=>t(methodTags[tag].label)),note].filter(Boolean).join(" · ");
  const action = project ? t('Method details') : t('Tested configurations');
  return <div className="provider-cell">
    {project && <a className="provider-name provider-link" href={project} target="_blank" rel="noopener noreferrer"
      aria-label={`${accessibleName} ${t('project')} (${t('opens in a new tab')})`}>
      {identity}<ArrowUpRight className="provider-external" size={12} aria-hidden="true"/>
    </a>}
    <button type="button" className={project ? 'method-open' : 'provider-name method-open'}
      aria-label={`${accessibleName} · ${action}`} aria-haspopup="dialog" onClick={onOpen}>
      {!project && identity}
      <ChevronRight size={15} aria-hidden="true"/>
    </button>
  </div>;
}
