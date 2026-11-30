'use client';

import {
  Children,
  cloneElement,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

type Placement = 'top' | 'right' | 'bottom' | 'left';

type TriggerProps = {
  ref?: unknown;
  'aria-describedby'?: string;
  onPointerEnter?: (event: React.PointerEvent<HTMLElement>) => void;
  onPointerLeave?: (event: React.PointerEvent<HTMLElement>) => void;
  onFocus?: (event: React.FocusEvent<HTMLElement>) => void;
  onBlur?: (event: React.FocusEvent<HTMLElement>) => void;
  onKeyDown?: (event: React.KeyboardEvent<HTMLElement>) => void;
};

function mergeRefs(node: HTMLElement | null, current: unknown) {
  if (typeof current === 'function') current(node);
  else if (current && typeof current === 'object' && 'current' in current) {
    (current as { current: HTMLElement | null }).current = node;
  }
}

/**
 * One Afterlife tooltip primitive for icon-only controls.
 *
 * The tooltip is portalled to the document body so navigation/scroll containers cannot clip it.
 * It opens on mouse/pen hover and keyboard focus after a short delay, closes on leave/blur/Escape,
 * clamps to the viewport and never becomes a pointer target. The child retains its own accessible
 * name; the tooltip is supplemental and is never the only source of essential information.
 */
export function AfterlifeTooltip({
  label,
  children,
  placement = 'right',
  delay = 320,
  className,
}: {
  label: ReactNode;
  children: ReactElement;
  placement?: Placement;
  delay?: number;
  className?: string;
}) {
  const child = Children.only(children);
  const childProps = child.props as TriggerProps;
  const childRef = (child as unknown as { ref?: unknown }).ref;
  const id = useId();
  const triggerRef = useRef<HTMLElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

  const clearTimer = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const hide = useCallback(() => {
    clearTimer();
    setOpen(false);
    setPosition(null);
  }, [clearTimer]);

  const schedule = useCallback(() => {
    clearTimer();
    timer.current = setTimeout(() => setOpen(true), delay);
  }, [clearTimer, delay]);

  useEffect(() => () => clearTimer(), [clearTimer]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') hide(); };
    const onScroll = () => hide();
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [hide, open]);

  useEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    const tooltip = tooltipRef.current;
    if (!trigger || !tooltip) return;
    const r = trigger.getBoundingClientRect();
    const t = tooltip.getBoundingClientRect();
    const margin = 8;
    let left = 0;
    let top = 0;
    let actual: Placement = placement;

    if (placement === 'right') {
      left = r.right + margin;
      top = r.top + r.height / 2 - t.height / 2;
      if (left + t.width > window.innerWidth - margin) { actual = 'left'; left = r.left - t.width - margin; }
      if (left < margin) { actual = 'bottom'; left = r.left + r.width / 2 - t.width / 2; top = r.bottom + margin; }
    } else if (placement === 'left') {
      left = r.left - t.width - margin;
      top = r.top + r.height / 2 - t.height / 2;
      if (left < margin) { actual = 'right'; left = r.right + margin; }
    } else if (placement === 'bottom') {
      left = r.left + r.width / 2 - t.width / 2;
      top = r.bottom + margin;
      if (top + t.height > window.innerHeight - margin) { actual = 'top'; top = r.top - t.height - margin; }
    } else {
      left = r.left + r.width / 2 - t.width / 2;
      top = r.top - t.height - margin;
      if (top < margin) { actual = 'bottom'; top = r.bottom + margin; }
    }

    left = Math.min(Math.max(margin, left), Math.max(margin, window.innerWidth - t.width - margin));
    top = Math.min(Math.max(margin, top), Math.max(margin, window.innerHeight - t.height - margin));
    setPosition({ left, top });
    if (actual !== placement) tooltip.dataset.placement = actual;
  }, [open, placement, label]);

  const describedBy = [childProps['aria-describedby'], open ? id : undefined].filter(Boolean).join(' ') || undefined;

  const cloned = cloneElement(child, {
    ref: (node: HTMLElement | null) => {
      triggerRef.current = node;
      mergeRefs(node, childRef);
    },
    'aria-describedby': describedBy,
    onPointerEnter: (event: React.PointerEvent<HTMLElement>) => {
      childProps.onPointerEnter?.(event);
      if (event.pointerType !== 'touch') schedule();
    },
    onPointerLeave: (event: React.PointerEvent<HTMLElement>) => {
      childProps.onPointerLeave?.(event);
      hide();
    },
    onFocus: (event: React.FocusEvent<HTMLElement>) => {
      childProps.onFocus?.(event);
      let focusVisible = true;
      try { focusVisible = event.currentTarget.matches(':focus-visible'); } catch { /* Older engines: treat focus as keyboard. */ }
      if (focusVisible) schedule();
    },
    onBlur: (event: React.FocusEvent<HTMLElement>) => {
      childProps.onBlur?.(event);
      hide();
    },
    onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
      childProps.onKeyDown?.(event);
      if (event.key === 'Escape') hide();
    },
  } as TriggerProps);

  return (
    <>
      {cloned}
      {open && typeof document !== 'undefined'
        ? createPortal(
          <div
            ref={tooltipRef}
            id={id}
            role="tooltip"
            className={`al3-tooltip ${className ?? ''}`.trim()}
            style={{ top: position?.top ?? 0, left: position?.left ?? 0, visibility: position ? 'visible' : 'hidden' }}
          >
            {label}
          </div>,
          document.body,
        )
        : null}
    </>
  );
}
