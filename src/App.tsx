import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Button from './components/Button';
import Table, { type Column } from './components/Table';
import { Tag } from './components/Tag';
import { PlusIcon, MemoIcon, PreviewIcon, AngleUpIcon, AngleLeftIcon, AngleRightIcon, WarningIcon, CloseIcon } from './components/Icon';
import {
  Odontogram, SURFACE_LABEL, slotKeyFromId, uniformToothTypes,
  type ArmedTooth, type ToothState, type ToothMark, type ToothMeta, type SurfaceName, type DentitionView, type ToothTypes,
} from './components/Odontogram';
import { CarePanel, type ChipDef, type CarePanelSelectionContext, type DentalCode, type CodeInput } from './components/CarePanel';
import { ToothSelectorPopover } from './components/ToothSelectorModal';
import { ClinicalSidebar } from './components/ClinicalSidebar';
import { GlobalHeader } from './components/GlobalHeader';
import { PatientHeader } from './components/PatientHeader';
import {
  PROCEDURE_CHIPS, CONDITION_CHIPS, PLAN_AND_EXPLOSION_CHIPS, AREA_PRESETS, AREA_PRESET_TEETH, areaIdsForTeeth,
  type ToothRequirement,
} from './components/CarePanel/data';
import { Select, SelectTrigger, SelectContent, SelectItem } from './components/Select';
import { Tabs, TabsList, TabsTab } from './components/Tabs';
import { ScrollArea, ScrollAreaViewport, ScrollAreaContent, ScrollAreaScrollbar, ScrollAreaThumb } from './components/ScrollArea';
import { Menu, MenuTrigger, MenuContent, MenuItem } from './components/Menu';
import { Tooltip } from './components/Tooltip';
import { TxLogFilters } from './components/TxLogFilters';
import { CodeChangeCombobox } from './components/CodeChangeCombobox';
import { DENTAL_CODES } from './components/CarePanel/dentalCodes';
import { TreatmentPlanView } from './components/TreatmentPlanView';
import { PlannerSidebar, type SidebarPhaseStatus } from './components/PlannerSidebar';
import { UsToothSelectorToggle } from './components/CarePanel/UsToothSelectorToggle';
import { PlanTemplateSlideout } from './components/PlanTemplateSlideout';
import { AddTreatmentSlideout, type TreatmentRow } from './components/AddTreatmentSlideout';
import { PLAN_TEMPLATES, formatFee, type PlanTemplateCode } from './components/CarePanel/planTemplates';
import {
  cloneTreatmentPlanMock,
  firstPhaseId,
  getTreatmentPlanMock,
  seedPlansById,
  UNGROUPED_DATES,
  ungroupedPlanId,
  isUngroupedPlanId,
  type PlanProcedure,
  type PlanPhase,
  type TreatmentPlanMock,
} from './components/TreatmentPlanView/mockData';
import {
  apiConfig,
  demoContext,
  listProcedureCodes,
  toDentalCode,
  listTreatmentProcedures,
  createTreatmentProcedure,
  buildCreateRequest,
  type ProcedureCode,
} from './api';
import txStyles from './styles/txHeader.module.css';
import appStyles from './styles/app.module.css';

type TxPlanTab = { id: string; label: string; createdAt: string; /** Set when the tab was created from a care-panel treatment-plan template. */ templateId?: string; /** Set once the slideout's codes were added: the table leaves its intermediate (simple) state. */ templateAdded?: boolean };

const todayLabel = () => new Date().toLocaleDateString('en-AU', { day: '2-digit', month: '2-digit', year: 'numeric' });

// Phases that still carry a default "Phase N" name take their position in the list.
const renumberDefaultPhases = (phases: PlanPhase[]): PlanPhase[] =>
  phases.map((ph, i) => (/^Phase \d+$/.test(ph.name) ? { ...ph, name: `Phase ${i + 1}` } : ph));

const phaseStatus = (phase: PlanPhase): SidebarPhaseStatus => {
  const s = phase.procedures.map((p) => p.status);
  if (s.length && s.every((x) => x === 'Completed')) return 'Completed';
  if (s.length && s.every((x) => x !== 'Proposed')) return 'Accepted';
  return 'Proposed';
};
type WorkspaceTab = 'chart' | 'planner';

const PENDING_ROW_ANIMATION_MS = 240;

const INITIAL_TX_TABS: TxPlanTab[] = [
  { id: 'ungrouped', label: 'Ungrouped Tx', createdAt: '16/03/2026' },
  { id: 'all-on-4', label: 'All on 4 Tx', createdAt: '16/03/2026' },
  { id: 'all-on-4-alt', label: 'All on 4 Tx - ALT', createdAt: '16/03/2026' },
];

// Ungrouped dates are selectable in the planner sidebar only (not in the tab strip),
// so they exist as plans for lookup but not in `txTabs`.
const UNGROUPED_TABS: TxPlanTab[] = UNGROUPED_DATES.map((date) => ({
  id: ungroupedPlanId(date),
  label: `Ungrouped Treatments ${date}`,
  createdAt: date,
}));
const SEED_PLAN_IDS = [...INITIAL_TX_TABS, ...UNGROUPED_TABS].map((t) => t.id);

// ── Code-addition workflow ──
// Two entry points into the same completion: click teeth/surfaces first
// (then pick a code/chip) or pick a code/chip first (then enter tooth/surface
// on the pending tx-log row — via keyboard or odontogram click — if that
// item needs one at all; see ChipDef.requires).
// Tooth-first supports MULTI-SELECT: each click toggles a tooth/surface in or
// out of the armed set, and the eventual code applies to every selection
// (one Tx-log row per tooth/surface).
type ToothSelection = { meta: ToothMeta; surface?: SurfaceName };

type PendingSelection = { source: 'tooth'; selections: ToothSelection[] };

// A chip/code awaiting tooth (+surface) input via the Tooth and Surface
// Selector popover — rowId is the same id space `findChartEntry` searches
// (chart rows and plan-mirrored rows alike; row.planId decides how to finalize).
type ToothSelectorRequest = { chip: ChipDef; rowId: string; anchorEl: HTMLElement };

const ALL_CHIPS: ChipDef[] = [
  ...PROCEDURE_CHIPS,
  ...CONDITION_CHIPS,
  ...PLAN_AND_EXPLOSION_CHIPS,
];

const sameSelection = (a: ToothSelection, b: ToothSelection) =>
  a.meta.id === b.meta.id && a.surface === b.surface;

function buildDescription(chip: ChipDef, toothId?: string, surface?: SurfaceName, surfaceText?: string): string {
  if (!toothId) return chip.label;
  if (surface) return `Tooth ${toothId} — ${surfaceText ?? SURFACE_LABEL[surface]} — ${chip.label}`;
  return `Tooth ${toothId} — ${chip.label}`;
}

function buildAreaDescription(chip: ChipDef, areaLabel: string): string {
  return `${areaLabel} — ${chip.label}`;
}

/** Tx-log filter bucket — conditions count as Existing (no separate Conditions pill). */
type ChartLogKind = 'condition' | 'existing' | 'proposed' | 'completed' | 'note' | 'document' | 'other';

function logKindFor(chip: ChipDef, context: CarePanelSelectionContext): ChartLogKind {
  if (chip.kind === 'condition') return 'condition';
  if (context.tab === 'existing') return 'existing';
  return context.txType === 'proposed' ? 'proposed' : 'completed';
}

function statusTagFor(chip: ChipDef, context: CarePanelSelectionContext): React.ReactNode {
  if (chip.kind === 'condition') return <Tag variant="fill" color="orange">Active condition</Tag>;
  if (context.tab === 'existing') return <Tag variant="outline" color="grey">Existing</Tag>;
  return context.txType === 'proposed'
    ? <Tag variant="fill" color="blue">Proposed</Tag>
    : <Tag variant="fill" color="green">Completed</Tag>;
}

// Odontogram marks are a generic {color, badge} shape (see ToothMark) — this
// is the one place that decides what a chip looks like when charted.
function chipMark(chip: ChipDef): ToothMark {
  const color = chip.kind === 'condition' ? 'var(--red-60)' : 'var(--blue-60)';
  const badge = chip.label.split(/[\s/]+/).map(word => word[0]).join('').slice(0, 3).toUpperCase();
  return { color, badge };
}

function chipCodeId(chip: ChipDef): string | undefined {
  if (chip.id.startsWith('code-')) return chip.id.slice(5);
  // Condition / procedure chips use a slug id — keep it for pending finalize lookup.
  return chip.id;
}

/** Resolve a ChartEntry back to a ChipDef for pending finalize / keyboard complete. */
function resolveRowChip(row: { codeId?: string; descriptionText: string; requires?: ToothRequirement }, codes: DentalCode[]): ChipDef | null {
  if (!row.codeId) return null;
  const code = codes.find(c => c.code === row.codeId) ?? DENTAL_CODES.find(c => c.code === row.codeId);
  if (code) {
    return {
      id: `code-${code.code}`,
      label: `${code.code} - ${code.description}`,
      kind: 'procedure',
      requires: code.requires,
    };
  }
  const chip = ALL_CHIPS.find(c => c.id === row.codeId);
  if (chip) return chip;
  if (row.requires) {
    return {
      id: row.codeId,
      label: row.descriptionText,
      kind: 'procedure',
      requires: row.requires,
    };
  }
  return null;
}

function chipToPlanProcedure(
  id: string,
  chip: ChipDef,
  meta?: ToothMeta,
  surface?: SurfaceName,
  pending = false,
): PlanProcedure {
  return {
    id,
    date: new Date().toLocaleDateString('en-US'),
    code: chip.label,
    codeId: chipCodeId(chip),
    requires: chip.requires,
    thArea: meta?.id ?? (pending ? '' : '--'),
    surface: surface ? SURFACE_LABEL[surface] : (pending ? '' : '--'),
    provider: 'ACHU',
    location: 'SYD',
    fee: '$0.00',
    discount: '$0.00',
    patPayable: '$0.00',
    status: 'Proposed',
  };
}

function seedTargetPhases(plans: Record<string, TreatmentPlanMock>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(plans).map(([id, plan]) => [id, firstPhaseId(plan)]),
  );
}

// ── Chart / Tx log table ──
// Description cells mix plain links, links + a preview action, and raw
// clinical-note text. The note text is deliberately plain, underlined text —
// it's a highlight treatment, not a tagged component (e.g. Tag).
const truncateCell: React.CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

function DescLink({ text, withPreview = true, onClick }: { text: string; withPreview?: boolean; onClick?: () => void }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-4)', minWidth: 0 }}>
      <Button variant="link" onClick={onClick} style={{ ...truncateCell, minWidth: 0, flex: '0 1 auto' }}>{text}</Button>
      {withPreview && (
        <Button variant="ghost" iconOnly leftIcon={<PreviewIcon />} aria-label={`Preview ${text}`} />
      )}
    </div>
  );
}

function DescNote({ text }: { text: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-4)', minWidth: 0 }}>
      <span
        title={text}
        style={{ ...truncateCell, minWidth: 0, flex: '0 1 auto', color: 'var(--red-80)', textDecoration: 'underline', textUnderlineOffset: '2px' }}
      >
        {text}
      </span>
      <Button variant="ghost" iconOnly leftIcon={<PreviewIcon />} aria-label="Preview note" />
    </div>
  );
}

const codeLink = (text: string) => <Button variant="link">{text}</Button>;

type ChartEntry = {
  id: string;
  date: string;
  descriptionText: string;
  codeId?: string;
  /** Tooth/surface/area requirement — stored so chip slugs can finalize without a CDT lookup. */
  requires?: ToothRequirement;
  /** Bucket for TxLogFilters — conditions are included under Existing. */
  logKind?: ChartLogKind;
  thArea: string;
  surface: string;
  provider: React.ReactNode;
  location: React.ReactNode;
  txPlan: string;
  phase: string;
  fees: string;
  discount: string;
  patPayable: string;
  status: React.ReactNode;
  rowAction: React.ReactNode;
  userName: string;
  /** Source plan metadata for rows mirrored from a treatment-plan tab. */
  planId?: string;
  phaseId?: string;
};

const NOTE_TEXT = '011 | ADAS: Adarsh Ash | <Type of exam> Reviewed medical and dental history: - <Reviewed Medical History> . <Blood Pressure>  Stated chief complaint…';

function matchesTxLogFilter(row: ChartEntry, filter: string): boolean {
  if (filter === 'all') return true;
  // Conditions are Existing findings — show both under the Existing pill.
  if (filter === 'existing') return row.logKind === 'condition' || row.logKind === 'existing';
  if (filter === 'planned') return row.logKind === 'proposed';
  if (filter === 'completed') return row.logKind === 'completed';
  if (filter === 'notes' || filter === 'draft-notes') return row.logKind === 'note';
  if (filter === 'documents') return row.logKind === 'document';
  if (filter === 'today') {
    const today = new Date().toLocaleDateString('en-US');
    return row.date === today;
  }
  return true;
}

const INITIAL_CHART_ROWS: ChartEntry[] = [
  { id: '1',  date: '12/09/2025', descriptionText: '011- Comprehensive oral ex...', codeId: '011', logKind: 'proposed', thArea: '--', surface: '--', provider: codeLink('ACHU'), location: codeLink('MEL'), txPlan: '--', phase: '--', fees: '$40.00', discount: '$0.00', patPayable: '$40.00', status: <Tag variant="fill" color="blue">Proposed</Tag>, rowAction: <Button variant="ghost" iconOnly leftIcon={<PlusIcon />} aria-label="Add entry" />, userName: 'Mr. John Doe' },
  { id: '2',  date: '12/09/2025', descriptionText: 'Caries', codeId: 'caries', logKind: 'condition', thArea: '26', surface: 'D', provider: codeLink('ACHU'), location: '', txPlan: '', phase: '', fees: '', discount: '', patPayable: '', status: <Tag variant="fill" color="orange">Active condition</Tag>, rowAction: '', userName: 'Mr. John Doe' },
  { id: '3',  date: '12/09/2025', descriptionText: 'Treatment Plan proposal.pdf', logKind: 'document', thArea: '', surface: '', provider: '', location: '', txPlan: '', phase: '', fees: '', discount: '', patPayable: '', status: 'Document', rowAction: '', userName: 'Mr. John Doe' },
  { id: '4',  date: '12/09/2025', descriptionText: NOTE_TEXT, logKind: 'note', thArea: '', surface: '', provider: '', location: '', txPlan: '', phase: '', fees: '', discount: '', patPayable: '', status: <Tag variant="outline" color="grey">To start</Tag>, rowAction: '', userName: 'Mr. Adarsh Kl...' },
  { id: '5',  date: '12/09/2025', descriptionText: NOTE_TEXT, logKind: 'note', thArea: '', surface: '', provider: '', location: '', txPlan: '', phase: '', fees: '', discount: '', patPayable: '', status: <Tag variant="outline" color="grey">To start</Tag>, rowAction: '', userName: 'Mr. Adarsh Kl...' },
  { id: '6',  date: '12/09/2025', descriptionText: '011- Comprehensive oral ex...', codeId: '011', logKind: 'proposed', thArea: '--', surface: '--', provider: codeLink('ACHU'), location: codeLink('MEL'), txPlan: 'All on 4 Tx...', phase: 'Phase 1', fees: '$40.00', discount: '$0.00', patPayable: '$40.00', status: <Tag variant="fill" color="blue">Proposed</Tag>, rowAction: <Button variant="ghost" iconOnly leftIcon={<MemoIcon />} aria-label="View notes" style={{ color: 'var(--interactive-80)' }} />, userName: 'Mr. John Doe' },
  { id: '7',  date: '12/09/2025', descriptionText: 'Caries', codeId: 'caries', logKind: 'condition', thArea: '26', surface: 'D', provider: codeLink('ACHU'), location: '', txPlan: '', phase: '', fees: '', discount: '', patPayable: '', status: <Tag variant="fill" color="orange">Active condition</Tag>, rowAction: '', userName: 'Mr. John Doe' },
  { id: '8',  date: '12/09/2025', descriptionText: '012- Periodic oral evaluation', codeId: '012', logKind: 'proposed', thArea: '--', surface: '--', provider: codeLink('ACHU'), location: codeLink('MEL'), txPlan: '--', phase: '--', fees: '$40.00', discount: '$0.00', patPayable: '$40.00', status: <Tag variant="fill" color="blue">Proposed</Tag>, rowAction: <Button variant="ghost" iconOnly leftIcon={<PlusIcon />} aria-label="Add entry" />, userName: 'Mr. John Doe' },
  { id: '9',  date: '12/09/2025', descriptionText: '011- Comprehensive oral ex...', codeId: '011', logKind: 'proposed', thArea: '--', surface: '--', provider: codeLink('ACHU'), location: codeLink('MEL'), txPlan: 'All on 4 Tx...', phase: '1st appoint...', fees: '$40.00', discount: '$0.00', patPayable: '$40.00', status: <Tag variant="fill" color="blue">Proposed</Tag>, rowAction: <Button variant="ghost" iconOnly leftIcon={<PlusIcon />} aria-label="Add entry" />, userName: 'Mr. John Doe' },
  { id: '10', date: '12/09/2025', descriptionText: '586 | ADAS: Adarsh Ash | <Type of exam> Reviewed medical and dental history: - <Reviewed Medical History> . <Blood Pressure>  Stated chief complaint…', logKind: 'note', thArea: '', surface: '', provider: '', location: '', txPlan: '', phase: '', fees: '', discount: '', patPayable: '', status: <Tag variant="outline" color="grey">To start</Tag>, rowAction: '', userName: 'Mr. Adarsh Kl...' },
  { id: '11', date: '12/09/2025', descriptionText: '586 - Crown - metallic - with tooth preparati...', codeId: '615', logKind: 'completed', thArea: '--', surface: '--', provider: codeLink('ACHU'), location: codeLink('MEL'), txPlan: '--', phase: '--', fees: '$40.00', discount: '$0.00', patPayable: '$40.00', status: <Tag variant="fill" color="green">Completed</Tag>, rowAction: <Button variant="ghost" iconOnly leftIcon={<MemoIcon />} aria-label="View notes" style={{ color: 'var(--interactive-80)' }} />, userName: 'Mr. John Doe' },
];

// ── Tx Plan header ──
const RIGHT_TAB_IDS = new Set(['aeka', 'other', 'bpe']);

/** Plan tab with 100px max-width; tooltip only when the label is truncated. */
function TxPlanTabsTab({ value, label }: { value: string; label: string }) {
  const labelRef = useRef<HTMLSpanElement>(null);
  const [truncated, setTruncated] = useState(false);

  const measure = useCallback(() => {
    const el = labelRef.current;
    if (!el) return;
    setTruncated(el.scrollWidth > el.clientWidth + 1);
  }, []);

  useEffect(() => {
    measure();
    const el = labelRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure, label]);

  return (
    <Tooltip content={label} side="top" delay={400} disabled={!truncated}>
      <TabsTab value={value} className={txStyles.PlanTab}>
        <span ref={labelRef} className={txStyles.PlanTabLabel}>{label}</span>
      </TabsTab>
    </Tooltip>
  );
}

function TxPlanHeader({
  activeTab,
  onActiveTabChange,
  headerCollapsed,
  onToggleHeaderCollapsed,
  txTabs,
  onAddTxPlan,
}: {
  activeTab: string;
  onActiveTabChange: (tab: string) => void;
  headerCollapsed: boolean;
  onToggleHeaderCollapsed: () => void;
  txTabs: TxPlanTab[];
  onAddTxPlan: () => void;
}) {
  const [canScrollLeft,  setCanScrollLeft]  = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const planTabIds = useMemo(() => new Set(txTabs.map(t => t.id)), [txTabs]);

  const updateScrollButtons = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 0);
    setCanScrollRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 1);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    updateScrollButtons();
    el.addEventListener('scroll', updateScrollButtons, { passive: true });
    const ro = new ResizeObserver(updateScrollButtons);
    ro.observe(el);
    el.dispatchEvent(new Event('scroll'));
    return () => {
      el.removeEventListener('scroll', updateScrollButtons);
      ro.disconnect();
    };
  }, [updateScrollButtons, txTabs]);

  useEffect(() => {
    if (!scrollRef.current) return;
    const active = scrollRef.current.querySelector('[data-active]') as HTMLElement | null;
    active?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  }, [activeTab]);

  const scrollTabs = (dir: 'left' | 'right') => {
    scrollRef.current?.scrollBy({ left: dir === 'left' ? -200 : 200, behavior: 'smooth' });
  };

  // Each section gets a non-null value only when IT owns the active tab.
  // The other two get null → their indicators hide. This avoids the Base UI
  // limitation where multiple TabsLists inside one Tabs root share a single
  // tabMap and overwrite each other's tab registrations.
  const handleChange = (val: unknown) => onActiveTabChange(val as string);
  const leftValue  = activeTab === 'chart-details' ? activeTab : null;
  const midValue   = planTabIds.has(activeTab) ? activeTab : null;
  const rightValue = RIGHT_TAB_IDS.has(activeTab) ? activeTab : null;

  return (
    <div style={{ background: 'var(--grey-20)', padding: '0 var(--spacing-12) 0 0' }}>
      <div style={{ display: 'flex', alignItems: 'stretch' }}>

        {/* Chart Details — own Tabs root, fixed left */}
        <Tabs variant="tertiary" value={leftValue} onValueChange={handleChange} style={{ flexShrink: 0, width: 'auto' }}>
          <TabsList className={txStyles.ScrollList}>
            <TabsTab value="chart-details">Chart Details</TabsTab>
          </TabsList>
        </Tabs>

        {/* Tx Plans group — takes remaining space, clips overflow */}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'stretch', overflow: 'hidden' }}>
          <Button variant="ghost" leftIcon={<PlusIcon />} onClick={onAddTxPlan} style={{ alignSelf: 'center', flexShrink: 0 }}>
            New Tx Plan
          </Button>

          {canScrollLeft && (
            <Button variant="ghost" iconOnly leftIcon={<AngleLeftIcon />} onClick={() => scrollTabs('left')} aria-label="Scroll tabs left" style={{ alignSelf: 'center', flexShrink: 0 }} />
          )}

          {/* Scrollable plan tabs — own Tabs root inside scroll container */}
          <Tabs variant="tertiary" value={midValue} onValueChange={handleChange} style={{ flex: 1, minWidth: 0, width: 'auto' }}>
            <ScrollArea className={txStyles.PlanScroll}>
              <ScrollAreaViewport ref={scrollRef} className={txStyles.PlanViewport}>
                <ScrollAreaContent>
                  <TabsList className={txStyles.ScrollList}>
                    {txTabs.map(tab => (
                      <TxPlanTabsTab key={tab.id} value={tab.id} label={tab.label} />
                    ))}
                  </TabsList>
                </ScrollAreaContent>
              </ScrollAreaViewport>
              <ScrollAreaScrollbar orientation="horizontal">
                <ScrollAreaThumb />
              </ScrollAreaScrollbar>
            </ScrollArea>
          </Tabs>

          {canScrollRight && (
            <Button variant="ghost" iconOnly leftIcon={<AngleRightIcon />} onClick={() => scrollTabs('right')} aria-label="Scroll tabs right" style={{ alignSelf: 'center', flexShrink: 0 }} />
          )}

          {/* Hidden tx plans — fixed right of group */}
          <Menu>
            <MenuTrigger>
              <Button variant="ghost" rightIcon={<AngleUpIcon className={txStyles.ChevronDown} />} style={{ alignSelf: 'center', flexShrink: 0 }}>
                Hidden Plan Items
              </Button>
            </MenuTrigger>
            <MenuContent side="bottom" align="start">
              <MenuItem>Implant Abutment</MenuItem>
              <MenuItem>Bridge Pontic</MenuItem>
              <MenuItem>Full Crown</MenuItem>
            </MenuContent>
          </Menu>
        </div>

        {/* AEKA, Other Imaging S/W, BPE — own Tabs root, fixed right */}
        <Tabs variant="tertiary" value={rightValue} onValueChange={handleChange} style={{ flexShrink: 0, width: 'auto' }}>
          <TabsList className={txStyles.ScrollList}>
            <TabsTab value="aeka">AEKA</TabsTab>
            <TabsTab value="other">Other Imaging S/W</TabsTab>
            <TabsTab value="bpe">BPE</TabsTab>
          </TabsList>
        </Tabs>

        <Button
          variant="ghost"
          iconOnly
          leftIcon={<AngleUpIcon className={[txStyles.Chevron, headerCollapsed ? txStyles.ChevronDown : ''].join(' ')} />}
          onClick={onToggleHeaderCollapsed}
          aria-label={headerCollapsed ? 'Expand header' : 'Collapse header'}
          aria-expanded={!headerCollapsed}
          style={{ alignSelf: 'center' }}
        />

      </div>
    </div>
  );
}

function PendingRecallsBanner() {
  const divider = <span style={{ color: 'var(--grey-20)' }} aria-hidden="true">|</span>;
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 'var(--spacing-8)', whiteSpace: 'nowrap',
      padding: 'var(--spacing-6) var(--spacing-8) var(--spacing-6) var(--spacing-12)',
      background: 'var(--orange-5)', border: '1px solid var(--orange-20)', borderRadius: 'var(--radius-default)',
    }}>
      <span style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        width: '1.8rem', height: '1.8rem', borderRadius: '50%', flexShrink: 0,
        background: 'var(--red-80)', color: 'var(--white)', fontSize: 'var(--text-sm-size)', fontWeight: 700,
      }}>2</span>
      <span style={{ fontWeight: 500, color: 'var(--grey-80)' }}>Pending Recalls</span>
      <span style={{ color: 'var(--grey-40)' }}>:</span>
      <span style={{ color: 'var(--grey-80)' }}>D0120</span>
      {divider}
      <span style={{ color: 'var(--red-80)', fontWeight: 500 }}>Overdue</span>
      {divider}
      <Button variant="link">02/03/2025</Button>
      {divider}
      <Button variant="link">Book</Button>
      {divider}
      <Button variant="link">Add to Clipboard</Button>
      <Button
        variant="ghost"
        iconOnly
        leftIcon={<AngleUpIcon className={txStyles.ChevronDown} />}
        aria-label="More recall options"
        style={{ width: '1.8rem', height: '1.8rem' }}
      />
    </div>
  );
}

function EmptyState({ label }: { label: string }) {
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      gap: 'var(--spacing-8)', padding: 'var(--spacing-48)',
      color: 'var(--grey-40)', border: '1px dashed var(--grey-20)', borderRadius: 'var(--radius-8)',
    }}>
      <span style={{ fontSize: 'var(--text-lg-size)', fontWeight: 500, color: 'var(--grey-60)' }}>Nothing here yet</span>
      <span style={{ fontSize: 'var(--text-base-size)' }}>{label}</span>
    </div>
  );
}

function InlineEditCell({ field, value, onChange, validate, onCommit, onCancel, onEscape }: {
  field: 'thArea' | 'surface';
  /** Controlled — reads/writes the same draft value the Tooth and Surface
      Selector popover shows, so either UI stays in sync with the other. */
  value: string;
  onChange: (v: string) => void;
  validate: (v: string) => string | null;
  onCommit: (value: string) => void;
  onCancel: () => void;
  /** When set, Escape calls this instead of onCancel (e.g. discard a code change). */
  onEscape?: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const commit = () => {
    const trimmed = value.trim();
    if (!trimmed) { onCancel(); return; }
    const err = validate(trimmed);
    if (err) {
      setError(err);
      // Re-trigger the shake even if it was already applied (repeated bad entry):
      // drop the class, then re-add it on the next frame so the animation restarts.
      setShake(false);
      requestAnimationFrame(() => setShake(true));
      return;
    }
    onCommit(trimmed);
  };

  return (
    <div className={appStyles.InlineEditor}>
      <Tooltip content={error} side="top" open={error != null} onOpenChange={() => {}}>
        <input
          ref={inputRef}
          className={[appStyles.InlineInput, error ? appStyles.hasError : '', shake ? appStyles.shake : ''].filter(Boolean).join(' ')}
          value={value}
          placeholder={field === 'thArea' ? 'e.g. 11' : 'e.g. MOD'}
          onChange={e => { onChange(field === 'surface' ? e.target.value.toUpperCase() : e.target.value); setError(null); }}
          onKeyDown={e => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              (onEscape ?? onCancel)();
            }
          }}
          onBlur={e => {
            // Focus moving into the Tooth and Surface Selector popover isn't
            // "clicking away" — the popover is still editing this same cell.
            if (e.relatedTarget instanceof Element && e.relatedTarget.closest('[data-tooth-selector-popup]')) return;
            if (!value.trim()) onCancel();
          }}
          onAnimationEnd={() => setShake(false)}
        />
      </Tooltip>
    </div>
  );
}

export default function App() {
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('chart');
  const [activeTab, setActiveTab] = useState('chart-details');
  const [headerCollapsed, setHeaderCollapsed] = useState(false);
  const [balanceHidden, setBalanceHidden] = useState(false);
  const [showPendingRecalls, setShowPendingRecalls] = useState(false);
  const [txTabs, setTxTabs] = useState<TxPlanTab[]>(INITIAL_TX_TABS);
  const planCounterRef = useRef(0);
  // Planner sidebar: when set, the main pane lists only this phase of the active plan.
  const [focusedPhaseId, setFocusedPhaseId] = useState<string | null>(null);
  const planTabIds = useMemo(() => new Set(txTabs.map(t => t.id)), [txTabs]);
  const activePlan = useMemo(
    () => [...txTabs, ...UNGROUPED_TABS].find(t => t.id === activeTab) ?? null,
    [txTabs, activeTab],
  );
  const [plansById, setPlansById] = useState<Record<string, TreatmentPlanMock>>(() =>
    seedPlansById(SEED_PLAN_IDS),
  );
  const [targetPhaseByPlan, setTargetPhaseByPlan] = useState<Record<string, string>>(() =>
    seedTargetPhases(seedPlansById(SEED_PLAN_IDS)),
  );
  const [pendingProcedureIds, setPendingProcedureIds] = useState<Set<string>>(new Set());
  const [planHistoryProcedureIds, setPlanHistoryProcedureIds] = useState<string[]>([]);
  const [chartRows, setChartRows] = useState<ChartEntry[]>(INITIAL_CHART_ROWS);
  const [toothStates, setToothStates] = useState<Record<string, ToothState>>({});
  const [pendingSelection, setPendingSelection] = useState<PendingSelection | null>(null);
  // Chip/code picks that require tooth (+surface) input open the Tooth and
  // Surface Selector modal instead of arming the odontogram for a click.
  const [toothSelectorRequest, setToothSelectorRequest] = useState<ToothSelectorRequest | null>(null);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [pendingRowIds, setPendingRowIds] = useState<Set<string>>(new Set());
  const [deletingRowIds, setDeletingRowIds] = useState<Set<string>>(new Set());
  // Pending rows created by re-coding an existing row (vs. adding a brand-new
  // one). These get no delete (✕) affordance — there's an original row to keep.
  const [changingRowIds, setChangingRowIds] = useState<Set<string>>(new Set());
  // Pre-change row snapshots keyed by id — Esc restores these while a code
  // change is still awaiting tooth/area input.
  const codeChangeSnapshotsRef = useRef<Record<string, ChartEntry>>({});
  const [showFeeEstimates, setShowFeeEstimates] = useState(true);
  const [txLogFilter, setTxLogFilter] = useState('all');
  const planHistoryRows = useMemo(() => {
    const procedureById = new Map<string, {
      planId: string;
      planLabel: string;
      phaseId: string;
      phaseLabel: string;
      procedure: PlanProcedure;
    }>();
    Object.entries(plansById).forEach(([planId, plan]) => {
      const planLabel = txTabs.find(tab => tab.id === planId)?.label ?? planId;
      plan.phases.forEach(phase => {
        phase.procedures.forEach(procedure => {
          procedureById.set(procedure.id, {
            planId,
            planLabel,
            phaseId: phase.id,
            phaseLabel: phase.name,
            procedure,
          });
        });
      });
    });

    return planHistoryProcedureIds.flatMap(id => {
      const source = procedureById.get(id);
      if (!source) return [];
      const { planId, planLabel, phaseId, phaseLabel, procedure } = source;
      const hasTarget = !!procedure.thArea && procedure.thArea !== '--';
      const areaLabel = procedure.requires === 'area'
        ? (AREA_PRESETS.find(area => area.id === procedure.thArea)?.label ?? procedure.thArea)
        : '';
      const surfaceLabel = procedure.surface && procedure.surface !== '--'
        ? ` — ${procedure.surface}`
        : '';
      const descriptionText = !hasTarget
        ? procedure.code
        : procedure.requires === 'area'
          ? `${areaLabel} — ${procedure.code}`
          : `Tooth ${procedure.thArea}${surfaceLabel} — ${procedure.code}`;
      const completed = procedure.status === 'Completed';
      const historyRow: ChartEntry = {
        id: procedure.id,
        date: procedure.date,
        descriptionText,
        codeId: procedure.codeId,
        requires: procedure.requires,
        logKind: completed ? 'completed' : 'proposed',
        thArea: procedure.thArea,
        surface: procedure.surface,
        provider: procedure.provider ? codeLink(procedure.provider) : '',
        location: procedure.location ? codeLink(procedure.location) : '',
        txPlan: planLabel,
        phase: phaseLabel,
        fees: procedure.fee,
        discount: procedure.discount,
        patPayable: procedure.patPayable,
        status: (
          <Tag variant="fill" color={completed ? 'green' : 'blue'}>
            {procedure.status}
          </Tag>
        ),
        rowAction: '',
        userName: 'Mr. John Doe',
        planId,
        phaseId,
      };
      return [historyRow];
    });
  }, [planHistoryProcedureIds, plansById, txTabs]);
  const filteredChartRows = useMemo(() => {
    // Newly-added rows always carry an `entry-<n>` id off the same shared
    // counter, whether they came from a plan (planHistoryRows) or the plain
    // chart (chartRows) — sorting by that counter interleaves both sources
    // in true insertion order so the newest addition is always at the top,
    // regardless of which branch created it. Pre-existing/seed rows (no
    // `entry-` id) sort after all of those, keeping their given relative order.
    const insertionOrder = (row: ChartEntry): number => {
      const match = /^entry-(\d+)$/.exec(row.id);
      return match ? Number(match[1]) : -1;
    };
    return [...planHistoryRows, ...chartRows]
      .sort((a, b) => insertionOrder(b) - insertionOrder(a))
      .filter(row => matchesTxLogFilter(row, txLogFilter));
  }, [chartRows, planHistoryRows, txLogFilter]);
  const isPendingChartEntry = (row: ChartEntry) => (
    row.planId ? pendingProcedureIds.has(row.id) : pendingRowIds.has(row.id)
  );
  const findChartEntry = (rowId: string) => (
    planHistoryRows.find(row => row.id === rowId)
    ?? chartRows.find(row => row.id === rowId)
  );
  const [editingCell, setEditingCell] = useState<{ rowId: string; field: 'thArea' | 'surface' } | null>(null);
  const [successRowIds, setSuccessRowIds] = useState<Set<string>>(new Set());
  // Odontogram view (current teeth, or current + a set of primary teeth), lifted so tooth-input
  // validation matches what the chart shows.
  const [dentitionView, setDentitionView] = useState<DentitionView>('current');
  // Type of each tooth position (permanent / primary / unerupted); unerupted teeth can't be charted.
  const [toothTypes, setToothTypes] = useState<ToothTypes>(() => uniformToothTypes('permanent'));
  const entryCounterRef = useRef(0);

  const activePlanData = activePlan ? plansById[activePlan.id] : null;
  const targetPhaseId = activePlan
    ? (targetPhaseByPlan[activePlan.id] ?? (activePlanData ? firstPhaseId(activePlanData) : 'phase-1'))
    : '';

  // An ungrouped date with no codes left drops out of the sidebar list; if it was the one on
  // screen, the next date (else the previous one, else the first plan) is selected.
  const hasCodes = (date: string) => plansById[ungroupedPlanId(date)]?.phases.some((ph) => ph.procedures.length > 0);
  const ungroupedDates = UNGROUPED_DATES.filter(hasCodes);
  useEffect(() => {
    if (!isUngroupedPlanId(activeTab)) return;
    const i = UNGROUPED_DATES.findIndex((d) => ungroupedPlanId(d) === activeTab);
    if (i < 0 || hasCodes(UNGROUPED_DATES[i])) return;
    const next = UNGROUPED_DATES.slice(i + 1).find(hasCodes) ?? UNGROUPED_DATES.slice(0, i).reverse().find(hasCodes);
    setFocusedPhaseId(null);
    setActiveTab(next ? ungroupedPlanId(next) : 'all-on-4');
  }, [activeTab, plansById]);

  // Ensure every plan tab has a target phase (defaults to phase 1).
  useEffect(() => {
    if (!activePlan) return;
    setTargetPhaseByPlan((prev) => {
      if (prev[activePlan.id]) return prev;
      const plan = plansById[activePlan.id];
      if (!plan) return prev;
      return { ...prev, [activePlan.id]: firstPhaseId(plan) };
    });
  }, [activePlan, plansById]);

  // ── Backend integration (carestack.clinical, mock-backed by default) ──
  // Procedure-code catalog loaded from the API; falls back to the bundled
  // DENTAL_CODES until the request resolves (or if it fails).
  const [catalog, setCatalog] = useState<ProcedureCode[] | null>(null);
  const dentalCodes = useMemo(
    () => (catalog ? catalog.map(toDentalCode) : DENTAL_CODES),
    [catalog],
  );
  // code string → backend procedureCodeId, for the write path.
  const codeIdByCode = useMemo(() => {
    const m = new Map<string, number>();
    (catalog ?? []).forEach(c => m.set(c.code, c.procedureCodeId));
    return m;
  }, [catalog]);

  useEffect(() => {
    const ac = new AbortController();
    // 1. Catalog flow — feeds the +Code search and code-change combobox.
    listProcedureCodes(ac.signal)
      .then(setCatalog)
      .catch(err => { if (!ac.signal.aborted) console.warn('[clinical] catalog load failed, using bundled codes:', err); });
    // 2. Read flow — load the demo patient's existing procedures. In mock mode
    //    we keep the curated demo table; a live backend would seed rows from this.
    listTreatmentProcedures(demoContext.patientId, ac.signal)
      .then(procs => console.info(`[clinical] loaded ${procs.length} existing procedure(s) for patient ${demoContext.patientId}${apiConfig.useMocks ? ' (mock)' : ''}`))
      .catch(err => { if (!ac.signal.aborted) console.warn('[clinical] procedure load failed:', err); });
    return () => ac.abort();
  }, []);

  // Write flow — persist a completed procedure. Fire-and-forget: the optimistic
  // UI has already updated; we log success/failure rather than block the user.
  const persistProcedure = (codeId: string | undefined, tooth: string, surface: string, status: string) => {
    if (!codeId) return;
    const procedureCodeId = codeIdByCode.get(codeId);
    if (procedureCodeId == null) return; // catalog not loaded / unknown code
    createTreatmentProcedure(buildCreateRequest({ procedureCodeId, tooth, surface, status }))
      .then(p => console.info(`[clinical] saved procedure ${p.treatmentProcedureId} (${codeId}${tooth ? ' · tooth ' + tooth : ''}${surface ? ' · ' + surface : ''})`))
      .catch(err => console.warn('[clinical] save failed:', err));
  };

  const prependPlanProcedure = (planId: string, phaseId: string, procedure: PlanProcedure) => {
    setPlansById((prev) => {
      const plan = prev[planId];
      if (!plan) return prev;
      return {
        ...prev,
        [planId]: {
          ...plan,
          phases: plan.phases.map((phase) =>
            phase.id === phaseId
              ? { ...phase, procedures: [procedure, ...phase.procedures] }
              : phase,
          ),
        },
      };
    });
  };

  // Drag-to-reorder: move codes to `index` in `toPhaseId` (index counts the target list as
  // it is now; the moved codes keep their current relative order).
  const moveProcedures = (planId: string, procedureIds: string[], toPhaseId: string, index: number) => {
    setPlansById((prev) => {
      const plan = prev[planId];
      if (!plan || !procedureIds.length) return prev;
      const ids = new Set(procedureIds);
      const moving = plan.phases.flatMap((ph) => ph.procedures).filter((p) => ids.has(p.id));
      const target = plan.phases.find((ph) => ph.id === toPhaseId);
      if (!moving.length || !target) return prev;
      // Codes leaving the target list ahead of the drop point shift it up.
      const at = index - target.procedures.slice(0, index).filter((p) => ids.has(p.id)).length;
      const phases = plan.phases.map((ph) => {
        const rest = ph.procedures.filter((p) => !ids.has(p.id));
        if (ph.id !== toPhaseId) return { ...ph, procedures: rest };
        const next = [...rest];
        next.splice(Math.min(Math.max(at, 0), next.length), 0, ...moving);
        return { ...ph, procedures: next };
      });
      // Nothing actually changed position — keep the same object so React skips the render.
      const same = phases.every((ph, i) =>
        ph.procedures.length === plan.phases[i].procedures.length
        && ph.procedures.every((p, j) => p === plan.phases[i].procedures[j]));
      return same ? prev : { ...prev, [planId]: { ...plan, phases } };
    });
  };

  // New Phase: insert an empty phase directly after `afterPhaseId` (append when null).
  const addPhase = (planId: string, afterPhaseId: string | null, phase: PlanPhase) => {
    setPlansById((prev) => {
      const plan = prev[planId];
      if (!plan) return prev;
      const at = afterPhaseId ? plan.phases.findIndex((ph) => ph.id === afterPhaseId) : -1;
      const phases = [...plan.phases];
      phases.splice(at < 0 ? phases.length : at + 1, 0, phase);
      return { ...prev, [planId]: { ...plan, phases: renumberDefaultPhases(phases), phasesTotal: phases.length } };
    });
  };

  // Drag-to-reorder phases: `index` counts the current list, so moving down accounts for the removal.
  const movePhase = (planId: string, phaseId: string, index: number) => {
    setPlansById((prev) => {
      const plan = prev[planId];
      const fromIdx = plan?.phases.findIndex((ph) => ph.id === phaseId) ?? -1;
      if (!plan || fromIdx < 0) return prev;
      const at = fromIdx < index ? index - 1 : index;
      if (at === fromIdx) return prev;
      const phases = [...plan.phases];
      const [moving] = phases.splice(fromIdx, 1);
      phases.splice(at, 0, moving);
      return { ...prev, [planId]: { ...plan, phases: renumberDefaultPhases(phases) } };
    });
  };

  // Sidebar drop: codes dragged from the table land at the end of any phase of any plan.
  const moveProceduresToPhase = (fromPlanId: string, procedureIds: string[], toPlanId: string, toPhaseId: string) => {
    if (fromPlanId === toPlanId) {
      const target = plansById[toPlanId]?.phases.find((ph) => ph.id === toPhaseId);
      if (target) moveProcedures(toPlanId, procedureIds, toPhaseId, target.procedures.length);
      return;
    }
    setPlansById((prev) => {
      const from = prev[fromPlanId];
      const to = prev[toPlanId];
      if (!from || !to || !to.phases.some((ph) => ph.id === toPhaseId)) return prev;
      const ids = new Set(procedureIds);
      const moving = from.phases.flatMap((ph) => ph.procedures).filter((p) => ids.has(p.id));
      if (!moving.length) return prev;
      return {
        ...prev,
        [fromPlanId]: { ...from, phases: from.phases.map((ph) => ({ ...ph, procedures: ph.procedures.filter((p) => !ids.has(p.id)) })) },
        [toPlanId]: { ...to, phases: to.phases.map((ph) => (ph.id === toPhaseId ? { ...ph, procedures: [...ph.procedures, ...moving] } : ph)) },
      };
    });
  };

  const renamePhase = (planId: string, phaseId: string, name: string) => {
    setPlansById((prev) => {
      const plan = prev[planId];
      if (!plan) return prev;
      return { ...prev, [planId]: { ...plan, phases: plan.phases.map((ph) => (ph.id === phaseId ? { ...ph, name } : ph)) } };
    });
  };

  // Sidebar drag: move a plan tab to just before `beforeId` (end when null).
  const movePlanTab = (planId: string, beforeId: string | null) => {
    setTxTabs((prev) => {
      const moving = prev.find((t) => t.id === planId);
      if (!moving) return prev;
      const rest = prev.filter((t) => t.id !== planId);
      const at = beforeId ? rest.findIndex((t) => t.id === beforeId) : -1;
      rest.splice(at < 0 ? rest.length : at, 0, moving);
      return rest;
    });
  };

  const addTxPlan = () => {
    const n = ++planCounterRef.current;
    const id = `tx-plan-${n}`;
    const plan = cloneTreatmentPlanMock(getTreatmentPlanMock(id));
    setPlansById((prev) => ({ ...prev, [id]: plan }));
    setTargetPhaseByPlan((prev) => ({ ...prev, [id]: firstPhaseId(plan) }));
    setTxTabs(prev => [...prev, { id, label: `New Tx Plan ${n}`, createdAt: todayLabel() }]);
    setFocusedPhaseId(null);
    setActiveTab(id);
  };

  // Care-panel treatment-plan chip: open its template in the slideout and give it a tab whose
  // table starts as the template's empty phases. Clicking the same chip again reuses its tab.
  const [openTemplateId, setOpenTemplateId] = useState<string | null>(null);
  const openPlanTemplate = (chip: ChipDef) => {
    const template = PLAN_TEMPLATES[chip.id];
    if (!template) return;
    setOpenTemplateId(template.id);
    setFocusedPhaseId(null);
    const existing = txTabs.find(t => t.templateId === template.id);
    if (existing) { setActiveTab(existing.id); return; }
    const n = ++planCounterRef.current;
    const id = `tx-plan-${n}`;
    const phases: PlanPhase[] = template.phases.map((_, i) => ({
      id: `phase-${i + 1}`, name: `Phase ${i + 1}`, showNewCodesHint: i === 0, procedures: [],
    }));
    const plan: TreatmentPlanMock = {
      status: 'Planned', linkedConditions: 0, phasesCompleted: 0, phasesTotal: phases.length, phases,
      totals: { planEstimate: '$0.00', discount: '$0.00', patientPayable: '$0.00' },
    };
    setPlansById((prev) => ({ ...prev, [id]: plan }));
    setTargetPhaseByPlan((prev) => ({ ...prev, [id]: firstPhaseId(plan) }));
    setTxTabs(prev => [...prev, { id, label: template.title, createdAt: todayLabel(), templateId: template.id }]);
    setActiveTab(id);
  };

  // Slideout "Add to plan": the ticked codes land in their phases. Tooth/surface codes take the
  // teeth armed on the odontogram (one row per tooth), area codes one row per arch/quadrant. The
  // slideout won't add until teeth are armed, so the pending-row branch is only a fallback.
  const addTemplateCodes = (templateId: string, items: { phaseIndex: number; code: PlanTemplateCode }[]) => {
    const tab = txTabs.find(t => t.templateId === templateId);
    const plan = tab && plansById[tab.id];
    if (!tab || !plan || !items.length) return;
    const armed = pendingSelection?.source === 'tooth' ? pendingSelection.selections : [];
    const rows: { phaseId: string; procedure: PlanProcedure }[] = [];
    const pendingIds: string[] = [];
    const parse = (fee: number) => ({ fee: formatFee(fee), patPayable: formatFee(fee / 2) });
    items.forEach(({ phaseIndex, code }) => {
      const dc = dentalCodes.find(c => c.code === code.code) ?? DENTAL_CODES.find(c => c.code === code.code);
      if (!dc) return;
      const chip: ChipDef = { id: `code-${dc.code}`, label: `${dc.code} - ${dc.description}`, kind: 'procedure', requires: dc.requires };
      const phaseId = (plan.phases[phaseIndex] ?? plan.phases[plan.phases.length - 1]).id;
      const nextId = () => `entry-${++entryCounterRef.current}`;
      if (dc.requires === 'none') {
        const id = nextId();
        rows.push({ phaseId, procedure: { ...chipToPlanProcedure(id, chip), ...parse(code.fee) } });
        persistProcedure(dc.code, '', '', 'proposed');
      } else if (armed.length && dc.requires === 'area') {
        // One row per distinct arch / quadrant the armed teeth sit in.
        areaIdsForTeeth(armed.map(sel => sel.meta.id), dc.area ?? 'quadrant').forEach((thArea) => {
          const id = nextId();
          rows.push({ phaseId, procedure: { ...chipToPlanProcedure(id, chip), thArea, ...parse(code.fee) } });
          applyAreaMark(chip, thArea);
          persistProcedure(dc.code, thArea, '', 'proposed');
        });
      } else if (armed.length) {
        armed.forEach((sel) => {
          const id = nextId();
          // A whole tooth carries all five surfaces.
          const whole = dc.requires === 'surface' && !sel.surface;
          const surface = dc.requires === 'surface' ? (sel.surface ?? SURFACE_CODE_TO_NAME.B) : undefined;
          const procedure = { ...chipToPlanProcedure(id, chip, sel.meta, surface), ...(surface && { surface: whole ? 'BMODL' : SURFACE_LABEL[surface] }), ...parse(code.fee) };
          rows.push({ phaseId, procedure });
          applyToothMark(chip, sel.meta.id, surface);
          persistProcedure(dc.code, sel.meta.id, procedure.surface === '--' ? '' : procedure.surface, 'proposed');
        });
      } else {
        const id = nextId();
        rows.push({ phaseId, procedure: { ...chipToPlanProcedure(id, chip, undefined, undefined, true), ...parse(code.fee) } });
        pendingIds.push(id);
      }
    });
    if (!rows.length) return;
    if (armed.length) setPendingSelection(null);
    setPendingProcedureIds((prev) => new Set([...prev, ...pendingIds]));
    setPlanHistoryProcedureIds((prev) => [...rows.map(r => r.procedure.id).reverse(), ...prev]);
    setPlansById((prev) => {
      const cur = prev[tab.id];
      const phases = cur.phases.map((ph) => {
        const added = rows.filter(r => r.phaseId === ph.id).map(r => r.procedure);
        if (!added.length) return ph;
        const procedures = [...ph.procedures, ...added];
        const fee = procedures.reduce((sum, p) => sum + (Number(p.fee.replace(/[^0-9.]/g, '')) || 0), 0);
        return { ...ph, procedures, estimate: { fee: formatFee(fee), discount: '$0.00', patPayable: formatFee(fee / 2) } };
      });
      const total = phases.reduce((sum, ph) => sum + ph.procedures.reduce((s2, p) => s2 + (Number(p.fee.replace(/[^0-9.]/g, '')) || 0), 0), 0);
      return { ...prev, [tab.id]: { ...cur, phases, totals: { planEstimate: formatFee(total), discount: '$0.00', patientPayable: formatFee(total / 2) } } };
    });
    setTxTabs(prev => prev.map(t => (t.id === tab.id ? { ...t, templateAdded: true } : t)));
    setOpenTemplateId(null);
    setActiveTab(tab.id);
    rows.forEach(r => flashRow(r.procedure.id));
  };

  const addPhaseAtEnd = (planId: string) => {
    const plan = plansById[planId];
    const nextNum = plan.phases.reduce((max, ph) => Math.max(max, Number(ph.id.replace(/\D/g, '')) || 0), 0) + 1;
    addPhase(planId, plan.phases[plan.phases.length - 1]?.id ?? null, { id: `phase-${nextNum}`, name: `Phase ${plan.phases.length + 1}`, procedures: [] });
  };

  // The slideout sits under the care panel's DOS/location/provider selectors; everything below the
  // top band narrows by its width so the plan table is never covered.
  const [addTreatmentOpen, setAddTreatmentOpen] = useState(false);
  const slideoutOpen = workspaceTab === 'chart' && !!openTemplateId && !headerCollapsed;
  const addSlideoutOpen = addTreatmentOpen;
  const [slideoutTop, setSlideoutTop] = useState(0);
  useLayoutEffect(() => {
    if (!slideoutOpen) return;
    const measure = () => {
      const el = document.querySelector('[data-care-context]');
      if (el) setSlideoutTop(el.getBoundingClientRect().bottom);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [slideoutOpen]);

  const updatePlanProcedure = (planId: string, procedureId: string, patch: Partial<PlanProcedure>) => {
    setPlansById((prev) => {
      const plan = prev[planId];
      if (!plan) return prev;
      return {
        ...prev,
        [planId]: {
          ...plan,
          phases: plan.phases.map((phase) => ({
            ...phase,
            procedures: phase.procedures.map((proc) =>
              proc.id === procedureId ? { ...proc, ...patch } : proc,
            ),
          })),
        },
      };
    });
  };

  const removePlanProcedure = (planId: string, procedureId: string) => {
    setPlansById((prev) => {
      const plan = prev[planId];
      if (!plan) return prev;
      return {
        ...prev,
        [planId]: {
          ...plan,
          phases: plan.phases.map((phase) => ({
            ...phase,
            procedures: phase.procedures.filter((proc) => proc.id !== procedureId),
          })),
        },
      };
    });
  };

  const findPlanProcedure = (planId: string, procedureId: string): PlanProcedure | undefined => {
    const plan = plansById[planId];
    if (!plan) return undefined;
    for (const phase of plan.phases) {
      const found = phase.procedures.find((p) => p.id === procedureId);
      if (found) return found;
    }
    return undefined;
  };

  const findOldestPendingPlanProcedureId = (): string | undefined => {
    if (!activePlan) return undefined;
    const plan = plansById[activePlan.id];
    if (!plan) return undefined;
    const flat = plan.phases.flatMap((p) => p.procedures);
    for (let i = flat.length - 1; i >= 0; i--) {
      if (pendingProcedureIds.has(flat[i].id)) return flat[i].id;
    }
    return undefined;
  };

  const clearPendingProcedure = (procedureId: string) => {
    setPendingProcedureIds((prev) => {
      if (!prev.has(procedureId)) return prev;
      const next = new Set(prev);
      next.delete(procedureId);
      return next;
    });
    if (editingCell?.rowId === procedureId) setEditingCell(null);
  };

  const applyToothMark = (chip: ChipDef, toothId: string, surface?: SurfaceName) => {
    const mark = chipMark(chip);
    setToothStates((prev) => {
      const prevTooth = prev[toothId] ?? { surfaces: {} };
      return surface
        ? { ...prev, [toothId]: { ...prevTooth, surfaces: { ...prevTooth.surfaces, [surface]: mark } } }
        : { ...prev, [toothId]: { ...prevTooth, whole: mark } };
    });
  };

  // `surfaceText` overrides the label when several surfaces were entered (e.g. "MOD").
  // Green flash across a row that was just added or completed (cleared after the animation).
  const flashRow = (rowId: string) => {
    setSuccessRowIds(prev => new Set(prev).add(rowId));
    setTimeout(() => {
      setSuccessRowIds(prev => {
        const next = new Set(prev);
        next.delete(rowId);
        return next;
      });
    }, 1200);
  };

  const applyEntry = (chip: ChipDef, context: CarePanelSelectionContext, meta?: ToothMeta, surface?: SurfaceName, surfaceText?: string) => {
    const id = `entry-${++entryCounterRef.current}`;
    const surfaceLabel = surfaceText ?? (surface ? SURFACE_LABEL[surface] : '');

    // Active tx plan tab: land in the selected phase only (not Chart Details).
    if (activePlan) {
      const phaseId = targetPhaseByPlan[activePlan.id]
        ?? (plansById[activePlan.id] ? firstPhaseId(plansById[activePlan.id]) : 'phase-1');
      const procedure = { ...chipToPlanProcedure(id, chip, meta, surface, false), ...(surface && { surface: surfaceLabel }) };
      prependPlanProcedure(activePlan.id, phaseId, procedure);
      setPlanHistoryProcedureIds(prev => [id, ...prev]);
      if (meta) applyToothMark(chip, meta.id, surface);
      persistProcedure(chipCodeId(chip), meta?.id ?? '', surfaceLabel, context.txType);
      flashRow(id);
      return;
    }

    const newRow: ChartEntry = {
      id,
      date: new Date().toLocaleDateString('en-US'),
      descriptionText: buildDescription(chip, meta?.id, surface, surfaceText),
      codeId: chipCodeId(chip),
      requires: chip.requires,
      logKind: logKindFor(chip, context),
      thArea: meta?.id ?? '',
      surface: surfaceLabel,
      provider: '',
      location: '',
      txPlan: '',
      phase: '',
      fees: '',
      discount: '',
      patPayable: '',
      status: statusTagFor(chip, context),
      rowAction: '',
      userName: 'Mr. John Doe',
    };
    setChartRows(prev => [newRow, ...prev]);
    flashRow(id);

    if (meta) applyToothMark(chip, meta.id, surface);

    persistProcedure(newRow.codeId, meta?.id ?? '', surfaceLabel, context.txType);
  };

  // Restore a row that was mid code-change (Esc before tooth/area is entered).
  const discardCodeChange = (rowId: string) => {
    const snapshot = codeChangeSnapshotsRef.current[rowId];
    if (!snapshot) {
      if (editingCell?.rowId === rowId) setEditingCell(null);
      return;
    }
    delete codeChangeSnapshotsRef.current[rowId];
    setChartRows(prev => prev.map(row => (row.id === rowId ? snapshot : row)));
    clearPendingRow(rowId);
    setEditingCell(null);
  };

  // Code-change from table description: user clicked a link, picked a new code.
  // A code that needs a tooth/surface routes through the SAME pending-row
  // mechanism as adding a new code — the row goes orange, the required column
  // gets a caution icon, and we auto-focus it for keyboard entry. This keeps
  // "change a code" and "add a code" looking, feeling, and behaving identically.
  const handleCodeChange = (rowId: string, code: DentalCode) => {
    setEditingRowId(null);
    if (code.requires === 'none') {
      setChartRows(prev => prev.map(row =>
        row.id === rowId
          ? { ...row, descriptionText: `${code.code} - ${code.description}`, codeId: code.code, requires: code.requires }
          : row
      ));
      return;
    }
    // Snapshot the pre-change row so Esc can discard before tooth/area is committed.
    const current = chartRows.find(row => row.id === rowId);
    if (current) codeChangeSnapshotsRef.current[rowId] = { ...current };
    // Reset to a pending state: new code, cleared tooth/surface awaiting input.
    setChartRows(prev => prev.map(row =>
      row.id === rowId
        ? { ...row, descriptionText: `${code.code} - ${code.description}`, codeId: code.code, requires: code.requires, thArea: '', surface: '' }
        : row
    ));
    setPendingRowIds(prev => new Set(prev).add(rowId));
    setChangingRowIds(prev => new Set(prev).add(rowId));
    // Area cells stay on the warning icon until click — don't auto-open the Select.
    if (code.requires !== 'area') {
      requestAnimationFrame(() => {
        setEditingCell({ rowId, field: 'thArea' });
        openToothSelectorForRowId(rowId);
      });
    }
  };

  // Tooth-first: toggle a tooth/surface in/out of the multi-select armed set.
  // Clicking an already-armed tooth/surface removes just that selection.
  const toggleToothSelection = (sel: ToothSelection) => {
    const current = pendingSelection?.selections ?? [];
    const next = current.some(s => sameSelection(s, sel))
      ? current.filter(s => !sameSelection(s, sel))
      : [...current, sel];
    setPendingSelection(next.length ? { source: 'tooth', selections: next } : null);
  };

  const handleSurfaceClick = (meta: ToothMeta, surface: SurfaceName) => {
    if (activePlan && pendingProcedureIds.size > 0) {
      const oldest = findOldestPendingPlanProcedureId();
      if (oldest) {
        // Area-scoped codes are driven solely by the Tooth/Area dropdown —
        // chart clicks on a pending area row are a deliberate no-op.
        if (findPlanProcedure(activePlan.id, oldest)?.requires === 'area') return;
        finalizePlanProcedure(activePlan.id, oldest, meta, surface); return;
      }
    }
    const oldestChartEntry = [...planHistoryRows, ...chartRows]
      .reverse()
      .find(isPendingChartEntry);
    if (oldestChartEntry) {
      if (oldestChartEntry.requires === 'area') return;
      finalizePendingRow(oldestChartEntry.id, meta, surface); return;
    }
    toggleToothSelection({ meta, surface });
  };

  const handleWholeToothClick = (meta: ToothMeta) => {
    if (activePlan && pendingProcedureIds.size > 0) {
      const oldest = findOldestPendingPlanProcedureId();
      if (oldest) {
        if (findPlanProcedure(activePlan.id, oldest)?.requires === 'area') return;
        finalizePlanProcedure(activePlan.id, oldest, meta); return;
      }
    }
    const oldestChartEntry = [...planHistoryRows, ...chartRows]
      .reverse()
      .find(isPendingChartEntry);
    if (oldestChartEntry) {
      if (oldestChartEntry.requires === 'area') return;
      finalizePendingRow(oldestChartEntry.id, meta); return;
    }
    toggleToothSelection({ meta });
  };

  // Chip-first: same as +Code — insert a row immediately. Tooth/surface codes
  // land as pending rows (keyboard or odontogram completes them). Tooth-first
  // multi-select still applies one completed row per armed selection.
  const handleChipSelect = (chip: ChipDef, context: CarePanelSelectionContext, input?: CodeInput) => {
    // Tooth/surface collected in the chip's popover: add a finished row.
    if (input) {
      addCompletedCodeRow(chip, context, input);
      return;
    }
    if (pendingSelection?.source === 'tooth') {
      pendingSelection.selections.forEach(sel =>
        applyEntry(chip, context, sel.meta, chip.requires === 'surface' ? sel.surface : undefined)
      );
      setPendingSelection(null);
      return;
    }
    if (chip.requires === 'none') {
      applyEntry(chip, context);
      return;
    }

    const id = `entry-${++entryCounterRef.current}`;

    if (activePlan) {
      const phaseId = targetPhaseByPlan[activePlan.id]
        ?? (plansById[activePlan.id] ? firstPhaseId(plansById[activePlan.id]) : 'phase-1');
      const procedure = chipToPlanProcedure(id, chip, undefined, undefined, true);
      prependPlanProcedure(activePlan.id, phaseId, procedure);
      setPlanHistoryProcedureIds(prev => [id, ...prev]);
      setPendingProcedureIds((prev) => new Set(prev).add(id));
      // Match Chart: pending Th/Area stays on the warning until click.
      return;
    }

    const newRow: ChartEntry = {
      id,
      date: new Date().toLocaleDateString('en-US'),
      descriptionText: chip.label,
      codeId: chipCodeId(chip),
      requires: chip.requires,
      logKind: logKindFor(chip, context),
      thArea: '',
      surface: '',
      provider: '',
      location: '',
      txPlan: '',
      phase: '',
      fees: '',
      discount: '',
      patPayable: '',
      status: statusTagFor(chip, context),
      rowAction: '',
      userName: 'Mr. John Doe',
    };
    setChartRows(prev => [newRow, ...prev]);
    setPendingRowIds(prev => new Set(prev).add(id));
  };

  // Adds a row for a +Code pick whose tooth/surface/area came from the popover,
  // so it never lands in the pending state.
  const addCompletedCodeRow = (chip: ChipDef, context: CarePanelSelectionContext, input: CodeInput) => {
    const { thArea, surface: letters } = input;
    if (chip.requires === 'area') {
      const id = `entry-${++entryCounterRef.current}`;
      const areaLabel = AREA_PRESETS.find(a => a.id === thArea)?.label ?? thArea;
      if (activePlan) {
        const phaseId = targetPhaseByPlan[activePlan.id]
          ?? (plansById[activePlan.id] ? firstPhaseId(plansById[activePlan.id]) : 'phase-1');
        prependPlanProcedure(activePlan.id, phaseId, { ...chipToPlanProcedure(id, chip), thArea });
        setPlanHistoryProcedureIds(prev => [id, ...prev]);
      } else {
        setChartRows(prev => [{
          id,
          date: new Date().toLocaleDateString('en-US'),
          descriptionText: buildAreaDescription(chip, areaLabel),
          codeId: chipCodeId(chip),
          requires: chip.requires,
          logKind: logKindFor(chip, context),
          thArea,
          surface: '',
          provider: '',
          location: '',
          txPlan: '',
          phase: '',
          fees: '',
          discount: '',
          patPayable: '',
          status: statusTagFor(chip, context),
          rowAction: '',
          userName: 'Mr. John Doe',
        }, ...prev]);
      }
      applyAreaMark(chip, thArea);
      persistProcedure(chipCodeId(chip), thArea, '', context.txType);
      flashRow(id);
      return;
    }
    const surfaceName = chip.requires === 'surface' && letters
      ? SURFACE_CODE_TO_NAME[letters.charAt(0)]
      : undefined;
    applyEntry(chip, context, { id: thArea } as ToothMeta, surfaceName, surfaceName ? letters : undefined);
  };

  // Tooth/surface armed on the odontogram fills a +Code pick directly, so the
  // required-fields popover is skipped. Picking a whole tooth selects all of its
  // surfaces, so a surface code is always satisfied; an area code takes the arch /
  // quadrant the armed teeth sit in.
  const codeUsesArmedSelection = (code: DentalCode) =>
    pendingSelection?.source === 'tooth'
    && (code.requires === 'tooth' || code.requires === 'surface' || code.requires === 'area');

  // Add Treatment slideout "Add to Treatment": every completed table row lands on the chart grid.
  const addTreatmentRows = (rows: TreatmentRow[], context: CarePanelSelectionContext) => {
    rows.forEach(({ chip, thArea, surface }) =>
      chip.requires === 'none' ? applyEntry(chip, context) : addCompletedCodeRow(chip, context, { thArea, surface }));
    setAddTreatmentOpen(false);
  };

  // +Code combobox: selecting a code adds a row immediately. If the code
  // requires tooth/surface input the row is inserted in a pending state
  // (highlighted) — the combobox stays open so the user can keep adding.
  // Tooth-first: if a tooth/surface is already armed from the odontogram,
  // it applies to the new row directly — no pending input needed.
  const handleCodeSearchSelect = (code: DentalCode, context: CarePanelSelectionContext, input?: CodeInput) => {
    const chip: ChipDef = {
      id: `code-${code.code}`,
      label: `${code.code} - ${code.description}`,
      kind: 'procedure',
      requires: code.requires,
    };
    // Required fields were collected in the +Code popover — add a finished row.
    if (input) {
      addCompletedCodeRow(chip, context, input);
      setPendingSelection(null); // the odontogram pick was consumed by the popover
      return;
    }
    if (pendingSelection?.source === 'tooth' && code.requires === 'area') {
      // One row per distinct arch / quadrant the armed teeth belong to.
      areaIdsForTeeth(pendingSelection.selections.map(sel => sel.meta.id), code.area ?? 'quadrant')
        .forEach(thArea => addCompletedCodeRow(chip, context, { thArea, surface: '' }));
      setPendingSelection(null);
      return;
    }
    if (pendingSelection?.source === 'tooth' && code.requires !== 'none') {
      // Multi-select: one row per armed tooth/surface.
      pendingSelection.selections.forEach(sel => {
        // A whole tooth carries all five surfaces.
        if (code.requires === 'surface' && !sel.surface) applyEntry(chip, context, sel.meta, SURFACE_CODE_TO_NAME.B, 'BMODL');
        else applyEntry(chip, context, sel.meta, code.requires === 'surface' ? sel.surface : undefined);
      });
      setPendingSelection(null);
      return;
    }

    const id = `entry-${++entryCounterRef.current}`;

    if (activePlan) {
      const phaseId = targetPhaseByPlan[activePlan.id]
        ?? (plansById[activePlan.id] ? firstPhaseId(plansById[activePlan.id]) : 'phase-1');
      const pending = code.requires !== 'none';
      const procedure = chipToPlanProcedure(id, chip, undefined, undefined, pending);
      prependPlanProcedure(activePlan.id, phaseId, procedure);
      setPlanHistoryProcedureIds(prev => [id, ...prev]);
      if (pending) {
        setPendingProcedureIds((prev) => new Set(prev).add(id));
        // Match Chart: pending Th/Area stays on the warning until click.
      } else {
        persistProcedure(code.code, '', '', context.txType);
      }
      return;
    }

    const newRow: ChartEntry = {
      id,
      date: new Date().toLocaleDateString('en-US'),
      descriptionText: `${code.code} - ${code.description}`,
      codeId: code.code,
      requires: code.requires,
      logKind: logKindFor(chip, context),
      thArea: '',
      surface: '',
      provider: '',
      location: '',
      txPlan: '',
      phase: '',
      fees: '',
      discount: '',
      patPayable: '',
      status: statusTagFor(chip, context),
      rowAction: '',
      userName: 'Mr. John Doe',
    };
    setChartRows(prev => [newRow, ...prev]);
    if (code.requires !== 'none') {
      setPendingRowIds(prev => new Set(prev).add(id));
    } else {
      // No tooth/surface needed — the row is complete, so persist immediately.
      persistProcedure(code.code, '', '', context.txType);
    }
  };

  // Finalize a pending row when the user clicks a tooth/surface on the odontogram.
  const finalizePendingRow = (rowId: string, meta: ToothMeta, surface?: SurfaceName) => {
    const row = findChartEntry(rowId);
    if (!row) return;
    if (row.planId) {
      finalizePlanProcedure(row.planId, rowId, meta, surface);
      return;
    }
    const chip = resolveRowChip(row, dentalCodes);
    if (!chip) return;
    const useSurface = chip.requires === 'surface' ? surface : undefined;
    const desc = buildDescription(chip, meta.id, useSurface);
    setChartRows(prev => prev.map(r =>
      r.id === rowId
        ? { ...r, descriptionText: desc, thArea: meta.id, surface: useSurface ? SURFACE_LABEL[useSurface] : '' }
        : r
    ));
    applyToothMark(chip, meta.id, useSurface);
    clearPendingRow(rowId);
    persistProcedure(chipCodeId(chip), meta.id, useSurface ? SURFACE_LABEL[useSurface] : '', 'Proposed');
  };

  const finalizePlanProcedure = (planId: string, procedureId: string, meta: ToothMeta, surface?: SurfaceName) => {
    const proc = findPlanProcedure(planId, procedureId);
    if (!proc) return;
    const requires = proc.requires ?? 'tooth';
    const chip: ChipDef = {
      id: proc.codeId ? `code-${proc.codeId}` : proc.id,
      label: proc.code,
      kind: 'procedure',
      requires,
    };
    const useSurface = requires === 'surface' ? surface : undefined;
    updatePlanProcedure(planId, procedureId, {
      thArea: meta.id,
      surface: useSurface ? SURFACE_LABEL[useSurface] : '--',
    });
    applyToothMark(chip, meta.id, useSurface);
    clearPendingProcedure(procedureId);
    persistProcedure(proc.codeId, meta.id, useSurface ? SURFACE_LABEL[useSurface] : '', 'Proposed');
  };

  // Opens the Tooth and Surface Selector popover above a pending row's
  // Th/Area or Surface cell — triggered by clicking into that cell, same as
  // the existing inline-edit entry point.
  const openToothSelectorForRow = (row: ChartEntry, anchorEl: HTMLElement) => {
    const chip = resolveRowChip(row, dentalCodes);
    if (!chip) return;
    setToothSelectorRequest({ chip, rowId: row.id, anchorEl });
  };

  // Same as openToothSelectorForRow, but looks the row and its <tr> up by id —
  // for auto-focus flows (advancing to the next pending row, a code change
  // resetting a row to pending) that don't have a click event to anchor from.
  const openToothSelectorForRowId = (rowId: string) => {
    const row = findChartEntry(rowId);
    if (!row) return;
    // Chart tab rows are <tr data-row-id>; Treatment Planner rows are <div data-row-id>.
    const anchorEl = document.querySelector<HTMLElement>(`[data-row-id="${rowId}"]`);
    if (!anchorEl) return;
    openToothSelectorForRow(row, anchorEl);
  };

  // Live-writes a tooth/surface draft value as the user interacts with the
  // Tooth and Surface Selector popover — the same row/procedure fields the
  // inline cell editors read and write, so either UI reflects the other
  // immediately. Mirrors the row.planId dispatch handleCellEditCommit uses.
  const updateDraftField = (id: string, field: 'thArea' | 'surface', value: string) => {
    const row = findChartEntry(id);
    if (row?.planId) {
      updatePlanProcedure(row.planId, id, { [field]: value } as Partial<PlanProcedure>);
    } else {
      setChartRows(prev => prev.map(r => (r.id === id ? { ...r, [field]: value } : r)));
    }
  };

  // Finalizes the row/procedure the Tooth and Surface Selector is open for —
  // the same finalize path as pressing Enter in the inline cell editors.
  // `overrides` lets a just-clicked value be used immediately, without
  // waiting for the setChartRows/updatePlanProcedure update it triggers to
  // actually land (state updates are async, so re-reading the row here could
  // still see the pre-click value).
  const handleToothSelectorApply = (overrides?: { thArea?: string; surface?: string }) => {
    if (!toothSelectorRequest) return;
    const row = findChartEntry(toothSelectorRequest.rowId);
    if (!row) return;
    const toothId = overrides?.thArea ?? (row.thArea as string) ?? '';
    const rawSurface = overrides?.surface ?? (row.surface as string) ?? '';
    const surface = rawSurface && rawSurface !== '--' ? rawSurface : '';
    if (row.planId) {
      completeEditedPlanProcedure(row.planId, toothSelectorRequest.rowId, toothId, surface);
    } else {
      completeEditedRow(toothSelectorRequest.rowId, toothId, surface);
    }
  };

  // Batch-mark every tooth in an area preset — reuses the same per-tooth
  // odontogram state `applyToothMark` already writes, just looped over the
  // preset's tooth list instead of a single tooth.
  const applyAreaMark = (chip: ChipDef, areaId: string) => {
    (AREA_PRESET_TEETH[areaId] ?? []).forEach(toothId => applyToothMark(chip, toothId));
  };

  // Area-scoped codes are driven by the Tooth/Area dropdown, not an odontogram
  // click — this is the dropdown's onValueChange target.
  const finalizeAreaSelection = (rowId: string, areaId: string) => {
    const row = findChartEntry(rowId);
    if (!row) return;
    if (row.planId) {
      finalizePlanAreaSelection(row.planId, rowId, areaId);
      return;
    }
    const chip = resolveRowChip(row, dentalCodes);
    if (!chip) return;
    const areaLabel = AREA_PRESETS.find(a => a.id === areaId)?.label ?? areaId;
    setChartRows(prev => prev.map(r =>
      r.id === rowId
        ? { ...r, descriptionText: buildAreaDescription(chip, areaLabel), thArea: areaId, surface: '' }
        : r
    ));
    applyAreaMark(chip, areaId);
    clearPendingRow(rowId);
    setEditingCell(null);
    persistProcedure(chipCodeId(chip), areaId, '', 'Proposed');
  };

  const finalizePlanAreaSelection = (planId: string, procedureId: string, areaId: string) => {
    const proc = findPlanProcedure(planId, procedureId);
    if (!proc) return;
    const chip: ChipDef = {
      id: proc.codeId ? `code-${proc.codeId}` : proc.id,
      label: proc.code,
      kind: 'procedure',
      requires: 'area',
    };
    updatePlanProcedure(planId, procedureId, { thArea: areaId, surface: '--' });
    applyAreaMark(chip, areaId);
    clearPendingProcedure(procedureId);
    setEditingCell(null);
    persistProcedure(proc.codeId, areaId, '', 'Proposed');
  };

  // Remove a row from every "pending" tracking set — used whenever a row
  // leaves the pending state (completed, finalized, discarded, or deleted).
  const clearPendingRow = (rowId: string) => {
    delete codeChangeSnapshotsRef.current[rowId];
    setPendingRowIds(prev => {
      const next = new Set(prev);
      next.delete(rowId);
      return next;
    });
    setChangingRowIds(prev => {
      if (!prev.has(rowId)) return prev;
      const next = new Set(prev);
      next.delete(rowId);
      return next;
    });
  };

  // Escape: close code-change combobox → discard in-progress re-code → clear tooth-first arming.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (editingRowId) { setEditingRowId(null); return; }
      if (changingRowIds.size > 0) {
        const rowId = editingCell?.rowId && changingRowIds.has(editingCell.rowId)
          ? editingCell.rowId
          : [...changingRowIds][changingRowIds.size - 1];
        discardCodeChange(rowId);
        return;
      }
      setPendingSelection(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [editingRowId, changingRowIds, editingCell]);

  const isValidTooth = (v: string): string | null => {
    const num = parseInt(v, 10);
    if (isNaN(num) || String(num) !== v) return 'Enter a valid tooth number';
    const q = Math.floor(num / 10);
    const t = num % 10;
    // FDI numbering — permanent: quadrants 1-4, positions 1-8; primary
    // (deciduous): quadrants 5-8, positions 1-5. Validate against the active
    // dentition tab so charting matches what the odontogram shows.
    if (q >= 5 && q <= 8) {
      if (t < 1 || t > 5) return 'Primary tooth must be 51-55, 61-65, 71-75, or 81-85';
    } else {
      const isPermanent = [1, 2, 3, 4].includes(q) && t >= 1 && t <= 8;
      if (!isPermanent) return 'Tooth must be 11-18, 21-28, 31-38, or 41-48';
    }
    // Per-tooth: the position must currently hold this kind of tooth, and be erupted.
    const slot = slotKeyFromId(v);
    const state = slot ? toothTypes[slot] : undefined;
    // The mixed view shows every primary tooth in its own row, so a primary number is on the chart
    // there whatever the position currently holds (it has its own unerupted flag over a permanent position).
    const inPrimaryRow = dentitionView === 'mixed' && q >= 5;
    if (state && !inPrimaryRow && state.kind !== (q >= 5 ? 'primary' : 'permanent')) return `Tooth ${v} isn't on the chart (that position is ${state.kind})`;
    const unerupted = inPrimaryRow && state?.kind === 'permanent' ? state.primaryUnerupted : state?.unerupted;
    if (unerupted) return `Tooth ${v} is unerupted`;
    return null;
  };

  const VALID_SURFACES = new Set(['M', 'O', 'D', 'B', 'L', 'I', 'P']);
  const isValidSurface = (v: string): string | null => {
    const upper = v.toUpperCase();
    if (!upper) return 'Enter a surface code';
    const chars = upper.split('');
    if (!chars.every(c => VALID_SURFACES.has(c))) return 'Valid surfaces: M, O, D, B, L, I, P';
    if (new Set(chars).size !== chars.length) return 'Duplicate surface letters';
    return null;
  };

  const SURFACE_CODE_TO_NAME: Record<string, SurfaceName> = {
    M: 'mesial', O: 'occlusal', D: 'distal', B: 'buccal', L: 'lingual', I: 'incisal', P: 'palatal',
  };

  const handleCellEditCommit = (rowId: string, field: 'thArea' | 'surface', value: string) => {
    const row = findChartEntry(rowId);
    if (!row) return;
    if (row.planId) {
      handlePlanCellEditCommit(row.planId, rowId, field, value);
      return;
    }
    const chip = resolveRowChip(row, dentalCodes);
    if (!chip) return;

    if (field === 'thArea') {
      const err = isValidTooth(value);
      if (err) return;
      setChartRows(prev => prev.map(r => r.id === rowId ? { ...r, thArea: value } : r));
      if (chip.requires === 'surface') {
        setEditingCell({ rowId, field: 'surface' });
        return;
      }
      completeEditedRow(rowId, value, '');
    } else {
      const err = isValidSurface(value);
      if (err) return;
      const updatedRow = findChartEntry(rowId);
      completeEditedRow(rowId, updatedRow?.thArea as string || '', value.toUpperCase());
    }
  };

  const handlePlanCellEditCommit = (planId: string, procedureId: string, field: 'thArea' | 'surface', value: string) => {
    const proc = findPlanProcedure(planId, procedureId);
    if (!proc) return;
    const requires = proc.requires ?? 'tooth';

    if (field === 'thArea') {
      const err = isValidTooth(value);
      if (err) return;
      updatePlanProcedure(planId, procedureId, { thArea: value });
      if (requires === 'surface') {
        setEditingCell({ rowId: procedureId, field: 'surface' });
        return;
      }
      completeEditedPlanProcedure(planId, procedureId, value, '');
    } else {
      const err = isValidSurface(value);
      if (err) return;
      const latest = findPlanProcedure(planId, procedureId);
      completeEditedPlanProcedure(planId, procedureId, latest?.thArea || '', value.toUpperCase());
    }
  };

  const completeEditedPlanProcedure = (planId: string, procedureId: string, thArea: string, surfaceCode: string) => {
    const proc = findPlanProcedure(planId, procedureId);
    if (!proc) return;
    const requires = proc.requires ?? 'tooth';
    const chip: ChipDef = {
      id: proc.codeId ? `code-${proc.codeId}` : proc.id,
      label: proc.code,
      kind: 'procedure',
      requires,
    };
    const surfaceName = surfaceCode ? SURFACE_CODE_TO_NAME[surfaceCode.charAt(0)] : undefined;
    const surfaceLabel = surfaceCode || '--';

    updatePlanProcedure(planId, procedureId, {
      thArea,
      surface: surfaceLabel,
    });

    if (thArea) {
      applyToothMark(chip, thArea, surfaceName);
    }

    clearPendingProcedure(procedureId);
    persistProcedure(proc.codeId, thArea, surfaceCode || '', 'Proposed');
    setToothSelectorRequest(prev => (prev && prev.rowId === procedureId ? null : prev));
    flashRow(procedureId);

    const plan = plansById[planId];
    const flat = plan?.phases.flatMap((p) => p.procedures) ?? [];
    const currentIdx = flat.findIndex((p) => p.id === procedureId);
    const nextBelow = flat.find((p, i) =>
      i > currentIdx
      && pendingProcedureIds.has(p.id)
      && p.id !== procedureId
      && p.requires !== 'area',
    );
    if (nextBelow) {
      requestAnimationFrame(() => {
        setEditingCell({ rowId: nextBelow.id, field: 'thArea' });
        openToothSelectorForRowId(nextBelow.id);
      });
    } else {
      setEditingCell(null);
    }
  };

  const completeEditedRow = (rowId: string, thArea: string, surfaceCode: string) => {
    const row = findChartEntry(rowId);
    if (!row) return;
    const chip = resolveRowChip(row, dentalCodes);
    if (!chip) return;

    const surfaceName = chip.requires === 'surface' && surfaceCode
      ? SURFACE_CODE_TO_NAME[surfaceCode.charAt(0)]
      : undefined;
    const desc = buildDescription(chip, thArea, surfaceName);
    const surfaceLabel = surfaceCode || '';

    setChartRows(prev => prev.map(r =>
      r.id === rowId ? { ...r, descriptionText: desc, thArea, surface: surfaceLabel } : r
    ));

    applyToothMark(chip, thArea, surfaceName);

    clearPendingRow(rowId);
    persistProcedure(chipCodeId(chip), thArea, surfaceLabel, 'Proposed');
    setToothSelectorRequest(prev => (prev && prev.rowId === rowId ? null : prev));

    flashRow(rowId);

    const currentIdx = chartRows.findIndex(r => r.id === rowId);
    const nextBelow = chartRows.find((r, i) =>
      i > currentIdx
      && pendingRowIds.has(r.id)
      && r.id !== rowId
      && r.requires !== 'area',
    );
    if (nextBelow) {
      requestAnimationFrame(() => {
        setEditingCell({ rowId: nextBelow.id, field: 'thArea' });
        openToothSelectorForRowId(nextBelow.id);
      });
    } else {
      setEditingCell(null);
    }
  };

  const handleDeletePendingRow = (rowId: string) => {
    if (deletingRowIds.has(rowId)) return;
    const row = findChartEntry(rowId);
    if (editingCell?.rowId === rowId) setEditingCell(null);
    setDeletingRowIds(prev => new Set(prev).add(rowId));

    const removeRow = () => {
      if (row?.planId) {
        removePlanProcedure(row.planId, rowId);
        clearPendingProcedure(rowId);
        setPlanHistoryProcedureIds(prev => prev.filter(id => id !== rowId));
      } else {
        setChartRows(prev => prev.filter(r => r.id !== rowId));
        clearPendingRow(rowId);
      }
      setDeletingRowIds(prev => {
        const next = new Set(prev);
        next.delete(rowId);
        return next;
      });
    };

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.setTimeout(removeRow, reduceMotion ? 0 : PENDING_ROW_ANIMATION_MS);
  };

  const handleDeletePendingProcedure = (procedureId: string) => {
    if (!activePlan) return;
    removePlanProcedure(activePlan.id, procedureId);
    clearPendingProcedure(procedureId);
    setPlanHistoryProcedureIds(prev => prev.filter(id => id !== procedureId));
  };

  const armedTeeth: ArmedTooth[] = pendingSelection
    ? pendingSelection.selections.map(s => ({ toothId: s.meta.id, surface: s.surface }))
    : [];

  const isNoteRow = (text: string) => text.includes('|') && text.includes('ADAS');
  const hasCodeId = (row: ChartEntry) => !!row.codeId;

  const chartColumns: Column<ChartEntry>[] = useMemo(() => [
    { key: 'date',        header: 'Date', sortable: true, width: 100 },
    { key: 'descriptionText', header: 'Description', minWidth: 240, render: (_v, row) => {
      if (editingRowId === row.id) {
        return (
          <CodeChangeCombobox
            currentCodeId={row.codeId}
            codes={dentalCodes}
            onSelect={code => handleCodeChange(row.id, code)}
            onClose={() => setEditingRowId(null)}
          />
        );
      }
      if (isPendingChartEntry(row)) {
        return (
          <span style={{ ...truncateCell, color: 'var(--orange-100)', fontWeight: 500 }}>
            {row.descriptionText} — select {row.requires === 'surface' ? 'a surface' : row.requires === 'area' ? 'an area' : 'a tooth'}
          </span>
        );
      }
      const text = row.descriptionText as string;
      if (isNoteRow(text)) return <DescNote text={text} />;
      if (hasCodeId(row)) {
        return <DescLink text={text} onClick={() => setEditingRowId(row.id)} />;
      }
      return <DescLink text={text} withPreview={false} />;
    }},
    { key: 'thArea',      header: 'Th/Area',         width: 100,  render: (_v, row) => {
      if (!isPendingChartEntry(row)) return (row.thArea as string) || '--';
      if (!row.requires || row.requires === 'none') return (row.thArea as string) || '--';
      if (row.requires === 'area') {
        if (editingCell?.rowId === row.id && editingCell.field === 'thArea') {
          return (
            <Select
              value={row.thArea || null}
              defaultOpen
              onOpenChange={(open, details) => {
                if (open) return;
                if (details.reason === 'escape-key' && changingRowIds.has(row.id)) {
                  discardCodeChange(row.id);
                  return;
                }
                setEditingCell(null);
              }}
              onValueChange={val => { if (typeof val === 'string') finalizeAreaSelection(row.id, val); }}
            >
              <SelectTrigger className={appStyles.AreaSelect} placeholder="Choose area" aria-label="Choose area" />
              <SelectContent positionerStyle={{ width: 200, minWidth: 200 }}>
                {AREA_PRESETS.map(preset => (
                  <SelectItem key={preset.id} value={preset.id}>{preset.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          );
        }
        if (row.thArea) {
          return (
            <span
              style={{ cursor: 'pointer' }}
              onClick={() => setEditingCell({ rowId: row.id, field: 'thArea' })}
            >
              {row.thArea}
            </span>
          );
        }
        return (
          <span className={appStyles.PendingCell} onClick={() => setEditingCell({ rowId: row.id, field: 'thArea' })}>
            <WarningIcon />
          </span>
        );
      }
      if (editingCell?.rowId === row.id && editingCell.field === 'thArea') {
        return (
          <InlineEditCell
            field="thArea"
            value={(row.thArea as string) || ''}
            onChange={val => updateDraftField(row.id, 'thArea', val)}
            validate={isValidTooth}
            onCommit={val => handleCellEditCommit(row.id, 'thArea', val)}
            onCancel={() => setEditingCell(null)}
            onEscape={changingRowIds.has(row.id) ? () => discardCodeChange(row.id) : undefined}
          />
        );
      }
      // Tooth already entered (e.g. waiting on surface) — show it, not the warning.
      if (row.thArea) {
        return (
          <span
            style={{ cursor: 'pointer' }}
            onClick={(e) => { setEditingCell({ rowId: row.id, field: 'thArea' }); openToothSelectorForRow(row, e.currentTarget.closest('tr') ?? e.currentTarget); }}
          >
            {row.thArea}
          </span>
        );
      }
      return (
        <span
          className={appStyles.PendingCell}
          onClick={(e) => { setEditingCell({ rowId: row.id, field: 'thArea' }); openToothSelectorForRow(row, e.currentTarget.closest('tr') ?? e.currentTarget); }}
        >
          <WarningIcon />
        </span>
      );
    }},
    { key: 'surface',     header: 'Surface',         width: 90,  render: (_v, row) => {
      if (!isPendingChartEntry(row)) return (row.surface as string) || '--';
      if (row.requires !== 'surface') return (row.surface as string) || '--';
      if (editingCell?.rowId === row.id && editingCell.field === 'surface') {
        return (
          <InlineEditCell
            field="surface"
            value={(() => { const s = row.surface as string; return s && s !== '--' ? s : ''; })()}
            onChange={val => updateDraftField(row.id, 'surface', val)}
            validate={isValidSurface}
            onCommit={val => handleCellEditCommit(row.id, 'surface', val)}
            onCancel={() => setEditingCell(null)}
            onEscape={changingRowIds.has(row.id) ? () => discardCodeChange(row.id) : undefined}
          />
        );
      }
      if (row.thArea) {
        return (
          <span
            className={appStyles.PendingCell}
            onClick={(e) => { setEditingCell({ rowId: row.id, field: 'surface' }); openToothSelectorForRow(row, e.currentTarget.closest('tr') ?? e.currentTarget); }}
          >
            <WarningIcon />
          </span>
        );
      }
      return (
        <span
          className={appStyles.PendingCell}
          onClick={(e) => openToothSelectorForRow(row, e.currentTarget.closest('tr') ?? e.currentTarget)}
        >
          <WarningIcon />
        </span>
      );
    }},
    { key: 'provider',    header: 'Provider',        width: 90,  render: v => v },
    { key: 'location',    header: 'Location',        width: 90,  render: v => v },
    { key: 'txPlan',      header: 'Tx Plan',         width: 110, render: v => v || '--' },
    { key: 'phase',       header: 'Phase',           width: 100, render: v => v || '--' },
    ...(showFeeEstimates ? [
      { key: 'fees',        header: 'Fees',            width: 90 },
      { key: 'discount',    header: 'Discount',        width: 90 },
      { key: 'patPayable',  header: 'Pat. Payable',    width: 100 },
    ] as Column<ChartEntry>[] : []),
    { key: 'status',      header: 'Status',          width: 140, render: v => v },
    { key: 'rowAction',   header: '',                width: 32,  render: v => v },
    { key: 'userName',    header: 'User Name',       width: 100, render: (v, row) => {
      // Delete (✕) is only for newly-added pending rows — re-coding an
      // existing row has an original to preserve, so no delete affordance. It
      // lives inside User Name because pending rows must not add a new column.
      const canDelete = isPendingChartEntry(row) && !changingRowIds.has(row.id);
      return (
        <div className={appStyles.UserNameCell}>
          <span className={appStyles.UserNameValue}>{v}</span>
          {canDelete && (
            <Button
              type="button"
              variant="secondary-destructive-ghost"
              iconOnly
              leftIcon={<CloseIcon />}
              onClick={() => handleDeletePendingRow(row.id)}
              aria-label="Remove pending row"
            />
          )}
        </div>
      );
    }},
  ], [editingRowId, pendingRowIds, pendingProcedureIds, deletingRowIds, changingRowIds, editingCell, successRowIds, dentalCodes, dentitionView, toothTypes, showFeeEstimates]);

  const handleWorkspaceTabChange = (value: string) => {
    if (value !== 'chart' && value !== 'planner') return;
    if (value === 'planner') { setActiveTab('all-on-4'); setFocusedPhaseId(null); }
    else if (isUngroupedPlanId(activeTab)) setActiveTab('chart-details');
    setWorkspaceTab(value);
  };

  const workspaceTabs = (
    <Tabs
      variant="primary"
      value={workspaceTab}
      onValueChange={handleWorkspaceTabChange}
      style={{ width: 'auto', flexShrink: 0 }}
    >
      <TabsList>
        <TabsTab value="chart">Chart</TabsTab>
        <TabsTab value="planner">Treatment Planner</TabsTab>
      </TabsList>
    </Tabs>
  );

  const renderActiveTreatmentPlanView = (compact = false) => activePlan && activePlanData ? (
    <TreatmentPlanView
      planId={activePlan.id}
      plan={activePlanData}
      planLabel={activePlan.label}
      compact={compact}
      simple={!!activePlan.templateId && !activePlan.templateAdded}
      onPlanLabelChange={(label) => {
        setTxTabs((prev) =>
          prev.map((tab) => (tab.id === activePlan.id ? { ...tab, label } : tab)),
        );
      }}
      targetPhaseId={targetPhaseId}
      flat={compact && isUngroupedPlanId(activePlan.id)}
      visiblePhaseId={compact && activePlanData.phases.some((ph) => ph.id === focusedPhaseId) ? focusedPhaseId : null}
      onRenamePhase={(phaseId, name) => renamePhase(activePlan.id, phaseId, name)}
      onMoveProcedure={(procedureIds, phaseId, index) => moveProcedures(activePlan.id, procedureIds, phaseId, index)}
      onMovePhase={(phaseId, index) => movePhase(activePlan.id, phaseId, index)}
      onAddPhase={(afterPhaseId, phase) => addPhase(activePlan.id, afterPhaseId, phase)}
      codes={compact ? dentalCodes : undefined}
      onAddCode={compact ? (code, input) => handleCodeSearchSelect(code, { tab: 'new', txType: 'proposed' }, input) : undefined}
      onOpenSlideout={compact ? () => { setOpenTemplateId(null); setAddTreatmentOpen(true); } : undefined}
      onSelectTargetPhase={(phaseId) => {
        setTargetPhaseByPlan((prev) => ({ ...prev, [activePlan.id]: phaseId }));
      }}
      pendingProcedureIds={pendingProcedureIds}
      editingCell={
        editingCell && pendingProcedureIds.has(editingCell.rowId) ? editingCell : null
      }
      onStartEditCell={(rowId, field, anchorEl) => {
        setEditingCell({ rowId, field });
        if (anchorEl) {
          const row = findChartEntry(rowId);
          if (row) openToothSelectorForRow(row, anchorEl);
        }
      }}
      onCommitCell={(procedureId, field, value) =>
        handlePlanCellEditCommit(activePlan.id, procedureId, field, value)
      }
      onCancelEditCell={() => setEditingCell(null)}
      onDraftChange={(procedureId, field, value) => updateDraftField(procedureId, field, value)}
      onDeletePendingProcedure={handleDeletePendingProcedure}
      isValidTooth={isValidTooth}
      isValidSurface={isValidSurface}
      onSelectArea={(procedureId, areaId) =>
        finalizePlanAreaSelection(activePlan.id, procedureId, areaId)
      }
    />
  ) : null;

  return (
    <div className="root" style={{ fontFamily: 'inherit', display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
      <GlobalHeader />
      <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
      <ClinicalSidebar />
      <main style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <PatientHeader
        avatarSrc="https://i.pravatar.cc/150?img=12"
        name="Mr. John Doe"
        patientId="11091"
        dob="09/12/1990"
        age="29y 1m"
        gender="Male"
        relationshipTag={{ label: 'RP', color: 'green', variant: 'fill' }}
        statusTag={{ label: 'Active', color: 'green', variant: 'semi' }}
        chartFlags={[
          { label: 'CDB', color: 'orange' },
          { label: 'DV', color: 'red' },
          { label: 'CDBS', color: 'orange' },
          { label: 'PV', color: 'orange' },
          { label: 'RO', color: 'red' },
        ]}
        linkedAccountMembers={{ count: 4, label: 'Linked Acct Members' }}
        referralSources={{ count: 2, label: 'Ref. Sources' }}
        insuranceDescription="Medibank Private Limited, Medicare Insurance"
        totalBalance="$0.00"
        unappliedCredits="$50.00"
        balanceHidden={balanceHidden}
        onToggleBalanceVisibility={() => setBalanceHidden(v => !v)}
        onNameClick={() => setShowPendingRecalls(v => !v)}
      />

      {/* One persistent shell owns the workspace tabs in both views. The primary
          column widens as the CarePanel leaves and narrows as it returns, so
          React never swaps one tab bar for another. */}
      <div
        className={[
          appStyles.WorkspaceTopBand,
          workspaceTab === 'planner' ? appStyles.isPlanner : '',
          workspaceTab === 'chart' && headerCollapsed ? appStyles.isCollapsed : '',
          workspaceTab === 'chart' && dentitionView === 'mixed' ? appStyles.isMixedView : '',
        ].filter(Boolean).join(' ')}
      >
        <div className={appStyles.WorkspacePrimaryColumn}>
          <div className={appStyles.WorkspaceTabBar}>
            {workspaceTabs}
            {workspaceTab === 'chart' && showPendingRecalls && (
              <div style={{ minWidth: 0, overflow: 'hidden' }}>
                <PendingRecallsBanner />
              </div>
            )}
          </div>
          {workspaceTab === 'chart' && (
            <div style={{ position: 'relative', flex: '1 1 auto', minHeight: 0 }}>
              <Odontogram
                toothStates={toothStates}
                armedTeeth={armedTeeth}
                view={dentitionView}
                onViewChange={setDentitionView}
                toothTypes={toothTypes}
                onToothTypesChange={setToothTypes}
                onClearSelection={() => setPendingSelection(null)}
                onSurfaceClick={handleSurfaceClick}
                onWholeToothClick={handleWholeToothClick}
              />
            </div>
          )}
        </div>
        <div
          className={appStyles.CarePanelTransition}
          aria-hidden={workspaceTab === 'planner'}
          inert={workspaceTab === 'planner'}
        >
          <CarePanel codes={dentalCodes} onChipSelect={handleChipSelect} onCodeSelect={handleCodeSearchSelect} onTreatmentPlanSelect={openPlanTemplate} usesArmedSelection={codeUsesArmedSelection} armedTeeth={pendingSelection?.selections.map(sel => sel.meta.id)} codeShortcut={workspaceTab === 'chart'} onOpenSlideout={() => { setOpenTemplateId(null); setAddTreatmentOpen(true); }} />
        </div>
      </div>

      <UsToothSelectorToggle />

      <AddTreatmentSlideout open={addSlideoutOpen} codes={dentalCodes} onAdd={addTreatmentRows} onClose={() => setAddTreatmentOpen(false)} />
      <PlanTemplateSlideout top={slideoutTop} hasToothSelection={pendingSelection?.source === 'tooth' && pendingSelection.selections.length > 0} template={slideoutOpen && openTemplateId ? PLAN_TEMPLATES[openTemplateId] : null} onAdd={(items) => addTemplateCodes(openTemplateId!, items)} onClose={() => setOpenTemplateId(null)} />

      {toothSelectorRequest && (() => {
        const draftRow = findChartEntry(toothSelectorRequest.rowId);
        const toothId = (draftRow?.thArea as string) || '';
        const rawSurface = draftRow?.surface as string;
        const surfaceLetters = rawSurface && rawSurface !== '--' ? rawSurface : '';
        return (
          <ToothSelectorPopover
            open
            onOpenChange={(next) => { if (!next) { setToothSelectorRequest(null); setEditingCell(null); } }}
            anchor={toothSelectorRequest.anchorEl}
            title={toothSelectorRequest.chip.label}
            requiresSurface={toothSelectorRequest.chip.requires === 'surface'}
            toothId={toothId}
            surfaceLetters={surfaceLetters}
            onCommit={(t, sf) => handleToothSelectorApply({ thArea: t, surface: sf })}
          />
        );
      })()}

      {workspaceTab === 'chart' ? (
      <div className={[appStyles.BelowBand, slideoutOpen ? appStyles.isSlideoutOpen : ''].filter(Boolean).join(' ')}>

      <div style={{ flexShrink: 0 }}>
        <TxPlanHeader
          activeTab={activeTab}
          onActiveTabChange={setActiveTab}
          headerCollapsed={headerCollapsed}
          onToggleHeaderCollapsed={() => setHeaderCollapsed(c => !c)}
          txTabs={txTabs}
          onAddTxPlan={addTxPlan}
        />
      </div>

      {/* Tx log filters — Chart Details only; TX plan view has its own chrome */}
      {activeTab === 'chart-details' && (
        <div style={{ flexShrink: 0 }}>
          <TxLogFilters onChange={state => {
            setTxLogFilter(state.filter);
            setShowFeeEstimates(state.showFeeEstimates);
          }} />
        </div>
      )}

      <div style={{
        flex: '1 1 auto',
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        /* Plan view is full-bleed (header under tabs + sticky footer); Chart Details keeps padding. */
        padding: activePlan ? 0 : 'var(--spacing-2) var(--spacing-12) var(--spacing-12)',
        overflow: 'hidden',
      }}>
        {activeTab === 'chart-details' ? (
          <Table
            columns={chartColumns}
            data={filteredChartRows}
            rowKey="id"
            selectable
            rowClassName={(row: ChartEntry) => {
              if (successRowIds.has(row.id)) return appStyles.SuccessRow;
              if (isPendingChartEntry(row)) {
                return [
                  appStyles.PendingRow,
                  deletingRowIds.has(row.id) ? appStyles.DeletingRow : '',
                ].filter(Boolean).join(' ');
              }
              return undefined;
            }}
          />
        ) : activePlan && activePlanData ? (
          renderActiveTreatmentPlanView()
        ) : planTabIds.has(activeTab) ? (
          <div style={{ padding: 'var(--spacing-12)', flex: 1, minHeight: 0 }}>
            <EmptyState label="Treatment plan not found." />
          </div>
        ) : (
          <div style={{ padding: 'var(--spacing-12)', flex: 1, minHeight: 0 }}>
            <EmptyState label="Switch back to Chart Details to view this patient's treatment log." />
          </div>
        )}
      </div>
      </div>
      ) : (
        <div className={appStyles.PlannerWorkspace}>
          <aside className={appStyles.PlannerSidebar} aria-label="Treatment planner sidebar">
            <PlannerSidebar
              plans={txTabs.filter((t) => t.id !== 'ungrouped' && plansById[t.id]).map((t) => ({
                id: t.id,
                label: t.label,
                createdAt: t.createdAt,
                phases: plansById[t.id].phases.map((ph) => ({ id: ph.id, name: ph.name, status: phaseStatus(ph) })),
              }))}
              activePlanId={activeTab}
              ungroupedDates={ungroupedDates}
              onSelectUngrouped={(date) => { setFocusedPhaseId(null); setActiveTab(ungroupedPlanId(date)); }}
              focusedPhaseId={focusedPhaseId}
              onSelectPlan={(planId) => { setFocusedPhaseId(null); setActiveTab(planId); }}
              onSelectPhase={(planId, phaseId) => {
                setActiveTab(planId);
                setFocusedPhaseId(phaseId);
                setTargetPhaseByPlan((prev) => ({ ...prev, [planId]: phaseId }));
              }}
              onAddPlan={addTxPlan}
              onAddPhase={addPhaseAtEnd}
              onMovePhase={movePhase}
              onMovePlan={movePlanTab}
              onDropProcedures={(planId, phaseId, ids) => moveProceduresToPhase(activeTab, ids, planId, phaseId)}
            />
          </aside>
          <section className={appStyles.PlannerPane} aria-label="All on 4 Tx treatment plan">
            {renderActiveTreatmentPlanView(true) ?? <EmptyState label="All on 4 Tx treatment plan not found." />}
          </section>
        </div>
      )}
      </main>
      </div>
    </div>
  );
}
