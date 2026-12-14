import Button from '../Button';
import { PlusIcon, InfoOutlineIcon, OpenPanelIcon, AngleDownIcon, TeethIcon, CalendarIcon, ProfileIcon, NotesIcon, DocumentIcon } from '../Icon';
import styles from './CareNoteParts.module.css';

const line = (d: string) => <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d={d} /></svg>;

// Visual only: the prototype's note box is a plain textarea, so these don't format anything.
const GROUPS: { label: string; node: React.ReactNode }[][] = [
  [
    { label: 'Bold', node: <b>B</b> },
    { label: 'Italic', node: <i>I</i> },
    { label: 'Underline', node: <u>U</u> },
  ],
  [
    { label: 'Bulleted list', node: line('M5 4h8M5 8h8M5 12h8M2 4h.01M2 8h.01M2 12h.01') },
    { label: 'Numbered list', node: line('M6 4h7M6 8h7M6 12h7M2 3.5l1-.5v3M2 9.5h2l-2 2h2') },
    { label: 'Outdent', node: line('M2 3h12M8 7h6M8 11h6M2 15h12M5 6l-3 2 3 2') },
    { label: 'Indent', node: line('M2 3h12M8 7h6M8 11h6M2 15h12M2 6l3 2-3 2') },
  ],
  [
    { label: 'Align left', node: line('M2 4h12M2 8h8M2 12h12') },
    { label: 'Align center', node: line('M2 4h12M4 8h8M2 12h12') },
    { label: 'Align right', node: line('M2 4h12M6 8h8M2 12h12') },
  ],
];

export function NoteToolbar() {
  return (
    <div className={styles.Toolbar} role="toolbar" aria-label="Note formatting">
      {GROUPS.map((group, i) => (
        <div key={i} className={styles.Group}>
          {group.map(b => (
            <button key={b.label} type="button" className={styles.Tool} aria-label={b.label}>{b.node}</button>
          ))}
        </div>
      ))}
      <div className={styles.Group}>
        <button type="button" className={`${styles.Tool} ${styles.Wide}`}><PlusIcon /> Implant</button>
      </div>
      <div className={styles.Group}>
        <button type="button" className={styles.Tool} aria-label="Note info"><InfoOutlineIcon /></button>
      </div>
      <div className={styles.Group}>
        <button type="button" className={styles.Tool} aria-label="Open side panel"><OpenPanelIcon /></button>
      </div>
    </div>
  );
}

const SHORTCUTS = [
  { label: 'Clinical', Icon: NotesIcon },
  { label: 'Teeth', Icon: TeethIcon },
  { label: 'Calendar', Icon: CalendarIcon },
  { label: 'Forms', Icon: DocumentIcon },
  { label: 'Patient', Icon: ProfileIcon },
];

export function NoteFooter() {
  return (
    <div className={styles.Footer}>
      <div className={styles.Shortcuts}>
        {SHORTCUTS.map(({ label, Icon }) => (
          <button key={label} type="button" className={styles.Tool} aria-label={label}><Icon /></button>
        ))}
      </div>
      <div className={styles.FooterActions}>
        <Button variant="outline">Close</Button>
        <div className={styles.Split}>
          <Button variant="primary">Save As Draft</Button>
          <Button variant="primary" iconOnly leftIcon={<AngleDownIcon />} aria-label="More save options" />
        </div>
      </div>
    </div>
  );
}
