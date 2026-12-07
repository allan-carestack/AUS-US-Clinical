import { useEffect, useId, useRef, useState } from 'react';
import Button from '../Button';
import { Kbd, KbdGroup } from '../Kbd';
import { PopoverHeader, PopoverClose, PopoverTitle } from '../Popover';
import { CloseIcon, HelpIcon, InfoOutlineIcon } from '../Icon';
import { Radio, RadioGroup } from '../Radio';
import { Combobox, ComboboxInput, ComboboxContent, ComboboxItemMulti, ComboboxEmpty } from '../Combobox';
import { SurfaceQuicklinks } from './ToothGrid';
import { buildRegularGridRows } from './toothGridRows';
import { ICD_OPTIONS } from './icdCodes';
import { MODIFIER_OPTIONS } from './modifierCodes';
import { usLabel, usToFdi } from './usNumbering';
import { usToothSelectorOn } from '../CarePanel/usToothSelector';
import { Tooltip } from '../Tooltip';
import { AREA_OPTIONS, type AreaType } from '../CarePanel/data';
import styles from './index.module.css';

/** Ring segments (+ centre) of the surface circle. Angles: 0° = top, clockwise. */
const C = 80, R = 78, r = 50, GAP = 3;
const pt = (rad: number, deg: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [C + rad * Math.cos(a), C + rad * Math.sin(a)];
};
const arc = (from: number, to: number) => {
  const [x1, y1] = pt(R, from + GAP), [x2, y2] = pt(R, to - GAP);
  const [x3, y3] = pt(r, to - GAP), [x4, y4] = pt(r, from + GAP);
  return `M${x1} ${y1}A${R} ${R} 0 0 1 ${x2} ${y2}L${x3} ${y3}A${r} ${r} 0 0 0 ${x4} ${y4}Z`;
};
const REGIONS = [
  { label: 'B/La', letters: 'B',  toggle: 'B', cls: 'labelBuccal',   d: arc(-45, 45) },
  { label: 'D',    letters: 'D',  toggle: 'D', cls: 'labelDistal',   d: arc(45, 135) },
  { label: 'L/P',  letters: 'LP', toggle: 'L', cls: 'labelLingual',  d: arc(135, 225) },
  { label: 'M',    letters: 'M',  toggle: 'M', cls: 'labelMesial',   d: arc(225, 315) },
] as const;

export interface IcdConfig {
  required: boolean;
  /** Pre-filled values for this code. */
  defaults: string[];
}

/** Alternate-code rules for the code being added (US tooth selector). */
export interface AlternatesConfig {
  /** A Message rule: shown as a notice under the options. */
  message?: string;
  /** The code being added comes first, then its alternates. `hint` is the rule's validation message. */
  options: { code: string; title: string; hint?: string }[];
}

/** What the popover hands back besides the tooth, surface and ICD codes. */
export interface CommitExtras {
  modifiers: string[];
  /** The alternate code picked instead of the one being added; unset when the original is kept. */
  code?: string;
}

interface Props {
  title: string;
  requiresSurface: boolean;
  /** Area codes: swaps the tooth and surface fields for an arch / quadrant picker. The area's id goes out as `toothId`. */
  area?: AreaType;
  validTeeth: Set<string>;
  toothId: string;
  /** Further pre-selected teeth (e.g. armed on the odontogram) besides `toothId`. */
  queueIds?: string[];
  surfaceLetters: string;
  /** Omit to hide the ICD field (codes that don't use one). */
  icd?: IcdConfig;
  /** Alternate-code rules; omit when the code has none. */
  alternates?: AlternatesConfig;
  /** Shows the (optional) modifiers field. */
  modifiers?: boolean;
  /** Called once per tooth. `more` = keep the popover open for the next one. */
  onCommit: (toothId: string, surfaceLetters: string, more: boolean, icd: string[], extras: CommitExtras) => void;
  /** Enables Shift+Enter (apply and keep going). Off where the caller can't take repeat adds. */
  allowMore?: boolean;
}

const EnterIcon = () => (
  <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-label="Enter" role="img">
    <path d="M4.04459 9.04471C3.88187 9.20743 3.61805 9.20743 3.45533 9.04471L0.955331 6.54471C0.792613 6.38199 0.792613 6.11817 0.955331 5.95545L3.45533 3.45545C3.61805 3.29274 3.88187 3.29274 4.04459 3.45545C4.20731 3.61817 4.20731 3.88199 4.04459 4.04471L2.25588 5.83342L6.24996 5.83342C7.40055 5.83341 8.33329 4.90067 8.33329 3.75008L8.33329 1.25008C8.33329 1.01996 8.51984 0.833415 8.74996 0.833415C8.98008 0.833415 9.16663 1.01996 9.16663 1.25008L9.16663 3.75008C9.16663 5.36091 7.86079 6.66675 6.24996 6.66675L2.25588 6.66675L4.04459 8.45545C4.20731 8.61817 4.20731 8.88199 4.04459 9.04471Z" fill="currentColor" />
  </svg>
);
const ArrowRightIcon = () => (
  <svg width="10" height="8" viewBox="0 0 10 8" fill="none" aria-label="to" role="img" style={{ color: 'var(--grey-100)' }}>
    <path d="M5.12371 0.170755C5.30555 -0.0370638 5.62143 -0.0581225 5.82925 0.123719L9.82925 3.62372C9.93776 3.71866 10 3.85583 10 4.00001C10 4.14419 9.93776 4.28135 9.82925 4.3763L5.82925 7.8763C5.62143 8.05814 5.30555 8.03708 5.12371 7.82926C4.94187 7.62144 4.96293 7.30556 5.17075 7.12372L8.16928 4.50001H0.5C0.223858 4.50001 0 4.27615 0 4.00001C0 3.72386 0.223858 3.50001 0.5 3.50001H8.16928L5.17075 0.876295C4.96293 0.694454 4.94187 0.378573 5.12371 0.170755Z" fill="currentColor" />
  </svg>
);
const KbdEnter = () => <Kbd><EnterIcon /></Kbd>;
const KbdShiftEnter = () => <KbdGroup><Kbd>shift</Kbd><KbdEnter /></KbdGroup>;

type Field = 'tooth' | 'surface' | 'icd';
/** Where focus last was, for the footer legend and the help panel. */
type Step = 'tooth' | 'surface' | 'extra';

/**
 * Keyboard-first entry. Tooth frame: type digits (S = supernumerary, R = regular).
 * A valid typed tooth is the current one (orange — only ever one); Shift+Enter keeps it and
 * stays for the next tooth, pushing earlier ones into the (blue) selection. Tab moves between
 * the fields. Enter, from anywhere in the form, submits everything: it validates every
 * required field, flags the empty ones (focus stays put) and otherwise applies the surface to
 * every selected tooth and closes. On the surface frame, letters toggle surfaces and
 * Shift+Enter applies to the current tooth only, promotes the next one and stays.
 * Nothing reaches the caller until an apply.
 */
export function ToothQuickEntry({ title: baseTitle, requiresSurface, area, validTeeth, toothId, queueIds, surfaceLetters, icd, alternates, modifiers, onCommit, allowMore }: Props) {
  const [sup, setSup] = useState(false);
  /** US tooth selector: teeth are numbered 1–32 / A–T (supernumerary 51–82 / AS–TS) instead of FDI. Ids stay FDI underneath. */
  const [us] = useState(usToothSelectorOn);
  const label = (id: string) => (us ? usLabel(id) : id);
  /** Set by Shift+Enter: the user has started a multi-tooth entry, even with one tooth so far. */
  const [multiMode, setMultiMode] = useState(!!queueIds?.length);
  const [step, setStep] = useState<Step>('tooth');
  const [buffer, setBuffer] = useState('');
  const [current, setCurrent] = useState(toothId);
  const [queue, setQueue] = useState<string[]>(queueIds ?? []);
  const [surface, setSurface] = useState(surfaceLetters);
  const [la, setLa] = useState(false); // labial was typed as "La", so the field shows La instead of B
  /** Every required field that was empty at the last submit. Each clears as that field is edited. */
  const [invalid, setInvalid] = useState<Field[]>([]);
  const clear = (f: Field) => setInvalid(l => (l.includes(f) ? l.filter(x => x !== f) : l));
  const [icdChips, setIcdChips] = useState<string[]>(icd?.defaults ?? []);
  const [icdMsg, setIcdMsg] = useState('');
  const [mods, setMods] = useState<string[]>([]);
  /** The code being added: the original, or one of its alternates (the title follows). */
  const [altCode, setAltCode] = useState(alternates?.options[0].code ?? '');
  const swapped = alternates && altCode !== alternates.options[0].code ? altCode : undefined;
  const title = alternates?.options.find(o => o.code === altCode)?.title ?? baseTitle;
  const [helpOpen, setHelpOpen] = useState(false);
  const [areaId, setAreaId] = useState('');
  const [areaQuery, setAreaQuery] = useState('');
  // Class V (cervical) fills only the buccal/facial and lingual surfaces: M, O, D and I are switched off.
  const [classV, setClassV] = useState(false);
  const helpRef = useRef<HTMLDivElement>(null);
  const toothRef = useRef<HTMLInputElement>(null);
  const surfaceRef = useRef<HTMLInputElement>(null);
  const toothInputId = useId() + '-tooth';
  const surfaceInputId = useId() + '-surface';

  // A tooth that's already chosen means the next thing to ask for is the surface.
  const startOnSurface = !!toothId && requiresSurface && !surfaceLetters;
  useEffect(() => { (startOnSurface ? surfaceRef : toothRef).current?.focus(); }, []);

  // Supernumerary teeth reuse the regular numbering with an S prefix (S13, S55, …). In US numbering the typed number is translated first.
  const typedFdi = us ? usToFdi(buffer, sup) : buffer;
  const typedId = buffer && typedFdi ? (sup ? `S${typedFdi}` : typedFdi) : us ? '' : buffer;
  const typedValid = !!typedFdi && validTeeth.has(typedFdi);
  /** The one orange tooth: a valid typed tooth right away, otherwise the confirmed current one. */
  const highlighted = typedValid ? typedId : current;
  const uniq = (l: string[]) => [...new Set(l.filter(Boolean))];
  /** Blue teeth: the rest of the selection. */
  const blues = uniq([...queue, typedValid && current !== typedId ? current : '']).filter(t => t !== highlighted);
  /** Everything an apply would cover: selection + current + the typed tooth, if valid. */
  const teeth = uniq([...queue, current, typedValid ? typedId : '']);
  const multi = !!allowMore && teeth.length > 1;
  /** The summary row appears once the user goes multi-tooth (Shift+Enter, or a second confirmed tooth), not while typing. */
  /** Apply vs Apply-for-all only differ when each tooth needs its own surface / ICD. */
  const split = multi && (requiresSurface || !!icd);
  // Keeps the "(N)" readable while the suffix collapses away.
  const lastCount = useRef(2);
  if (split) lastCount.current = teeth.length;
  const showSummary = requiresSurface && ((multiMode && teeth.length > 0) || uniq([...queue, current]).length > 1);
  /** The field lists the chosen teeth, comma-separated. The trailing comma shows only on the tooth step, once Shift+Enter
   *  has started a list or a next number is being typed; a lone tooth stays a bare number. */
  const listed = uniq([...queue, current]).map(label).join(', ');
  const prefix = listed && step === 'tooth' && (multiMode || buffer) ? `${listed}, ` : listed;
  // A long list scrolls so the newest tooth and the caret stay in view.
  useEffect(() => { const el = toothRef.current; if (el) el.scrollLeft = el.scrollWidth; }, [prefix, buffer]);
  // Area codes: typed words are matched as prefixes against the label and its short keys ("ur", "upper r", "mand").
  const areaOpts = area ? AREA_OPTIONS[area] : [];
  const words = areaQuery.toLowerCase().split(/\s+/).filter(Boolean);
  const areaMatches = areaOpts.filter(o => {
    const hay = `${o.label} ${o.keys ?? ''}`.toLowerCase().split(/\s+/);
    return words.every(w => hay.some(h => h.startsWith(w)));
  });
  /** The one orange area: the clicked / arrowed one while it still matches what's typed, else the first match. */
  const pickedArea = areaQuery ? (areaMatches.find(o => o.id === areaId) ?? areaMatches[0])?.id ?? '' : areaId;
  const missing = area ? (!pickedArea ? 'Select an area' : icd?.required && !icdChips.length ? 'Add an ICD code to continue' : '')
    : !teeth.length ? 'Select a tooth'
    : requiresSurface && !surface ? 'Select a surface'
    : icd?.required && !icdChips.length ? 'Add an ICD code to continue'
    : '';
  const areaError = invalid.includes('tooth') ? 'Type an area or click one'
    : areaQuery && !areaMatches.length ? `No area matches "${areaQuery.trim()}"` : '';
  const toothError = invalid.includes('tooth') ? 'Type a tooth number'
    : buffer.length >= 2 && !typedValid ? `${us ? buffer : typedId} can't be selected` : '';

  /** Tab / Shift+Tab loops through the fields (alternates, tooth, surface, ICD, modifiers) instead of leaving the popover. */
  const cycleFocus = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
    const body = e.currentTarget as HTMLElement;
    const stops = [
      body.querySelector<HTMLElement>('[data-alt-field]'),
      toothRef.current,
      requiresSurface ? surfaceRef.current : null,
      ...body.querySelectorAll<HTMLElement>('[data-chips-field]'),
    ].filter((el): el is HTMLElement => !!el);
    const at = stops.findIndex(el => el.contains(e.target as Node));
    if (at < 0) return;
    e.preventDefault();
    const next = stops[(at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length];
    (next.matches('[data-chips-field]') ? next.querySelector<HTMLElement>('input')
      : next.matches('[data-alt-field]') ? next.querySelector<HTMLElement>('[role="radio"][tabindex="0"]')
      : next)?.focus();
  };

  /** Enter on any other control in the form (a button, a radio, a cell) submits it too. The text fields handle their own Enter (the ICD one picks a highlighted option first). */
  const enterSubmits = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return;
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    e.preventDefault();
    if (area) submitArea(); else trySubmit(teeth, surface, false);
  };

  const switchTab = (toSup: boolean) => { setSup(toSup); setBuffer(''); clear('tooth'); };

  const removeTooth = (id: string) => {
    setQueue(q => q.filter(t => t !== id));
    setCurrent(c => (c === id ? '' : c));
    if (typedId === id) setBuffer('');
  };

  /** Flags every required field that is empty (focus stays where it is); true when ready to apply. A half-typed or invalid number counts as an empty tooth. */
  const ready = (letters: string, list: string[]) => {
    const bad: Field[] = [];
    if (!list.length || (buffer && !typedValid)) bad.push('tooth');
    if (requiresSurface && !letters) bad.push('surface');
    if (icd?.required && !icdChips.length) { bad.push('icd'); setIcdMsg('Add an ICD code to continue'); }
    setInvalid(bad);
    return !bad.length;
  };

  const emit = (t: string, letters: string, more: boolean) => onCommit(t, letters, more, icdChips, { modifiers: mods, code: swapped });

  const commit = (list: string[], letters: string, more: boolean) => {
    list.forEach(t => emit(t, letters, more));
    if (!more) return;
    setCurrent(''); setQueue([]); setSurface(''); setBuffer(''); setInvalid([]); setMultiMode(false);
    toothRef.current?.focus();
  };

  const trySubmit = (list: string[], letters: string, more: boolean) => {
    if (ready(letters, list)) commit(list, letters, more);
  };

  /** Apply to just the orange tooth, then move to the next selected one. */
  const applyCurrent = (letters = surface) => {
    const id = highlighted || queue[queue.length - 1];
    if (!ready(letters, id ? [id] : [])) return;
    emit(id, letters, true);
    const rest = uniq([...queue, current]).filter(t => t !== id);
    const next = rest[rest.length - 1];
    setSurface(''); setBuffer(''); setInvalid([]);
    if (next) { setCurrent(next); setQueue(rest.filter(t => t !== next)); (requiresSurface ? surfaceRef : toothRef).current?.focus(); }
    else { setCurrent(''); setQueue([]); setMultiMode(false); toothRef.current?.focus(); }
  };

  /**
   * `id` is the typed/clicked tooth. `more` keeps it as the current tooth and stays on the
   * tooth frame; otherwise it becomes current and we move on. Only one tooth is current, so a
   * previous current joins the selection.
   */
  const advance = (id: string, more: boolean) => {
    const others = uniq([...queue, current]).filter(t => t !== id);
    setBuffer(''); clear('tooth');
    if (more) { setQueue(others); setCurrent(id); setMultiMode(true); return; }
    const next = id || others[others.length - 1];
    const rest = others.filter(t => t !== next);
    setCurrent(next); setQueue(rest);
    (requiresSurface ? surfaceRef : toothRef).current?.focus();
  };

  const clickTooth = (id: string, e: React.MouseEvent) => {
    const multiClick = allowMore && (e.shiftKey || e.metaKey || e.ctrlKey);
    if ((blues.includes(id) || highlighted === id) && !multiClick) { removeTooth(id); return; }
    advance(id, !!allowMore && (e.shiftKey || e.metaKey || e.ctrlKey));
  };

  const toothKey = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    if (k === 'Enter') {
      e.preventDefault();
      if (!(allowMore && e.shiftKey)) trySubmit(teeth, surface, false);
      else if (typedValid) advance(typedId, true);
      else setInvalid(l => (l.includes('tooth') ? l : [...l, 'tooth']));
    }
    else if (k === 'Backspace') {
      e.preventDefault();
      if (buffer) setBuffer(b => b.slice(0, -1));
      else removeTooth(highlighted || queue[queue.length - 1]);
      clear('tooth');
    }
    else if (/^\d$/.test(k)) { e.preventDefault(); setBuffer(b => (b.length >= 2 ? k : b + k)); clear('tooth'); }
    else if (k.toLowerCase() === 's') { e.preventDefault(); switchTab(true); }
    else if (k.toLowerCase() === 'r') { e.preventDefault(); switchTab(false); }
  };

  const toggleLetter = (l: string) => {
    if (classV && /[MODI]/.test(l)) return;
    setSurface(s => (s.includes(l) ? s.replace(l, '') : s + l));
  };

  /** Switching to Class V drops any M, O, D or I already picked; B and L stay. */
  const selectClass = (v: string) => {
    const toV = v === 'v';
    setClassV(toV);
    if (toV) setSurface(s => s.replace(/[MODI]/g, ''));
    cancelL();
    clear('surface');
    surfaceRef.current?.focus();
  };

  /** An area code takes one area, so there is no keep-open variant. */
  const submitArea = () => {
    const bad: Field[] = [];
    if (!pickedArea) bad.push('tooth');
    if (icd?.required && !icdChips.length) { bad.push('icd'); setIcdMsg('Add an ICD code to continue'); }
    setInvalid(bad);
    if (bad.length) return;
    emit(pickedArea, '', false);
  };

  const areaKey = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Enter') { e.preventDefault(); submitArea(); }
    // Quadrants sit in a 2×2, so the arrows move across the grid: ← / → within the row (index ^ 1), ↑ / ↓ within the column (index ^ 2).
    // Only while nothing is typed: otherwise ← / → move the caret and ↑ / ↓ step through the matches.
    else if (area === 'quadrant' && !areaQuery && e.key.startsWith('Arrow')) {
      e.preventDefault();
      const at = areaOpts.findIndex(o => o.id === pickedArea);
      setAreaId(areaOpts[at < 0 ? 0 : at ^ (e.key === 'ArrowUp' || e.key === 'ArrowDown' ? 2 : 1)].id);
    }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const list = areaQuery ? areaMatches : areaOpts;
      if (!list.length) return;
      const at = list.findIndex(o => o.id === pickedArea);
      setAreaId(list[(at + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length].id);
    }
  };

  const applyKey = (e: React.KeyboardEvent, letters = surface) => {
    if (area) { submitArea(); return; }
    if (allowMore && e.shiftKey) applyCurrent(letters); else trySubmit(teeth, letters, false);
  };

  // L is lingual, but "La" is labial (same as B). So L waits a moment: an A right after it makes it labial instead.
  const lPending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const wordPos = useRef(0); // how far into "labial" the user has typed, so the rest of the word is swallowed
  const cancelL = () => { clearTimeout(lPending.current); lPending.current = undefined; };
  const flushL = () => { if (lPending.current) { cancelL(); toggleLetter('L'); } };
  /** Resolve a waiting L now and return the letters it produces, for callers that read `surface` right away. */
  const takePendingL = () => {
    if (!lPending.current) return surface;
    cancelL();
    const next = surface.includes('L') ? surface.replace('L', '') : surface + 'L';
    setSurface(next);
    return next;
  };
  useEffect(() => cancelL, []);
  useEffect(() => { if (!surface.includes('B')) setLa(false); }, [surface]);

  const surfaceKey = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key, lk = k.toLowerCase();
    const WORD = 'labial';
    if (k === 'Enter') { e.preventDefault(); wordPos.current = 0; applyKey(e, takePendingL()); return; }
    if (k === 'Backspace') { e.preventDefault(); wordPos.current = 0; flushL(); setSurface(s => s.slice(0, -1)); return; }
    // Shift+S / Shift+R switch dentition and 1 / 5 switch class, without leaving the field.
    if (e.shiftKey && (lk === 's' || lk === 'r')) { e.preventDefault(); wordPos.current = 0; flushL(); switchTab(lk === 's'); return; }
    if (k === '1' || k === '5') { e.preventDefault(); wordPos.current = 0; flushL(); selectClass(k === '5' ? 'v' : '1'); return; }
    if (!/^[modblipa]$/i.test(k)) return;
    e.preventDefault();
    // Rest of a typed "labial" (a, b, i, a, l) is part of the word, not new surfaces.
    if (wordPos.current >= 2 && lk === WORD[wordPos.current]) { wordPos.current = (wordPos.current + 1) % WORD.length; return; }
    wordPos.current = 0;
    clear('surface');
    if (lk === 'a') {
      if (lPending.current) { cancelL(); toggleLetter('B'); setLa(true); wordPos.current = 2; }
      return; // a lone A means nothing
    }
    flushL();
    if (lk === 'l') lPending.current = setTimeout(() => { lPending.current = undefined; toggleLetter('L'); }, 400);
    else toggleLetter(k.toUpperCase()); // Class V: toggleLetter ignores M, O, D, I
  };

  // Clicks must not steal focus from the frame (Enter on a focused cell would double-fire).
  const keepFocus = (ref: React.RefObject<HTMLInputElement | null>) => ({
    onMouseDown: (e: React.MouseEvent) => e.preventDefault(),
    onClick: () => ref.current?.focus(),
  });

  /** Help panel: focus moves into it, and back to the frame being filled in when it closes. */
  const toggleHelp = () => setHelpOpen(o => !o);
  const helpMounted = useRef(false);
  useEffect(() => {
    if (!helpMounted.current) { helpMounted.current = true; return; }
    // preventScroll: the panel starts 4px low, and a focus() scroll would nudge the popup (and its header) with it.
    if (helpOpen) helpRef.current?.focus({ preventScroll: true });
    else (step === 'surface' && requiresSurface ? surfaceRef : toothRef).current?.focus({ preventScroll: true });
  }, [helpOpen]);

  const cell = (id: string, disabled = false) => (
    <button
      key={id}
      type="button"
      tabIndex={-1}
      disabled={disabled}
      className={[
        styles.ToothCell,
        blues.includes(id) ? styles.ToothCellQueued : '',
        highlighted === id ? styles.ToothCellStaged : '',
      ].filter(Boolean).join(' ')}
      onClick={e => clickTooth(id, e)}
    >
      {label(id)}
    </button>
  );

  const surfaceOn = (letters: string) => letters.split('').some(l => surface.includes(l));

  return (
    <>
      <PopoverHeader className={styles.DarkHeader}>
        <div className={styles.HeaderLeft}>
          <PopoverTitle><span key={helpOpen ? 'help' : 'title'} className={styles.TitleSwap}>{helpOpen ? 'How to use the tooth selector' : title}</span></PopoverTitle>
        </div>
        <div className={styles.HeaderActions}>
          <Button
            variant="ghost"
            inverse
            className={helpOpen ? styles.HelpActive : undefined}
            aria-expanded={helpOpen}
            leftIcon={<HelpIcon />}
            onClick={toggleHelp}
          >
            Help
          </Button>
          <PopoverClose>
            <Button variant="ghost" inverse iconOnly aria-label="Close" leftIcon={<CloseIcon />} />
          </PopoverClose>
        </div>
      </PopoverHeader>

      <div className={styles.QuickShell}>
        <div className={styles.QuickInner} inert={helpOpen}>
          <div className={styles.QuickBody} onKeyDown={e => { cycleFocus(e); enterSubmits(e); }}>
            {alternates && (
              <div className={styles.AltBlock}>
                <div className={styles.AltRow} data-alt-field onFocus={() => setStep('extra')}>
                  <span className={styles.AltLabel}>Alternate codes :</span>
                  <RadioGroup className={styles.AltGroup} aria-label="Code to add" value={altCode} onValueChange={v => setAltCode(v as string)}>
                    {alternates.options.map((o, i) => (
                      <Radio key={o.code} value={o.code}>
                        <span className={styles.AltOption}>
                          {o.title}
                          {i === 0 && <span className={styles.AltKeep}>as chosen</span>}
                          {o.hint && (
                            <Tooltip content={o.hint} side="top">
                              <span className={styles.AltInfo} aria-label={o.hint}><InfoOutlineIcon /></span>
                            </Tooltip>
                          )}
                        </span>
                      </Radio>
                    ))}
                  </RadioGroup>
                </div>
                {alternates.message && <div className={styles.AltNotice} role="note">{alternates.message}</div>}
              </div>
            )}
            <div className={styles.QuickMain} data-field-error={!!(toothError || areaError || invalid.includes('surface')) || undefined}>
              {area && (
                <div className={styles.QuickCol}>
                  <div className={styles.FieldRow}>
                    <label className={styles.FieldLabel} htmlFor={toothInputId}>Area <span className={styles.Req}>*</span> :</label>
                    {/* toothRef doubles as the area field's ref: the two fields are never on screen together. */}
                    <div className={styles.FieldCol}>
                    <input
                      ref={toothRef}
                      id={toothInputId}
                      data-first-focus
                      className={styles.FieldInput}
                      role="combobox"
                      aria-expanded
                      aria-controls={toothInputId + '-list'}
                      aria-activedescendant={pickedArea ? `${toothInputId}-${pickedArea}` : undefined}
                      autoComplete="off"
                      placeholder={area === 'arch' ? 'Maxillary, mandibular or whole' : 'UR, UL, LR or LL'}
                      value={areaQuery}
                      aria-invalid={!!areaError || undefined}
                      onChange={e => { setAreaQuery(e.target.value); clear('tooth'); }}
                      onKeyDown={areaKey}
                      onFocus={() => setStep('tooth')}
                    />
                    {areaError && <span className={styles.FieldError} role="alert">{areaError}</span>}
                    </div>
                  </div>
                  <div id={toothInputId + '-list'} role="listbox" aria-label="Area" className={[styles.QuickPanel, styles.AreaPanel].join(' ')} data-area={area} {...keepFocus(toothRef)}>
                    {areaOpts.map(o => (
                      <button
                        key={o.id}
                        id={`${toothInputId}-${o.id}`}
                        type="button"
                        role="option"
                        tabIndex={-1}
                        aria-selected={pickedArea === o.id}
                        className={[styles.AreaCell, pickedArea === o.id ? styles.ToothCellStaged : '', areaQuery && !areaMatches.includes(o) ? styles.AreaCellDim : ''].filter(Boolean).join(' ')}
                        onClick={() => { setAreaId(o.id); setAreaQuery(''); clear('tooth'); }}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {!area && (
              <div className={styles.QuickCol}>
                <div className={styles.FieldRow}>
                  <label className={styles.FieldLabel} htmlFor={toothInputId}>Tooth <span className={styles.Req}>*</span> :</label>
                  <div className={styles.FieldCol}>
                  <input
                    ref={toothRef}
                    id={toothInputId}
                    data-first-focus={!startOnSurface || undefined}
                    className={styles.FieldInput}
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="Enter a tooth #"
                    value={prefix + buffer}
                    aria-invalid={!!toothError || invalid.includes('tooth') || undefined}
                    onChange={e => {
                      // The chosen teeth are part of the text, so only what follows them is the typed number.
                      const v = e.target.value;
                      if (v.startsWith(prefix)) setBuffer(v.slice(prefix.length).replace(/\D/g, '').slice(-2));
                      else if (!buffer && prefix.startsWith(v)) removeTooth(highlighted || queue[queue.length - 1]); // soft-keyboard backspace into the list
                      else setBuffer(v.replace(/\D/g, '').slice(-2));
                      clear('tooth');
                    }}
                    onKeyDown={toothKey}
                    onFocus={() => setStep('tooth')}
                  />
                  {toothError && <span className={styles.FieldError} role="alert">{toothError}</span>}
                  </div>
                </div>
                <RadioGroup
                  className={styles.RadioRow}
                  aria-label="Dentition"
                  value={sup ? 'sup' : 'reg'}
                  onValueChange={v => { switchTab(v === 'sup'); toothRef.current?.focus(); }}
                >
                  <Radio value="reg">Regular <Kbd>R</Kbd></Radio>
                  <Radio value="sup">Supernumerary <Kbd>S</Kbd></Radio>
                </RadioGroup>
                <div className={styles.QuickPanel} {...keepFocus(toothRef)}>
                  <div className={styles.GridStack}>
                    {[false, true].map(isSup => (
                      <div
                        key={String(isSup)}
                        className={[styles.Grid, styles.GridPane, sup === isSup ? '' : isSup ? styles.PaneRight : styles.PaneLeft].join(' ')}
                        inert={sup !== isSup}
                      >
                        {buildRegularGridRows().map((row, i) => (
                          <div key={i} className={[styles.GridRow, row.variant === 'primary' ? styles.GridRowPrimary : ''].join(' ')}>
                            {row.teeth.map((t, j) => (t ? cell(isSup ? `S${t.id}` : t.id, row.variant === 'primary') : <div key={j} className={styles.ToothCellEmpty} />))}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
                <div className={styles.SummaryWrap} data-open={showSummary || undefined} inert={!showSummary}>
                  <div>
                    <div className={styles.Summary} aria-live="polite">
                      <span className={styles.SummaryLabel}>{multiMode || teeth.length > 1 ? 'Adding to' : 'Adding'}</span>
                      {teeth.map(t => (
                        <span key={t} className={[styles.IcdChip, t === highlighted ? styles.ChipCurrent : ''].join(' ')}>
                          #{label(t)}
                        </span>
                      ))}
                      {requiresSurface && (
                        <>
                          <ArrowRightIcon />
                          <span className={styles.IcdChip}>
                            {surface || '—'}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
              )}

              {requiresSurface && (
                <div className={styles.QuickColSurface}>
                  <div className={styles.FieldRow}>
                    <label className={styles.FieldLabel} htmlFor={surfaceInputId}>Surface <span className={styles.Req}>*</span> :</label>
                    <div className={styles.FieldCol}>
                    <input
                      ref={surfaceRef}
                      id={surfaceInputId}
                      data-first-focus={startOnSurface || undefined}
                      className={styles.FieldInput}
                      // Not readOnly: a read-only input never shows a caret. The letters are applied by surfaceKey; anything else is
                      // dropped because the value is controlled, and inputMode keeps soft keyboards away.
                      inputMode="none"
                      onChange={() => {}}
                      autoComplete="off"
                      placeholder={classV ? 'B or L' : 'M O D B L'}
                      value={la ? surface.replace('B', 'La') : surface}
                      aria-invalid={invalid.includes('surface') || undefined}
                      onKeyDown={surfaceKey}
                      onFocus={() => setStep('surface')}
                      onBlur={() => { wordPos.current = 0; flushL(); }}
                      // Tab selects the whole value; keep the caret after the last letter, where Backspace acts.
                      onSelect={e => { const el = e.currentTarget, n = el.value.length; if (el.selectionStart !== n || el.selectionEnd !== n) el.setSelectionRange(n, n); }}
                    />
                    {invalid.includes('surface') && <span className={styles.FieldError} role="alert">Select a surface</span>}
                    </div>
                  </div>
                  <RadioGroup
                    className={styles.RadioRow}
                    aria-label="Class"
                    value={classV ? 'v' : '1'}
                    onValueChange={v => selectClass(v as string)}
                  >
                    <Radio value="1">Class 1</Radio>
                    <Radio value="v">Class V</Radio>
                  </RadioGroup>
                  <div className={styles.SurfacePicker} {...keepFocus(surfaceRef)}>
                    <div className={styles.Diagram}>
                      <svg viewBox="0 0 160 160" width="100%" height="100%" style={{ position: 'absolute', inset: 0 }}>
                        {REGIONS.map(g => {
                          const off = classV && g.toggle !== 'B' && g.toggle !== 'L';
                          return (
                            <path
                              key={g.label}
                              d={g.d}
                              role="button"
                              aria-pressed={surfaceOn(g.letters)}
                              aria-disabled={off || undefined}
                              aria-label={`Surface ${g.label}`}
                              className={[styles.CircleRegion, surfaceOn(g.letters) ? styles.CircleRegionSelected : '', off ? styles.CircleRegionOff : ''].filter(Boolean).join(' ')}
                              onClick={() => toggleLetter(g.toggle)}
                            />
                          );
                        })}
                        <circle
                          cx={C} cy={C} r={r - GAP * 2}
                          role="button"
                          aria-label="Surface O/I"
                          aria-pressed={/[OI]/.test(surface)}
                          aria-disabled={classV || undefined}
                          className={[styles.CircleRegion, /[OI]/.test(surface) ? styles.CircleRegionSelected : '', classV ? styles.CircleRegionOff : ''].filter(Boolean).join(' ')}
                          onClick={() => toggleLetter('O')}
                        />
                      </svg>
                      {REGIONS.map(g => (
                        <span key={g.label} className={[styles.DiagramLabel, styles[g.cls], classV && g.toggle !== 'B' && g.toggle !== 'L' ? styles.DiagramLabelOff : ''].filter(Boolean).join(' ')}>{g.label}</span>
                      ))}
                      <span className={[styles.DiagramLabel, styles.labelOcclusal, classV ? styles.DiagramLabelOff : ''].filter(Boolean).join(' ')}>O/I</span>
                    </div>
                    {/* Every quick link includes M, O or D, so none apply in Class V; hidden, but the space is kept so nothing jumps. */}
                    <div className={styles.QuickPicks} data-hidden={classV || undefined} inert={classV}>
                      <SurfaceQuicklinks
                        surfaceLetters={surface}
                        onSelect={letters => { cancelL(); setLa(false); setSurface(letters); clear('surface'); surfaceRef.current?.focus(); }}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {icd && (
              <ChipsField
                label="ICD code"
                required={icd.required}
                placeholder="Search ICD code"
                emptyText="No matching ICD codes"
                options={ICD_OPTIONS}
                chips={icdChips}
                onChange={v => { setIcdChips(v); setIcdMsg(''); clear('icd'); }}
                invalid={invalid.includes('icd')}
                message={icdMsg}
                onApply={applyKey}
                onFocus={() => setStep('extra')}
              />
            )}

            {modifiers && (
              <ChipsField
                label="Modifiers"
                placeholder="Select"
                emptyText="No matching modifiers"
                options={MODIFIER_OPTIONS}
                chips={mods}
                onChange={setMods}
                onApply={applyKey}
                onFocus={() => setStep('extra')}
              />
            )}

          </div>

          <div className={styles.QuickFooter}>
            <span className={styles.FooterLegend}>
              {!missing && (
                <span key="enter" className={styles.LegendItem}><KbdEnter /> apply</span>
              )}
              {!area && allowMore && teeth.length > 0 && (
                <span key="shift" className={styles.LegendItem}>
                  <KbdShiftEnter /> {step === 'tooth' ? 'to select another tooth' : multi ? `apply to ${highlighted ? `#${label(highlighted)}` : 'this tooth'} only` : 'apply, then add another tooth'}
                </span>
              )}
            </span>
            <span className={styles.CollapseX} data-open={split || undefined} inert={!split}>
              <span>
                <Button variant="primary" disabled={!!missing} title={`Apply to tooth ${label(highlighted)} only`} onClick={() => applyCurrent()}>Apply</Button>
              </span>
            </span>
            <Button variant="primary" disabled={!!missing} onClick={() => (area ? submitArea() : trySubmit(teeth, surface, false))}>
              Apply
              <span className={styles.CollapseX} data-open={split || undefined}>
                <span>&nbsp;for all ({lastCount.current})</span>
              </span>
            </Button>
          </div>
        </div>

        <div
          ref={helpRef}
          data-open={helpOpen || undefined}
          inert={!helpOpen}
          tabIndex={-1}
          role="region"
          aria-label="Shortcuts and tips"
          className={styles.HelpPanel}
          onKeyDown={e => {
            if (e.key !== 'Escape') return;
            e.stopPropagation(); // closes the help, not the whole popover
            toggleHelp();
          }}
        >
            <div className={styles.HelpScroll}>
              <div className={styles.HelpList}>
                {area && (
                  <HelpGroup title="Pick an area">
                    <HelpRow keys={<span className={styles.HelpLinks}>Type</span>}>
                      {area === 'arch' ? 'Maxillary, mandibular, upper, lower or whole mouth' : 'UR, UL, LR, LL, or words like "upper right"'}. The first match is selected.
                    </HelpRow>
                    <HelpRow keys={<KbdGroup><Kbd>↑</Kbd><Kbd>↓</Kbd></KbdGroup>}>{area === 'quadrant' ? 'Move up and down between upper and lower. ' : 'Move between the matches. '}You can also click an area.</HelpRow>
                    {area === 'quadrant' && <HelpRow keys={<KbdGroup><Kbd>←</Kbd><Kbd>→</Kbd></KbdGroup>}>Move between right and left. The arrows follow the grid while nothing is typed.</HelpRow>}
                  </HelpGroup>
                )}
                {!area && (
                  <HelpGroup title="Teeth field">
                    <HelpRow keys={<KbdGroup><Kbd>shift</Kbd><Kbd>R</Kbd></KbdGroup>}>Regular</HelpRow>
                    <HelpRow keys={<KbdGroup><Kbd>shift</Kbd><Kbd>S</Kbd></KbdGroup>}>Supernumerary</HelpRow>
                    {allowMore && <HelpRow keys={<KbdShiftEnter />}>Enter another tooth (in the tooth field)</HelpRow>}
                  </HelpGroup>
                )}
                {!area && requiresSurface && (
                  <HelpGroup title="Surface field">
                    <HelpRow keys={<Kbd>1</Kbd>}>Class 1</HelpRow>
                    <HelpRow keys={<Kbd>5</Kbd>}>Class V</HelpRow>
                    {allowMore && <HelpRow keys={<KbdShiftEnter />}>Apply to the current tooth only</HelpRow>}
                  </HelpGroup>
                )}
                <HelpGroup title="Apply">
                  <HelpRow keys={<KbdEnter />}>{area ? 'Apply to the selected area' : 'Apply to every selected tooth'}</HelpRow>
                </HelpGroup>
                <HelpGroup title="Anywhere">
                  <HelpRow keys={<Kbd>Tab</Kbd>}>Switch fields</HelpRow>
                  <HelpRow keys={<Kbd>Esc</Kbd>}>Cancel</HelpRow>
                </HelpGroup>
              </div>
            </div>
            <div className={styles.HelpFooter}>
              <Button variant="secondary" onClick={toggleHelp}>Back</Button>
            </div>
        </div>
      </div>
    </>
  );
}

/** A multi-select code field with search and removable chips (ICD codes, modifiers). Enter with no option highlighted applies, like on the other fields; on a required field (ICD) Enter opens the list first. */
function ChipsField({ label, required, placeholder, emptyText, options, chips, onChange, invalid, message, onApply, onFocus }: {
  label: string;
  required?: boolean;
  placeholder: string;
  emptyText: string;
  options: { code: string; label: string }[];
  chips: string[];
  onChange: (chips: string[]) => void;
  invalid?: boolean;
  message?: string;
  onApply: (e: React.KeyboardEvent) => void;
  onFocus: () => void;
}) {
  const id = useId();
  const [query, setQuery] = useState('');
  const highlight = useRef<unknown>(undefined);
  const [open, setOpen] = useState(false);
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'Backspace' && !query) { onChange(chips.slice(0, -1)); return; }
    // A required field (ICD): Enter opens the list instead of applying. With the list open and nothing highlighted, Enter applies.
    if (e.key === 'Enter' && required && !open) { e.preventDefault(); setOpen(true); return; }
    if (e.key !== 'Enter' || highlight.current !== undefined) return;
    e.preventDefault();
    onApply(e);
  };
  return (
    <div className={styles.IcdBlock}>
      <div className={styles.IcdRow}>
        <label htmlFor={id}><span>{label} {required && <span className={styles.Req}>*</span>}</span><span aria-hidden>:</span></label>
        <div data-chips-field className={[styles.IcdField, invalid ? styles.IcdFieldInvalid : ''].join(' ')} onFocus={onFocus}>
          <Combobox
            multiple
            open={open}
            onOpenChange={setOpen}
            items={options.map(o => o.code)}
            filter={null}
            inputValue={query}
            onItemHighlighted={v => { highlight.current = v; }}
            onInputValueChange={setQuery}
            value={chips}
            onValueChange={v => onChange(v as string[])}
          >
            <ComboboxInput id={id} className={styles.IcdGroup} placeholder={chips.length ? '' : placeholder} onKeyDown={key}>
              {chips.map(c => (
                <span key={c} className={styles.IcdChip}>
                  {c}
                  <button type="button" tabIndex={-1} className={styles.ChipX} aria-label={`Remove ${c}`} onClick={() => onChange(chips.filter(x => x !== c))}>×</button>
                </span>
              ))}
            </ComboboxInput>
            <ComboboxContent>
              {options.filter(o => `${o.code} ${o.label}`.toLowerCase().includes(query.trim().toLowerCase())).map(o => (
                <ComboboxItemMulti key={o.code} value={o.code}>{o.code} - {o.label}</ComboboxItemMulti>
              ))}
              <ComboboxEmpty>{emptyText}</ComboboxEmpty>
            </ComboboxContent>
          </Combobox>
        </div>
      </div>
      {invalid && message && <div className={styles.TypedErr} role="alert">{message}</div>}
    </div>
  );
}

function HelpGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className={styles.HelpGroup}>
      <h3 className={styles.HelpGroupTitle}>{title}</h3>
      <dl className={styles.HelpGroupBody}>{children}</dl>
    </section>
  );
}

function HelpRow({ keys, children }: { keys: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className={styles.HelpRow}>
      <dt>{keys}</dt>
      <dd className={styles.HelpDesc}>{children}</dd>
    </div>
  );
}
