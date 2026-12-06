import { useState } from 'react';
import Checkbox from '../Checkbox';
import { OpenPanelIcon, PlusIcon } from '../Icon';
import cursor from '../../assets/preview-cursor.svg';
import styles from './SlideoutTip.module.css';

const HIDE_KEY = 'cs.hideSlideoutTip';

/**
 * Footer of the code search list: tells people the Add Treatment slideout still lives on the
 * small half of the +Code split button. The preview loops a cursor clicking that half and a
 * slideout opening; clicking it opens the real slideout.
 */
export function SlideoutTip({ onOpen }: { onOpen: () => void }) {
  // Read once on mount: ticking the box keeps the tip visible until the search is opened again.
  const [hidden] = useState(() => localStorage.getItem(HIDE_KEY) === '1');
  if (hidden) return null;

  return (
    <div className={styles.Tip} data-slideout-tip>
      <div className={styles.Copy}>
        <div>
          <p className={styles.Title}>Looking for the Add Treatment slideout?</p>
          <p className={styles.Body}>It's still available through this button. Click the preview to open it.</p>
        </div>
        <Checkbox onCheckedChange={on => (on ? localStorage.setItem(HIDE_KEY, '1') : localStorage.removeItem(HIDE_KEY))}>
          Don't show this again
        </Checkbox>
      </div>
      <button type="button" className={styles.Preview} aria-label="Open the Add Treatment slideout" onClick={onOpen}>
        <span className={styles.MiniBtn} aria-hidden>
          <span className={styles.Main}><PlusIcon /> Code</span>
          <span className={styles.Half}><OpenPanelIcon /></span>
        </span>
        <span className={styles.MiniSlideout} aria-hidden>
          <span className={styles.SlideHead} />
          <span className={styles.SlideLine} />
          <span className={styles.SlideLine} />
          <span className={styles.SlideLine} />
        </span>
        <img className={styles.Cursor} src={cursor} alt="" aria-hidden />
      </button>
    </div>
  );
}
