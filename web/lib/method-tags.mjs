export const methodTags = {
  api: { label: "API", group: "deployment" },
  local: { label: "Local", group: "deployment" },
  agent: { label: "Agent", group: "type" },
  subagent: { label: "Subagent", group: "type" },
};

function deploymentMode(mode) {
  const parts = mode.normalize("NFKC").toLowerCase().split(/[/·|]/)
    .map(part=>part.trim().replace(/[\s_-]+/g," "));
  const hosted = parts.some(label=>["api","hosted api","hosted","search api","remote","远程"].includes(label));
  const local = parts.some(label=>["local","self hosted","本地"].includes(label));
  if (hosted && local) throw new Error("Contradictory deployment labels: "+mode);
  if (hosted) return "api";
  if (local) return "local";
  // Older editions use Open source alone for the self-run implementation.
  return parts.some(label=>["open source","oss"].includes(label)) ? "local" : null;
}

// A recorded mode can describe a layout or a task rather than deployment.
// In that case the method registry supplies the reviewed tags for its aliases.
export function tagsForMethod(mode = "", tags = []) {
  const deployment = deploymentMode(mode);
  const resolved = new Set(tags);
  if (deployment) resolved.add(deployment);
  if (/^(native )?agent$/i.test(mode.trim())) resolved.add("agent");
  if (/^subagent$/i.test(mode.trim())) resolved.add("subagent");
  const groups = new Set();
  for (const tag of resolved) {
    if (!Object.hasOwn(methodTags, tag)) throw new Error("Unknown method tag: " + tag);
    const {group} = methodTags[tag];
    if (groups.has(group)) throw new Error("Conflicting method tags for " + group);
    groups.add(group);
  }
  return [...resolved];
}
