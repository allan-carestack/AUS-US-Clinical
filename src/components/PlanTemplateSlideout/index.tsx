import { useRef, useState } from 'react';
import Button from '../Button';
import Checkbox from '../Checkbox';
import { Input } from '../Input';
import { CodeChangeCombobox } from '../CodeChangeCombobox';
import { Popover, PopoverTrigger, PopoverContent } from '../Popover';
import { CloseIcon, PlusIcon } from '../Icon';
import { DENTAL_CODES } from '../CarePanel/dentalCodes';
import { type PlanTemplate, type PlanTemplateCode, codeHint } from '../CarePanel/planTemplates';
import trashIcon from '../../assets/plan-template/trash.svg';
import styles from './index.module.css';

export type TemplateSelection = { phaseIndex: number; code: PlanTemplateCode };

/** Right-hand slideout, as wide as the CarePanel: edit a treatment-plan template's codes by phase, then add the ticked ones to the plan. */
export function PlanTemplateSlideout({
  template,
  top,
  hasToothSelection,
  onAdd,
  onClose,
}: {
  template: PlanTemplate | null;
  top: number;
  /** Teeth are selected on the odontogram: the input tooth/surface/area codes need. */
  hasToothSelection: boolean;
  onAdd: (items: TemplateSelection[]) => void;
  onClose: () => void;
}) {
  return (
    <aside
      style={{ top }}
      className={styles.Slideout}
      data-open={template ? '' : undefined}
      aria-hidden={!template}
      inert={!template}
      aria-label={template ? `${template.title} template` : undefined}
    >
      {/* Keyed so edits reset to the saved template each time one opens. */}
      {template && <SlideoutBody key={template.id} template={template} hasToothSelection={hasToothSelection} onAdd={onAdd} onClose={onClose} />}
    </aside>
  );
}

type Entry = { id: number; code: string; fee: number; on: boolean };
type Over = { phase: number; before: number | null };

const FEE_FOR_PICKED_CODE = 100; // ponytail: no fee schedule here yet; codes picked via "+ Code" get a flat mock fee.
/** Codes that need no tooth, surface or area are always added, so they get no checkbox. */
const isReady = (code: string) => codeHint(code) === null;
const CHARTED_CODES = DENTAL_CODES.filter((c) => c.requires !== 'none');
const descriptionOf = (code: string) => DENTAL_CODES.find((c) => c.code === code)?.description ?? '';

function SlideoutBody({ template, hasToothSelection, onAdd, onClose }: { template: PlanTemplate; hasToothSelection: boolean; onAdd: (items: TemplateSelection[]) => void; onClose: () => void }) {
  const nextId = useRef(0);
  const [phases, setPhases] = useState<Entry[][]>(() =>
    template.phases.map((ph) => ph.codes.map((c) => ({ id: nextId.current++, code: c.code, fee: c.fee, on: true }))),
  );
  const [dragId, setDragId] = useState<number | null>(null);
  const [over, setOver] = useState<Over | null>(null);
  const [pickerPhase, setPickerPhase] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);

  const patch = (id: number, fn: (e: Entry) => Entry | null) =>
    setPhases((prev) => prev.map((ph) => ph.flatMap((e) => (e.id === id ? fn(e) ?? [] : e))));

  const addCode = (phase: number, code: string) => {
    setPhases((prev) => prev.map((ph, i) => (i === phase ? [...ph, { id: nextId.current++, code, fee: FEE_FOR_PICKED_CODE, on: true }] : ph)));
    setPickerPhase(null);
  };

  const changeCode = (id: number, code: string) => {
    patch(id, (x) => (x.code === code ? x : { ...x, code, fee: FEE_FOR_PICKED_CODE }));
    setEditingId(null);
  };

  // One code at a time: lift it out of its phase and drop it before `before` (or at the end) of `phase`.
  const move = (id: number, phase: number, before: number | null) => {
    if (id === before) return;
    setPhases((prev) => {
      const moving = prev.flat().find((e) => e.id === id);
      if (!moving) return prev;
      return prev.map((ph, i) => {
        const rest = ph.filter((e) => e.id !== id);
        if (i !== phase) return rest;
        const at = before === null ? -1 : rest.findIndex((e) => e.id === before);
        return at < 0 ? [...rest, moving] : [...rest.slice(0, at), moving, ...rest.slice(at)];
      });
    });
  };

  const endDrag = () => { setDragId(null); setOver(null); };
  const chosen = phases.flat().filter((e) => e.on || isReady(e.code));
  const ticked = chosen.length;
  // Adding waits until every chosen code has the input it needs (teeth picked on the chart).
  const needsTooth = !hasToothSelection && chosen.some((e) => !isReady(e.code));
  const add = () => onAdd(phases.flatMap((ph, i) => ph.filter((e) => e.on || isReady(e.code)).map((e) => ({ phaseIndex: i, code: { code: e.code, fee: e.fee } }))));

  return (
    <>
      <header className={styles.Header}>
        <h2 className={styles.Title}>{template.title}</h2>
        <Button variant="ghost" inverse iconOnly aria-label="Close" leftIcon={<CloseIcon />} onClick={onClose} />
      </header>
      <div className={styles.Body}>
        {phases.map((entries, i) => {
          const pickable = entries.filter((e) => !isReady(e.code));
          return (
          <section
            key={i}
            className={styles.Phase}
            data-picking={pickerPhase === i ? '' : undefined}
            data-drop={dragId !== null && over?.phase === i && over.before === null ? '' : undefined}
            onDragOver={(e) => { if (dragId === null) return; e.preventDefault(); setOver({ phase: i, before: null }); }}
            onDrop={(e) => { e.preventDefault(); if (dragId !== null) move(dragId, i, over?.phase === i ? over.before : null); endDrag(); }}
          >
            <div className={styles.PhaseHeader}>
              {/* The header only governs codes that can be toggled. */}
              <Checkbox
                checked={pickable.length > 0 && pickable.every((e) => e.on)}
                indeterminate={pickable.some((e) => e.on) && !pickable.every((e) => e.on)}
                disabled={pickable.length === 0}
                onCheckedChange={(on) => setPhases((prev) => prev.map((ph, j) => (j === i ? ph.map((e) => (isReady(e.code) ? e : { ...e, on: on === true })) : ph)))}
                aria-label={`Select all codes in Phase ${i + 1}`}
              />
              <h3 className={styles.PhaseTitle}>Phase {i + 1}</h3>
              <Popover open={pickerPhase === i} onOpenChange={(o) => setPickerPhase(o ? i : null)}>
                <PopoverTrigger>
                  <Button variant="link" className={styles.AddCode} leftIcon={<PlusIcon />}>Code</Button>
                </PopoverTrigger>
                <PopoverContent align="end" className={styles.Picker}>
                  <CodePicker onPick={(code) => addCode(i, code)} />
                </PopoverContent>
              </Popover>
            </div>
            <ul className={styles.Codes}>
              {entries.map((e) => {
                const hint = codeHint(e.code);
                return (
                  <li
                    key={e.id}
                    className={styles.Code}
                    draggable={editingId !== e.id}
                    data-dragging={dragId === e.id ? '' : undefined}
                    data-drop-before={dragId !== null && dragId !== e.id && over?.phase === i && over.before === e.id ? '' : undefined}
                    onDragStart={(ev) => { ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', String(e.id)); setDragId(e.id); }}
                    onDragEnd={endDrag}
                    onDragOver={(ev) => { if (dragId === null) return; ev.preventDefault(); ev.stopPropagation(); setOver({ phase: i, before: e.id }); }}
                  >
                    {isReady(e.code)
                      ? <span className={styles.CheckSpacer} aria-hidden /> /* no checkbox, but keep the text column aligned */
                      : <Checkbox checked={e.on} onCheckedChange={(on) => patch(e.id, (x) => ({ ...x, on: on === true }))} aria-label={`Select ${e.code}`} />}
                    <div className={styles.CodeText}>
                      {editingId === e.id ? (
                        <CodeChangeCombobox currentCodeId={e.code} codes={CHARTED_CODES} onSelect={(c) => changeCode(e.id, c.code)} onClose={() => setEditingId(null)} />
                      ) : (
                        <button type="button" className={styles.CodeLine} onClick={() => setEditingId(e.id)} aria-label={`Change code ${e.code}`}>
                          <span className={styles.CodeTag}>{e.code}</span>
                          <span className={styles.CodeDesc}>{descriptionOf(e.code)}</span>
                        </button>
                      )}
                      {hint ? <span className={styles.Hint}>{hint}</span> : <span className={styles.Hint} data-ready="">Ready to be added</span>}
                    </div>
                    <button type="button" className={styles.Delete} aria-label={`Remove ${e.code}`} onClick={() => patch(e.id, () => null)}>
                      <img src={trashIcon} alt="" draggable={false} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
          );
        })}
      </div>
      <footer className={styles.Footer}>
        {needsTooth && <span className={styles.FooterHint}>Select a tooth on the chart to add</span>}
        <Button variant="primary" disabled={ticked === 0 || needsTooth} onClick={add}>
          Add to plan{ticked ? ` (${ticked})` : ''}
        </Button>
      </footer>
    </>
  );
}

function CodePicker({ onPick }: { onPick: (code: string) => void }) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const matches = DENTAL_CODES.filter((c) => (!q || `${c.code} ${c.description}`.toLowerCase().includes(q))).slice(0, 40);
  return (
    <div className={styles.PickerBody}>
      <Input type="search" autoFocus placeholder="Search codes" value={query} onChange={setQuery} />
      <ul className={styles.PickerList}>
        {matches.map((c) => (
          <li key={c.code}>
            <button type="button" className={styles.PickerItem} onClick={() => onPick(c.code)}>
              <span className={styles.CodeTag}>{c.code}</span>
              <span className={styles.CodeDesc}>{c.description}</span>
            </button>
          </li>
        ))}
        {!matches.length && <li className={styles.PickerEmpty}>No codes found</li>}
      </ul>
    </div>
  );
}
