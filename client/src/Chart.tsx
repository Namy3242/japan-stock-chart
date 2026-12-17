// Canvas チャートエンジン: ローソク/ライン/エリア/バー、複数ペイン、
// ズーム/パン/ピンチ、十字カーソル、描画（トレンド/水平線/矩形/フィボナッチ）。
import {
forwardRef,
useEffect,
useImperativeHandle,
useMemo,
useRef,
} from "react";
import { ChevronsRight, Minus, Plus } from "lucide-react";
import {
MARGIN_COLORS,
NS_COLOR,
NS_MA_COLOR,
bollinger,
deadlineProjections,
ema,
fmtPrice,
fmtPriceAxis,
fmtShares,
fmtVolume,
ichimoku,
indicatorColor,
indicatorLabel,
macd,
marginDateMs,
nsDateMs,
rsi,
sma,
stochastic,
uid,
vwap,
type Bar,
type ChartType,
type Drawing,
type IndicatorCfg,
type MarginRow,
type MarginSettings,
type NsPoint,
type NsSettings,
type Series,
type Tf,
type Tool,
} from "./lib";

export interface MarginPaneData {
  rows: MarginRow[];
  settings: MarginSettings;
  kind: "stock" | "market" | "unavailable";
  message: string | null;
  loading: boolean;
}

export interface NsPaneData {
  points: NsPoint[];
  settings: NsSettings;
  message: string | null;
  loading: boolean;
}

export interface IndLine {
  name: string;
  series: Series;
  color: string;
  width: number;
  dash?: number[];
}
export interface IndComputed {
  cfg: IndicatorCfg;
  color: string;
  label: string;
  lines: IndLine[];
  cloud?: { a: Series; b: Series };
  paneKind: "overlay" | "volume" | "osc";
  hist?: Series;
  guides?: number[];
  fixedRange?: [number, number];
}

export function computeIndicators(bars: Bar[], cfgs: IndicatorCfg[], tf: Tf): IndComputed[] {
  const closes = bars.map((b) => b.c);
  const kindCount = new Map<string, number>();
  const out: IndComputed[] = [];
  for (const cfg of cfgs) {
    if (!cfg.visible) continue;
    const idx = kindCount.get(cfg.kind) ?? 0;
    kindCount.set(cfg.kind, idx + 1);
    const color = indicatorColor(cfg, idx + (cfg.kind === "sma" || cfg.kind === "ema" ? cfg.period % 5 : 0));
    const base: IndComputed = {
      cfg,
      color,
      label: indicatorLabel(cfg),
      lines: [],
      paneKind: "overlay",
    };
    switch (cfg.kind) {
      case "sma":
        base.lines = [{ name: `SMA${cfg.period}`, series: sma(closes, cfg.period), color, width: 1.2 }];
        break;
      case "ema":
        base.lines = [{ name: `EMA${cfg.period}`, series: ema(closes, cfg.period), color, width: 1.2 }];
        break;
      case "bb": {
        const bb = bollinger(closes, cfg.period, cfg.mult);
        base.lines = [
          { name: "上限", series: bb.up, color: "#f23645", width: 1 },
          { name: "中心", series: bb.mid, color: "#2962ff", width: 1 },
          { name: "下限", series: bb.lo, color: "#089981", width: 1 },
        ];
        break;
      }
      case "vwap":
        base.lines = [{ name: "VWAP", series: vwap(bars, tf), color, width: 1.4 }];
        break;
      case "ichimoku": {
        const ic = ichimoku(bars);
        base.lines = [
          { name: "転換線", series: ic.tenkan, color: "#2962ff", width: 1 },
          { name: "基準線", series: ic.kijun, color: "#b71c1c", width: 1.2 },
          { name: "先行A", series: ic.senkouA, color: "#26a69a", width: 1 },
          { name: "先行B", series: ic.senkouB, color: "#ef5350", width: 1 },
          { name: "遅行線", series: ic.chikou, color: "#7c4dff", width: 1 },
        ];
        base.cloud = { a: ic.senkouA, b: ic.senkouB };
        break;
      }
      case "volume": {
        base.paneKind = "volume";
        base.lines = [
          {
            name: `出来高MA${cfg.period}`,
            series: sma(bars.map((b) => b.v), cfg.period),
            color: "#2962ff",
            width: 1,
          },
        ];
        break;
      }
      case "rsi":
        base.paneKind = "osc";
        base.guides = [30, 70];
        base.fixedRange = [0, 100];
        base.lines = [{ name: "RSI", series: rsi(closes, cfg.period), color: "#7e57c2", width: 1.4 }];
        break;
      case "macd": {
        base.paneKind = "osc";
        base.guides = [0];
        const m = macd(closes, cfg.period, cfg.period2, 9);
        base.hist = m.hist;
        base.lines = [
          { name: "MACD", series: m.macd, color: "#2962ff", width: 1.2 },
          { name: "シグナル", series: m.signal, color: "#ff6d00", width: 1.2 },
        ];
        break;
      }
      case "stoch": {
        base.paneKind = "osc";
        base.guides = [20, 80];
        base.fixedRange = [0, 100];
        const s = stochastic(bars, cfg.period, 3);
        base.lines = [
          { name: "%K", series: s.k, color: "#2962ff", width: 1.2 },
          { name: "%D", series: s.d, color: "#ff6d00", width: 1.2 },
        ];
        break;
      }
    }
    out.push(base);
  }
  return out;
}

export interface ChartHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  goRealtime: () => void;
  resetView: () => void;
  panBars: (n: number) => void;
}

interface Props {
  bars: Bar[];
  tf: Tf;
  chartType: ChartType;
  indicators: IndComputed[];
  drawings: Drawing[];
  tool: Tool;
  magnet: boolean;
  upColor: string;
  downColor: string;
  showGrid: boolean;
  showPrevClose: boolean;
  logScale: boolean;
  lastPrice: number | null;
  prevClose: number | null;
  alertLines: { price: number; cond: "above" | "below" }[];
  avgCost: number | null;
  selectedDrawingId: string | null;
  symbol: string;
  viewKey: string;
  margin: MarginPaneData | null;
  onMarginHeight: (h: number) => void;
  ns: NsPaneData | null;
  onNsHeight: (h: number) => void;
  onSelectDrawing: (id: string | null) => void;
  onAddDrawing: (d: Drawing) => void;
  onUpdateDrawing: (d: Drawing) => void;
  onHover: (index: number | null) => void;
}

const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
const FIB_COLORS = ["#787b86", "#f23645", "#ff9800", "#4caf50", "#089981", "#2962ff", "#787b86"];

function niceStep(range: number, targetTicks: number): number {
  const raw = range / targetTicks;
  const mag = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 2.5, 5, 10]) {
    if (raw <= m * mag) return m * mag;
  }
  return 10 * mag;
}

function jstParts(t: number) {
  const d = new Date(t + 9 * 3600_000);
  return {
    y: d.getUTCFullYear(),
    mo: d.getUTCMonth() + 1,
    da: d.getUTCDate(),
    hh: d.getUTCHours(),
    mm: d.getUTCMinutes(),
  };
}

export const Chart = forwardRef<ChartHandle, Props>(function Chart(props, ref) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  const view = useRef({ spacing: 8, scroll: 0, priceFactor: 1 });
  const cross = useRef<{ x: number; y: number } | null>(null);
  const draft = useRef<{ kind: Exclude<Tool, "cursor">; p1: { t: number; p: number }; p2: { t: number; p: number }; awaiting: boolean } | null>(null);
  const drag = useRef<{
    mode: "pan" | "axis" | "draw" | "move" | "pinch" | "marginResize";
    resizeKind?: "margin" | "ns";
    startHeight?: number;
    startX: number;
    startY: number;
    startScroll: number;
    startFactor: number;
    moved: boolean;
    drawingId?: string;
    origPoints?: { t: number; p: number }[];
    startIndex?: number;
    startPrice?: number;
    pinchDist?: number;
    pinchSpacing?: number;
    pinchMidIndex?: number;
  } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const hoverIndex = useRef<number | null>(null);
  const lastViewKey = useRef<string>("");
  const prevBarCount = useRef(0);
  const size = useRef({ w: 800, h: 500 });

  const bars = props.bars;
  const n = bars.length;

  // ビュー初期化 / 右端アンカー維持
  useEffect(() => {
    const plotW = Math.max(200, size.current.w - 66);
    if (props.viewKey !== lastViewKey.current) {
      lastViewKey.current = props.viewKey;
      if (n > 0) {
        view.current.spacing = Math.min(20, Math.max(2.5, plotW / 140));
        view.current.scroll = n - 1 + 5;
        view.current.priceFactor = 1;
        cross.current = null;
        draft.current = null;
      }
    } else if (n !== prevBarCount.current && n > 0) {
      if (prevBarCount.current === 0) {
        view.current.spacing = Math.min(20, Math.max(2.5, plotW / 140));
        view.current.scroll = n - 1 + 5;
      } else if (view.current.scroll >= prevBarCount.current - 1) {
        view.current.scroll += n - prevBarCount.current;
      }
    }
    prevBarCount.current = n;
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.viewKey, n]);

  useEffect(() => {
    draw();
  });

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ro = new ResizeObserver(() => {
      const r = wrap.getBoundingClientRect();
      size.current = { w: Math.max(50, r.width), h: Math.max(50, r.height) };
      const dpr = Math.min(2.5, window.devicePixelRatio || 1);
      canvas.width = Math.round(size.current.w * dpr);
      canvas.height = Math.round(size.current.h * dpr);
      canvas.style.width = `${size.current.w}px`;
      canvas.style.height = `${size.current.h}px`;
      draw();
    });
    ro.observe(wrap);

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        view.current.scroll += (e.deltaX + (e.shiftKey ? e.deltaY : 0)) / view.current.spacing;
      } else {
        zoomAt(x, Math.exp(-e.deltaY * 0.0016));
      }
      draw();
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      ro.disconnect();
      canvas.removeEventListener("wheel", onWheel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function layout() {
    const { w, h } = size.current;
    const axisW = w < 520 ? 56 : 68;
    const timeH = 24;
    const plotW = w - axisW;
    const plotH = h - timeH;
    const p = propsRef.current;
    const volInd = p.indicators.find((i) => i.paneKind === "volume");
    const oscInds = p.indicators.filter((i) => i.paneKind === "osc");
    const oscH = oscInds.length ? Math.max(56, Math.min(120, plotH * 0.16)) : 0;
    const volH = volInd ? Math.max(40, Math.min(90, plotH * 0.12)) : 0;
    const marginH =
      p.margin && p.margin.settings.enabled
        ? Math.max(64, Math.min(p.margin.settings.height, plotH * 0.4))
        : 0;
    const nsH =
      p.ns && p.ns.settings.enabled
        ? Math.max(56, Math.min(p.ns.settings.height, plotH * 0.32))
        : 0;
    const mainH = Math.max(80, plotH - volH - marginH - nsH - oscH * oscInds.length);
    const panes: { kind: string; top: number; height: number; ind?: IndComputed }[] = [
      { kind: "main", top: 0, height: mainH },
    ];
    let top = mainH;
    if (volInd) {
      panes.push({ kind: "volume", top, height: volH, ind: volInd });
      top += volH;
    }
    if (marginH > 0) {
      panes.push({ kind: "margin", top, height: marginH });
      top += marginH;
    }
    if (nsH > 0) {
      panes.push({ kind: "ns", top, height: nsH });
      top += nsH;
    }
    for (const ind of oscInds) {
      panes.push({ kind: "osc", top, height: oscH, ind });
      top += oscH;
    }
    return { w, h, axisW, timeH, plotW, plotH, panes };
  }

  function xOf(index: number, plotW: number): number {
    return plotW - (view.current.scroll - index) * view.current.spacing;
  }
  function indexAtX(x: number, plotW: number): number {
    return view.current.scroll - (plotW - x) / view.current.spacing;
  }
  function zoomAt(x: number, factor: number) {
    const { plotW } = layout();
    const idx = indexAtX(x, plotW);
    view.current.spacing = Math.min(60, Math.max(0.8, view.current.spacing * factor));
    view.current.scroll = idx + (plotW - x) / view.current.spacing;
    clampScroll();
  }
  function clampScroll() {
    const nn = propsRef.current.bars.length;
    view.current.scroll = Math.min(nn + 40, Math.max(10, view.current.scroll));
  }

  function timeToIndex(t: number): number {
    const bs = propsRef.current.bars;
    if (bs.length === 0) return 0;
    if (t <= (bs[0]?.t ?? 0)) {
      const step = bs.length > 1 ? (bs[1]?.t ?? 0) - (bs[0]?.t ?? 0) : 86400_000;
      return step > 0 ? (t - (bs[0]?.t ?? 0)) / step : 0;
    }
    const last = bs[bs.length - 1];
    if (last && t >= last.t) {
      const prev = bs[bs.length - 2];
      const step = prev ? last.t - prev.t : 86400_000;
      return bs.length - 1 + (step > 0 ? (t - last.t) / step : 0);
    }
    let lo = 0;
    let hi = bs.length - 1;
    while (lo < hi) {
      const midI = (lo + hi) >> 1;
      if ((bs[midI]?.t ?? 0) < t) lo = midI + 1;
      else hi = midI;
    }
    const b1 = bs[lo];
    const b0 = bs[lo - 1];
    if (!b1 || !b0) return lo;
    const span = b1.t - b0.t;
    return span > 0 ? lo - 1 + (t - b0.t) / span : lo;
  }

  function indexToTime(index: number): number {
    const bs = propsRef.current.bars;
    if (bs.length === 0) return Date.now();
    const i0 = Math.floor(index);
    const frac = index - i0;
    const stepOf = (i: number): number => {
      const a = bs[Math.max(0, Math.min(bs.length - 1, i))];
      const b = bs[Math.max(0, Math.min(bs.length - 1, i + 1))];
      if (a && b && b.t > a.t) return b.t - a.t;
      const c = bs[Math.max(0, Math.min(bs.length - 1, i - 1))];
      if (a && c && a.t > c.t) return a.t - c.t;
      return 86400_000;
    };
    if (i0 < 0) return (bs[0]?.t ?? 0) + index * stepOf(0);
    if (i0 >= bs.length - 1) {
      const last = bs[bs.length - 1];
      return (last?.t ?? 0) + (index - (bs.length - 1)) * stepOf(bs.length - 2);
    }
    const a = bs[i0];
    const b = bs[i0 + 1];
    if (!a || !b) return a?.t ?? Date.now();
    return a.t + (b.t - a.t) * frac;
  }

  // メインペインの価格スケール
  function mainScale(plotW: number, mainH: number) {
    const p = propsRef.current;
    const bs = p.bars;
    const iMin = Math.max(0, Math.floor(indexAtX(0, plotW)));
    const iMax = Math.min(bs.length - 1, Math.ceil(indexAtX(plotW, plotW)));
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = iMin; i <= iMax; i++) {
      const b = bs[i];
      if (!b) continue;
      if (p.chartType === "candles" || p.chartType === "bars") {
        lo = Math.min(lo, b.l);
        hi = Math.max(hi, b.h);
      } else {
        lo = Math.min(lo, b.c);
        hi = Math.max(hi, b.c);
      }
    }
    for (const ind of p.indicators) {
      if (ind.paneKind !== "overlay") continue;
      for (const line of ind.lines) {
        for (let i = iMin; i <= Math.min(iMax, line.series.length - 1); i++) {
          const v = line.series[i];
          if (v !== null && v !== undefined && Number.isFinite(v)) {
            lo = Math.min(lo, v);
            hi = Math.max(hi, v);
          }
        }
      }
    }
    if (p.lastPrice !== null) {
      lo = Math.min(lo, p.lastPrice);
      hi = Math.max(hi, p.lastPrice);
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) {
      lo = Number.isFinite(lo) ? lo * 0.99 : 0;
      hi = Number.isFinite(hi) ? hi * 1.01 + 1 : 1;
    }
    const center = (hi + lo) / 2;
    const half = ((hi - lo) / 2 / view.current.priceFactor) * 1.14;
    const min = center - half;
    const max = center + half;
    const log = p.logScale;
    const tMin = log ? Math.log(Math.max(min, 1e-9)) : min;
    const tMax = log ? Math.log(Math.max(max, 1e-9)) : max;
    const y = (price: number) => {
      const t = log ? Math.log(Math.max(price, 1e-9)) : price;
      return mainH - ((t - tMin) / (tMax - tMin)) * mainH;
    };
    const priceAtY = (yy: number) => {
      const t = tMin + ((mainH - yy) / mainH) * (tMax - tMin);
      return log ? Math.exp(t) : t;
    };
    return { min, max, y, priceAtY, iMin, iMax };
  }

  function draw() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const p = propsRef.current;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    const { w, h, axisW, timeH, plotW, plotH, panes } = layout();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#131722";
    ctx.fillRect(0, 0, w, h);
    const bs = p.bars;
    if (bs.length === 0) {
      ctx.fillStyle = "#787b86";
      ctx.font = "13px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("データがありません", plotW / 2, h / 2);
      return;
    }
    const mainPane = panes[0];
    if (!mainPane) return;
    const scale = mainScale(plotW, mainPane.height);
    const { iMin, iMax } = scale;
    const spacing = view.current.spacing;

    // ---- グリッド（価格） ----
    const step = niceStep(scale.max - scale.min, Math.max(4, Math.floor(mainPane.height / 64)));
    const firstTick = Math.ceil(scale.min / step) * step;
    ctx.font = "11px -apple-system, sans-serif";
    for (let v = firstTick; v <= scale.max; v += step) {
      const y = scale.y(v);
      if (p.showGrid) {
        ctx.strokeStyle = "rgba(42,46,57,0.7)";
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(plotW, y);
        ctx.stroke();
      }
      ctx.fillStyle = "#787b86";
      ctx.textAlign = "left";
      ctx.fillText(fmtPriceAxis(v, step), plotW + 6, y + 4);
    }

    // ---- 時間軸 ----
    const labelStep = Math.max(1, Math.ceil(84 / spacing));
    const startIdx = Math.floor(indexAtX(0, plotW) / labelStep) * labelStep;
    ctx.textAlign = "center";
    let prevLabelKey = "";
    let lastLabelRight = -Infinity;
    for (let i = startIdx; i <= Math.ceil(indexAtX(plotW, plotW)); i += labelStep) {
      const x = xOf(i, plotW);
      if (x < -40 || x > plotW + 40) continue;
      if (p.showGrid) {
        ctx.strokeStyle = "rgba(42,46,57,0.45)";
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, plotH);
        ctx.stroke();
      }
      const t = indexToTime(i);
      const jp = jstParts(t);
      let label: string;
      let key: string;
      if (p.tf === "1m" || p.tf === "5m" || p.tf === "15m" || p.tf === "60m") {
        key = `${jp.y}-${jp.mo}-${jp.da}`;
        label =
          key !== prevLabelKey
            ? `${jp.mo}/${jp.da} ${String(jp.hh).padStart(2, "0")}:${String(jp.mm).padStart(2, "0")}`
            : `${String(jp.hh).padStart(2, "0")}:${String(jp.mm).padStart(2, "0")}`;
      } else if (p.tf === "1mo") {
        key = `${jp.y}`;
        label = key !== prevLabelKey ? `${jp.y}年` : `${jp.mo}月`;
      } else {
        key = `${jp.y}`;
        label = key !== prevLabelKey ? `${jp.y}/${jp.mo}/${jp.da}` : `${jp.mo}/${jp.da}`;
      }
      prevLabelKey = key;
      ctx.fillStyle = "#787b86";
      const halfW = ctx.measureText(label).width / 2 + 2;
      const cx = Math.min(plotW - halfW, Math.max(halfW, x));
      if (cx - halfW >= lastLabelRight + 6) {
        ctx.fillText(label, cx, plotH + 16);
        lastLabelRight = cx + halfW;
      }
    }
    // 軸の境界線
    ctx.strokeStyle = "#2a2e39";
    ctx.beginPath();
    ctx.moveTo(plotW + 0.5, 0);
    ctx.lineTo(plotW + 0.5, plotH);
    ctx.moveTo(0, plotH + 0.5);
    ctx.lineTo(w, plotH + 0.5);
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, plotW, plotH);
    ctx.clip();

    // ---- 一目雲 ----
    for (const ind of p.indicators) {
      if (!ind.cloud) continue;
      const { a, b } = ind.cloud;
      const end = Math.min(a.length - 1, Math.ceil(indexAtX(plotW, plotW)));
      const start = Math.max(0, Math.floor(indexAtX(0, plotW)));
      for (let i = start; i < end; i++) {
        const a0 = a[i];
        const b0 = b[i];
        const a1 = a[i + 1];
        const b1 = b[i + 1];
        if (a0 == null || b0 == null || a1 == null || b1 == null) continue;
        ctx.fillStyle = a0 >= b0 ? "rgba(38,166,154,0.16)" : "rgba(239,83,80,0.16)";
        ctx.beginPath();
        ctx.moveTo(xOf(i, plotW), scale.y(a0));
        ctx.lineTo(xOf(i + 1, plotW), scale.y(a1));
        ctx.lineTo(xOf(i + 1, plotW), scale.y(b1));
        ctx.lineTo(xOf(i, plotW), scale.y(b0));
        ctx.closePath();
        ctx.fill();
      }
    }

    // ---- 前日終値ライン ----
    if (p.showPrevClose && p.prevClose !== null) {
      const y = scale.y(p.prevClose);
      ctx.strokeStyle = "rgba(120,123,134,0.8)";
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(plotW, y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // ---- アラートライン / 平均取得単価 ----
    for (const al of p.alertLines) {
      const y = scale.y(al.price);
      ctx.strokeStyle = "rgba(255,152,0,0.85)";
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(plotW, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#ff9800";
      ctx.textAlign = "left";
      ctx.font = "10px sans-serif";
      ctx.fillText(`アラート ${fmtPrice(al.price)}`, 6, y - 4);
      ctx.font = "11px -apple-system, sans-serif";
    }
    if (p.avgCost !== null) {
      const y = scale.y(p.avgCost);
      ctx.strokeStyle = "rgba(41,98,255,0.9)";
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(plotW, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#5b8cff";
      ctx.textAlign = "left";
      ctx.font = "10px sans-serif";
      ctx.fillText(`平均取得 ${fmtPrice(p.avgCost)}`, 6, y - 4);
      ctx.font = "11px -apple-system, sans-serif";
    }

    // ---- メインシリーズ ----
    const bodyW = Math.max(1, Math.min(28, spacing * 0.68));
    if (p.chartType === "candles") {
      for (let i = iMin; i <= iMax; i++) {
        const b = bs[i];
        if (!b) continue;
        const x = xOf(i, plotW);
        const up = b.c >= b.o;
        const col = up ? p.upColor : p.downColor;
        ctx.strokeStyle = col;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(x, scale.y(b.h));
        ctx.lineTo(x, scale.y(b.l));
        ctx.stroke();
        const yO = scale.y(b.o);
        const yC = scale.y(b.c);
        const top = Math.min(yO, yC);
        const height = Math.max(1, Math.abs(yC - yO));
        ctx.fillRect(x - bodyW / 2, top, bodyW, height);
      }
    } else if (p.chartType === "bars") {
      ctx.lineWidth = Math.max(1, Math.min(2, spacing * 0.14));
      for (let i = iMin; i <= iMax; i++) {
        const b = bs[i];
        if (!b) continue;
        const x = xOf(i, plotW);
        const col = b.c >= b.o ? p.upColor : p.downColor;
        ctx.strokeStyle = col;
        const tick = Math.max(2, bodyW / 2);
        ctx.beginPath();
        ctx.moveTo(x, scale.y(b.h));
        ctx.lineTo(x, scale.y(b.l));
        ctx.moveTo(x - tick, scale.y(b.o));
        ctx.lineTo(x, scale.y(b.o));
        ctx.moveTo(x, scale.y(b.c));
        ctx.lineTo(x + tick, scale.y(b.c));
        ctx.stroke();
      }
      ctx.lineWidth = 1;
    } else {
      // line / area
      ctx.beginPath();
      let started = false;
      for (let i = iMin; i <= iMax; i++) {
        const b = bs[i];
        if (!b) continue;
        const x = xOf(i, plotW);
        const y = scale.y(b.c);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else ctx.lineTo(x, y);
      }
      if (p.chartType === "area") {
        const grad = ctx.createLinearGradient(0, 0, 0, mainPane.height);
        grad.addColorStop(0, "rgba(41,98,255,0.35)");
        grad.addColorStop(1, "rgba(41,98,255,0.02)");
        ctx.save();
        ctx.lineTo(xOf(iMax, plotW), mainPane.height);
        ctx.lineTo(xOf(iMin, plotW), mainPane.height);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.restore();
        ctx.beginPath();
        started = false;
        for (let i = iMin; i <= iMax; i++) {
          const b = bs[i];
          if (!b) continue;
          const x = xOf(i, plotW);
          const y = scale.y(b.c);
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else ctx.lineTo(x, y);
        }
      }
      ctx.strokeStyle = "#2962ff";
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.lineWidth = 1;
    }

    // ---- オーバーレイ指標 ----
    for (const ind of p.indicators) {
      if (ind.paneKind !== "overlay") continue;
      for (const line of ind.lines) drawSeries(ctx, line, plotW, (v) => scale.y(v));
    }

    // ---- 現在値ライン ----
    if (p.lastPrice !== null) {
      const y = scale.y(p.lastPrice);
      const up = p.prevClose === null || p.lastPrice >= p.prevClose;
      ctx.strokeStyle = up ? p.upColor : p.downColor;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(plotW, y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // ---- 描画 ----
    for (const d of p.drawings) {
      drawDrawing(ctx, d, plotW, scale.y, d.id === p.selectedDrawingId);
    }
    if (draft.current) {
      const d: Drawing = {
        id: "__draft",
        symbol: p.symbol,
        kind: draft.current.kind,
        points: [draft.current.p1, draft.current.p2],
        color: "#2962ff",
      };
      drawDrawing(ctx, d, plotW, scale.y, true);
    }

    // ---- サブペイン ----
    const marginAxisLabels: { text: string; y: number; color: string }[] = [];
    for (const pane of panes.slice(1)) {
      ctx.strokeStyle = "#2a2e39";
      ctx.beginPath();
      ctx.moveTo(0, pane.top + 0.5);
      ctx.lineTo(plotW, pane.top + 0.5);
      ctx.stroke();
      if (pane.kind === "margin") {
        drawMarginPane(ctx, pane.top, pane.height, plotW, marginAxisLabels);
        continue;
      }
      if (pane.kind === "ns") {
        drawNsPane(ctx, pane.top, pane.height, plotW, marginAxisLabels);
        continue;
      }
      const ind = pane.ind;
      if (!ind) continue;
      drawSubPane(ctx, pane.top, pane.height, plotW, ind);
    }

    ctx.restore();

    // 需給ペインの軸ラベル（クリップ外に描く）
    ctx.textAlign = "left";
    ctx.font = "10px sans-serif";
    for (const l of marginAxisLabels) {
      ctx.fillStyle = l.color;
      ctx.fillText(l.text, plotW + 6, l.y);
    }

    // ---- 軸タグ（現在値・前日終値） ----
    const drawTag = (price: number, bg: string, fg = "#fff") => {
      const y = scale.y(price);
      if (y < -10 || y > mainPane.height + 10) return;
      ctx.fillStyle = bg;
      const th = 17;
      ctx.beginPath();
      ctx.roundRect(plotW + 1, y - th / 2, axisW - 2, th, 3);
      ctx.fill();
      ctx.fillStyle = fg;
      ctx.textAlign = "center";
      ctx.font = "11px -apple-system, sans-serif";
      ctx.fillText(fmtPrice(price), plotW + axisW / 2, y + 4);
    };
    if (p.showPrevClose && p.prevClose !== null) drawTag(p.prevClose, "#363a45", "#d1d4dc");
    if (p.lastPrice !== null) {
      const up = p.prevClose === null || p.lastPrice >= p.prevClose;
      drawTag(p.lastPrice, up ? p.upColor : p.downColor);
    }

    // ---- 十字カーソル ----
    if (cross.current && cross.current.x <= plotW && cross.current.y <= plotH) {
      const { x, y } = cross.current;
      const idx = Math.round(indexAtX(x, plotW));
      const snapX = xOf(idx, plotW);
      ctx.strokeStyle = "rgba(120,123,134,0.75)";
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(snapX, 0);
      ctx.lineTo(snapX, plotH);
      ctx.moveTo(0, y);
      ctx.lineTo(plotW, y);
      ctx.stroke();
      ctx.setLineDash([]);
      // 価格タグ
      if (y <= mainPane.height) {
        const price = scale.priceAtY(y);
        ctx.fillStyle = "#363a45";
        ctx.beginPath();
        ctx.roundRect(plotW + 1, y - 8.5, axisW - 2, 17, 3);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.textAlign = "center";
        ctx.fillText(fmtPrice(price), plotW + axisW / 2, y + 4);
      }
      // 時間タグ
      const t = indexToTime(idx);
      const jp = jstParts(t);
      const label =
        p.tf === "1d" || p.tf === "1w"
          ? `${jp.y}/${jp.mo}/${jp.da}`
          : p.tf === "1mo"
            ? `${jp.y}/${jp.mo}`
            : `${jp.mo}/${jp.da} ${String(jp.hh).padStart(2, "0")}:${String(jp.mm).padStart(2, "0")}`;
      ctx.font = "11px -apple-system, sans-serif";
      const tw = ctx.measureText(label).width + 12;
      const tx = Math.min(plotW - tw / 2, Math.max(tw / 2, snapX));
      ctx.fillStyle = "#363a45";
      ctx.beginPath();
      ctx.roundRect(tx - tw / 2, plotH + 2, tw, 18, 3);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.fillText(label, tx, plotH + 15);
    }
    void timeH;
  }

  function drawSeries(
    ctx: CanvasRenderingContext2D,
    line: IndLine,
    plotW: number,
    yOf: (v: number) => number,
    yOffset = 0,
  ) {
    const start = Math.max(0, Math.floor(indexAtX(0, plotW)) - 1);
    const end = Math.min(line.series.length - 1, Math.ceil(indexAtX(plotW, plotW)) + 1);
    ctx.strokeStyle = line.color;
    ctx.lineWidth = line.width;
    if (line.dash) ctx.setLineDash(line.dash);
    ctx.beginPath();
    let started = false;
    for (let i = start; i <= end; i++) {
      const v = line.series[i];
      if (v === null || v === undefined || !Number.isFinite(v)) {
        started = false;
        continue;
      }
      const x = xOf(i, plotW);
      const y = yOffset + yOf(v);
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 1;
  }

  function drawSubPane(
    ctx: CanvasRenderingContext2D,
    top: number,
    height: number,
    plotW: number,
    ind: IndComputed,
  ) {
    const p = propsRef.current;
    const bs = p.bars;
    const iMin = Math.max(0, Math.floor(indexAtX(0, plotW)));
    const iMax = Math.min(bs.length - 1, Math.ceil(indexAtX(plotW, plotW)));
    const padTop = 14;
    const innerH = height - padTop - 4;
    let lo = Infinity;
    let hi = -Infinity;
    if (ind.paneKind === "volume") {
      for (let i = iMin; i <= iMax; i++) hi = Math.max(hi, bs[i]?.v ?? 0);
      lo = 0;
      if (!Number.isFinite(hi) || hi <= 0) hi = 1;
    } else if (ind.fixedRange) {
      [lo, hi] = ind.fixedRange;
    } else {
      for (const line of ind.lines) {
        for (let i = iMin; i <= iMax; i++) {
          const v = line.series[i];
          if (v !== null && v !== undefined) {
            lo = Math.min(lo, v);
            hi = Math.max(hi, v);
          }
        }
      }
      if (ind.hist) {
        for (let i = iMin; i <= iMax; i++) {
          const v = ind.hist[i];
          if (v !== null && v !== undefined) {
            lo = Math.min(lo, v);
            hi = Math.max(hi, v);
          }
        }
      }
      if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) {
        lo = -1;
        hi = 1;
      }
      const pad = (hi - lo) * 0.12;
      lo -= pad;
      hi += pad;
    }
    const yOf = (v: number) => top + padTop + innerH - ((v - lo) / (hi - lo)) * innerH;

    // ガイドライン
    for (const g of ind.guides ?? []) {
      if (g < lo || g > hi) continue;
      const y = yOf(g);
      ctx.strokeStyle = "rgba(120,123,134,0.45)";
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(plotW, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#787b86";
      ctx.textAlign = "left";
      ctx.font = "10px sans-serif";
      ctx.fillText(String(g), plotW + 6, y + 3);
    }
    if (ind.paneKind === "volume") {
      const bodyW = Math.max(1, Math.min(28, view.current.spacing * 0.68));
      for (let i = iMin; i <= iMax; i++) {
        const b = bs[i];
        if (!b) continue;
        const x = xOf(i, plotW);
        ctx.fillStyle = b.c >= b.o ? hexAlpha(p.upColor, 0.55) : hexAlpha(p.downColor, 0.55);
        const y = yOf(b.v);
        ctx.fillRect(x - bodyW / 2, y, bodyW, top + padTop + innerH - y);
      }
      ctx.fillStyle = "#787b86";
      ctx.textAlign = "left";
      ctx.font = "10px sans-serif";
      ctx.fillText(fmtVolume(hi), plotW + 6, top + padTop + 3);
    }
    if (ind.hist) {
      const bodyW = Math.max(1, Math.min(20, view.current.spacing * 0.6));
      const y0 = yOf(0);
      for (let i = iMin; i <= iMax; i++) {
        const v = ind.hist[i];
        if (v === null || v === undefined) continue;
        const prev = ind.hist[i - 1] ?? v;
        const rising = v >= prev;
        ctx.fillStyle =
          v >= 0
            ? rising
              ? "rgba(8,153,129,0.9)"
              : "rgba(8,153,129,0.45)"
            : rising
              ? "rgba(242,54,69,0.45)"
              : "rgba(242,54,69,0.9)";
        const x = xOf(i, plotW);
        const y = yOf(v);
        ctx.fillRect(x - bodyW / 2, Math.min(y, y0), bodyW, Math.max(1, Math.abs(y0 - y)));
      }
    }
    for (const line of ind.lines) {
      drawSeries(ctx, line, plotW, (v) => yOf(v) - top, top);
    }
    // ペインラベル + 値（カーソル位置 or 最新）
    const idx = hoverIndex.current ?? bs.length - 1;
    ctx.textAlign = "left";
    ctx.font = "11px -apple-system, sans-serif";
    let lx = 8;
    ctx.fillStyle = "#787b86";
    ctx.fillText(ind.label, lx, top + 12);
    lx += ctx.measureText(ind.label).width + 8;
    if (ind.paneKind === "volume") {
      const v = bs[idx]?.v;
      ctx.fillStyle = "#d1d4dc";
      ctx.fillText(fmtVolume(v), lx, top + 12);
    } else {
      for (const line of ind.lines) {
        const v = line.series[idx];
        if (v === null || v === undefined) continue;
        const txt = `${line.name} ${ind.cfg.kind === "macd" ? v.toFixed(1) : v.toFixed(2)}`;
        ctx.fillStyle = line.color;
        ctx.fillText(txt, lx, top + 12);
        lx += ctx.measureText(txt).width + 8;
      }
      if (ind.hist) {
        const v = ind.hist[idx];
        if (v !== null && v !== undefined) {
          ctx.fillStyle = v >= 0 ? "#089981" : "#f23645";
          ctx.fillText(`ヒスト ${v.toFixed(1)}`, lx, top + 12);
        }
      }
    }
  }

  function drawMarginPane(
    ctx: CanvasRenderingContext2D,
    top: number,
    height: number,
    plotW: number,
    axisLabels: { text: string; y: number; color: string }[],
  ) {
    const p = propsRef.current;
    const margin = p.margin;
    if (!margin) return;
    const { rows, settings } = margin;
    const padTop = 16;
    const innerH = Math.max(10, height - padTop - 4);
    const baseY = top + padTop + innerH;

    ctx.textAlign = "left";
    ctx.font = "11px -apple-system, sans-serif";
    ctx.fillStyle = "#787b86";
    const title =
      plotW < 520
        ? margin.kind === "market"
          ? "信用需給・市場全体"
          : "信用需給（週次）"
        : margin.kind === "market"
          ? "信用需給・市場全体（週次）"
          : "信用需給（週次・申込日基準）";
    ctx.fillText(title, 8, top + 12);

    if (rows.length === 0) {
      ctx.fillStyle = "#787b86";
      ctx.textAlign = "center";
      ctx.fillText(
        margin.loading ? "信用残を取得中…" : (margin.message ?? "信用残データは取得不可です"),
        plotW / 2,
        top + height / 2 + 8,
      );
      return;
    }

    const xOfDate = (date: string) => xOf(timeToIndex(marginDateMs(date)), plotW);
    const projections = settings.showDeadline ? deadlineProjections(rows) : [];

    // 表示範囲内の最大値でスケール
    let maxShares = 0;
    let maxRatio = 0;
    for (const r of rows) {
      const x = xOfDate(r.date);
      if (x < -60 || x > plotW + 60) continue;
      if (settings.showBuy) maxShares = Math.max(maxShares, r.buy);
      if (settings.showSell) maxShares = Math.max(maxShares, r.sell);
      if (settings.showRatio && r.ratio !== null) maxRatio = Math.max(maxRatio, r.ratio);
    }
    for (const pr of projections) {
      const x = xOfDate(pr.date);
      if (x >= -60 && x <= plotW + 60) maxShares = Math.max(maxShares, pr.amount);
    }
    if (maxShares <= 0) maxShares = Math.max(...rows.map((r) => r.buy), 1);
    if (maxRatio <= 0) maxRatio = 10;
    const yShares = (v: number) => baseY - (v / (maxShares * 1.12)) * innerH;
    const yRatio = (v: number) => baseY - (v / (maxRatio * 1.12)) * innerH;

    // 期日投影エリア（最新申込日より右）
    const lastRow = rows[rows.length - 1];
    if (settings.showDeadline && lastRow) {
      const lx = xOfDate(lastRow.date);
      if (lx < plotW) {
        ctx.fillStyle = "rgba(242,54,69,0.05)";
        ctx.fillRect(Math.max(0, lx), top + padTop, plotW - Math.max(0, lx), innerH);
        if (plotW - lx > 90) {
          ctx.fillStyle = "rgba(255,138,148,0.8)";
          ctx.textAlign = "left";
          ctx.font = "10px sans-serif";
          ctx.fillText("期日投影（推定）", Math.max(4, lx + 5), top + padTop + 11);
          ctx.font = "11px -apple-system, sans-serif";
        }
      }
    }

    // 期日圧力バー
    if (settings.showDeadline) {
      for (const pr of projections) {
        const x = xOfDate(pr.date);
        if (x < -20 || x > plotW + 20) continue;
        const xNext = xOf(timeToIndex(marginDateMs(pr.date) + 7 * 86400_000), plotW);
        const bw = Math.max(1.5, Math.min(14, (xNext - x) * 0.62));
        const y = yShares(pr.amount);
        ctx.fillStyle = pr.future ? "rgba(242,54,69,0.55)" : "rgba(242,54,69,0.28)";
        ctx.fillRect(x - bw / 2, y, bw, baseY - y);
      }
    }

    // 階段ライン（週次データを日次へ捏造しない）
    const stepLine = (
      get: (r: MarginRow) => number | null,
      yOf: (v: number) => number,
      color: string,
      width: number,
      dash?: number[],
    ) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      if (dash) ctx.setLineDash(dash);
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        if (!r) continue;
        const v = get(r);
        const x = xOfDate(r.date);
        const next = rows[i + 1];
        const xEnd = next ? xOfDate(next.date) : x;
        if (v === null || xEnd < -40 || x > plotW + 40) {
          if (v === null) started = false;
          continue;
        }
        const y = yOf(v);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
        ctx.lineTo(Math.min(xEnd, plotW + 40), y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineWidth = 1;
    };
    if (settings.showBuy) stepLine((r) => r.buy, yShares, MARGIN_COLORS.buy, 1.6);
    if (settings.showSell) stepLine((r) => r.sell, yShares, MARGIN_COLORS.sell, 1.4);
    if (settings.showRatio) stepLine((r) => r.ratio, yRatio, MARGIN_COLORS.ratio, 1.3, [5, 3]);

    // 軸ラベル（右・クリップ外で描画するため収集）
    if (settings.showBuy || settings.showSell || settings.showDeadline) {
      for (const frac of [0.5, 1]) {
        const v = maxShares * frac;
        axisLabels.push({ text: fmtShares(v), y: yShares(v) + 3, color: "#787b86" });
      }
      axisLabels.push({ text: "0", y: baseY + 3, color: "#787b86" });
    }
    if (settings.showRatio) {
      // 倍率軸はペイン内右端に紫で表示（株数軸と重ならないように）
      ctx.textAlign = "right";
      ctx.font = "10px sans-serif";
      ctx.fillStyle = MARGIN_COLORS.ratio;
      ctx.fillText(`${maxRatio.toFixed(maxRatio >= 10 ? 0 : 1)}倍`, plotW - 4, top + padTop + 3);
      ctx.fillText(
        `${(maxRatio / 2).toFixed(maxRatio >= 10 ? 0 : 1)}倍`,
        plotW - 4,
        yRatio(maxRatio / 2) + 3,
      );
      ctx.textAlign = "left";
    }

    // 凡例（カーソル位置の週、なければ最新）
    let focus: MarginRow | undefined = lastRow;
    if (cross.current) {
      const t = indexToTime(indexAtX(cross.current.x, plotW));
      for (const r of rows) {
        if (marginDateMs(r.date) <= t) focus = r;
        else break;
      }
    }
    if (focus) {
      let lx = 8 + ctx.measureText(title).width + 10;
      ctx.font = "11px -apple-system, sans-serif";
      const seg = (text: string, color: string) => {
        if (lx + ctx.measureText(text).width > plotW - 4) return;
        ctx.fillStyle = color;
        ctx.fillText(text, lx, top + 12);
        lx += ctx.measureText(text).width + 9;
      };
      seg(focus.date.slice(5).replace("-", "/") + "申込", "#b2b5be");
      if (settings.showBuy) seg(`買残 ${fmtShares(focus.buy)}`, MARGIN_COLORS.buy);
      if (settings.showSell) seg(`売残 ${fmtShares(focus.sell)}`, MARGIN_COLORS.sell);
      if (settings.showRatio)
        seg(`倍率 ${focus.ratio !== null ? focus.ratio.toFixed(2) : "—"}倍`, MARGIN_COLORS.ratio);
      if (settings.showDeadline && cross.current) {
        const t = indexToTime(indexAtX(cross.current.x, plotW));
        const near = projections.find(
          (pr) => Math.abs(marginDateMs(pr.date) - t) <= 3.5 * 86400_000,
        );
        if (near) seg(`期日圧力(推定) ${fmtShares(near.amount)}`, "#ff8a94");
      }
    }
  }

  function drawNsPane(
    ctx: CanvasRenderingContext2D,
    top: number,
    height: number,
    plotW: number,
    axisLabels: { text: string; y: number; color: string }[],
  ) {
    const p = propsRef.current;
    const ns = p.ns;
    if (!ns) return;
    const { points, settings } = ns;
    const padTop = 16;
    const innerH = Math.max(10, height - padTop - 4);
    const baseY = top + padTop + innerH;
    const intraday = p.tf === "1m" || p.tf === "5m" || p.tf === "15m" || p.tf === "60m";

    ctx.textAlign = "left";
    ctx.font = "11px -apple-system, sans-serif";
    ctx.fillStyle = "#787b86";
    const title =
      plotW < 520
        ? "N/S倍率（日次）"
        : intraday
          ? "N/S倍率（日経平均÷S&P 500・日次指標のため階段表示）"
          : "N/S倍率（日経平均÷S&P 500・日次）";
    ctx.fillText(title, 8, top + 12);

    if (points.length === 0) {
      ctx.fillStyle = "#787b86";
      ctx.textAlign = "center";
      ctx.fillText(
        ns.loading ? "N/S倍率を取得中…" : (ns.message ?? "N/S倍率は取得不可です"),
        plotW / 2,
        top + height / 2 + 8,
      );
      return;
    }

    const xOfDate = (date: string) => xOf(timeToIndex(nsDateMs(date)), plotW);
    // 25日移動平均
    const ma: (number | null)[] = points.map((_, i) => {
      if (i < 24) return null;
      let sum = 0;
      for (let j = i - 24; j <= i; j++) sum += points[j]?.ratio ?? 0;
      return sum / 25;
    });

    // 表示範囲内の値でスケール
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      if (!pt) continue;
      const x = xOfDate(pt.date);
      const next = points[i + 1];
      const xEnd = next ? xOfDate(next.date) : x;
      if (xEnd < -40 || x > plotW + 40) continue;
      lo = Math.min(lo, pt.ratio);
      hi = Math.max(hi, pt.ratio);
      const mv = settings.showMa25 ? ma[i] : null;
      if (mv !== null && mv !== undefined) {
        lo = Math.min(lo, mv);
        hi = Math.max(hi, mv);
      }
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) {
      const last = points[points.length - 1]?.ratio ?? 8;
      lo = last * 0.98;
      hi = last * 1.02;
    }
    const pad = (hi - lo) * 0.12;
    lo -= pad;
    hi += pad;
    const yOf = (v: number) => baseY - ((v - lo) / (hi - lo)) * innerH;

    // グリッド＋軸ラベル
    const step = niceStep(hi - lo, 3);
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
      const y = yOf(v);
      ctx.strokeStyle = "rgba(42,46,57,0.7)";
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(plotW, y);
      ctx.stroke();
      axisLabels.push({ text: v.toFixed(2), y: y + 3, color: "#787b86" });
    }

    // 階段ライン（日次指標を分足へ捏造しない）
    const stepLine = (
      get: (i: number) => number | null,
      color: string,
      width: number,
      dash?: number[],
    ) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      if (dash) ctx.setLineDash(dash);
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < points.length; i++) {
        const pt = points[i];
        if (!pt) continue;
        const v = get(i);
        const x = xOfDate(pt.date);
        const next = points[i + 1];
        const xEnd = next ? xOfDate(next.date) : Math.min(plotW, x + view.current.spacing);
        if (v === null || xEnd < -40 || x > plotW + 40) {
          if (v === null) started = false;
          continue;
        }
        const y = yOf(v);
        if (!started) {
          ctx.moveTo(Math.max(-40, x), y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
        ctx.lineTo(Math.min(xEnd, plotW + 40), y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineWidth = 1;
    };
    if (settings.showMa25) stepLine((i) => ma[i] ?? null, NS_MA_COLOR, 1.1, [4, 3]);
    stepLine((i) => points[i]?.ratio ?? null, NS_COLOR, 1.6);

    // 凡例（カーソル位置の日付、なければ最新）
    let focus: NsPoint | undefined = points[points.length - 1];
    let focusIdx = points.length - 1;
    if (cross.current) {
      const t = indexToTime(indexAtX(cross.current.x, plotW));
      for (let i = 0; i < points.length; i++) {
        const pt = points[i];
        if (!pt) continue;
        if (nsDateMs(pt.date) <= t) {
          focus = pt;
          focusIdx = i;
        } else break;
      }
    }
    if (focus) {
      let lx = 8 + ctx.measureText(title).width + 10;
      ctx.font = "11px -apple-system, sans-serif";
      const seg = (text: string, color: string) => {
        if (lx + ctx.measureText(text).width > plotW - 4) return;
        ctx.fillStyle = color;
        ctx.fillText(text, lx, top + 12);
        lx += ctx.measureText(text).width + 9;
      };
      seg(focus.date.slice(5).replace("-", "/"), "#b2b5be");
      seg(`${focus.ratio.toFixed(3)}倍`, NS_COLOR);
      if (plotW < 520) {
        // 狭幅では両指数を短縮表記で優先表示
        seg(`日経 ${Math.round(focus.nikkei).toLocaleString("ja-JP")}`, "#d1d4dc");
        seg(`S&P ${Math.round(focus.spx).toLocaleString("ja-JP")}`, "#d1d4dc");
        const mv = settings.showMa25 ? ma[focusIdx] : null;
        if (mv !== null && mv !== undefined) seg(`25日 ${mv.toFixed(2)}`, NS_MA_COLOR);
      } else {
        const mv = settings.showMa25 ? ma[focusIdx] : null;
        if (mv !== null && mv !== undefined) seg(`25日線 ${mv.toFixed(3)}`, NS_MA_COLOR);
        seg(`日経 ${fmtPrice(focus.nikkei)}`, "#d1d4dc");
        seg(`S&P ${fmtPrice(focus.spx)}`, "#d1d4dc");
      }
      if (focus.nikkeiDate !== focus.date || focus.spxDate !== focus.date) {
        seg(
          `（日経${focus.nikkeiDate.slice(5).replace("-", "/")}・米${focus.spxDate.slice(5).replace("-", "/")}終値）`,
          "#787b86",
        );
      }
    }
  }

  function drawDrawing(
    ctx: CanvasRenderingContext2D,
    d: Drawing,
    plotW: number,
    yOf: (price: number) => number,
    selected: boolean,
  ) {
    const pts = d.points.map((pt) => ({ x: xOf(timeToIndex(pt.t), plotW), y: yOf(pt.p), p: pt.p }));
    const a = pts[0];
    const b = pts[1];
    if (!a) return;
    ctx.lineWidth = selected ? 2 : 1.4;
    if (d.kind === "hline") {
      ctx.strokeStyle = d.color;
      ctx.beginPath();
      ctx.moveTo(0, a.y);
      ctx.lineTo(plotW, a.y);
      ctx.stroke();
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.roundRect(plotW + 1, a.y - 8.5, 66, 17, 3);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.font = "11px -apple-system, sans-serif";
      ctx.fillText(fmtPrice(a.p), plotW + 34, a.y + 4);
    } else if (!b) {
      return;
    } else if (d.kind === "trend") {
      ctx.strokeStyle = d.color;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    } else if (d.kind === "rect") {
      ctx.fillStyle = hexAlpha(d.color, 0.12);
      ctx.strokeStyle = d.color;
      const x = Math.min(a.x, b.x);
      const y = Math.min(a.y, b.y);
      const wdt = Math.abs(b.x - a.x);
      const hgt = Math.abs(b.y - a.y);
      ctx.fillRect(x, y, wdt, hgt);
      ctx.strokeRect(x, y, wdt, hgt);
    } else if (d.kind === "fib") {
      const x1 = Math.min(a.x, b.x);
      FIB_LEVELS.forEach((lv, li) => {
        const price = a.p + (b.p - a.p) * lv;
        const y = yOf(price);
        ctx.strokeStyle = FIB_COLORS[li] ?? "#787b86";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x1, y);
        ctx.lineTo(plotW, y);
        ctx.stroke();
        ctx.fillStyle = FIB_COLORS[li] ?? "#787b86";
        ctx.textAlign = "left";
        ctx.font = "10px sans-serif";
        ctx.fillText(`${lv} (${fmtPrice(price)})`, x1 + 4, y - 3);
      });
      ctx.font = "11px -apple-system, sans-serif";
      ctx.strokeStyle = "rgba(120,123,134,0.6)";
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (selected) {
      for (const pt of pts) {
        ctx.fillStyle = "#fff";
        ctx.strokeStyle = d.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.lineWidth = 1;
  }

  function hexAlpha(hex: string, alpha: number): string {
    const m = /^#([0-9a-f]{6})$/i.exec(hex);
    if (!m) return hex;
    const num = parseInt(m[1] ?? "000000", 16);
    return `rgba(${(num >> 16) & 255},${(num >> 8) & 255},${num & 255},${alpha})`;
  }

  // ---- ポインタ操作 ----
  function localPos(e: React.PointerEvent) {
    const rect = canvasRef.current?.getBoundingClientRect();
    return { x: e.clientX - (rect?.left ?? 0), y: e.clientY - (rect?.top ?? 0) };
  }

  function snapPoint(x: number, y: number): { t: number; p: number } {
    const p = propsRef.current;
    const { plotW, panes } = layout();
    const mainH = panes[0]?.height ?? 300;
    const scale = mainScale(plotW, mainH);
    const idxF = indexAtX(x, plotW);
    const idx = Math.round(idxF);
    let price = scale.priceAtY(y);
    if (p.magnet) {
      const b = p.bars[Math.max(0, Math.min(p.bars.length - 1, idx))];
      if (b) {
        let best: number | null = null;
        let bestDist = 14;
        for (const v of [b.o, b.h, b.l, b.c]) {
          const d = Math.abs(scale.y(v) - y);
          if (d < bestDist) {
            bestDist = d;
            best = v;
          }
        }
        if (best !== null) price = best;
      }
    }
    return { t: indexToTime(idx), p: price };
  }

  function hitDrawing(x: number, y: number): Drawing | null {
    const p = propsRef.current;
    const { plotW, panes } = layout();
    const mainH = panes[0]?.height ?? 300;
    if (y > mainH) return null;
    const scale = mainScale(plotW, mainH);
    const distSeg = (px: number, py: number, x1: number, y1: number, x2: number, y2: number) => {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len2 = dx * dx + dy * dy;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
      return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    };
    for (let i = p.drawings.length - 1; i >= 0; i--) {
      const d = p.drawings[i];
      if (!d) continue;
      const pts = d.points.map((pt) => ({ x: xOf(timeToIndex(pt.t), plotW), y: scale.y(pt.p), p: pt.p }));
      const a = pts[0];
      const b = pts[1];
      if (!a) continue;
      if (d.kind === "hline") {
        if (Math.abs(y - a.y) < 7) return d;
      } else if (b) {
        if (d.kind === "trend" && distSeg(x, y, a.x, a.y, b.x, b.y) < 7) return d;
        if (d.kind === "rect") {
          const x1 = Math.min(a.x, b.x);
          const x2 = Math.max(a.x, b.x);
          const y1 = Math.min(a.y, b.y);
          const y2 = Math.max(a.y, b.y);
          const onEdge =
            (Math.abs(x - x1) < 7 || Math.abs(x - x2) < 7) && y >= y1 - 7 && y <= y2 + 7 ||
            (Math.abs(y - y1) < 7 || Math.abs(y - y2) < 7) && x >= x1 - 7 && x <= x2 + 7;
          if (onEdge) return d;
        }
        if (d.kind === "fib") {
          for (const lv of FIB_LEVELS) {
            const yy = scale.y(a.p + (b.p - a.p) * lv);
            if (Math.abs(y - yy) < 6 && x >= Math.min(a.x, b.x)) return d;
          }
        }
      }
    }
    return null;
  }

  function updateHover(x: number) {
    const p = propsRef.current;
    const { plotW } = layout();
    const idx = Math.round(indexAtX(x, plotW));
    const clamped = idx >= 0 && idx < p.bars.length ? idx : null;
    if (clamped !== hoverIndex.current) {
      hoverIndex.current = clamped;
      p.onHover(clamped);
    }
  }

  const onPointerDown = (e: React.PointerEvent) => {
    const pos = localPos(e);
    pointers.current.set(e.pointerId, pos);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const p = propsRef.current;
    const { plotW, plotH } = layout();

    if (pointers.current.size === 2) {
      const pts = [...pointers.current.values()];
      const a = pts[0];
      const b = pts[1];
      if (a && b) {
        drag.current = {
          mode: "pinch",
          startX: (a.x + b.x) / 2,
          startY: (a.y + b.y) / 2,
          startScroll: view.current.scroll,
          startFactor: view.current.priceFactor,
          moved: true,
          pinchDist: Math.hypot(a.x - b.x, a.y - b.y),
          pinchSpacing: view.current.spacing,
          pinchMidIndex: indexAtX((a.x + b.x) / 2, plotW),
        };
      }
      return;
    }

    if (pos.x > plotW && pos.y <= plotH) {
      drag.current = {
        mode: "axis",
        startX: pos.x,
        startY: pos.y,
        startScroll: view.current.scroll,
        startFactor: view.current.priceFactor,
        moved: false,
      };
      return;
    }

    // 信用需給 / N/S ペイン上端のドラッグで高さ調整
    if (p.tool === "cursor" && pos.x <= plotW) {
      const { panes } = layout();
      for (const kind of ["margin", "ns"] as const) {
        const pane = panes.find((x) => x.kind === kind);
        const settings = kind === "margin" ? p.margin?.settings : p.ns?.settings;
        if (pane && settings?.enabled && Math.abs(pos.y - pane.top) <= 6) {
          drag.current = {
            mode: "marginResize",
            resizeKind: kind,
            startX: pos.x,
            startY: pos.y,
            startScroll: view.current.scroll,
            startFactor: 1,
            moved: true,
            startHeight: settings.height,
          };
          return;
        }
      }
    }

    if (p.tool !== "cursor") {
      const pt = snapPoint(pos.x, pos.y);
      if (p.tool === "hline") {
        p.onAddDrawing({ id: uid(), symbol: p.symbol, kind: "hline", points: [pt], color: "#2962ff" });
        return;
      }
      if (draft.current?.awaiting) {
        const d = draft.current;
        draft.current = null;
        p.onAddDrawing({
          id: uid(),
          symbol: p.symbol,
          kind: d.kind,
          points: [d.p1, pt],
          color: "#2962ff",
        });
        draw();
        return;
      }
      draft.current = { kind: p.tool, p1: pt, p2: pt, awaiting: false };
      drag.current = {
        mode: "draw",
        startX: pos.x,
        startY: pos.y,
        startScroll: view.current.scroll,
        startFactor: 1,
        moved: false,
      };
      draw();
      return;
    }

    const hit = hitDrawing(pos.x, pos.y);
    if (hit) {
      p.onSelectDrawing(hit.id);
      const { panes } = layout();
      const scale = mainScale(plotW, panes[0]?.height ?? 300);
      drag.current = {
        mode: "move",
        startX: pos.x,
        startY: pos.y,
        startScroll: view.current.scroll,
        startFactor: 1,
        moved: false,
        drawingId: hit.id,
        origPoints: hit.points.map((pt) => ({ ...pt })),
        startIndex: indexAtX(pos.x, plotW),
        startPrice: scale.priceAtY(pos.y),
      };
      draw();
      return;
    }
    p.onSelectDrawing(null);
    drag.current = {
      mode: "pan",
      startX: pos.x,
      startY: pos.y,
      startScroll: view.current.scroll,
      startFactor: view.current.priceFactor,
      moved: false,
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const pos = localPos(e);
    const p = propsRef.current;
    const { plotW, plotH } = layout();
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, pos);

    if (drag.current?.mode === "pinch" && pointers.current.size === 2) {
      const pts = [...pointers.current.values()];
      const a = pts[0];
      const b = pts[1];
      const d = drag.current;
      if (a && b && d.pinchDist && d.pinchSpacing && d.pinchMidIndex !== undefined) {
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const midX = (a.x + b.x) / 2;
        view.current.spacing = Math.min(60, Math.max(0.8, d.pinchSpacing * (dist / d.pinchDist)));
        view.current.scroll = d.pinchMidIndex + (plotW - midX) / view.current.spacing;
        clampScroll();
        draw();
      }
      return;
    }

    if (e.pointerType === "mouse" && !drag.current) {
      cross.current = pos.x <= plotW && pos.y <= plotH ? pos : null;
      updateHover(pos.x);
      // 需給 / N/S ペイン境界ではリサイズカーソル
      const canvas = canvasRef.current;
      if (canvas && p.tool === "cursor") {
        const panes = layout().panes;
        const onBorder = panes.some(
          (x) => (x.kind === "margin" || x.kind === "ns") && Math.abs(pos.y - x.top) <= 6,
        );
        canvas.style.cursor = onBorder && pos.x <= plotW ? "ns-resize" : "crosshair";
      }
      draw();
      return;
    }
    const d = drag.current;
    if (!d) return;
    const dx = pos.x - d.startX;
    const dy = pos.y - d.startY;
    if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true;
    if (d.mode === "marginResize" && d.startHeight !== undefined) {
      const h = Math.max(56, Math.min(320, d.startHeight - dy));
      if (d.resizeKind === "ns") p.onNsHeight(h);
      else p.onMarginHeight(Math.max(64, h));
      draw();
    } else if (d.mode === "pan") {
      view.current.scroll = d.startScroll - dx / view.current.spacing;
      clampScroll();
      cross.current = null;
      draw();
    } else if (d.mode === "axis") {
      view.current.priceFactor = Math.min(8, Math.max(0.15, d.startFactor * Math.exp(dy * 0.005)));
      draw();
    } else if (d.mode === "draw" && draft.current) {
      draft.current.p2 = snapPoint(pos.x, pos.y);
      cross.current = pos;
      updateHover(pos.x);
      draw();
    } else if (d.mode === "move" && d.drawingId && d.origPoints && d.startIndex !== undefined && d.startPrice !== undefined) {
      const { panes } = layout();
      const scale = mainScale(plotW, panes[0]?.height ?? 300);
      const dIndex = indexAtX(pos.x, plotW) - d.startIndex;
      const dPrice = scale.priceAtY(pos.y) - d.startPrice;
      const orig = p.drawings.find((x) => x.id === d.drawingId);
      if (orig) {
        const moved: Drawing = {
          ...orig,
          points: d.origPoints.map((pt) => ({
            t: indexToTime(timeToIndex(pt.t) + dIndex),
            p: pt.p + dPrice,
          })),
        };
        p.onUpdateDrawing(moved);
      }
      draw();
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const pos = localPos(e);
    pointers.current.delete(e.pointerId);
    const p = propsRef.current;
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.mode === "draw" && draft.current) {
      if (!d.moved) {
        draft.current.awaiting = true; // クリック→移動→クリック方式
      } else {
        const dr = draft.current;
        draft.current = null;
        p.onAddDrawing({
          id: uid(),
          symbol: p.symbol,
          kind: dr.kind,
          points: [dr.p1, dr.p2],
          color: "#2962ff",
        });
      }
      draw();
    } else if (d.mode === "pan" && !d.moved && e.pointerType !== "mouse") {
      // タップで十字カーソル
      const { plotW, plotH } = layout();
      cross.current = pos.x <= plotW && pos.y <= plotH ? pos : null;
      updateHover(pos.x);
      draw();
    }
  };

  const onPointerLeave = () => {
    cross.current = null;
    if (hoverIndex.current !== null) {
      hoverIndex.current = null;
      propsRef.current.onHover(null);
    }
    draw();
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const x = e.clientX - (rect?.left ?? 0);
    const { plotW } = layout();
    if (x > plotW) {
      view.current.priceFactor = 1;
    } else {
      resetViewInternal();
    }
    draw();
  };

  function resetViewInternal() {
    const { plotW } = layout();
    const nn = propsRef.current.bars.length;
    view.current.spacing = Math.min(20, Math.max(2.5, plotW / 140));
    view.current.scroll = nn - 1 + 5;
    view.current.priceFactor = 1;
  }

  useImperativeHandle(ref, () => ({
    zoomIn: () => {
      zoomAt(layout().plotW / 2, 1.3);
      draw();
    },
    zoomOut: () => {
      zoomAt(layout().plotW / 2, 1 / 1.3);
      draw();
    },
    goRealtime: () => {
      view.current.scroll = propsRef.current.bars.length - 1 + 5;
      draw();
    },
    resetView: () => {
      resetViewInternal();
      draw();
    },
    panBars: (cnt: number) => {
      view.current.scroll += cnt;
      clampScroll();
      draw();
    },
  }));

  // Esc で下書きキャンセル（親のショートカットと併用）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && draft.current) {
        draft.current = null;
        draw();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cursor = useMemo(() => "crosshair", []);

  return (
    <div ref={wrapRef} className="relative h-full w-full overflow-hidden">
      <canvas
        ref={canvasRef}
        role="img"
        aria-label="価格チャート"
        style={{ cursor, touchAction: "none", display: "block" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={onPointerLeave}
        onDoubleClick={onDoubleClick}
      />
      <div className="absolute bottom-9 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-md border border-[#2a2e39] bg-[#1e222d]/90 px-1 py-0.5">
        <button
          type="button"
          aria-label="ズームアウト"
          className="flex h-7 w-7 items-center justify-center rounded text-[#b2b5be] hover:bg-[#2a2e39] hover:text-white"
          onClick={() => {
            zoomAt(layout().plotW / 2, 1 / 1.3);
            draw();
          }}
        >
          <Minus size={15} />
        </button>
        <button
          type="button"
          aria-label="ズームイン"
          className="flex h-7 w-7 items-center justify-center rounded text-[#b2b5be] hover:bg-[#2a2e39] hover:text-white"
          onClick={() => {
            zoomAt(layout().plotW / 2, 1.3);
            draw();
          }}
        >
          <Plus size={15} />
        </button>
        <button
          type="button"
          aria-label="最新バーへ移動"
          className="flex h-7 w-7 items-center justify-center rounded text-[#b2b5be] hover:bg-[#2a2e39] hover:text-white"
          onClick={() => {
            view.current.scroll = propsRef.current.bars.length - 1 + 5;
            draw();
          }}
        >
          <ChevronsRight size={15} />
        </button>
      </div>
    </div>
  );
});
