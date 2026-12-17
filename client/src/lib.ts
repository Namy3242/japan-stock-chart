// 共通型・銘柄カタログ・テクニカル指標計算・フォーマッタ

export type Tf = "1m" | "5m" | "15m" | "60m" | "1d" | "1w" | "1mo";
export type ChartType = "candles" | "line" | "area" | "bars";
export type Tool = "cursor" | "trend" | "hline" | "rect" | "fib";

export interface Bar {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export interface Quote {
  symbol: string;
  name: string | null;
  price: number | null;
  prevClose: number | null;
  change: number | null;
  changePct: number | null;
  dayHigh: number | null;
  dayLow: number | null;
  volume: number | null;
  week52High: number | null;
  week52Low: number | null;
  marketTime: number | null;
  currency: string | null;
  exchange: string | null;
}

export type IndicatorKind =
  | "sma"
  | "ema"
  | "bb"
  | "vwap"
  | "ichimoku"
  | "rsi"
  | "macd"
  | "stoch"
  | "volume";

export interface IndicatorCfg {
  id: string;
  kind: IndicatorKind;
  period: number;
  period2: number;
  mult: number;
  visible: boolean;
}

export interface DrawPoint {
  t: number;
  p: number;
}
export interface Drawing {
  id: string;
  symbol: string;
  kind: Exclude<Tool, "cursor">;
  points: DrawPoint[];
  color: string;
}

export interface AlertCfg {
  id: string;
  symbol: string;
  price: number;
  cond: "above" | "below";
  active: boolean;
  triggeredAt: number | null;
  createdAt: number;
}

export interface PaperPosition {
  symbol: string;
  qty: number;
  avgCost: number;
}
export interface PaperOrder {
  id: string;
  ts: number;
  symbol: string;
  side: "buy" | "sell";
  qty: number;
  price: number;
}

export type RightTab = "watch" | "detail" | "margin" | "board" | "alerts" | "paper";

// ---- 信用需給 ----
export interface MarginRow {
  date: string; // 申込日 YYYY-MM-DD
  sell: number;
  buy: number;
  sellChange: number | null;
  buyChange: number | null;
  ratio: number | null;
  sellStd: number | null;
  buyStd: number | null;
  sellNeg: number | null;
  buyNeg: number | null;
}

export interface MarginSettings {
  enabled: boolean;
  showBuy: boolean;
  showSell: boolean;
  showRatio: boolean;
  showDeadline: boolean;
  height: number; // ペイン高さ px
}

// ---- N/S倍率（日経平均株価 ÷ S&P 500） ----
export interface NsPoint {
  date: string; // 対応付け日 YYYY-MM-DD
  nikkei: number;
  spx: number;
  ratio: number;
  nikkeiDate: string; // 日経平均の実際の取引日
  spxDate: string; // S&P 500 の実際の取引日
}

export interface NsSettings {
  enabled: boolean;
  showMa25: boolean;
  height: number; // ペイン高さ px
}

export const NS_COLOR = "#26c6da";
export const NS_MA_COLOR = "#ff9800";

export const MARGIN_COLORS = {
  buy: "#ff9800",
  sell: "#26c6da",
  ratio: "#ba68c8",
  deadline: "#f23645",
};

export interface UiState {
  symbol: string;
  tf: Tf;
  chartType: ChartType;
  indicators: IndicatorCfg[];
  drawings: Drawing[];
  watchlist: string[];
  names: Record<string, string>;
  alerts: AlertCfg[];
  paper: { cash: number; positions: PaperPosition[]; orders: PaperOrder[] };
  settings: {
    upIsRed: boolean;
    showGrid: boolean;
    showPrevClose: boolean;
    logScale: boolean;
    autoRefresh: boolean;
    magnet: boolean;
    margin: MarginSettings;
    ns: NsSettings;
  };
  rightTab: RightTab;
  showRight: boolean;
  watchSort: "manual" | "changePct" | "code";
}

export const TF_LIST: { tf: Tf; label: string; short: string }[] = [
  { tf: "1m", label: "1分", short: "1" },
  { tf: "5m", label: "5分", short: "5" },
  { tf: "15m", label: "15分", short: "15" },
  { tf: "60m", label: "60分", short: "60" },
  { tf: "1d", label: "日足", short: "日" },
  { tf: "1w", label: "週足", short: "週" },
  { tf: "1mo", label: "月足", short: "月" },
];

export const DEFAULT_WATCHLIST = [
  "6981.T",
  "6857.T",
  "8035.T",
  "6920.T",
  "285A.T",
  "6146.T",
  "7011.T",
  "7974.T",
  "6954.T",
  "6506.T",
  "6758.T",
  "8306.T",
  "8316.T",
  "8411.T",
  "^N225",
  "1570.T",
];

// ローカル検索用カタログ（日本株主要銘柄）。名称は一般的な商号。
export const CATALOG: { symbol: string; name: string }[] = [
  { symbol: "6981.T", name: "村田製作所" },
  { symbol: "6857.T", name: "アドバンテスト" },
  { symbol: "8035.T", name: "東京エレクトロン" },
  { symbol: "6920.T", name: "レーザーテック" },
  { symbol: "285A.T", name: "キオクシアホールディングス" },
  { symbol: "6146.T", name: "ディスコ" },
  { symbol: "7011.T", name: "三菱重工業" },
  { symbol: "7974.T", name: "任天堂" },
  { symbol: "6954.T", name: "ファナック" },
  { symbol: "6506.T", name: "安川電機" },
  { symbol: "6758.T", name: "ソニーグループ" },
  { symbol: "8306.T", name: "三菱UFJフィナンシャル・グループ" },
  { symbol: "8316.T", name: "三井住友フィナンシャルグループ" },
  { symbol: "8411.T", name: "みずほフィナンシャルグループ" },
  { symbol: "^N225", name: "日経平均株価" },
  { symbol: "1570.T", name: "日経平均レバレッジETF" },
  { symbol: "1321.T", name: "日経225ETF" },
  { symbol: "7203.T", name: "トヨタ自動車" },
  { symbol: "9984.T", name: "ソフトバンクグループ" },
  { symbol: "9432.T", name: "日本電信電話（NTT）" },
  { symbol: "9433.T", name: "KDDI" },
  { symbol: "9983.T", name: "ファーストリテイリング" },
  { symbol: "6098.T", name: "リクルートホールディングス" },
  { symbol: "4063.T", name: "信越化学工業" },
  { symbol: "6367.T", name: "ダイキン工業" },
  { symbol: "8001.T", name: "伊藤忠商事" },
  { symbol: "8058.T", name: "三菱商事" },
  { symbol: "8031.T", name: "三井物産" },
  { symbol: "8766.T", name: "東京海上ホールディングス" },
  { symbol: "6902.T", name: "デンソー" },
  { symbol: "7267.T", name: "本田技研工業（ホンダ）" },
  { symbol: "6501.T", name: "日立製作所" },
  { symbol: "6752.T", name: "パナソニックホールディングス" },
  { symbol: "6702.T", name: "富士通" },
  { symbol: "9613.T", name: "NTTデータグループ" },
  { symbol: "4661.T", name: "オリエンタルランド" },
  { symbol: "4911.T", name: "資生堂" },
  { symbol: "3382.T", name: "セブン＆アイ・ホールディングス" },
  { symbol: "4452.T", name: "花王" },
  { symbol: "4502.T", name: "武田薬品工業" },
  { symbol: "4519.T", name: "中外製薬" },
  { symbol: "4568.T", name: "第一三共" },
  { symbol: "8801.T", name: "三井不動産" },
  { symbol: "8802.T", name: "三菱地所" },
  { symbol: "9020.T", name: "東日本旅客鉄道（JR東日本）" },
  { symbol: "9022.T", name: "東海旅客鉄道（JR東海）" },
  { symbol: "9101.T", name: "日本郵船" },
  { symbol: "5401.T", name: "日本製鉄" },
  { symbol: "1605.T", name: "INPEX" },
  { symbol: "2914.T", name: "日本たばこ産業（JT）" },
  { symbol: "7832.T", name: "バンダイナムコホールディングス" },
  { symbol: "9684.T", name: "スクウェア・エニックス・ホールディングス" },
  { symbol: "6861.T", name: "キーエンス" },
  { symbol: "6594.T", name: "ニデック" },
  { symbol: "7735.T", name: "SCREENホールディングス" },
  { symbol: "6723.T", name: "ルネサスエレクトロニクス" },
  { symbol: "6976.T", name: "太陽誘電" },
  { symbol: "6762.T", name: "TDK" },
  { symbol: "6971.T", name: "京セラ" },
  { symbol: "6503.T", name: "三菱電機" },
  { symbol: "7013.T", name: "IHI" },
  { symbol: "7012.T", name: "川崎重工業" },
];

export function catalogName(symbol: string): string | null {
  return CATALOG.find((c) => c.symbol === symbol)?.name ?? null;
}

export function displayCode(symbol: string): string {
  if (symbol === "^N225") return "日経平均";
  return symbol.replace(/\.T$/, "");
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

export function defaultState(): UiState {
  return {
    symbol: "6981.T",
    tf: "1d",
    chartType: "candles",
    indicators: [
      { id: uid(), kind: "sma", period: 5, period2: 0, mult: 0, visible: true },
      { id: uid(), kind: "sma", period: 25, period2: 0, mult: 0, visible: true },
      { id: uid(), kind: "sma", period: 75, period2: 0, mult: 0, visible: true },
      { id: uid(), kind: "volume", period: 20, period2: 0, mult: 0, visible: true },
    ],
    drawings: [],
    watchlist: [...DEFAULT_WATCHLIST],
    names: {},
    alerts: [],
    paper: { cash: 10_000_000, positions: [], orders: [] },
    settings: {
      upIsRed: false,
      showGrid: true,
      showPrevClose: true,
      logScale: false,
      autoRefresh: true,
      magnet: true,
      margin: {
        enabled: true,
        showBuy: true,
        showSell: true,
        showRatio: true,
        showDeadline: true,
        height: 132,
      },
      ns: {
        enabled: true,
        showMa25: true,
        height: 96,
      },
    },
    rightTab: "watch",
    showRight: true,
    watchSort: "manual",
  };
}

export function mergeState(raw: unknown): UiState {
  const d = defaultState();
  if (!raw || typeof raw !== "object") return d;
  const r = raw as Partial<UiState>;
  return {
    ...d,
    ...r,
    settings: {
      ...d.settings,
      ...(r.settings ?? {}),
      margin: { ...d.settings.margin, ...(r.settings?.margin ?? {}) },
      ns: { ...d.settings.ns, ...(r.settings?.ns ?? {}) },
    },
    paper: { ...d.paper, ...(r.paper ?? {}) },
    indicators: Array.isArray(r.indicators) && r.indicators.length ? r.indicators : d.indicators,
    watchlist: Array.isArray(r.watchlist) && r.watchlist.length ? r.watchlist : d.watchlist,
    drawings: Array.isArray(r.drawings) ? r.drawings : [],
    alerts: Array.isArray(r.alerts) ? r.alerts : [],
    names: r.names && typeof r.names === "object" ? r.names : {},
  };
}

// ---------- フォーマッタ ----------

export function fmtPrice(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const abs = Math.abs(v);
  const dec = abs >= 10000 ? (Number.isInteger(v) ? 0 : 2) : Number.isInteger(v) ? 0 : abs < 100 ? 2 : 1;
  return v.toLocaleString("ja-JP", { minimumFractionDigits: dec, maximumFractionDigits: dec });
}

export function fmtPriceAxis(v: number, step: number): string {
  const dec = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
  return v.toLocaleString("ja-JP", { minimumFractionDigits: dec, maximumFractionDigits: dec });
}

export function fmtSigned(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const s = fmtPrice(Math.abs(v));
  return v > 0 ? `+${s}` : v < 0 ? `-${s}` : s;
}

export function fmtPct(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `${v > 0 ? "+" : ""}${v.toFixed(2)}%`;
}

export function fmtVolume(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  if (v >= 100_000_000) return `${(v / 100_000_000).toFixed(2)}億`;
  if (v >= 10_000) return `${(v / 10_000).toFixed(1)}万`;
  return Math.round(v).toLocaleString("ja-JP");
}

export function fmtYen(v: number): string {
  return `${Math.round(v).toLocaleString("ja-JP")}円`;
}

const jstFmt = (opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", ...opts });

export function fmtDateTimeJst(ms: number): string {
  return jstFmt({
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(ms));
}

export function fmtTimeJst(ms: number): string {
  return jstFmt({ hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(
    new Date(ms),
  );
}

/** 東証の取引時間内か（平日 9:00-11:30 / 12:30-15:30 JST、祝日は考慮しない概算） */
export function marketStatus(now = new Date()): { open: boolean; label: string } {
  const parts = jstFmt({ weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now);
  const wd = parts.find((p) => p.type === "weekday")?.value ?? "";
  const hh = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const mm = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const mins = hh * 60 + mm;
  const weekday = !["土", "日"].includes(wd);
  const open = weekday && ((mins >= 540 && mins < 690) || (mins >= 750 && mins < 930));
  if (open) return { open: true, label: "取引時間中" };
  if (!weekday) return { open: false, label: "休場（週末）" };
  if (mins < 540) return { open: false, label: "寄り前" };
  if (mins >= 690 && mins < 750) return { open: false, label: "昼休み" };
  return { open: false, label: "引け後" };
}

// ---------- 指標計算 ----------

export type Series = (number | null)[];

export function sma(values: number[], period: number): Series {
  const out: Series = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i] ?? 0;
    if (i >= period) sum -= values[i - period] ?? 0;
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function ema(values: number[], period: number): Series {
  const out: Series = new Array(values.length).fill(null);
  if (values.length === 0) return out;
  const k = 2 / (period + 1);
  let prev = values[0] ?? 0;
  out[0] = prev;
  for (let i = 1; i < values.length; i++) {
    prev = (values[i] ?? prev) * k + prev * (1 - k);
    out[i] = i >= period - 1 ? prev : null;
  }
  return out;
}

export function bollinger(values: number[], period: number, mult: number) {
  const mid = sma(values, period);
  const up: Series = new Array(values.length).fill(null);
  const lo: Series = new Array(values.length).fill(null);
  for (let i = period - 1; i < values.length; i++) {
    const m = mid[i];
    if (m === null || m === undefined) continue;
    let sq = 0;
    for (let j = i - period + 1; j <= i; j++) sq += ((values[j] ?? m) - m) ** 2;
    const sd = Math.sqrt(sq / period);
    up[i] = m + mult * sd;
    lo[i] = m - mult * sd;
  }
  return { mid, up, lo };
}

function jstDayKey(t: number): string {
  return new Date(t + 9 * 3600_000).toISOString().slice(0, 10);
}

export function vwap(bars: Bar[], tf: Tf): Series {
  const out: Series = new Array(bars.length).fill(null);
  let cumPV = 0;
  let cumV = 0;
  let anchor = "";
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    if (!b) continue;
    const key = tf === "1d" || tf === "1w" || tf === "1mo" ? jstDayKey(b.t).slice(0, 4) : jstDayKey(b.t);
    if (key !== anchor) {
      anchor = key;
      cumPV = 0;
      cumV = 0;
    }
    const tp = (b.h + b.l + b.c) / 3;
    cumPV += tp * b.v;
    cumV += b.v;
    out[i] = cumV > 0 ? cumPV / cumV : null;
  }
  return out;
}

export function ichimoku(bars: Bar[]) {
  const n = bars.length;
  const mid = (period: number, i: number): number | null => {
    if (i < period - 1) return null;
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = i - period + 1; j <= i; j++) {
      const b = bars[j];
      if (!b) continue;
      hi = Math.max(hi, b.h);
      lo = Math.min(lo, b.l);
    }
    return (hi + lo) / 2;
  };
  const tenkan: Series = bars.map((_, i) => mid(9, i));
  const kijun: Series = bars.map((_, i) => mid(26, i));
  // 先行スパン: 26本先へプロット（配列長 n+26）
  const senkouA: Series = new Array(n + 26).fill(null);
  const senkouB: Series = new Array(n + 26).fill(null);
  for (let i = 0; i < n; i++) {
    const t = tenkan[i];
    const k = kijun[i];
    if (t !== null && t !== undefined && k !== null && k !== undefined) senkouA[i + 26] = (t + k) / 2;
    senkouB[i + 26] = mid(52, i);
  }
  const chikou: Series = bars.map((_, i) => bars[i + 26]?.c ?? null);
  return { tenkan, kijun, senkouA, senkouB, chikou };
}

export function rsi(values: number[], period: number): Series {
  const out: Series = new Array(values.length).fill(null);
  if (values.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = (values[i] ?? 0) - (values[i - 1] ?? 0);
    if (d > 0) gain += d;
    else loss -= d;
  }
  gain /= period;
  loss /= period;
  out[period] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  for (let i = period + 1; i < values.length; i++) {
    const d = (values[i] ?? 0) - (values[i - 1] ?? 0);
    gain = (gain * (period - 1) + Math.max(d, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  }
  return out;
}

export function macd(values: number[], fast: number, slow: number, signalPeriod: number) {
  const emaRaw = (period: number): number[] => {
    const k = 2 / (period + 1);
    const out: number[] = [];
    let prev = values[0] ?? 0;
    for (let i = 0; i < values.length; i++) {
      prev = i === 0 ? prev : (values[i] ?? prev) * k + prev * (1 - k);
      out.push(prev);
    }
    return out;
  };
  const ef = emaRaw(fast);
  const es = emaRaw(slow);
  const macdLine: Series = values.map((_, i) => (i >= slow - 1 ? (ef[i] ?? 0) - (es[i] ?? 0) : null));
  const macdVals = macdLine.map((v) => v ?? 0);
  const sigRaw = (() => {
    const k = 2 / (signalPeriod + 1);
    const out: number[] = [];
    let prev = macdVals[slow - 1] ?? 0;
    for (let i = 0; i < values.length; i++) {
      if (i < slow - 1) {
        out.push(0);
        continue;
      }
      prev = i === slow - 1 ? prev : (macdVals[i] ?? prev) * k + prev * (1 - k);
      out.push(prev);
    }
    return out;
  })();
  const signal: Series = values.map((_, i) =>
    i >= slow - 1 + signalPeriod - 1 ? (sigRaw[i] ?? null) : null,
  );
  const hist: Series = values.map((_, i) => {
    const m = macdLine[i];
    const s = signal[i];
    return m !== null && m !== undefined && s !== null && s !== undefined ? m - s : null;
  });
  return { macd: macdLine, signal, hist };
}

export function stochastic(bars: Bar[], period: number, smooth: number) {
  const rawK: Series = bars.map((b, i) => {
    if (i < period - 1) return null;
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = i - period + 1; j <= i; j++) {
      const bb = bars[j];
      if (!bb) continue;
      hi = Math.max(hi, bb.h);
      lo = Math.min(lo, bb.l);
    }
    return hi === lo ? 50 : ((b.c - lo) / (hi - lo)) * 100;
  });
  const smoothSeries = (s: Series, p: number): Series =>
    s.map((_, i) => {
      if (i < p - 1) return null;
      let sum = 0;
      for (let j = i - p + 1; j <= i; j++) {
        const v = s[j];
        if (v === null || v === undefined) return null;
        sum += v;
      }
      return sum / p;
    });
  const k = smoothSeries(rawK, smooth);
  const d = smoothSeries(k, smooth);
  return { k, d };
}

/** 指標の表示名とパラメータ表記 */
export function indicatorLabel(cfg: IndicatorCfg): string {
  switch (cfg.kind) {
    case "sma":
      return `SMA ${cfg.period}`;
    case "ema":
      return `EMA ${cfg.period}`;
    case "bb":
      return `ボリンジャー ${cfg.period}, ${cfg.mult}`;
    case "vwap":
      return "VWAP";
    case "ichimoku":
      return "一目均衡表 9, 26, 52";
    case "rsi":
      return `RSI ${cfg.period}`;
    case "macd":
      return `MACD ${cfg.period}, ${cfg.period2}, 9`;
    case "stoch":
      return `ストキャスティクス ${cfg.period}, 3`;
    case "volume":
      return "出来高";
  }
}

export const INDICATOR_COLORS = [
  "#2962ff",
  "#ff6d00",
  "#e040fb",
  "#00bcd4",
  "#ffd600",
  "#7c4dff",
  "#69f0ae",
  "#ff80ab",
];

export function indicatorColor(cfg: IndicatorCfg, indexAmongKind: number): string {
  if (cfg.kind === "vwap") return "#e040fb";
  if (cfg.kind === "bb") return "#2962ff";
  if (cfg.kind === "ichimoku") return "#26a69a";
  return INDICATOR_COLORS[indexAmongKind % INDICATOR_COLORS.length] ?? "#2962ff";
}

/** 板表示用の呼値（概算） */
export function tickSize(price: number): number {
  if (price <= 1000) return 0.5;
  if (price <= 3000) return 0.5;
  if (price <= 5000) return 1;
  if (price <= 10000) return 5;
  if (price <= 30000) return 10;
  if (price <= 50000) return 10;
  return 50;
}

// ---------- 信用需給の分析 ----------

export function marginDateMs(date: string): number {
  return Date.parse(`${date}T00:00:00+09:00`);
}

/** 万株表示（市場全体は億株） */
export function fmtShares(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const abs = Math.abs(v);
  if (abs >= 100_000_000) return `${(v / 100_000_000).toFixed(2)}億株`;
  if (abs >= 10_000) return `${(v / 10_000).toFixed(abs >= 1_000_000 ? 0 : 1)}万株`;
  return `${Math.round(v).toLocaleString("ja-JP")}株`;
}

export function fmtSharesSigned(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `${v > 0 ? "+" : v < 0 ? "-" : ""}${fmtShares(Math.abs(v))}`;
}

export interface DeadlineProjection {
  date: string; // 期日到来の目安（週）
  amount: number; // 推定量（株）
  future: boolean;
}

/**
 * 期日売り圧力の推定: 制度信用の約6か月（26週）期日を前提に、
 * 各週の買い残純増分（正の分のみ）を26週後へ投影する。
 * 一般信用（期日なし・長期）や途中の返済は公開残高から分からないため上限目安。
 */
export function deadlineProjections(rows: MarginRow[]): DeadlineProjection[] {
  const out: DeadlineProjection[] = [];
  const lastDate = rows[rows.length - 1]?.date ?? "";
  for (let i = 1; i < rows.length; i++) {
    const cur = rows[i];
    const prev = rows[i - 1];
    if (!cur || !prev) continue;
    const inc = cur.buy - prev.buy;
    if (inc <= 0) continue;
    const d = new Date(marginDateMs(cur.date) + 26 * 7 * 86400_000);
    const jst = new Date(d.getTime() + 9 * 3600_000);
    const date = jst.toISOString().slice(0, 10);
    out.push({ date, amount: inc, future: date > lastDate });
  }
  return out;
}

export type MarginVerdict =
  | "買い残増加警戒"
  | "戻り売り警戒"
  | "整理進行"
  | "比較的軽い"
  | "中立";

export interface MarginAnalysis {
  latest: MarginRow;
  prev: MarginRow | null;
  buyChangePct: number | null;
  sellChangePct: number | null;
  buy4wPct: number | null;
  sell4wPct: number | null;
  price4wPct: number | null;
  /** 買い残 ÷ 直近20営業日平均出来高（日） */
  turnoverDays: number | null;
  avgVolume20: number | null;
  deadlineNext4w: number;
  deadlineNext4wPct: number | null; // 買い残比 %
  projections: DeadlineProjection[];
  verdict: MarginVerdict;
  reasons: string[];
}

function pctChange(cur: number, prev: number | null | undefined): number | null {
  if (prev === null || prev === undefined || prev === 0) return null;
  return ((cur - prev) / prev) * 100;
}

export function analyzeMargin(rows: MarginRow[], dailyBars: Bar[]): MarginAnalysis | null {
  const latest = rows[rows.length - 1];
  if (!latest) return null;
  const prev = rows[rows.length - 2] ?? null;
  const fourAgo = rows[rows.length - 5] ?? null;
  const buyChangePct = pctChange(latest.buy, prev?.buy);
  const sellChangePct = pctChange(latest.sell, prev?.sell);
  const buy4wPct = pctChange(latest.buy, fourAgo?.buy);
  const sell4wPct = pctChange(latest.sell, fourAgo?.sell);

  // 価格の4週変化（申込日時点の終値 vs 4週前の申込日時点）
  const closeAt = (date: string): number | null => {
    const ms = marginDateMs(date) + 86400_000;
    let c: number | null = null;
    for (const b of dailyBars) {
      if (b.t <= ms) c = b.c;
      else break;
    }
    return c;
  };
  const priceNow = closeAt(latest.date);
  const price4w = fourAgo ? closeAt(fourAgo.date) : null;
  const price4wPct =
    priceNow !== null && price4w !== null && price4w !== 0
      ? ((priceNow - price4w) / price4w) * 100
      : null;

  const last20 = dailyBars.slice(-20);
  const avgVolume20 =
    last20.length >= 5 ? last20.reduce((s, b) => s + b.v, 0) / last20.length : null;
  const turnoverDays =
    avgVolume20 !== null && avgVolume20 > 0 ? latest.buy / avgVolume20 : null;

  const projections = deadlineProjections(rows);
  const latestMs = marginDateMs(latest.date);
  const deadlineNext4w = projections
    .filter((p) => {
      const ms = marginDateMs(p.date);
      return ms > latestMs && ms <= latestMs + 28 * 86400_000;
    })
    .reduce((s, p) => s + p.amount, 0);
  const deadlineNext4wPct = latest.buy > 0 ? (deadlineNext4w / latest.buy) * 100 : null;

  const ratio = latest.ratio;
  const reasons: string[] = [];
  let verdict: MarginVerdict = "中立";

  const downWithBuyIncrease =
    price4wPct !== null && buy4wPct !== null && price4wPct < 0 && buy4wPct > 3;
  const cleanup =
    buy4wPct !== null && buy4wPct < -3 && (price4wPct === null || price4wPct >= -2);
  const heavyRatio =
    ratio !== null && ratio >= 5 && buy4wPct !== null && buy4wPct >= -1;
  const heavyDeadline = deadlineNext4wPct !== null && deadlineNext4wPct >= 15;
  const light =
    ratio !== null && ratio < 3 && turnoverDays !== null && turnoverDays < 5;

  if (downWithBuyIncrease) {
    verdict = "買い残増加警戒";
    reasons.push(
      `価格は4週で${fmtPct(price4wPct)}と下落する一方、買い残は${fmtPct(buy4wPct)}増加（押し目買い・ナンピンの積み上がり）`,
    );
  } else if (cleanup) {
    verdict = "整理進行";
    reasons.push(
      `買い残が4週で${fmtPct(buy4wPct)}減少し、価格は${price4wPct === null ? "—" : fmtPct(price4wPct)}（戻り局面での整理が進んでいる）`,
    );
  } else if (heavyRatio || heavyDeadline) {
    verdict = "戻り売り警戒";
    if (heavyRatio)
      reasons.push(
        `信用倍率${ratio?.toFixed(2)}倍と高水準のまま、買い残が4週で${fmtPct(buy4wPct)}と減っていない`,
      );
    if (heavyDeadline)
      reasons.push(
        `今後4週の期日接近量（推定）が買い残の${deadlineNext4wPct?.toFixed(0)}%に達する`,
      );
  } else if (light) {
    verdict = "比較的軽い";
    reasons.push(
      `信用倍率${ratio?.toFixed(2)}倍、買い残の回転日数${turnoverDays?.toFixed(1)}日と需給は軽い`,
    );
  } else {
    reasons.push("倍率・買い残の変化・価格位置のいずれも極端な水準ではない");
  }
  if (ratio !== null && ratio >= 10 && verdict !== "戻り売り警戒")
    reasons.push(`信用倍率は${ratio.toFixed(2)}倍とかなり高い`);
  if (turnoverDays !== null && turnoverDays >= 10)
    reasons.push(`買い残は平均出来高の${turnoverDays.toFixed(1)}日分と重い`);

  return {
    latest,
    prev,
    buyChangePct,
    sellChangePct,
    buy4wPct,
    sell4wPct,
    price4wPct,
    turnoverDays,
    avgVolume20,
    deadlineNext4w,
    deadlineNext4wPct,
    projections,
    verdict,
    reasons,
  };
}

// ---------- N/S倍率の分析 ----------

export interface NsAnalysis {
  latest: NsPoint;
  prev: NsPoint | null;
  /** 前日比（直前の対応付け日との差） */
  dayChange: number | null;
  dayChangePct: number | null;
  weekChangePct: number | null; // 7日前以前で最も近い点との比較
  monthChangePct: number | null; // 30日前
  quarterChangePct: number | null; // 91日前
  ma25: number | null;
  /** 25日移動平均との乖離 % */
  ma25DiffPct: number | null;
  /** 直近3か月（63点）の高安と、そのレンジ内の位置 % */
  range3mHigh: number;
  range3mLow: number;
  range3mHighDate: string;
  range3mLowDate: string;
  range3mPosPct: number | null;
  /** 直近1年（252点）の高安 */
  range1yHigh: number;
  range1yLow: number;
}

export function nsDateMs(date: string): number {
  return Date.parse(`${date}T00:00:00+09:00`);
}

export function analyzeNs(points: NsPoint[]): NsAnalysis | null {
  const latest = points[points.length - 1];
  if (!latest) return null;
  const prev = points[points.length - 2] ?? null;
  const latestMs = nsDateMs(latest.date);
  const pctVs = (daysAgo: number): number | null => {
    const target = latestMs - daysAgo * 86400_000;
    let base: NsPoint | null = null;
    for (const p of points) {
      if (nsDateMs(p.date) <= target) base = p;
      else break;
    }
    if (!base || base.ratio === 0) return null;
    return ((latest.ratio - base.ratio) / base.ratio) * 100;
  };
  const last25 = points.slice(-25);
  const ma25 =
    last25.length >= 25 ? last25.reduce((s, p) => s + p.ratio, 0) / last25.length : null;
  const rangeOf = (count: number) => {
    const slice = points.slice(-count);
    let hi = slice[0] as NsPoint;
    let lo = slice[0] as NsPoint;
    for (const p of slice) {
      if (p.ratio > hi.ratio) hi = p;
      if (p.ratio < lo.ratio) lo = p;
    }
    return { hi, lo };
  };
  const r3 = rangeOf(63);
  const r1 = rangeOf(252);
  return {
    latest,
    prev,
    dayChange: prev ? latest.ratio - prev.ratio : null,
    dayChangePct:
      prev && prev.ratio !== 0 ? ((latest.ratio - prev.ratio) / prev.ratio) * 100 : null,
    weekChangePct: pctVs(7),
    monthChangePct: pctVs(30),
    quarterChangePct: pctVs(91),
    ma25,
    ma25DiffPct: ma25 !== null && ma25 !== 0 ? ((latest.ratio - ma25) / ma25) * 100 : null,
    range3mHigh: r3.hi.ratio,
    range3mLow: r3.lo.ratio,
    range3mHighDate: r3.hi.date,
    range3mLowDate: r3.lo.date,
    range3mPosPct:
      r3.hi.ratio > r3.lo.ratio
        ? ((latest.ratio - r3.lo.ratio) / (r3.hi.ratio - r3.lo.ratio)) * 100
        : null,
    range1yHigh: r1.hi.ratio,
    range1yLow: r1.lo.ratio,
  };
}
