import { tagsForMethod } from "./method-tags.mjs";
import { canonicalVersion, compareVersions, type Catalog, type Provider, type Snapshot } from './results.ts';

// A provider alias can appear in multiple benchmarks and editions.
export function instanceId(resultId:string, providerId:string) {
  return [resultId,providerId].map(encodeURIComponent).join("/");
}

export function methodIdentity(catalog: Catalog, providerId: string) {
  const method = catalog.methods.find(method => method.providerIds.includes(providerId));
  if (!method) throw new Error(`Unknown method identity: ${providerId}`);
  return method;
}

export function currentMethodCount(catalog: Catalog, snapshots: Snapshot[]) {
  const ids = new Set<string>();
  const newest = [...snapshots].sort((a,b)=>compareVersions(b.version,a.version));
  for (const benchmark of catalog.benchmarks) {
    const latest = newest.find(s=>s.benchmarks.some(b=>b.id===benchmark.id));
    const result = latest?.benchmarks.find(b=>b.id===benchmark.id);
    for (const provider of result?.providers ?? []) ids.add(methodIdentity(catalog,provider.id).id);
  }
  return ids.size;
}

// Only the latest edition of each benchmark contributes to current coverage.
export function methodResults(catalog: Catalog, snapshots: Snapshot[], providerId: string) {
  const method = methodIdentity(catalog, providerId);
  return catalog.benchmarks.flatMap(benchmark => {
    const snapshot = snapshots.filter(s => s.benchmarks.some(b => b.id === benchmark.id))
      .sort((a,b) => compareVersions(a.version,b.version)).at(-1);
    const result = snapshot?.benchmarks.find(b => b.id === benchmark.id);
    return (result?.providers ?? []).filter(provider => method.providerIds.includes(provider.id)).map((provider: Provider) => ({
      benchmark, provider: {...provider, tags:tagsForMethod(provider.mode,method.tags)}, resultId: snapshot!.id, version: canonicalVersion(snapshot!.version),
    }));
  });
}
