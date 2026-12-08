/**
 * Charts, on one library and one palette.
 *
 * Every chart on this screen is ECharts, so a tooltip, a legend, an axis unit and a click mean the
 * same thing in all eleven tabs. Three rules hold across them:
 *
 *   units      every axis says what it counts, and money axes say the currency
 *   no invention  a series with nothing in it draws nothing and the caller shows the reason, rather
 *              than an empty frame that reads as zero
 *   click-through  a click hands the caller the datum it landed on, so a bar becomes a drilldown
 */
import { useEffect, useMemo, useRef } from "react";
import * as echarts from "echarts/core";
import { BarChart, LineChart, PieChart, SankeyChart, ScatterChart, TreemapChart, HeatmapChart } from "echarts/charts";
import {
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  TitleComponent,
  TooltipComponent,
  VisualMapComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import { LabelLayout } from "echarts/features";
import type { EChartsOption } from "echarts";

echarts.use([
  LabelLayout,
  BarChart,
  LineChart,
  PieChart,
  SankeyChart,
  ScatterChart,
  TreemapChart,
  HeatmapChart,
  GridComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent,
  VisualMapComponent,
  MarkLineComponent,
  CanvasRenderer,
]);

/**
 * Resolved from the stylesheet so the charts and the screen cannot disagree about what "accent" is.
 * The fallbacks are the tokens themselves, for the first paint before the stylesheet is applied.
 */
const read = (name: string, fallback: string): string => {
  if (typeof window === "undefined") return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
};

export function chartPalette() {
  return {
    accent: read("--pa-accent", "#F6A96B"),
    accentDeep: read("--pa-accent-deep", "#D97B3C"),
    tint: read("--pa-tint", "#FDEBDD"),
    ink: read("--pa-ink", "#2B2016"),
    body: read("--pa-body", "#4A3B2E"),
    muted: read("--pa-muted", "#8B7B6B"),
    line: read("--pa-line", "#EADFD3"),
    neutral: read("--pa-neutral", "#B9AFA4"),
    neutralLight: read("--pa-neutral-light", "#DCD4CB"),
    info: read("--pa-info", "#6E86C9"),
    ok: read("--pa-ok", "#3F8F5B"),
    warn: read("--pa-warn", "#C58A22"),
    bad: read("--pa-bad", "#C0453B"),
    paper: read("--pa-paper", "#FFFFFF"),
  };
}

export type Palette = ReturnType<typeof chartPalette>;

/** The one categorical series palette: accent first, then neutrals and the status hues last. */
export const SERIES = (palette: Palette): string[] => [
  palette.accent,
  palette.accentDeep,
  palette.info,
  palette.neutral,
  palette.neutralLight,
  palette.warn,
  palette.ok,
  palette.bad,
];

/**
 * Canvas text does not inherit from the page, so every string a chart draws has to be given the
 * screen's own face. Without this the axes fall back to the browser default (Arial on Windows) and
 * the chart reads as a screenshot pasted into a document rather than part of it.
 */
const font = (): string => read("--font", 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif');

/** Root text style, set on every option so nothing is left on the default face. */
const TEXT = (palette: Palette) => ({ fontFamily: font(), fontSize: 12, color: palette.body });

const TOOLTIP = (palette: Palette) => ({
  backgroundColor: "#14100a",
  borderColor: palette.line,
  borderWidth: 1,
  padding: [8, 11] as [number, number],
  textStyle: { fontFamily: font(), fontSize: 12.5, color: palette.ink, lineHeight: 18 },
  extraCssText: "border-radius:8px;box-shadow:0 10px 28px rgba(0,0,0,0.55)",
});

const LEGEND = (palette: Palette, scroll = false) => ({
  top: 0,
  type: scroll ? ("scroll" as const) : ("plain" as const),
  textStyle: { fontFamily: font(), color: palette.body, fontSize: 11.5 },
  itemWidth: 11,
  itemHeight: 8,
  itemGap: 12,
  pageIconSize: 9,
  pageIconColor: palette.muted,
  pageIconInactiveColor: palette.neutral,
  pageTextStyle: { fontFamily: font(), fontSize: 10, color: palette.muted },
});

const truncate = (value: string, max: number): string =>
  value.length <= max ? value : `${value.slice(0, max - 1).trimEnd()}…`;


const baseGrid = (palette: Palette, top = 32) => ({
  left: 6,
  right: 16,
  top,
  bottom: 6,
  containLabel: true,
});

const baseAxis = (palette: Palette) => ({
  axisLine: { lineStyle: { color: palette.line } },
  axisTick: { show: false },
  axisLabel: { color: palette.muted, fontSize: 11, fontFamily: font() },
  nameTextStyle: { color: palette.muted, fontSize: 11, fontFamily: font() },
  splitLine: { lineStyle: { color: palette.line, type: "dashed" as const } },
});

export interface ChartProps {
  option: EChartsOption;
  height: number;
  /** Called with the raw ECharts params of a click, so a bar can open a drilldown. */
  onClick?: (params: unknown) => void;
  ariaLabel: string;
  /** Rendered instead of a chart when there is nothing to draw, so an empty frame never reads as zero. */
  empty?: string | null;
}

export function Chart({ option, height, onClick, ariaLabel, empty }: ChartProps) {
  const holder = useRef<HTMLDivElement | null>(null);
  const chart = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (empty || !holder.current) {
      chart.current?.dispose();
      chart.current = null;
      return;
    }
    if (!chart.current) chart.current = echarts.init(holder.current, undefined, { renderer: "canvas" });
    // Not merging keeps a shorter series from being drawn over a longer one from the last product.
    chart.current.setOption(option, true);
    chart.current.resize();
    const listener = (params: unknown) => onClick?.(params);
    chart.current.off("click");
    chart.current.on("click", listener);
    const resize = () => chart.current?.resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [option, empty, onClick]);

  useEffect(
    () => () => {
      chart.current?.dispose();
      chart.current = null;
    },
    [],
  );

  if (empty) {
    return (
      <div className="pa-chart-empty" style={{ minHeight: height }} role="img" aria-label={ariaLabel}>
        {empty}
      </div>
    );
  }

  return <div className="pa-chart" ref={holder} style={{ height }} role="img" aria-label={ariaLabel} />;
}

/** A horizontal bar: the default for one measure across named things. */
export function barOption(args: {
  palette: Palette;
  categories: string[];
  series: { name: string; values: number[]; colour?: string }[];
  unit: string;
  stack?: boolean;
  horizontal?: boolean;
  max?: number;
  /** Cut a long category label at this many characters; the tooltip still carries the whole name. */
  labelMax?: number;
}): EChartsOption {
  const { palette, categories, series, unit, stack, horizontal, max, labelMax } = args;
  const wrap = (value: string, count: number) =>
    value.length > count ? (value.match(new RegExp(`.{1,${count}}(\\s|$)`, "g")) ?? [value]).map((line) => line.trim()).join("\n") : value;
  const categoryAxis = {
    type: "category" as const,
    data: categories,
    ...baseAxis(palette),
    axisLabel: {
      color: palette.muted,
      fontSize: 11,
      fontFamily: font(),
      interval: 0,
      rotate: horizontal ? 0 : categories.length > 7 ? 28 : 0,
      formatter: horizontal
        ? (value: string) => (labelMax ? truncate(value, labelMax) : value)
        : (value: string) => wrap(value, 12),
      lineHeight: 14,
    },
  };
  const valueAxis = {
    type: "value" as const,
    name: unit,
    max,
    ...baseAxis(palette),
    nameTextStyle: { color: palette.muted, fontSize: 10.5, fontFamily: font(), padding: [0, 0, 4, 0] },
  };
  return {
    textStyle: TEXT(palette),
    grid: baseGrid(palette, series.length > 1 ? 36 : 26),
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      ...TOOLTIP(palette),
      valueFormatter: (value) => `${Number(value).toLocaleString()} ${unit}`,
    },
    legend: series.length > 1 ? { ...LEGEND(palette, series.length > 4), right: 0 } : undefined,
    xAxis: horizontal ? valueAxis : categoryAxis,
    yAxis: horizontal ? categoryAxis : valueAxis,
    series: series.map((row, index) => ({
      name: row.name,
      type: "bar" as const,
      stack: stack ? "total" : undefined,
      data: row.values,
      itemStyle: { color: row.colour ?? SERIES(palette)[index % SERIES(palette).length], borderRadius: stack ? 0 : [3, 3, 0, 0] },
      barMaxWidth: 22,
      emphasis: { focus: "series" as const },
    })),
  };
}

export function lineOption(args: {
  palette: Palette;
  categories: string[];
  series: { name: string; values: number[]; colour?: string; dashed?: boolean }[];
  unit: string;
  area?: boolean;
}): EChartsOption {
  const { palette, categories, series, unit, area } = args;
  // A legend over the plot is what made this unreadable: the caption sits on the lines it names.
  const legendRows = series.length > 3 ? 2 : 1;
  return {
    textStyle: TEXT(palette),
    grid: baseGrid(palette, 26 + legendRows * 20),
    tooltip: { trigger: "axis", ...TOOLTIP(palette), valueFormatter: (value) => `${Number(value).toLocaleString()} ${unit}` },
    legend: { ...LEGEND(palette, series.length > 5), padding: [0, 0, 4, 0], formatter: (name: string) => truncate(name, 30) },
    xAxis: {
      type: "category",
      data: categories,
      boundaryGap: false,
      ...baseAxis(palette),
      axisLabel: { color: palette.muted, fontSize: 11, fontFamily: font(), interval: categories.length > 8 ? 1 : 0 },
    },
    yAxis: { type: "value", name: unit, ...baseAxis(palette) },
    series: series.map((row, index) => ({
      name: row.name,
      type: "line" as const,
      data: row.values,
      smooth: true,
      symbolSize: 5,
      lineStyle: { width: 2, color: row.colour ?? SERIES(palette)[index % SERIES(palette).length], type: row.dashed ? "dashed" : "solid" },
      itemStyle: { color: row.colour ?? SERIES(palette)[index % SERIES(palette).length] },
      areaStyle: area ? { opacity: 0.12 } : undefined,
    })),
  };
}

export function sankeyOption(args: {
  palette: Palette;
  nodes: { name: string; depth?: number }[];
  links: { source: string; target: string; value: number }[];
}): EChartsOption {
  const { palette, nodes, links } = args;
  return {
    textStyle: TEXT(palette),
    tooltip: { trigger: "item", ...TOOLTIP(palette), formatter: (params: unknown) => {
      const row = params as { dataType?: string; name?: string; value?: number; data?: { source?: string; target?: string } };
      if (row.dataType === "edge") return `${row.data?.source} → ${row.data?.target}: ${Number(row.value ?? 0)} events`;
      return `${row.name}: ${Number(row.value ?? 0)} events`;
    } },
    series: [
      {
        type: "sankey",
        left: 4,
        right: 128,
        top: 12,
        bottom: 12,
        nodeGap: 10,
        nodeWidth: 10,
        emphasis: { focus: "adjacency" },
        // One label per node at the node's own height: too many nodes in a short frame is what
        // stacked the names on top of each other, so the caller trims the node set and this keeps
        // a long name on one line.
        label: {
          color: palette.body,
          fontSize: 10.5,
          fontFamily: font(),
          lineHeight: 12,
          distance: 5,
          overflow: "truncate" as const,
          width: 124,
        },
        lineStyle: { color: "gradient", opacity: 0.3, curveness: 0.5 },
        levels: [
          { depth: 0, itemStyle: { color: palette.accent } },
          { depth: 1, itemStyle: { color: palette.accentDeep } },
          { depth: 2, itemStyle: { color: palette.info } },
          { depth: 3, itemStyle: { color: palette.neutral } },
        ],
        data: nodes,
        links,
      },
    ],
  };
}

export function treemapOption(args: {
  palette: Palette;
  rows: { name: string; value: number; detail?: string }[];
  unit: string;
}): EChartsOption {
  const { palette, rows, unit } = args;
  const paletteList = SERIES(palette);
  return {
    textStyle: TEXT(palette),
    tooltip: {
      ...TOOLTIP(palette),
      formatter: (params: unknown) => {
        const row = params as { name?: string; value?: number; data?: { detail?: string } };
        return `${row.name}<br/>${Number(row.value ?? 0).toLocaleString()} ${unit}${row.data?.detail ? `<br/>${row.data.detail}` : ""}`;
      },
    },
    series: [
      {
        type: "treemap",
        roam: false,
        nodeClick: false,
        breadcrumb: { show: false },
        left: 2,
        right: 2,
        top: 2,
        bottom: 2,
        itemStyle: { borderColor: palette.paper, borderWidth: 2, gapWidth: 2 },
        label: {
          fontSize: 11,
          fontFamily: font(),
          color: palette.paper,
          overflow: "truncate" as const,
          formatter: (params: unknown) => (params as { name?: string }).name ?? "",
        },
        data: rows.map((row, index) => ({
          name: row.name,
          value: row.value,
          detail: row.detail,
          itemStyle: { color: paletteList[index % paletteList.length] },
        })),
      },
    ],
  };
}

export function scatterOption(args: {
  palette: Palette;
  points: { name: string; x: number; y: number; size: number }[];
  xUnit: string;
  yUnit: string;
  xFormat?: (value: number) => string;
}): EChartsOption {
  const { palette, points, xUnit, yUnit, xFormat } = args;
  return {
    textStyle: TEXT(palette),
    grid: { left: 6, right: 22, top: 34, bottom: 6, containLabel: true },
    tooltip: {
      ...TOOLTIP(palette),
      formatter: (params: unknown) => {
        const row = params as { data?: { name?: string; value?: number[] } };
        const [x, y, size] = row.data?.value ?? [0, 0, 0];
        return `${row.data?.name}<br/>${(xFormat ? xFormat(x) : x.toLocaleString())} ${xUnit}<br/>${y.toLocaleString()} ${yUnit}<br/>${size.toLocaleString()} open breaks`;
      },
    },
    xAxis: {
      type: "value",
      name: xUnit,
      nameLocation: "middle" as const,
      nameGap: 24,
      ...baseAxis(palette),
      axisLabel: {
        color: palette.muted,
        fontSize: 11,
        fontFamily: font(),
        // Three ticks on a money axis, so labels cannot run into each other.
        formatter: (value: number) => (xFormat ? xFormat(value) : value.toLocaleString()),
      },
      splitNumber: 3,
    },
    yAxis: { type: "value", name: yUnit, ...baseAxis(palette), splitNumber: 4 },
    series: [
      {
        type: "scatter",
        symbolSize: (value: number[]) => Math.max(10, Math.min(44, Math.sqrt(value[2] ?? 1) * 4)),
        itemStyle: { color: palette.accent, opacity: 0.72, borderColor: palette.accentDeep, borderWidth: 1 },
        label: {
          show: true,
          formatter: (params: unknown) => (params as { data?: { name?: string } }).data?.name ?? "",
          position: "top" as const,
          color: palette.body,
          fontSize: 10.5,
          fontFamily: font(),
        },
        // Bubbles sit close together, so a label that would collide is dropped rather than stacked.
        labelLayout: { hideOverlap: true },
        data: points.map((point) => ({ name: point.name, value: [point.x, point.y, point.size] })),
      },
    ],
  };
}

export function donutOption(args: {
  palette: Palette;
  rows: { name: string; value: number; colour: string }[];
  unit: string;
}): EChartsOption {
  const { palette, rows, unit } = args;
  return {
    textStyle: TEXT(palette),
    tooltip: { trigger: "item", ...TOOLTIP(palette), formatter: (params: unknown) => {
      const row = params as { name?: string; value?: number; percent?: number };
      return `${row.name}: ${Number(row.value ?? 0).toLocaleString()} ${unit} (${row.percent ?? 0}%)`;
    } },
    legend: { ...LEGEND(palette), bottom: 0, top: undefined },
    series: [
      {
        type: "pie",
        radius: ["52%", "76%"],
        center: ["50%", "44%"],
        avoidLabelOverlap: true,
        itemStyle: { borderColor: palette.paper, borderWidth: 2 },
        label: { show: false },
        data: rows.map((row) => ({ name: row.name, value: row.value, itemStyle: { color: row.colour } })),
      },
    ],
  };
}

export function heatmapOption(args: {
  palette: Palette;
  columns: string[];
  rows: string[];
  cells: { row: number; column: number; value: number; detail: string }[];
  unit: string;
}): EChartsOption {
  const { palette, columns, rows, cells, unit } = args;
  return {
    textStyle: TEXT(palette),
    grid: { left: 8, right: 60, top: 8, bottom: 8, containLabel: true },
    tooltip: {
      ...TOOLTIP(palette),
      formatter: (params: unknown) => {
        const row = params as { value?: number[] };
        const [column, line, value] = row.value ?? [0, 0, 0];
        return `${rows[line]}<br/>${columns[column]}: ${value} ${unit}<br/>${cells.find((cell) => cell.row === line && cell.column === column)?.detail ?? ""}`;
      },
    },
    xAxis: { type: "category", data: columns, splitArea: { show: true }, ...baseAxis(palette) },
    yAxis: { type: "category", data: rows, splitArea: { show: true }, ...baseAxis(palette) },
    visualMap: {
      min: 0,
      max: Math.max(1, ...cells.map((cell) => cell.value)),
      calculable: false,
      orient: "vertical",
      right: 0,
      top: "middle",
      itemHeight: 70,
      textStyle: { color: palette.muted, fontSize: 10.5, fontFamily: font() },
      inRange: { color: [palette.paper, palette.tint, palette.accent] },
    },
    series: [
      {
        type: "heatmap",
        data: cells.map((cell) => [cell.column, cell.row, cell.value]),
        label: { show: true, color: palette.ink, fontSize: 11, fontFamily: font(), fontWeight: 600 },
        itemStyle: { borderColor: palette.line, borderWidth: 1 },
      },
    ],
  };
}

/** A progress bar drawn in CSS, for a single ratio that does not need an axis. */
export function Progress({ passed, failed, label }: { passed: number; failed: number; label: string }) {
  const total = Math.max(1, passed + failed);
  const passedPct = (passed / total) * 100;
  const failedPct = (failed / total) * 100;
  return (
    <div className="pa-progress" role="img" aria-label={`${label}: ${passed} passing, ${failed} failing`}>
      <div className="pa-progress-track">
        <span className="pa-progress-ok" style={{ width: `${passedPct}%` }} />
        <span className="pa-progress-bad" style={{ width: `${failedPct}%` }} />
      </div>
      <span className="pa-progress-label">
        {passed} passing · {failed} failing
      </span>
    </div>
  );
}

/** Keep a memoised option stable between renders, so a chart is not torn down on every keystroke. */
export function useOption(build: () => EChartsOption, deps: unknown[]): EChartsOption {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(build, deps);
}
