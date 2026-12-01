import React, { useEffect, useRef, useState } from 'react';

interface AnimatedCounterProps {
  value: number;
  suffix?: string;
  durationMs?: number;
  className?: string;
}

export const AnimatedCounter: React.FC<AnimatedCounterProps> = ({
  value,
  suffix = '',
  durationMs = 700,
  className = ''
}) => {
  const target = Math.max(0, Number.isFinite(value) ? Math.round(value) : 0);
  const [displayValue, setDisplayValue] = useState<number>(target);
  const elRef = useRef<HTMLSpanElement | null>(null);
  const hasAnimatedRef = useRef(false);

  useEffect(() => {
    setDisplayValue(target);
  }, [target]);

  useEffect(() => {
    const node = elRef.current;
    if (!node || target === 0 || hasAnimatedRef.current) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || typeof IntersectionObserver === 'undefined') {
      setDisplayValue(target);
      hasAnimatedRef.current = true;
      return;
    }

    let rafId = 0;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry?.isIntersecting || hasAnimatedRef.current) return;
        hasAnimatedRef.current = true;
        observer.disconnect();

        const start = performance.now();
        const tick = (now: number) => {
          const elapsed = now - start;
          const progress = Math.min(1, elapsed / durationMs);
          const eased = 1 - Math.pow(1 - progress, 3);
          setDisplayValue(Math.round(target * eased));
          if (progress < 1) {
            rafId = requestAnimationFrame(tick);
          } else {
            setDisplayValue(target);
          }
        };
        rafId = requestAnimationFrame(tick);
      },
      { threshold: 0.25 }
    );

    observer.observe(node);
    return () => {
      observer.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [target, durationMs]);

  return (
    <span ref={elRef} className={`font-mono-num ${className}`}>
      {displayValue.toLocaleString('en-US')}
      {suffix}
    </span>
  );
};
