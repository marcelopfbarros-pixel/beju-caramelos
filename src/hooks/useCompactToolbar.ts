import { useLayoutEffect, useRef, useState } from 'react';

interface UseCompactToolbarOptions {
  /** Minimum viewport width (px) where compaction is active. Defaults to 768 (md). */
  minViewportWidth?: number;
  /** Dependencies that can change toolbar content width (tab switches, badge text, etc.). */
  deps?: ReadonlyArray<unknown>;
}

function hasWrappedChildren(container: HTMLElement): boolean {
  const children = Array.from(container.children).filter(
    (el): el is HTMLElement =>
      el instanceof HTMLElement &&
      el.offsetParent !== null &&
      el.getBoundingClientRect().height > 0 &&
      el.getBoundingClientRect().width > 0
  );
  if (children.length <= 1) return false;
  let minBottom = Infinity;
  for (const child of children) {
    const rect = child.getBoundingClientRect();
    if (rect.top >= minBottom - 2) {
      return true;
    }
    if (rect.bottom < minBottom) {
      minBottom = rect.bottom;
    }
  }
  return false;
}

function measureUnwrappedChildrenWidth(container: HTMLElement): number {
  const style = window.getComputedStyle(container);
  const padL = parseFloat(style.paddingLeft) || 0;
  const padR = parseFloat(style.paddingRight) || 0;
  const gap = parseFloat(style.columnGap || style.gap) || 0;
  const children = Array.from(container.children).filter(
    (el): el is HTMLElement =>
      el instanceof HTMLElement &&
      el.offsetParent !== null &&
      el.getBoundingClientRect().height > 0 &&
      el.getBoundingClientRect().width > 0
  );
  if (children.length === 0) return 0;
  let total = padL + padR + gap * Math.max(0, children.length - 1);
  for (const child of children) {
    total += Math.max(child.scrollWidth, child.getBoundingClientRect().width);
  }
  return Math.ceil(total);
}

/**
 * Automatically switches a toolbar container to compact (icon-only) mode when
 * horizontal space is insufficient to keep all controls on a single line,
 * preventing controls from wrapping onto a second line or clipping.
 */
export function useCompactToolbar<T extends HTMLElement = HTMLDivElement>(
  options: UseCompactToolbarOptions = {}
) {
  const { minViewportWidth = 768, deps = [] } = options;
  const ref = useRef<T | null>(null);
  const [isCompact, setIsCompact] = useState(false);
  const requiredWidthRef = useRef<number>(0);

  // Reset cached full-width threshold when toolbar content changes
  useLayoutEffect(() => {
    requiredWidthRef.current = 0;
    setIsCompact(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    const evaluate = () => {
      const bar = ref.current;
      if (!bar) return;

      if (minViewportWidth > 0 && window.innerWidth < minViewportWidth) {
        requiredWidthRef.current = 0;
        setIsCompact(prev => (prev ? false : prev));
        return;
      }

      const barWidth = bar.clientWidth;
      if (barWidth <= 0) return;

      if (!isCompact) {
        let needsCompact =
          hasWrappedChildren(bar) || bar.scrollWidth > barWidth + 2;

        if (!needsCompact) {
          const overflowEls = bar.querySelectorAll<HTMLElement>('[data-toolbar-overflow]');
          for (const oe of Array.from(overflowEls)) {
            if (oe.scrollWidth > oe.clientWidth + 2) {
              needsCompact = true;
              break;
            }
          }
        }

        if (!needsCompact) {
          const groupEls = bar.querySelectorAll<HTMLElement>('[data-toolbar-group]');
          for (const ge of Array.from(groupEls)) {
            if (hasWrappedChildren(ge) || ge.scrollWidth > ge.clientWidth + 2) {
              needsCompact = true;
              break;
            }
          }
        }

        if (needsCompact) {
          const needed = measureUnwrappedChildrenWidth(bar);
          requiredWidthRef.current = Math.max(needed, barWidth) + 20;
          setIsCompact(true);
        }
      } else {
        if (requiredWidthRef.current > 0 && barWidth >= requiredWidthRef.current) {
          requiredWidthRef.current = 0;
          setIsCompact(false);
        }
      }
    };

    evaluate();

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => evaluate())
        : null;
    if (ro) ro.observe(el);
    window.addEventListener('resize', evaluate);

    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', evaluate);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCompact, minViewportWidth, ...deps]);

  return { ref, isCompact };
}
