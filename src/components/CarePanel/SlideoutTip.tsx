import { useState } from 'react';
import Checkbox from '../Checkbox';
import { OpenPanelIcon, PlusIcon } from '../Icon';
import cursor from '../../assets/preview-cursor.svg';
import styles from './SlideoutTip.module.css';

// ponytail: remembered in memory only, so a reload brings the tip back (prototype). Use localStorage to persist it.
let hideTip = false;

/**
 * Footer of the code search list: teaches that the Add Treatment slideout still lives on the
 * small half of the +Code split button. The preview is a looping demo, not a control: a cursor
 * clicks that half and a slideout (conditions / treatments / explosion codes over a grid) opens
 * from the left, where the real one docks.
 */
export function SlideoutTip({ primary, typing }: {
  /** Draw the demo button as a primary split button, like the Tx planner's. */
  primary?: boolean;
  /** The user has started typing a code, so they are not after the slideout: the demo goes, the message stays. */
  typing?: boolean;
}) {
  // Read once on mount: ticking the box keeps the tip visible until the search is opened again.
  const [hidden] = useState(hideTip);
  if (hidden) return null;

  return (
    <div className={styles.Tip} data-slideout-tip>
      <div className={styles.Copy}>
        <div>
          <p className={styles.Title}>Looking for the Add Treatment slideout?</p>
          <p className={styles.Body}>{typing ? 'You can still open it from the +Code button' : 'You can still access it by clicking this button'}</p>
        </div>
        <Checkbox onCheckedChange={on => { hideTip = on; }}>
          Don't show this again
        </Checkbox>
      </div>
      {!typing && <div className={styles.Preview} aria-hidden>
        <div className={styles.Clip}>
          <span className={styles.MiniBtn} data-primary={primary || undefined}>
            <span className={styles.Main}><PlusIcon /> Code</span>
            <span className={styles.Half}><OpenPanelIcon /></span>
          </span>
          <span className={styles.MiniSlideout}>
            <span className={styles.SlideHead}><span className={styles.SlideTitle} /></span>
            <span className={styles.Cols}>
              {[0, 1, 2].map(i => (
                <span key={i} className={styles.Col}>
                  <span className={styles.ColHead} />
                  <span className={styles.ColLine} />
                  <span className={styles.ColLine} />
                  <span className={styles.ColLine} />
                </span>
              ))}
            </span>
            <span className={styles.Grid} />
          </span>
          <span className={styles.Shade} />
          <img className={styles.Cursor} src={cursor} alt="" />
        </div>
      </div>}
    </div>
  );
}
