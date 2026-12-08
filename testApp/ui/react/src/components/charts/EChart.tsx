/**
 * Thin wrapper around echarts-for-react that applies the design-system colour tokens.
 *
 * The C3 Design System `Chart` component needs React 19 (`useEffectEvent`); this template is React 18, so the
 * already-installed `echarts-for-react` is used with the same token colours read from CSS variables.
 */
import React, { useMemo } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';

function cssVar(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

/** Series palette from the design tokens (accent, success, warning, danger, info, neutral). */
export function chartPalette(): string[] {
  return [
    cssVar('--c3-style-basic-fg-accent', '#2563eb'),
    cssVar('--c3-style-basic-fg-success', '#16a34a'),
    cssVar('--c3-style-basic-fg-warning', '#d97706'),
    cssVar('--c3-style-basic-fg-danger', '#dc2626'),
    cssVar('--c3-style-basic-fg-info', '#0891b2'),
    cssVar('--c3-style-basic-fg-neutral', '#6b7280'),
  ];
}

export const BAND_COLORS = (): Record<string, string> => ({
  High: cssVar('--c3-style-basic-fg-danger', '#dc2626'),
  Medium: cssVar('--c3-style-basic-fg-warning', '#d97706'),
  Low: cssVar('--c3-style-basic-fg-success', '#16a34a'),
});

type EventHandler = (params: never) => void;

export function EChart({
  option,
  height = 280,
  ariaLabel,
  onEvents,
}: {
  option: EChartsOption;
  height?: number;
  ariaLabel?: string;
  /** echarts event name → handler, e.g. `{ click: (params) => ... }`. */
  onEvents?: Record<string, EventHandler>;
}) {
  const themed = useMemo<EChartsOption>(() => {
    const text = cssVar('--c3-style-basic-fg-secondary', '#4b5563');
    const grid = cssVar('--c3-style-basic-border-neutral', '#e5e7eb');
    return {
      color: chartPalette(),
      textStyle: { color: text, fontFamily: 'inherit' },
      grid: { left: 48, right: 24, top: 36, bottom: 40, containLabel: false },
      ...option,
      xAxis: Array.isArray(option.xAxis)
        ? option.xAxis
        : { axisLine: { lineStyle: { color: grid } }, axisLabel: { color: text }, ...(option.xAxis as object) },
      yAxis: Array.isArray(option.yAxis)
        ? option.yAxis
        : { splitLine: { lineStyle: { color: grid } }, axisLabel: { color: text }, ...(option.yAxis as object) },
    };
  }, [option]);

  return (
    <div role="img" aria-label={ariaLabel}>
      <ReactECharts option={themed} style={{ height }} notMerge lazyUpdate opts={{ renderer: 'canvas' }} onEvents={onEvents} />
    </div>
  );
}
