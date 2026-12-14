import { useState, useRef, useMemo, useEffect, useLayoutEffect } from 'react';
import styles from './index.module.css';
import Button from '../Button';
import { Label } from '../Label';
import { Radio, RadioGroup } from '../Radio';
import { Select, SelectTrigger, SelectContent, SelectItem } from '../Select';
import { Tabs, TabsList, TabsTab } from '../Tabs';
import { NoteToolbar, NoteFooter } from './CareNoteParts';
import { Combobox, ComboboxInput, ComboboxItem, ComboboxEmpty } from '../Combobox';
import { Combobox as BaseCombobox } from '@base-ui/react/combobox';
import { ScrollArea, ScrollAreaViewport, ScrollAreaContent, ScrollAreaScrollbar, ScrollAreaThumb } from '../ScrollArea';
import scrollAreaStyles from '../ScrollArea/index.module.css';
import { Popover, PopoverTrigger, PopoverContent } from '../Popover';
import { ToothSelectorPopover } from '../ToothSelectorModal';
import { alternatesFor, icdConfigFor, usToothSelectorOn, useUsToothSelector } from './usToothSelector';
import { SlideoutTip, useSlideoutHint } from './SlideoutTip';
import { Tag } from '../Tag';
import { Tooltip } from '../Tooltip';
import { Kbd, KbdGroup } from '../Kbd';
import { PlusIcon, InfoOutlineIcon, InfoSolidIcon, EditIcon, OpenPanelIcon } from '../Icon';
import { DatePicker } from '../DatePicker';
import { Select as BaseSelect } from '@base-ui/react/select';
import { PROCEDURE_CHIPS, PLAN_AND_EXPLOSION_CHIPS, CONDITION_CHIPS, CARE_PANELS, CHIP_LEGEND, type ChipDef } from './data';
import { DENTAL_CODES, type DentalCode } from './dentalCodes';
import aiScribeIcon from '../../assets/ai-scribe-icon.svg';

export type { ChipDef, ChipKind, ToothRequirement } from './data';

export type TxType = 'proposed' | 'completed';
export type CarePanelTab = 'new' | 'existing';

function chipsForTab(tab: CarePanelTab): ChipDef[] {
  return [
    ...(tab === 'existing' ? CONDITION_CHIPS : []),
    ...PROCEDURE_CHIPS,
    ...(tab === 'new' ? PLAN_AND_EXPLOSION_CHIPS : []),
  ];
}

const TAB_LABELS: Record<CarePanelTab, string> = {
  new: 'New Treatment',
  existing: 'Existing',
};

const TX_TYPE_LABELS: Record<TxType, string> = {
  proposed: 'Proposed',
  completed: 'Completed',
};

/** US care panel: one Tx Type row replaces the New Treatment / Existing tabs. */
type UsStatus = 'planned' | 'existing' | 'completed';
const US_STATUS_LABELS: Record<UsStatus, string> = { planned: 'Planned', existing: 'Existing', completed: 'Completed' };

/** How long the change notice stays readable before fading out. */
const CHANGE_NOTICE_MS = 800;
const CHANGE_NOTICE_EXIT_MS = 160;

export interface CarePanelSelectionContext {
  tab: CarePanelTab;
  txType: TxType;
}

export interface CarePanelProps {
  /** Chip id currently armed (chip-first flow, waiting for a tooth click). */
  armedChipId?: string;
  /** Procedure-code catalog for the +Code search. Defaults to the bundled list. */
  codes?: DentalCode[];
  /** `input` is set when the chip's tooth/surface came from the popover, so the row needs no further input. */
  onChipSelect: (chip: ChipDef, context: CarePanelSelectionContext, input?: CodeInput) => void;
  onCodeSelect?: (code: DentalCode, context: CarePanelSelectionContext, input?: CodeInput) => void;
  /** Olive treatment-plan template chip clicked. */
  onTreatmentPlanSelect?: (chip: ChipDef) => void;
  /** True when the tooth/surface already picked on the odontogram can fill this code's required fields, so +Code skips its popover. */
  usesArmedSelection?: (code: DentalCode) => boolean;
  /** Teeth armed on the odontogram; +Code's popover opens with them already chosen. */
  armedTeeth?: string[];
  /** Turn the Shift+N shortcut off (e.g. while another workspace owns it). Defaults to on. */
  codeShortcut?: boolean;
  /** The split button's slideout half: open the Add Treatment slideout. */
  onOpenSlideout?: () => void;
}

export type { DentalCode } from './dentalCodes';

/** Required-field input collected in the popover next to a +Code list item. */
export interface CodeInput {
  /** Tooth id, or area preset id for `requires: 'area'` codes. */
  thArea: string;
  /** Surface letters (e.g. "MOD"); empty unless the code requires a surface. */
  surface: string;
  /** ICD codes entered in the popover (not stored on the row yet). */
  icd?: string[];
  /** Modifiers entered in the popover (not stored on the row yet). */
  modifiers?: string[];
}

interface Appointment {
  id: string;
  /** Date of service, e.g. 12/15/2025 — shown in meta DOS (no time). */
  dos: string;
  /** Time window paired with DOS in the dropdown headline. */
  timeRange: string;
  providerId: string;
  providerName: string;
  locationId: string;
  locationName: string;
  room: string;
}

const APPOINTMENTS: Appointment[] = [
  {
    id: 'appt-1',
    dos: '12/15/2025',
    timeRange: '11:30 AM-12:45 PM',
    providerId: 'GMMG',
    providerName: 'MEHTA, GIREESH',
    locationId: 'MALL',
    locationName: 'Celebration Mallory Clinic',
    room: 'VISHNU 2',
  },
  {
    id: 'appt-2',
    dos: '09/29/2025',
    timeRange: '03:00 PM-04:00 PM',
    providerId: 'ALNABR',
    providerName: 'Abraham, Allan',
    locationId: 'MALL',
    locationName: 'Celebration Mallory Clinic',
    room: 'VISHNU 2',
  },
  {
    id: 'appt-3',
    dos: '08/18/2025',
    timeRange: '06:00 AM-07:00 AM',
    providerId: 'ABCD',
    providerName: 'B., Aryamol',
    locationId: 'MALL',
    locationName: 'Celebration Mallory Clinic',
    room: 'hamna Dentals',
  },
  {
    id: 'appt-4',
    dos: '04/20/2025',
    timeRange: '06:00 AM-06:30 AM',
    providerId: 'YOHA',
    providerName: 'Trial, Yohanan',
    locationId: 'GTHM',
    locationName: 'Gotham City',
    room: 'Batman',
  },
  {
    id: 'appt-5',
    dos: '04/20/2025',
    timeRange: '06:30 AM-07:00 AM',
    providerId: 'YOHA',
    providerName: 'Trial, Yohanan',
    locationId: 'GTHM',
    locationName: 'Gotham City',
    room: 'Batman',
  },
];

function appointmentHeadline(a: Appointment) {
  return `${a.dos} - ${a.timeRange}`;
}

function appointmentDetail(a: Appointment) {
  return `${a.providerId}: ${a.providerName} - ${a.locationId} : ${a.locationName} - ${a.room}`;
}

/** Display MM/DD/YYYY from an ISO YYYY-MM-DD value. */
function formatDosDisplay(iso: string) {
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  return `${m}/${d}/${y}`;
}

/** Parse MM/DD/YYYY (appointment DOS) into ISO YYYY-MM-DD. */
function parseDosToIso(display: string) {
  const [m, d, y] = display.split('/');
  if (!y || !m || !d) return display;
  return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
}

interface MetaSelectItem {
  value: string;
  label: string;
}

function MetaCardFace({
  label,
  value,
  editable,
  required = false,
}: {
  label: string;
  value: string;
  editable: boolean;
  required?: boolean;
}) {
  return (
    <>
      <span className={styles.MetaCardLabel}>
        {label}
        {required ? (
          <span className={styles.MetaCardRequired} aria-hidden="true"> *</span>
        ) : null}
      </span>
      <span className={styles.MetaCardValueRow}>
        <span className={styles.MetaCardValue}>{value}</span>
        {editable ? (
          <EditIcon className={styles.MetaCardIcon} aria-hidden="true" />
        ) : null}
      </span>
    </>
  );
}

function MetaSelectCard({
  label,
  value,
  items,
  onValueChange,
  className,
  readOnly = false,
  required = false,
  'aria-label': ariaLabel,
}: {
  label: string;
  value: string;
  items: MetaSelectItem[];
  onValueChange: (value: string) => void;
  className?: string;
  readOnly?: boolean;
  required?: boolean;
  'aria-label': string;
}) {
  const display = items.find(i => i.value === value)?.label ?? value;

  if (readOnly) {
    return (
      <div className={[styles.MetaItem, className].filter(Boolean).join(' ')}>
        <div className={[styles.MetaCard, styles.MetaCardReadonly].join(' ')}>
          <MetaCardFace label={label} value={display} editable={false} required={required} />
        </div>
      </div>
    );
  }

  return (
    <div className={[styles.MetaItem, className].filter(Boolean).join(' ')}>
      <Select
        items={items}
        value={value}
        onValueChange={v => onValueChange(v as string)}
      >
        <BaseSelect.Trigger
          className={styles.MetaCard}
          aria-label={ariaLabel}
          aria-required={required || undefined}
        >
          <MetaCardFace label={label} value={display} editable required={required} />
        </BaseSelect.Trigger>
        <SelectContent align="start">
          {items.map(item => (
            <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function MetaDateCard({
  label,
  value,
  onChange,
  className,
  readOnly = false,
  required = false,
  'aria-label': ariaLabel,
}: {
  label: string;
  value: string;
  onChange: (iso: string) => void;
  className?: string;
  readOnly?: boolean;
  required?: boolean;
  'aria-label': string;
}) {
  const display = formatDosDisplay(value);

  if (readOnly) {
    return (
      <div className={[styles.MetaItem, className].filter(Boolean).join(' ')}>
        <div className={[styles.MetaCard, styles.MetaCardReadonly].join(' ')}>
          <MetaCardFace label={label} value={display} editable={false} required={required} />
        </div>
      </div>
    );
  }

  return (
    <div className={[styles.MetaItem, className].filter(Boolean).join(' ')}>
      <DatePicker value={value} onValueChange={onChange}>
        <button
          type="button"
          className={styles.MetaCard}
          aria-label={ariaLabel}
          aria-required={required || undefined}
        >
          <MetaCardFace label={label} value={display} editable required={required} />
        </button>
      </DatePicker>
    </div>
  );
}

const TREATING_DENTISTS = [
  { id: 'dr-john', label: 'Dr. John' },
  { id: 'dr-smith', label: 'Dr. Smith' },
];

const LOCATIONS = [
  { id: 'CBO', label: 'CBO' },
  { id: 'MALL', label: 'MALL' },
  { id: 'GTHM', label: 'GTHM' },
];

const PROVIDERS = [
  { id: 'dr-john', label: 'Dr. John' },
  { id: 'dr-smith', label: 'Dr. Smith' },
  { id: 'ALNABR', label: 'ALNABR' },
  { id: 'GMMG', label: 'GMMG' },
  { id: 'ABCD', label: 'ABCD' },
  { id: 'YOHA', label: 'YOHA' },
];

const chipClass: Record<ChipDef['kind'], string> = {
  procedure: styles.chipProcedure,
  condition: styles.chipCondition,
  'treatment-plan': styles.chipTreatmentPlan,
  explosion: styles.chipExplosion,
};

function Chip({
  chip,
  armed,
  onSelect,
  statusPulse,
  pulseIndex = 0,
}: {
  chip: ChipDef;
  armed: boolean;
  onSelect: (chip: ChipDef, anchor: HTMLElement) => void;
  statusPulse?: boolean;
  pulseIndex?: number;
}) {
  // Explosion codes are visually part of the palette but not wired up to any behavior yet.
  // Treatment-plan chips open their template instead of charting a code.
  const disabled = chip.kind === 'explosion';
  return (
    <button
      type="button"
      className={[
        styles.Chip,
        chipClass[chip.kind],
        armed ? styles.chipArmed : '',
        statusPulse ? styles.chipStatusPulse : '',
      ].join(' ')}
      style={statusPulse ? { animationDelay: `${pulseIndex * 20}ms` } : undefined}
      disabled={disabled}
      aria-pressed={armed}
      onClick={(e) => onSelect(chip, e.currentTarget)}
    >
      <span className={styles.ChipLabel}>{chip.label}</span>
    </button>
  );
}

function Legend() {
  return (
    <div className={styles.Legend}>
      {CHIP_LEGEND.map(item => (
        <div key={item.kind} className={styles.LegendRow}>
          <span className={styles.LegendSwatch} style={{ background: `var(--${legendColor(item.kind)}-10)`, borderColor: `var(--${legendColor(item.kind)}-20)` }} />
          <div className={styles.LegendText}>
            <span className={styles.LegendLabel}>{item.label}</span>
            <span className={styles.LegendDescription}>{item.description}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function legendColor(kind: ChipDef['kind']) {
  return { procedure: 'green', condition: 'orange', 'treatment-plan': 'olive', explosion: 'red' }[kind];
}

function HighlightMatch({ text, query }: { text: string; query: string }) {
  if (!query) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <strong>{text.slice(idx, idx + query.length)}</strong>
      {text.slice(idx + query.length)}
    </>
  );
}

const CODE_MORPH_MS = 220;

export function CodeSearch({
  codes = DENTAL_CODES,
  active,
  onSelect,
  usesArmedSelection,
  armedTeeth = [],
  extras = [],
  onChipPick,
  onClose,
  onOpenSlideout,
  onSlideoutHint,
  primarySplit,
  header,
}: {
  codes?: DentalCode[];
  /** Name-only rows listed after the dental codes: explosion codes (not wired up yet) or conditions. */
  extras?: ChipDef[];
  /** A condition row was picked; same as clicking its chip. */
  onChipPick?: (chip: ChipDef, anchor: HTMLElement) => void;
  /** When false, close the results popup immediately (reverse morph). */
  active: boolean;
  onSelect: (code: DentalCode, input?: CodeInput) => void;
  usesArmedSelection?: (code: DentalCode) => boolean;
  armedTeeth?: string[];
  onClose: () => void;
  /** Set where +Code is a split button: adds the "Looking for the slideout?" tip to the list footer. */
  onOpenSlideout?: () => void;
  /** The tip's preview was clicked: the search closes, and this points at the slideout half of the split button. */
  onSlideoutHint?: () => void;
  /** The split button is a primary one (Tx planner): the tip's preview shows it that way. */
  primarySplit?: boolean;
  /** Pinned to the top of the dropdown, above the scrolling list (e.g. the Tx Type radios). */
  header?: React.ReactNode;
}) {
  const [inputValue, setInputValue] = useState('');
  // The stagger-in only plays on open; rows that mount while typing appear at once.
  const [intro, setIntro] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setIntro(false), 450);
    return () => clearTimeout(t);
  }, []);
  // Code awaiting its required fields, with the list item the popover anchors to.
  const [pending, setPending] = useState<{ code: DentalCode; anchor: Element } | null>(null);
  // Start closed so Base UI can apply data-starting-style; open a frame later so the list appears with the field.
  const [popupOpen, setPopupOpen] = useState(false);
  const skipInputUpdateRef = useRef(false);
  const processingRef = useRef(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!active) {
      setPopupOpen(false);
      return;
    }
    const t = requestAnimationFrame(() => setPopupOpen(true));
    return () => cancelAnimationFrame(t);
  }, [active]);

  useEffect(() => {
    if (!active) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (wrapperRef.current?.contains(target)) return;
      if (target.closest('[role="listbox"], [data-code-input-popup], [data-tooth-selector-popup], [data-slideout-tip], [data-keep-code-search]')) return;
      onClose();
    };
    document.addEventListener('mousedown', handleMouseDown);
    return () => document.removeEventListener('mousedown', handleMouseDown);
  }, [active, onClose]);

  // Dental codes first, then the extras (name only: no code number or short name).
  const rows = useMemo(
    () => [
      ...codes.map(code => ({ value: `${code.code} - ${code.description}`, code, chip: undefined })),
      ...extras.map(chip => ({ value: chip.label, code: undefined, chip })),
    ],
    [codes, extras],
  );

  const filtered = useMemo(() => {
    if (!inputValue) return rows;
    const q = inputValue.toLowerCase();
    return rows.filter(({ code, value }) => code
      ? code.code.includes(q) || code.description.toLowerCase().includes(q) || code.shortName?.toLowerCase().includes(q)
      : value.toLowerCase().includes(q));
  }, [inputValue, rows]);

  const codeLabels = useMemo(() => rows.map(r => r.value), [rows]);

  const handleInputKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  };

  return (
    <div ref={wrapperRef} className={styles.CodeSearchRoot}>
      <Combobox
        open={popupOpen}
        onOpenChange={() => {}}
        inputValue={inputValue}
        onInputValueChange={val => {
          if (skipInputUpdateRef.current) {
            skipInputUpdateRef.current = false;
            return;
          }
          // Picking an item makes Base UI write its label into the input; keep the
          // search text instead so the list (and the popover's anchor item) stays put.
          if (codeLabels.includes(val)) return;
          setInputValue(val);
        }}
        items={codeLabels}
        filter={null}
        autoHighlight
        value={null}
        onValueChange={(val) => {
          if (typeof val !== 'string' || processingRef.current) return;
          processingRef.current = true;
          queueMicrotask(() => { processingRef.current = false; });
          const code = codes.find(c => `${c.code} - ${c.description}` === val);
          if (!code) {
            const chip = extras.find(c => c.kind === 'condition' && c.label === val);
            const at = document.querySelector<HTMLElement>('[role="option"][data-highlighted]');
            if (chip && at) {
              // A condition that needs a tooth or surface opens a popover anchored to this row, so keep the
              // search text (and the row) in place, as for codes with required fields.
              if (chip.requires === 'none') { skipInputUpdateRef.current = true; setInputValue(''); }
              onChipPick?.(chip, at);
            }
            return;
          }
          if (code.requires === 'none' || usesArmedSelection?.(code)) {
            skipInputUpdateRef.current = true;
            setInputValue('');
            onSelect(code);
            return;
          }
          // Required fields: ask in a popover beside the item instead of adding a row.
          const anchor = document.querySelector('[role="option"][data-highlighted]');
          if (!anchor) return;
          setPending({ code, anchor });
        }}
      >
        <ComboboxInput
          placeholder={{ explosion: 'Search by code or explosion code', condition: 'Search by code or condition' }[extras[0]?.kind as string] ?? 'Search by code'}
          aria-label="Search dental codes"
          className={styles.CodeSearchInput}
          autoFocus={active}
          onKeyDown={handleInputKeyDown}
        />
        <BaseCombobox.Portal>
          <BaseCombobox.Positioner sideOffset={4} className={styles.CodeSearchPositioner}>
            <BaseCombobox.Popup className={[styles.CodeSearchPopup, intro ? styles.CodeSearchIntro : ''].join(' ')}>
              {header && <div className={styles.CodeSearchHeader} data-keep-code-search>{header}</div>}
              <ScrollArea className={styles.CodeSearchScroll}>
                <ScrollAreaViewport>
                  <ScrollAreaContent className={scrollAreaStyles.BoundedContent}>
                    <BaseCombobox.List className={styles.CodeSearchList}>
                      {filtered.map(({ value, code, chip }, i) => (
                        // Explosion codes aren't wired up yet: they're listed as designed, and picking one does nothing.
                        <ComboboxItem key={value} value={value}>
                          <span className={styles.CodeRow} style={{ '--i': Math.min(i, 9) } as React.CSSProperties}>
                            <span className={styles.CodeRowMain}>
                              {code && <span className={styles.CodeBadge}><HighlightMatch text={code.code} query={inputValue} /></span>}
                              <span className={styles.CodeDesc}>
                                <HighlightMatch text={code ? code.description : value} query={inputValue} />
                              </span>
                              {code?.shortName && <span className={styles.CodeShort}><HighlightMatch text={code.shortName} query={inputValue} /></span>}
                            </span>
                            <span className={styles.CodeTag}>
                              <span className={[styles.CodeTagDot, code ? styles.CodeTagDotCode : chip?.kind === 'condition' ? styles.CodeTagDotCond : styles.CodeTagDotExp].join(' ')} />
                              {code ? 'Code' : chip?.kind === 'condition' ? 'Condition' : 'Exp code'}
                            </span>
                          </span>
                        </ComboboxItem>
                      ))}
                      <ComboboxEmpty>No matching codes</ComboboxEmpty>
                    </BaseCombobox.List>
                  </ScrollAreaContent>
                </ScrollAreaViewport>
                <ScrollAreaScrollbar>
                  <ScrollAreaThumb />
                </ScrollAreaScrollbar>
              </ScrollArea>
              {onOpenSlideout && <SlideoutTip primary={primarySplit} typing={!!inputValue} onTry={() => { onClose(); onSlideoutHint?.(); }} />}
            </BaseCombobox.Popup>
          </BaseCombobox.Positioner>
        </BaseCombobox.Portal>
      </Combobox>
      {pending && (() => {
        const { code, anchor } = pending;
        const label = `${code.code} - ${code.description}`;
        // An alternate picked in the popover is added in place of the code that was searched.
        const submit = (input: CodeInput, more = false, alternate?: string) => {
          if (!more) {
            setPending(null);
            setInputValue('');
          }
          onSelect((alternate && DENTAL_CODES.find(c => c.code === alternate)) || code, input);
        };
        const focusSearch = () => document.querySelector<HTMLElement>('input[aria-label="Search dental codes"]');
        const dismiss = (open: boolean) => { if (!open) setPending(null); };
        const needsSurface = code.requires === 'surface';
        return (
          <ToothSelectorPopover
            open
            onOpenChange={dismiss}
            anchor={anchor}
            side="overlay"
            finalFocus={focusSearch}
            allowMore
            icd={icdConfigFor(code)}
            alternates={alternatesFor(code)}
            modifiers={usToothSelectorOn()}
            onCommit={(t, sf, more, icd, x) => submit({ thArea: t, surface: sf, icd, modifiers: x.modifiers }, more, x.code)}
            title={label}
            requiresSurface={needsSurface}
            area={code.requires === 'area' ? (code.area ?? 'quadrant') : undefined}
            toothId={armedTeeth[armedTeeth.length - 1] ?? ''}
            queueIds={armedTeeth.slice(0, -1)}
            surfaceLetters=""
          />
        );
      })()}
    </div>
  );
}

export function CarePanel({ armedChipId, codes, onChipSelect, onCodeSelect, onTreatmentPlanSelect, usesArmedSelection, armedTeeth, codeShortcut = true, onOpenSlideout }: CarePanelProps) {
  const us = useUsToothSelector();
  const [tab, setTab] = useState<CarePanelTab>('new');
  const [usView, setUsView] = useState<'panel' | 'notes'>('panel');
  const notes = us && usView === 'notes';
  /** Enter direction for ChipGridArea on tab change — null skips (initial mount). */
  const [gridSlide, setGridSlide] = useState<'fromLeft' | 'fromRight' | null>(null);
  /** Snapshot of the previous grid while it blurs/slides out. */
  const [outgoingGrid, setOutgoingGrid] = useState<{
    chips: ChipDef[];
    exitTo: 'left' | 'right';
  } | null>(null);
  /** Centered confirmation over the chip grid after tab or Tx Type change. */
  const [changeNotice, setChangeNotice] = useState<{
    message: string;
    phase: 'in' | 'out';
  } | null>(null);
  const [txType, setTxType] = useState<TxType>('proposed');
  const [carePanelId, setCarePanelId] = useState(CARE_PANELS[0].id);
  const [appointmentId, setAppointmentId] = useState<string | null>(APPOINTMENTS[0].id);
  const [manualDos, setManualDos] = useState(() => parseDosToIso(APPOINTMENTS[0].dos));
  const [locationId, setLocationId] = useState(APPOINTMENTS[0].locationId);
  const [providerId, setProviderId] = useState(APPOINTMENTS[0].providerId);
  const [treatingDentistId, setTreatingDentistId] = useState(TREATING_DENTISTS[0].id);
  const [codeSearchMode, setCodeSearchMode] = useState<'closed' | 'open' | 'closing'>('closed');
  const [statusRipple, setStatusRipple] = useState(false);
  const statusRippleTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const codeMorphTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noticeHoldTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noticeExitTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showChangeNotice = (message: string) => {
    if (noticeHoldTimeoutRef.current) clearTimeout(noticeHoldTimeoutRef.current);
    if (noticeExitTimeoutRef.current) clearTimeout(noticeExitTimeoutRef.current);
    setChangeNotice({ message, phase: 'in' });
    noticeHoldTimeoutRef.current = setTimeout(() => {
      setChangeNotice(prev => (prev ? { ...prev, phase: 'out' } : null));
      noticeExitTimeoutRef.current = setTimeout(() => {
        setChangeNotice(null);
        noticeExitTimeoutRef.current = null;
      }, CHANGE_NOTICE_EXIT_MS);
      noticeHoldTimeoutRef.current = null;
    }, CHANGE_NOTICE_MS);
  };

  const handleTabChange = (value: string) => {
    const next = value as CarePanelTab;
    if (next === tab) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduceMotion) {
      // Existing enters from left (outgoing exits right); New Treatment opposite.
      setOutgoingGrid({
        chips: chipsForTab(tab),
        exitTo: next === 'existing' ? 'right' : 'left',
      });
      setGridSlide(next === 'existing' ? 'fromLeft' : 'fromRight');
    }
    setTab(next);
    showChangeNotice(`Switched to ${TAB_LABELS[next]} carepanel`);
  };

  const applyAppointmentDefaults = (appt: Appointment | null) => {
    if (!appt) return;
    setManualDos(parseDosToIso(appt.dos));
    setLocationId(appt.locationId);
    setProviderId(appt.providerId);
  };

  const codeSearchMorphOpen = codeSearchMode === 'open';
  const slideoutHint = useSlideoutHint();
  const codeSearchMounted = codeSearchMode !== 'closed';

  const openCodeSearch = () => {
    if (codeMorphTimeoutRef.current) clearTimeout(codeMorphTimeoutRef.current);
    setCodeSearchMode('open');
  };

  const closeCodeSearch = () => {
    if (codeSearchMode !== 'open') return;
    setCodeSearchMode('closing');
    if (codeMorphTimeoutRef.current) clearTimeout(codeMorphTimeoutRef.current);
    codeMorphTimeoutRef.current = setTimeout(() => {
      setCodeSearchMode('closed');
      codeMorphTimeoutRef.current = null;
    }, CODE_MORPH_MS);
  };

  // Shift+N starts the +Code interaction from anywhere that isn't a text field.
  useEffect(() => {
    if (!codeShortcut) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyN' || !e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if ((e.target as HTMLElement | null)?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (codeSearchMode !== 'closed') return;
      e.preventDefault();
      openCodeSearch();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => () => {
    if (codeMorphTimeoutRef.current) clearTimeout(codeMorphTimeoutRef.current);
    if (noticeHoldTimeoutRef.current) clearTimeout(noticeHoldTimeoutRef.current);
    if (noticeExitTimeoutRef.current) clearTimeout(noticeExitTimeoutRef.current);
  }, []);

  const selectedAppointment = appointmentId
    ? APPOINTMENTS.find(a => a.id === appointmentId) ?? null
    : null;

  const handleTxTypeChange = (value: unknown) => {
    const next = value as TxType;
    if (next === txType) return;
    setTxType(next);
    showChangeNotice(`Switched to ${TX_TYPE_LABELS[next]} status`);
    // Restart the staggered hover-pulse so rapid toggles always replay.
    if (statusRippleTimeoutRef.current) clearTimeout(statusRippleTimeoutRef.current);
    setStatusRipple(false);
    requestAnimationFrame(() => {
      setStatusRipple(true);
      const chipCount =
        (tab === 'existing' ? CONDITION_CHIPS.length : 0)
        + PROCEDURE_CHIPS.length
        + (tab === 'new' ? PLAN_AND_EXPLOSION_CHIPS.length : 0);
      statusRippleTimeoutRef.current = setTimeout(() => setStatusRipple(false), 200 + chipCount * 20);
    });
  };

  // US: Planned / Existing / Completed map onto the same tab + Tx Type state the UK panel uses.
  const usStatus: UsStatus = tab === 'existing' ? 'existing' : txType === 'completed' ? 'completed' : 'planned';
  const handleUsStatusChange = (value: unknown) => {
    const next = value as UsStatus;
    if (next === usStatus) return;
    const nextTab: CarePanelTab = next === 'existing' ? 'existing' : 'new';
    if (nextTab !== tab) handleTabChange(nextTab);
    if (next !== 'existing') {
      const nextTx: TxType = next === 'completed' ? 'completed' : 'proposed';
      if (nextTab !== tab) setTxType(nextTx);
      else handleTxTypeChange(nextTx);
    }
    showChangeNotice(`Switched to ${US_STATUS_LABELS[next]} status`);
  };

  // +Code split button. US: primary, up in the tab row beside Note; the search still opens in the row below.
  const codeSplit = (
    <div className={styles.SplitButton}>
      <Tooltip content={<span className={styles.ShortcutTip}>Quick add <KbdGroup><Kbd inverse>shift</Kbd><Kbd inverse>N</Kbd></KbdGroup></span>} side="top">
        <Button
          variant={us ? 'primary' : 'secondary'}
          leftIcon={<PlusIcon />}
          tabIndex={codeSearchMorphOpen ? -1 : 0}
          onClick={openCodeSearch}
        >
          Code
        </Button>
      </Tooltip>
      <Tooltip {...slideoutHint.tooltip} side="top">
        <Button
          variant={us ? 'primary' : 'secondary'}
          iconOnly
          aria-label="Open slideout"
          leftIcon={<OpenPanelIcon />}
          tabIndex={codeSearchMorphOpen ? -1 : 0}
          onClick={onOpenSlideout}
        />
      </Tooltip>
    </div>
  );

  const gridChips = chipsForTab(tab);

  // A chip that needs a tooth or surface asks for it in the tooth selector popover, anchored to the
  // chip — unless the odontogram already has teeth picked, which fill it directly.
  const [chipPending, setChipPending] = useState<{ chip: ChipDef; anchor: HTMLElement } | null>(null);
  const handleSelect = (chip: ChipDef, anchor: HTMLElement) => {
    if (chip.kind === 'treatment-plan') {
      onTreatmentPlanSelect?.(chip);
      return;
    }
    if ((chip.requires === 'tooth' || chip.requires === 'surface') && !armedTeeth?.length) {
      setChipPending({ chip, anchor });
      return;
    }
    onChipSelect(chip, { tab, txType });
  };

  const handleCodeSelect = (code: DentalCode, input?: CodeInput) => {
    const chip: ChipDef = {
      id: `code-${code.code}`,
      label: `${code.code} - ${code.description}`,
      kind: 'procedure',
      requires: code.requires,
    };
    if (onCodeSelect) {
      onCodeSelect(code, { tab, txType }, input);
    } else {
      onChipSelect(chip, { tab, txType });
    }
  };

  // Tx Type radios: shown on the top row, and pinned inside the code search dropdown while it is open.
  // AU's Existing tab has none (it only adds conditions); US always has them.
  const focusSearch = () => document.querySelector<HTMLElement>('input[aria-label="Search dental codes"]')?.focus();
  const txControl = (afterChange?: () => void) => {
    const row = { flexDirection: 'row', gap: 'var(--spacing-24)' } as const;
    if (us) {
      return (
        <>
          <Label size="xs">Tx Type</Label>
          <RadioGroup value={usStatus} onValueChange={v => { handleUsStatusChange(v); afterChange?.(); }} style={row}>
            <Radio value="planned">Planned</Radio>
            <Radio value="existing">Existing</Radio>
            <Radio value="completed">Completed</Radio>
          </RadioGroup>
        </>
      );
    }
    if (tab !== 'new') return null;
    return (
      <>
        <Label size="xs">Tx Type</Label>
        <RadioGroup value={txType} onValueChange={v => { handleTxTypeChange(v); afterChange?.(); }} style={row}>
          <Radio value="proposed">Proposed</Radio>
          <Radio value="completed">Completed</Radio>
        </RadioGroup>
      </>
    );
  };
  const topControl = txControl();
  const headerControl = txControl(focusSearch);

  const locationItems = LOCATIONS.map(l => ({ value: l.id, label: l.label }));
  const providerItems = PROVIDERS.map(p => ({ value: p.id, label: p.label }));
  const dentistItems = TREATING_DENTISTS.map(d => ({ value: d.id, label: d.label }));

  return (
    <div className={styles.CarePanel}>
      {chipPending && (
        <ToothSelectorPopover
          open
          onOpenChange={(open) => { if (!open) setChipPending(null); }}
          anchor={chipPending.anchor}
          side="overlay"
          allowMore
          title={chipPending.chip.label}
          requiresSurface={chipPending.chip.requires === 'surface'}
          toothId=""
          surfaceLetters=""
          onCommit={(t, sf, more) => {
            onChipSelect(chipPending.chip, { tab, txType }, { thArea: t, surface: sf });
            if (!more) setChipPending(null);
          }}
        />
      )}
      <div className={styles.Chrome}>
        <div className={styles.ContextSection} data-care-context>
          <div className={styles.ContextSectionInner}>
            <div className={styles.AppointmentRow}>
              <div className={styles.AppointmentSelect}>
                <Select
                  items={APPOINTMENTS.map(a => ({ value: a.id, label: appointmentHeadline(a) }))}
                  value={appointmentId}
                  onValueChange={v => {
                    const nextId = (v as string | null) ?? null;
                    setAppointmentId(nextId);
                    applyAppointmentDefaults(
                      nextId ? APPOINTMENTS.find(a => a.id === nextId) ?? null : null,
                    );
                  }}
                >
                  <SelectTrigger
                    placeholder="Select appointment"
                    aria-label="Appointment"
                    hasValue={!!appointmentId}
                    onClear={() => setAppointmentId(null)}
                  />
                  <SelectContent
                    align="start"
                    positionerClassName={styles.AppointmentSelectPositioner}
                    positionerStyle={{ width: 472, minWidth: 472, maxWidth: 472 }}
                  >
                    {APPOINTMENTS.map(a => (
                      <SelectItem key={a.id} value={a.id} subtext={appointmentDetail(a)}>
                        {appointmentHeadline(a)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div
                className={[
                  styles.AppointmentActions,
                  selectedAppointment ? styles.AppointmentActionsOpen : '',
                ].join(' ')}
                aria-hidden={!selectedAppointment}
              >
                <div className={styles.AppointmentActionsInner}>
                  <Tag variant="fill" color="green">Scheduled</Tag>
                  <Button variant="link">View Details</Button>
                </div>
              </div>
            </div>

            <div className={styles.MetaRow}>
              <MetaDateCard
                label="DOS"
                value={manualDos}
                onChange={setManualDos}
                className={styles.MetaDos}
                required={!selectedAppointment}
                readOnly={!!selectedAppointment}
                aria-label="Date of service"
              />
              <MetaSelectCard
                label="Location"
                value={locationId}
                items={locationItems}
                onValueChange={setLocationId}
                className={styles.MetaLocation}
                required={!selectedAppointment}
                readOnly={!!selectedAppointment}
                aria-label="Location"
              />
              <MetaSelectCard
                label="Provider"
                value={providerId}
                items={providerItems}
                onValueChange={setProviderId}
                className={styles.MetaFill}
                required={!selectedAppointment}
                readOnly={!!selectedAppointment}
                aria-label="Provider"
              />
              <MetaSelectCard
                label="Treating Dentist"
                value={treatingDentistId}
                items={dentistItems}
                onValueChange={setTreatingDentistId}
                className={styles.MetaFill}
                aria-label="Treating dentist"
              />
            </div>
          </div>
        </div>

        <div className={styles.TabRow}>
          <Tabs
            variant="tertiary"
            value={us ? usView : tab}
            onValueChange={us ? v => setUsView(v as 'panel' | 'notes') : handleTabChange}
            className={styles.TabRoot}
          >
            <TabsList className={styles.TabList}>
              {us ? (
                <>
                  <TabsTab value="panel">Care Panel</TabsTab>
                  <TabsTab value="notes">Care Notes</TabsTab>
                </>
              ) : (
                <>
                  <TabsTab value="new">New Treatment</TabsTab>
                  <TabsTab value="existing">Existing</TabsTab>
                </>
              )}
            </TabsList>
          </Tabs>
          <div className={styles.TabActions}>
            {us && codeSplit}
            <Button variant={us ? 'primary' : 'secondary'} leftIcon={<PlusIcon />}>
              Note
            </Button>
            <button type="button" className={styles.AiScribe} aria-label="AI Scribe">
              <img
                src={aiScribeIcon}
                alt=""
                width={16}
                height={16}
                className={styles.AiScribeIcon}
                draggable={false}
              />
              <span className={styles.AiScribeLabel}>AI Scribe</span>
            </button>
          </div>
        </div>

        <div className={[styles.Controls, notes ? styles.ControlsNotes : ''].join(' ')}>
          {/* The code search opens over this row (AU: Tx Type / banner; US: Tx Type), its dropdown carrying the Tx Type radios. */}
          <div className={styles.TopSlot}>
            <div
              className={[styles.TopRow, codeSearchMorphOpen ? styles.TopRowCovered : ''].join(' ')}
              aria-hidden={codeSearchMorphOpen}
              inert={codeSearchMorphOpen || undefined}
            >
              {notes ? (
                <NoteToolbar />
              ) : topControl ? (
                <div className={styles.TxTypeRow}>{topControl}</div>
              ) : (
                <div className={styles.InfoBanner}>
                  <InfoSolidIcon aria-hidden="true" />
                  Add conditions or pre-existing treatments
                </div>
              )}
            </div>
            <div
              className={[styles.SearchSlot, codeSearchMorphOpen ? styles.SearchSlotOpen : ''].join(' ')}
              aria-hidden={!codeSearchMounted}
              inert={!codeSearchMorphOpen || undefined}
            >
              {codeSearchMounted ? (
                <CodeSearch
                  codes={codes}
                  active={codeSearchMorphOpen}
                  onSelect={handleCodeSelect}
                  usesArmedSelection={usesArmedSelection}
                  armedTeeth={armedTeeth}
                  extras={tab === 'new' ? PLAN_AND_EXPLOSION_CHIPS.filter(c => c.kind === 'explosion') : tab === 'existing' ? CONDITION_CHIPS : undefined}
                  onChipPick={handleSelect}
                  onClose={closeCodeSearch}
                  onOpenSlideout={onOpenSlideout}
                  onSlideoutHint={slideoutHint.show}
                  primarySplit={us}
                  header={headerControl ? <div className={styles.TxTypeRow}>{headerControl}</div> : undefined}
                />
              ) : null}
            </div>
          </div>

          {!notes && <div className={styles.SelectRow}>
            <div className={styles.CarePanelPicker}>
              <Label size="xs">Care Panel</Label>
              <div className={styles.SelectWrapper}>
                <Select
                  items={CARE_PANELS.map(panel => ({ value: panel.id, label: panel.label }))}
                  value={carePanelId}
                  onValueChange={v => setCarePanelId(v as string)}
                >
                  <SelectTrigger placeholder="Select care panel" aria-label="Care panel" />
                  <SelectContent>
                    {CARE_PANELS.map(panel => (
                      <SelectItem key={panel.id} value={panel.id}>{panel.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Popover>
                <PopoverTrigger openOnHover>
                  <Button
                    variant="ghost"
                    iconOnly
                    leftIcon={<InfoOutlineIcon />}
                    aria-label="What do the care panel colors mean?"
                    tabIndex={codeSearchMorphOpen ? -1 : 0}
                  />
                </PopoverTrigger>
                <PopoverContent side="top" align="start">
                  <Legend />
                </PopoverContent>
              </Popover>
            </div>
            {!us && <div className={styles.ActionsRow}>{codeSplit}</div>}
          </div>}
        </div>
      </div>

      {notes && (
        <div className={styles.NoteTaker}>
          <textarea className={styles.NoteInput} placeholder="Press '/' for templates, '+' for smart phrases, '@' for responses, '#' for quick links" aria-label="Care note" />
          <NoteFooter />
        </div>
      )}

      <div className={styles.ChipGridStage} hidden={notes}>
        {outgoingGrid ? (
          <div
            className={[
              styles.ChipGridArea,
              styles.ChipGridOutgoing,
              outgoingGrid.exitTo === 'left'
                ? styles.ChipGridExitToLeft
                : styles.ChipGridExitToRight,
            ].join(' ')}
            aria-hidden="true"
            onAnimationEnd={e => {
              if (e.target !== e.currentTarget) return;
              setOutgoingGrid(null);
            }}
          >
            <div className={styles.ChipGrid}>
              {outgoingGrid.chips.map(chip => (
                <Chip
                  key={chip.id}
                  chip={chip}
                  armed={false}
                  onSelect={() => {}}
                />
              ))}
            </div>
          </div>
        ) : null}

        <div
          key={tab}
          className={[
            styles.ChipGridArea,
            styles.ChipGridIncoming,
            gridSlide === 'fromLeft' ? styles.ChipGridSlideFromLeft : '',
            gridSlide === 'fromRight' ? styles.ChipGridSlideFromRight : '',
          ].join(' ')}
          onAnimationEnd={e => {
            // Chip status-pulse keyframes also bubble — only clear on our slide.
            if (e.target !== e.currentTarget) return;
            setGridSlide(null);
          }}
        >
          <div className={styles.ChipGrid}>
            {gridChips.map((chip, index) => (
              <Chip
                key={chip.id}
                chip={chip}
                armed={chip.id === armedChipId}
                onSelect={handleSelect}
                statusPulse={statusRipple}
                pulseIndex={index}
              />
            ))}
          </div>
        </div>

        {changeNotice ? (
          <div
            className={[
              styles.ChipGridChangeOverlay,
              changeNotice.phase === 'out' ? styles.ChipGridChangeOverlayOut : '',
            ].join(' ')}
            aria-live="polite"
            aria-atomic="true"
          >
            {/* Blur stays at opacity 1 — animating opacity on this layer kills backdrop-filter. */}
            <div className={styles.ChipGridChangeBlur} aria-hidden="true" />
            <div className={styles.ChipGridChangeFade}>
              <div className={styles.ChipGridChangeVeil} aria-hidden="true" />
              <div className={styles.ChipGridChangeTooltip} role="status">
                {changeNotice.message}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
