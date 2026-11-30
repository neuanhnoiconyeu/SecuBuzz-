'use client';

import { motion, useReducedMotion } from 'motion/react';

export interface SlidingTabItem<T extends string> {
  value: T;
  label: string;
}

/**
 * Adapted from the Animate UI / shadcn "sliding tabs" pattern (MIT licence).
 * Reference: https://animate-ui.com/docs/components/radix/tabs
 * Reimplemented without Radix or a new dependency; keeps native buttons,
 * roving aria-selected state and a Motion layout indicator.
 */
export function SlidingTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  className = '',
  idPrefix = 'sliding-tab',
}: {
  items: readonly SlidingTabItem<T>[];
  value: T;
  onChange(next: T): void;
  ariaLabel: string;
  className?: string;
  idPrefix?: string;
}) {
  const reduce = useReducedMotion();
  const animate = process.env.NODE_ENV !== 'test' && !reduce;
  return (
    <div className={`al3-sliding-tabs ${className}`.trim()} role="tablist" aria-label={ariaLabel}>
      {items.map((item) => {
        const selected = item.value === value;
        return (
          <button
            key={item.value}
            id={`${idPrefix}-${item.value}`}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            className={`al3-sliding-tab ${selected ? 'is-active' : ''}`}
            onClick={() => onChange(item.value)}
          >
            {selected && animate ? (
              <motion.span
                layoutId={`${idPrefix}-indicator`}
                className="al3-sliding-tab__indicator"
                transition={{ type: 'spring', stiffness: 380, damping: 32 }}
              />
            ) : null}
            <span className="al3-sliding-tab__label">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}
