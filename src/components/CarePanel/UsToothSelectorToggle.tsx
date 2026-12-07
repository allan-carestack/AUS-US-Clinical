import Switch from '../Switch';
import { setUsToothSelector, useUsToothSelector } from './usToothSelector';
import styles from './UsToothSelectorToggle.module.css';

/** Prototype-only: switches the tooth selector popover to the US workflow (alternate codes, ICD codes, modifiers). */
export function UsToothSelectorToggle() {
  const on = useUsToothSelector();
  return (
    <div className={styles.Root}>
      <Switch checked={on} onCheckedChange={setUsToothSelector}>US tooth selector (prototype)</Switch>
    </div>
  );
}
