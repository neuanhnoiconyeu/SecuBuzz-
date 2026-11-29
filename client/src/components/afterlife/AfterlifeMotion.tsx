'use client';

import type { ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';

const isTest = process.env.NODE_ENV === 'test';

/**
 * Motion for React boundary for Afterlife V3.
 *
 * Animations are progressive enhancement: the test environment and
 * reduced-motion users render the final state immediately. Only transform and
 * opacity are animated; no layout, filter or background-position work is done
 * per frame.
 */
export function Reveal({
  children,
  delay = 0,
  className,
  y = 16,
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
  y?: number;
}) {
  const reduce = useReducedMotion();
  // Keep the server and first client render identical. Reduced motion removes
  // the duration instead of changing the initial style, which avoids a
  // hydration mismatch while still honouring the preference.
  const initial = isTest ? false : { opacity: 0, y };
  return (
    <motion.div
      className={className}
      initial={initial}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduce ? 0 : 0.52, delay: reduce ? 0 : delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

/** Subtle hover/press feedback. Never changes the DOM semantics of its child. */
export function Pressable({
  children,
  className,
  scale = 1.02,
}: {
  children: ReactNode;
  className?: string;
  scale?: number;
}) {
  const reduce = useReducedMotion();
  const interaction = isTest || reduce
    ? {}
    : {
        whileHover: { y: -2, scale: Math.max(1, scale) },
        whileTap: { scale: 0.985 },
      };
  return (
    <motion.div className={className} {...interaction} transition={{ type: 'spring', stiffness: 420, damping: 26 }}>
      {children}
    </motion.div>
  );
}

/** Decorative only. Pointer events stay disabled by the ornament CSS. */
export function FloatingOrnament({
  children,
  className,
  distance = 10,
  duration = 7,
}: {
  children: ReactNode;
  className?: string;
  distance?: number;
  duration?: number;
}) {
  const reduce = useReducedMotion();
  const float = isTest || reduce
    ? {}
    : {
        animate: { y: [0, -distance, 0] },
        transition: { duration, repeat: Infinity, ease: 'easeInOut' as const },
      };
  return (
    <motion.div className={className} aria-hidden="true" {...float}>
      {children}
    </motion.div>
  );
}
