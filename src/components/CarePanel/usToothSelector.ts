import { DENTAL_CODES, type DentalCode } from './dentalCodes';
import { useSyncExternalStore } from 'react';
import type { AlternatesConfig, IcdConfig } from '../ToothSelectorModal';

// ponytail: prototype-only switch so the popover can be compared as the US workflow (alternate codes, ICD codes, modifiers) and without it.
let usEnabled = false;
const listeners = new Set<() => void>();
export const setUsToothSelector = (on: boolean) => { usEnabled = on; listeners.forEach(l => l()); };
export const useUsToothSelector = () =>
  useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => usEnabled);
/** Read when a popover opens (not reactive): whether the US fields apply. */
export const usToothSelectorOn = () => usEnabled;

// ponytail: pre-fills are set per code when a clinic is onboarded; this stands in for that data in the prototype.
const PROTOTYPE_ICD: Record<string, IcdConfig> = {
  '526': { required: true, defaults: ['A001', 'A009'] },
  '536': { required: true, defaults: [] },
  '661': { required: true, defaults: ['K08.1'] },
};

// ponytail: stands in for the "validation rules" admin table: per code, an optional Message rule and Alternate Code rules (the code to suggest + its message).
const PROTOTYPE_ALTERNATES: Record<string, { message?: string; options: { code: string; hint: string }[] }> = {
  '311': {
    message: 'Uncomplicated extraction covers a tooth removed without flap or bone removal. Per the provider\'s discretion, please amend the chart note appropriately.',
    options: [
      { code: '314', hint: 'If bone had to be removed to extract the tooth, please choose a more appropriate alternative per the provider\'s discretion.' },
      { code: '316', hint: 'If a flap or soft tissue work was needed, please choose a more appropriate alternative per the provider\'s discretion.' },
      { code: '322', hint: 'Only a residual root was removed, which should not be reported as an uncomplicated extraction.' },
    ],
  },
  '531': {
    options: [
      { code: '521', hint: 'Anterior teeth should be reported with the anterior composite code. Per the provider\'s discretion, please choose a more appropriate alternative.' },
    ],
  },
};

/** ICD field settings for a code, or undefined when it needs none (the field is hidden). Only in the US tooth selector. */
export function icdConfigFor(code: DentalCode): IcdConfig | undefined {
  if (!usEnabled) return undefined;
  const proto = PROTOTYPE_ICD[code.code];
  const required = !!code.icdRequired || !!proto?.required;
  const defaults = proto?.defaults ?? [];
  return required || defaults.length ? { required, defaults } : undefined;
}

/**
 * Alternate-code rules for a code (US tooth selector only). Swapping happens in place, so only
 * alternates that ask for the same fields as the code are offered.
 */
export function alternatesFor(code: DentalCode): AlternatesConfig | undefined {
  const rule = usEnabled ? PROTOTYPE_ALTERNATES[code.code] : undefined;
  if (!rule) return undefined;
  const title = (c: DentalCode) => `${c.code} - ${c.description}`;
  const options = rule.options.flatMap(o => {
    const alt = DENTAL_CODES.find(c => c.code === o.code);
    return alt && alt.requires === code.requires && alt.area === code.area ? [{ code: alt.code, title: title(alt), hint: o.hint }] : [];
  });
  return options.length ? { message: rule.message, options: [{ code: code.code, title: title(code) }, ...options] } : undefined;
}
