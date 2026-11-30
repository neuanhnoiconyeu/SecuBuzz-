'use client';

import { useCallback, useRef, type PointerEvent, type ReactNode } from 'react';

/**
 * Adapted from the React Bits "Spotlight Card" pattern (MIT licence).
 * Source concept: https://reactbits.dev/components/spotlight-card
 * Reimplemented locally with CSS custom properties so it adds no dependency and
 * never hides or replaces the interactive element it decorates.
 */
export function SpotlightCard({
  children,
  className = '',
  as: Tag = 'div',
}: {
  children: ReactNode;
  className?: string;
  as?: 'div' | 'article' | 'li';
}) {
  const ref = useRef<HTMLElement | null>(null);

  const move = useCallback((event: PointerEvent<HTMLElement>) => {
    const node = ref.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    node.style.setProperty('--al3-mx', `${((event.clientX - rect.left) / rect.width) * 100}%`);
    node.style.setProperty('--al3-my', `${((event.clientY - rect.top) / rect.height) * 100}%`);
  }, []);

  return (
    <Tag ref={ref as never} className={`al3-spotlight ${className}`.trim()} onPointerMove={move}>
      {children}
    </Tag>
  );
}
