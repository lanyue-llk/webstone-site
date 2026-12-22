"use client";

import DisclosureMenu from "./disclosure-menu";
import { ChevronDown } from "lucide-react";

type Props = {
  label: string;
  options: { id: string; label: string }[];
  selectedIds: string[];
  defaultIds: string[];
  requiredIds?: string[];
  onChange: (ids: string[]) => void;
  t: (text: string) => string;
};

export default function MetricSelector({ label, options, selectedIds, defaultIds, requiredIds = [], onChange, t }: Props) {
  return <DisclosureMenu className="metric-selector">
    <summary>{t(label)} <span>{selectedIds.length} / {options.length}</span><ChevronDown size={14} aria-hidden="true" /></summary>
    <div className="metric-selector-panel">
      <fieldset aria-label={t(label)}>
        <legend className="sr-only">{t(label)}</legend>
        {options.map(option => <label key={option.id}>
          <input type="checkbox" checked={selectedIds.includes(option.id)} disabled={requiredIds.includes(option.id)}
            onChange={event => onChange(event.currentTarget.checked
              ? [...selectedIds, option.id] : selectedIds.filter(id => id !== option.id))} />
          <span>{t(option.label)}</span>
        </label>)}
      </fieldset>
      <button type="button" onClick={() => onChange(defaultIds)}>{t("Reset metrics")}</button>
    </div>
  </DisclosureMenu>;
}
