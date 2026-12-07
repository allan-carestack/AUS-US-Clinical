// ponytail: static sample list for the prototype; swap for the real modifier catalog.
export const MODIFIER_OPTIONS: { code: string; label: string }[] = [
  { code: 'GY', label: 'Item or service statutorily excluded, does not meet the definition of any Medicare benefit or, for non-Medicare insurers, is not a contract benefit' },
  { code: 'KX', label: 'Requirements specified in the medical policy have been met' },
  { code: '1P', label: 'Exclusion modifier due to medical reasons' },
  { code: '22', label: 'Increased Procedural Services' },
  { code: '23', label: 'Unusual Anesthesia' },
  { code: '24', label: 'Unrelated Evaluation and Management Service by the Same Physician during a Postoperative Period' },
  { code: '25', label: 'Significant, Separately Identifiable Evaluation and Management Service by the Same Physician on the Same Day of the Procedure or Other Service' },
  { code: '26', label: 'Professional Component' },
  { code: '27', label: 'Multiple Outpatient Hospital E/M Encounters on the Same Date' },
];
