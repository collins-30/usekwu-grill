'use client';

import { animate, motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Fades in and rises 12px when it first mounts; `index` staggers cards about 50 ms apart.
 * Data refreshes don't remount it, so it never replays. Reduced motion (MotionConfig in the
 * dashboard layout) keeps only the fade. No blur is ever animated.
 */
export function Reveal({
  index = 0,
  className,
  children,
}: {
  index?: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: 'easeOut', delay: index * 0.05 }}
    >
      {children}
    </motion.div>
  );
}

/**
 * Counts up from 0 to `value` once, the first time it is shown. Later changes (refreshes) show
 * the new number straight away. With reduced motion it shows the number at once.
 */
export function CountUp({ value, format }: { value: number; format: (n: number) => string }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState<number | null>(() => (reduce ? null : 0));
  const completed = useRef(false);

  useEffect(() => {
    if (completed.current || reduce) return;
    const controls = animate(0, value, {
      duration: 0.9,
      ease: 'easeOut',
      onUpdate: (v) => setShown(v),
      onComplete: () => {
        completed.current = true;
        setShown(null);
      },
    });
    return () => controls.stop();
  }, [value, reduce]);

  // Screen readers get the real number, not the frames of the animation.
  return (
    <>
      <span aria-hidden>{format(reduce ? value : (shown ?? value))}</span>
      <span className="sr-only">{format(value)}</span>
    </>
  );
}
