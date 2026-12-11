import { useMemo, useState } from 'react';
import { Combobox as BaseCombobox } from '@base-ui/react/combobox';
import { ComboboxInput, ComboboxItem, ComboboxEmpty, Combobox } from '../Combobox';
import { ScrollArea, ScrollAreaViewport, ScrollAreaContent, ScrollAreaScrollbar, ScrollAreaThumb } from '../ScrollArea';
import scrollAreaStyles from '../ScrollArea/index.module.css';
import { DENTAL_CODES, type DentalCode } from '../CarePanel/dentalCodes';
import appStyles from '../../styles/app.module.css';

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

/** Inline search to change a line's code: current code first, pick one to replace it, Esc or click-away closes. */
export function CodeChangeCombobox({ currentCodeId, codes = DENTAL_CODES, onSelect, onClose }: {
  currentCodeId?: string;
  codes?: DentalCode[];
  onSelect: (code: DentalCode) => void;
  onClose: () => void;
}) {
  const [inputValue, setInputValue] = useState('');

  const sortedCodes = useMemo(() => {
    if (!currentCodeId) return codes;
    const current = codes.find(c => c.code === currentCodeId);
    if (!current) return codes;
    return [current, ...codes.filter(c => c.code !== currentCodeId)];
  }, [currentCodeId, codes]);

  const filtered = useMemo(() => {
    if (!inputValue) return sortedCodes;
    const q = inputValue.toLowerCase();
    return sortedCodes.filter(c =>
      c.code.includes(q) || c.description.toLowerCase().includes(q)
    );
  }, [inputValue, sortedCodes]);

  const codeLabels = useMemo(
    () => sortedCodes.map(c => `${c.code} - ${c.description}`),
    [sortedCodes],
  );

  return (
    <Combobox
      open
      onOpenChange={open => { if (!open) onClose(); }}
      inputValue={inputValue}
      onInputValueChange={setInputValue}
      items={codeLabels}
      filter={null}
      onValueChange={(val) => {
        if (typeof val !== 'string') return;
        const code = codes.find(c => `${c.code} - ${c.description}` === val);
        if (code) onSelect(code);
      }}
    >
      <ComboboxInput
        placeholder="Search by code"
        aria-label="Change dental code"
        className={appStyles.CodeChangeInput}
        autoFocus
      />
      <BaseCombobox.Portal>
        <BaseCombobox.Positioner sideOffset={4} className={appStyles.CodeChangePositioner}>
          <BaseCombobox.Popup className={appStyles.CodeChangePopup}>
            <ScrollArea className={appStyles.CodeChangeScroll}>
              <ScrollAreaViewport>
                <ScrollAreaContent className={scrollAreaStyles.BoundedContent}>
                  <BaseCombobox.List className={appStyles.CodeChangeList}>
                    {filtered.map(code => {
                      const label = `${code.code} - ${code.description}`;
                      return (
                        <ComboboxItem key={code.code} value={label} current={code.code === currentCodeId}>
                          <HighlightMatch text={label} query={inputValue} />
                        </ComboboxItem>
                      );
                    })}
                    <ComboboxEmpty>No matching codes</ComboboxEmpty>
                  </BaseCombobox.List>
                </ScrollAreaContent>
              </ScrollAreaViewport>
              <ScrollAreaScrollbar>
                <ScrollAreaThumb />
              </ScrollAreaScrollbar>
            </ScrollArea>
          </BaseCombobox.Popup>
        </BaseCombobox.Positioner>
      </BaseCombobox.Portal>
    </Combobox>
  );
}
