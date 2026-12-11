import { useId } from 'react';
import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip';
import styles from './index.module.css';

interface TooltipProps {
  content: React.ReactNode;
  children: React.ReactElement;
  side?: 'top' | 'bottom' | 'left' | 'right';
  delay?: number;
  closeDelay?: number;
  closeOnClick?: boolean;
  disabled?: boolean;
  /** Controlled open state (e.g. to surface a validation error, not on hover). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

// Native CSS anchor positioning where the browser has it (no JS measuring, flips via
// position-try-fallbacks); Base UI's own JS positioning is the fallback elsewhere.
const NATIVE_ANCHORING = typeof CSS !== 'undefined' && CSS.supports('position-anchor', '--a');

export function Tooltip({ content, children, side = 'top', delay, closeDelay, closeOnClick, disabled, open, onOpenChange }: TooltipProps) {
  const anchorName = `--tt-${useId().replace(/\W/g, '')}`;
  return (
    <BaseTooltip.Root disabled={disabled} open={open} onOpenChange={onOpenChange}>
      <BaseTooltip.Trigger
        render={children}
        delay={delay}
        closeDelay={closeDelay}
        closeOnClick={closeOnClick}
        style={NATIVE_ANCHORING ? { anchorName } : undefined}
      />
      <BaseTooltip.Portal>
        <BaseTooltip.Positioner
          side={side}
          sideOffset={8}
          arrowPadding={4}
          className={styles.Positioner}
          {...(NATIVE_ANCHORING && {
            'data-anchored': side,
            // Drop the JS-computed position; the stylesheet anchors the popup to the trigger instead.
            render: (props: React.ComponentPropsWithRef<'div'>) => (
              <div {...props} style={{ pointerEvents: props.style?.pointerEvents, positionAnchor: anchorName }} />
            ),
          })}
        >
          <BaseTooltip.Popup className={styles.Popup}>
            {content}
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  );
}

export function TooltipProvider({ children, delay = 400 }: { children: React.ReactNode; delay?: number }) {
  return <BaseTooltip.Provider delay={delay}>{children}</BaseTooltip.Provider>;
}
