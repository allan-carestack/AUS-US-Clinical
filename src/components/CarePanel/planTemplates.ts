import { DENTAL_CODES } from './dentalCodes';

export interface PlanTemplateCode {
  code: string;
  fee: number;
}

export interface PlanTemplatePhase {
  name: string;
  codes: PlanTemplateCode[];
}

export interface PlanTemplate {
  /** Matches the treatment-plan ChipDef id. */
  id: string;
  title: string;
  phases: PlanTemplatePhase[];
}

// ponytail: mock templates; swap for backend-provided ones when they exist.
export const PLAN_TEMPLATES: Record<string, PlanTemplate> = {
  'implant-tx': {
    id: 'implant-tx',
    title: 'Implant Tx',
    phases: [
      { name: 'Assessment', codes: [
        { code: '011', fee: 65 },
        { code: '037', fee: 320 },
        { code: '684', fee: 450 },
      ] },
      { name: 'Surgery', codes: [
        { code: '234', fee: 780 },
        { code: '661', fee: 2200 },
        { code: '688', fee: 180 },
      ] },
      { name: 'Restoration', codes: [
        { code: '663', fee: 950 },
        { code: '665', fee: 620 },
        { code: '666', fee: 1850 },
      ] },
    ],
  },
  'hygiene-tx': {
    id: 'hygiene-tx',
    title: 'Hygiene Tx',
    phases: [
      { name: 'Examination', codes: [
        { code: '012', fee: 65 },
        { code: '022', fee: 38 },
      ] },
      { name: 'Hygiene visit', codes: [
        { code: '111', fee: 110 },
        { code: '115', fee: 45 },
        { code: '071', fee: 40 },
      ] },
    ],
  },
  'perio-tx': {
    id: 'perio-tx',
    title: 'Perio Tx',
    phases: [
      { name: 'Assessment', codes: [
        { code: '221', fee: 85 },
        { code: '026', fee: 95 },
      ] },
      { name: 'Active therapy', codes: [
        { code: '250', fee: 240 },
        { code: '250', fee: 240 },
        { code: '250', fee: 240 },
        { code: '250', fee: 240 },
      ] },
      { name: 'Maintenance', codes: [
        { code: '114', fee: 95 },
        { code: '012', fee: 65 },
      ] },
    ],
  },
};

/** "661 - Implant body — first stage surgery", the same shape plan table rows use. */
export const templateCodeLabel = (code: string) => {
  const d = DENTAL_CODES.find((c) => c.code === code)?.description;
  return d ? `${code} - ${d}` : code;
};

/** What the plan table will still ask the clinician for once the code is added. */
export const codeHint = (code: string) => {
  switch (DENTAL_CODES.find((c) => c.code === code)?.requires) {
    case 'tooth': return 'Tooth required';
    case 'surface': return 'Tooth & surface required';
    case 'area': return 'Tooth & area required';
    default: return null;
  }
};

export const formatFee =(n: number) =>
  `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
