import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
Activity,
AlignJustify,
ArrowUpDown,
Bell,
Check,
ChevronDown,
Clock,
Eraser,
Eye,
EyeOff,
GripVertical,
Info,
Keyboard,
LayoutGrid,
List,
Magnet,
Minus,
MousePointer2,
Plus,
RefreshCw,
Scale,
Search,
Settings,
Sigma,
Square,
Star,
Trash2,
TrendingUp,
Wallet,
X,
} from "lucide-react";
import { api } from "./api";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { Chart, computeIndicators, type ChartHandle } from "./Chart";
import {
CATALOG,
MARGIN_COLORS,
NS_COLOR,
NS_MA_COLOR,
TF_LIST,
analyzeMargin,
analyzeNs,
catalogName,
defaultState,
displayCode,
fmtDateTimeJst,
fmtPct,
fmtPrice,
fmtShares,
fmtSharesSigned,
fmtSigned,
fmtTimeJst,
fmtVolume,
fmtYen,
indicatorLabel,
marketStatus,
mergeState,
rsi,
tickSize,
uid,
type AlertCfg,
type ChartType,
type Drawing,
type IndicatorCfg,
type IndicatorKind,
type MarginAnalysis,
type MarginRow,
type MarginSettings,
type NsAnalysis,
type NsPoint,
type NsSettings,
type Quote,
type RightTab,
type Tf,
type Tool,
type UiState,
} from "./lib";

const FIELDS = actionFields<typeof Actions>();

const GREEN = "#089981";
const RED = "#f23645";

const btn =
  "flex h-8 items-center gap-1.5 rounded px-2 text-[13px] text-[#d1d4dc] hover:bg-[#2a2e39] disabled:opacity-40";
const btnActive = "bg-[#2a2e39] text-white";
const iconBtn =
  "flex h-8 w-8 items-center justify-center rounded text-[#b2b5be] hover:bg-[#2a2e39] hover:text-white disabled:opacity-40";
const menuPanel =
  "absolute top-full z-40 mt-1 min-w-[230px] rounded-md border border-[#363a45] bg-[#1e222d] p-1.5 shadow-2xl shadow-black/60";
const menuItem =
  "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[13px] text-[#d1d4dc] hover:bg-[#2a2e39]";
const inputCls =
  "h-8 rounded border border-[#363a45] bg-[#131722] px-2 text-[13px] text-white outline-none focus:border-[#2962ff]";

function ChartTypeIcon({ type }: { type: ChartType }) {
  const common = "h-[18px] w-[18px]";
  if (type === "candles")
    return (
      <svg viewBox="0 0 24 24" className={common} fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M7 3v3M7 15v6M17 2v4M17 16v5" />
        <rect x="4.5" y="6" width="5" height="9" />
        <rect x="14.5" y="6" width="5" height="10" />
      </svg>
    );
  if (type === "bars")
    return (
      <svg viewBox="0 0 24 24" className={common} fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M6 4v16M6 8H3M6 14h3M12 3v18M12 7H9M12 16h3M18 5v14M18 10h-3M18 15h3" />
      </svg>
    );
  if (type === "area")
    return (
      <svg viewBox="0 0 24 24" className={common} fill="currentColor" stroke="currentColor" strokeWidth="1.6">
        <path d="M3 17l5-6 4 3 5-7 4 4v9H3z" fillOpacity="0.35" />
      </svg>
    );
  return (
    <svg viewBox="0 0 24 24" className={common} fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M3 17l5-6 4 3 5-7 4 4" />
    </svg>
  );
}

function FibIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M4 5h16M4 10h16M4 14h16M4 19h16M7 19L17 5" strokeDasharray="3 2" />
    </svg>
  );
}

interface Toast {
  id: string;
  text: string;
  kind: "info" | "alert" | "error";
}

export function App() {
  const queryClient = useQueryClient();
  const [ui, setUi] = useState<UiState>(() => defaultState());
  const [loaded, setLoaded] = useState(false);
  const [tool, setTool] = useState<Tool>("cursor");
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState<"chart" | RightTab>("chart");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const chartRef = useRef<ChartHandle>(null);
  const saveTimer = useRef<number | null>(null);

  const toast = (text: string, kind: Toast["kind"] = "info") => {
    const id = uid();
    setToasts((t) => [...t.slice(-3), { id, text, kind }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5200);
  };

  // ---- 状態の読み込み/保存 ----
  const stateQuery = useQuery({
    queryKey: ["state"],
    queryFn: () => api.getState({}),
    staleTime: Infinity,
  });
  useEffect(() => {
    if (stateQuery.data && !loaded) {
      try {
        setUi(mergeState(stateQuery.data.state ? JSON.parse(stateQuery.data.state) : null));
      } catch {
        setUi(defaultState());
      }
      setLoaded(true);
    } else if (stateQuery.isError && !loaded) {
      setLoaded(true);
    }
  }, [stateQuery.data, stateQuery.isError, loaded]);

  const saveMutation = useMutation({
    mutationFn: (state: string) => api.saveState({ state }),
    onError: () => toast("状態の保存に失敗しました", "error"),
  });
  const saveRef = useRef(saveMutation.mutate);
  saveRef.current = saveMutation.mutate;
  useEffect(() => {
    if (!loaded) return;
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saveRef.current(JSON.stringify(ui));
    }, 600);
  }, [ui, loaded]);

  const patch = (p: Partial<UiState>) => setUi((s) => ({ ...s, ...p }));
  const patchSettings = (p: Partial<UiState["settings"]>) =>
    setUi((s) => ({ ...s, settings: { ...s.settings, ...p } }));
  const patchMargin = (p: Partial<MarginSettings>) =>
    setUi((s) => ({
      ...s,
      settings: { ...s.settings, margin: { ...s.settings.margin, ...p } },
    }));
  const patchNs = (p: Partial<NsSettings>) =>
    setUi((s) => ({
      ...s,
      settings: { ...s.settings, ns: { ...s.settings.ns, ...p } },
    }));

  const upColor = ui.settings.upIsRed ? RED : GREEN;
  const downColor = ui.settings.upIsRed ? GREEN : RED;
  const colorOf = (v: number | null | undefined) =>
    v === null || v === undefined || v === 0 ? "#787b86" : v > 0 ? upColor : downColor;

  const mkt = marketStatus();
  const autoRefetch = ui.settings.autoRefresh && mkt.open ? 60_000 : false;

  // ---- データ取得 ----
  const chartQuery = useQuery({
    queryKey: ["chart", ui.symbol, ui.tf],
    queryFn: () => api.getChart({ symbol: ui.symbol, tf: ui.tf, force: false }),
    enabled: loaded,
    refetchInterval: autoRefetch,
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });

  const quoteSymbols = useMemo(() => {
    const set = new Set<string>([
      ...ui.watchlist,
      ui.symbol,
      ...ui.paper.positions.map((p) => p.symbol),
      ...ui.alerts.map((a) => a.symbol),
    ]);
    return [...set].slice(0, 40);
  }, [ui.watchlist, ui.symbol, ui.paper.positions, ui.alerts]);

  const quotesQuery = useQuery({
    queryKey: ["quotes", quoteSymbols.join(",")],
    queryFn: () => api.getQuotes({ symbols: quoteSymbols, force: false }),
    enabled: loaded,
    refetchInterval: autoRefetch,
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });

  // ---- 信用需給 ----
  const marginEnabled = ui.settings.margin.enabled;
  const marginQuery = useQuery({
    queryKey: ["margin", ui.symbol],
    queryFn: () => api.getMargin({ symbol: ui.symbol, force: false }),
    enabled: loaded && (marginEnabled || ui.rightTab === "margin" || ui.rightTab === "detail"),
    staleTime: 3600_000,
    placeholderData: (prev) => prev,
  });
  const marginData =
    marginQuery.data && marginQuery.data.symbol === ui.symbol ? marginQuery.data : null;
  // 回転日数・価格4週変化用に日足を確保（時間足が日足なら共有）
  const dailyQuery = useQuery({
    queryKey: ["chart", ui.symbol, "1d"],
    queryFn: () => api.getChart({ symbol: ui.symbol, tf: "1d", force: false }),
    enabled: loaded && (marginEnabled || ui.rightTab === "margin"),
    staleTime: 300_000,
    placeholderData: (prev) => prev,
  });
  const dailyBars = useMemo(
    () =>
      dailyQuery.data && dailyQuery.data.symbol === ui.symbol && dailyQuery.data.tf === "1d"
        ? dailyQuery.data.bars
        : [],
    [dailyQuery.data, ui.symbol],
  );
  const marginAnalysis = useMemo(
    () => (marginData && marginData.rows.length ? analyzeMargin(marginData.rows, dailyBars) : null),
    [marginData, dailyBars],
  );
  const marginLatestQuery = useQuery({
    queryKey: ["marginLatest", ui.watchlist.join(",")],
    queryFn: () => api.getMarginLatest({ symbols: ui.watchlist.slice(0, 40), force: false }),
    enabled: loaded && ui.watchlist.length > 0,
    staleTime: 3600_000,
    placeholderData: (prev) => prev,
  });
  const marginLatestMap = useMemo(() => {
    const m = new Map<
      string,
      { available: boolean; date: string | null; ratio: number | null; buyChangePct: number | null }
    >();
    for (const it of marginLatestQuery.data?.items ?? []) m.set(it.symbol, it);
    return m;
  }, [marginLatestQuery.data]);

  // ---- N/S倍率（日経平均 ÷ S&P 500） ----
  const nsQuery = useQuery({
    queryKey: ["nsRatio"],
    queryFn: () => api.getNsRatio({ force: false }),
    enabled: loaded,
    refetchInterval: autoRefetch,
    staleTime: 120_000,
    placeholderData: (prev) => prev,
  });
  const nsData = nsQuery.data ?? null;
  const nsAnalysis = useMemo(
    () => (nsData && nsData.points.length ? analyzeNs(nsData.points as NsPoint[]) : null),
    [nsData],
  );

  const quotesMap = useMemo(() => {
    const m = new Map<string, Quote & { spark: number[] }>();
    for (const q of quotesQuery.data?.quotes ?? []) m.set(q.symbol, q);
    return m;
  }, [quotesQuery.data]);

  const chartData = chartQuery.data;
  const bars = useMemo(
    () => (chartData && chartData.symbol === ui.symbol && chartData.tf === ui.tf ? chartData.bars : []),
    [chartData, ui.symbol, ui.tf],
  );
  const quote: Quote | null =
    chartData && chartData.symbol === ui.symbol ? chartData.quote : (quotesMap.get(ui.symbol) ?? null);
  const symbolName =
    catalogName(ui.symbol) ?? ui.names[ui.symbol] ?? quote?.name ?? displayCode(ui.symbol);

  const indicators = useMemo(
    () => computeIndicators(bars, ui.indicators, ui.tf),
    [bars, ui.indicators, ui.tf],
  );
  const symbolDrawings = useMemo(
    () => ui.drawings.filter((d) => d.symbol === ui.symbol),
    [ui.drawings, ui.symbol],
  );
  const symbolAlerts = ui.alerts.filter((a) => a.symbol === ui.symbol && a.active);
  const position = ui.paper.positions.find((p) => p.symbol === ui.symbol);

  const refreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: ["chart"] });
    void queryClient.invalidateQueries({ queryKey: ["quotes"] });
    // force 取得
    void api
      .getChart({ symbol: ui.symbol, tf: ui.tf, force: true })
      .then((d) => queryClient.setQueryData(["chart", ui.symbol, ui.tf], d))
      .catch(() => toast("更新に失敗しました（前回データを表示中）", "error"));
    void api
      .getQuotes({ symbols: quoteSymbols, force: true })
      .then((d) => queryClient.setQueryData(["quotes", quoteSymbols.join(",")], d))
      .catch(() => undefined);
    void api
      .getMargin({ symbol: ui.symbol, force: true })
      .then((d) => queryClient.setQueryData(["margin", ui.symbol], d))
      .catch(() => undefined);
    void api
      .getNsRatio({ force: true })
      .then((d) => queryClient.setQueryData(["nsRatio"], d))
      .catch(() => undefined);
  };

  // ---- アラート判定 ----
  const alertsRef = useRef(ui.alerts);
  alertsRef.current = ui.alerts;
  useEffect(() => {
    const active = alertsRef.current.filter((a) => a.active);
    if (!active.length) return;
    let changed = false;
    const next = alertsRef.current.map((a) => {
      if (!a.active) return a;
      const price =
        a.symbol === ui.symbol ? quote?.price : quotesMap.get(a.symbol)?.price;
      if (price === null || price === undefined) return a;
      const hit = a.cond === "above" ? price >= a.price : price <= a.price;
      if (!hit) return a;
      changed = true;
      const name = catalogName(a.symbol) ?? displayCode(a.symbol);
      toast(
        `アラート発動: ${name} が ${fmtPrice(a.price)}円を${a.cond === "above" ? "上回り" : "下回り"}ました（現在 ${fmtPrice(price)}円）`,
        "alert",
      );
      return { ...a, active: false, triggeredAt: Date.now() };
    });
    if (changed) patch({ alerts: next });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quotesQuery.data, chartQuery.data]);

  // ---- 銘柄切替 ----
  const selectSymbol = (symbol: string, name?: string) => {
    setUi((s) => ({
      ...s,
      symbol,
      names: name ? { ...s.names, [symbol]: name } : s.names,
    }));
    setSelectedDrawingId(null);
    setHoverIndex(null);
    setSearchOpen(false);
    setMobileTab("chart");
  };
  const stepSymbol = (dir: 1 | -1) => {
    const list = ui.watchlist;
    const i = list.indexOf(ui.symbol);
    const next = list[(i + dir + list.length) % list.length];
    if (next) selectSymbol(next);
  };

  // ---- ショートカット ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing =
        target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT";
      if (e.key === "Escape") {
        setOpenMenu(null);
        setSearchOpen(false);
        setHelpOpen(false);
        setSelectedDrawingId(null);
        setTool("cursor");
        return;
      }
      if (typing || searchOpen || helpOpen) return;
      const tfKeys: Tf[] = ["1m", "5m", "15m", "60m", "1d", "1w", "1mo"];
      if (e.key >= "1" && e.key <= "7") patch({ tf: tfKeys[Number(e.key) - 1] ?? "1d" });
      else if (e.key === "v" || e.key === "V") setTool("cursor");
      else if (e.key === "t" || e.key === "T") setTool("trend");
      else if (e.key === "h" || e.key === "H") setTool("hline");
      else if (e.key === "r" || e.key === "R") setTool("rect");
      else if (e.key === "f" || e.key === "F") setTool("fib");
      else if (e.key === "[") stepSymbol(-1);
      else if (e.key === "]") stepSymbol(1);
      else if (e.key === "+" || e.key === "=") chartRef.current?.zoomIn();
      else if (e.key === "-") chartRef.current?.zoomOut();
      else if (e.key === "ArrowLeft") chartRef.current?.panBars(e.shiftKey ? -20 : -5);
      else if (e.key === "ArrowRight") chartRef.current?.panBars(e.shiftKey ? 20 : 5);
      else if (e.key === "End") chartRef.current?.goRealtime();
      else if (e.key === "?") setHelpOpen(true);
      else if ((e.key === "Delete" || e.key === "Backspace") && selectedDrawingId) {
        patch({ drawings: ui.drawings.filter((d) => d.id !== selectedDrawingId) });
        setSelectedDrawingId(null);
        toast("描画を削除しました");
      } else return;
      if (["ArrowLeft", "ArrowRight", "Backspace"].includes(e.key)) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const hoverBar = hoverIndex !== null ? bars[hoverIndex] : bars[bars.length - 1];
  const prevBar =
    hoverIndex !== null && hoverIndex > 0
      ? bars[hoverIndex - 1]
      : bars[bars.length - 2];
  const barChangePct =
    hoverBar && prevBar && prevBar.c !== 0 ? ((hoverBar.c - prevBar.c) / prevBar.c) * 100 : null;

  const addIndicator = (kind: IndicatorKind) => {
    const defaults: Record<IndicatorKind, Partial<IndicatorCfg>> = {
      sma: { period: 25 },
      ema: { period: 25 },
      bb: { period: 20, mult: 2 },
      vwap: { period: 0 },
      ichimoku: { period: 0 },
      rsi: { period: 14 },
      macd: { period: 12, period2: 26 },
      stoch: { period: 14 },
      volume: { period: 20 },
    };
    patch({
      indicators: [
        ...ui.indicators,
        { id: uid(), kind, period: 0, period2: 0, mult: 0, visible: true, ...defaults[kind] },
      ],
    });
  };

  const rightPanel = (
    <RightPanel
      ui={ui}
      patch={patch}
      quotesMap={quotesMap}
      quote={quote}
      bars={bars}
      symbolName={symbolName}
      upColor={upColor}
      downColor={downColor}
      colorOf={colorOf}
      selectSymbol={selectSymbol}
      toast={toast}
      sourceLabel={chartData?.sourceLabel ?? quotesQuery.data?.sourceLabel ?? ""}
      asOf={chartData?.asOf ?? null}
      marginData={marginData}
      marginAnalysis={marginAnalysis}
      marginLoading={marginQuery.isFetching}
      marginError={marginQuery.isError ? (marginQuery.error as Error).message : null}
      marginLatestMap={marginLatestMap}
      patchMargin={patchMargin}
      nsData={nsData}
      nsAnalysis={nsAnalysis}
      nsLoading={nsQuery.isFetching}
      nsError={nsQuery.isError ? (nsQuery.error as Error).message : null}
      patchNs={patchNs}
    />
  );

  return (
    <div className="flex h-[100dvh] flex-col bg-[#131722] text-[#d1d4dc]">
      {/* ===== トップバー ===== */}
      <header className="pt-safe relative z-30 border-b border-[#2a2e39] bg-[#1e222d]">
        <div className="flex flex-wrap items-center gap-1 px-2 py-1 md:flex-nowrap">
          <button
            type="button"
            aria-label="銘柄検索"
            className={`${btn} order-1 min-w-0 flex-1 md:order-none md:max-w-[320px] md:flex-none`}
            onClick={() => setSearchOpen(true)}
          >
            <Search size={15} className="shrink-0 text-[#787b86]" />
            <span className="truncate font-semibold text-white">
              {displayCode(ui.symbol)} {symbolName}
            </span>
            <ChevronDown size={14} className="shrink-0 text-[#787b86]" />
          </button>

          <div className="mx-1 hidden h-6 w-px bg-[#2a2e39] md:block" />
          <nav aria-label="時間足" className="order-3 flex w-full items-center gap-0.5 md:order-none md:w-auto">
            {TF_LIST.map(({ tf, label, short }) => (
              <button
                key={tf}
                type="button"
                aria-label={`時間足 ${label}`}
                aria-pressed={ui.tf === tf}
                className={`${btn} flex-1 justify-center px-1.5 md:flex-none ${ui.tf === tf ? btnActive : ""}`}
                onClick={() => patch({ tf })}
              >
                <span className="hidden lg:inline">{label}</span>
                <span className="whitespace-nowrap lg:hidden">{short}</span>
              </button>
            ))}
          </nav>
          <div className="mx-1 hidden h-6 w-px bg-[#2a2e39] md:block" />

          {/* チャート種別 */}
          <div className="relative order-4 md:order-none">
            <button
              type="button"
              aria-label="チャート種別"
              className={btn}
              onClick={() => setOpenMenu(openMenu === "type" ? null : "type")}
            >
              <ChartTypeIcon type={ui.chartType} />
              <ChevronDown size={13} className="text-[#787b86]" />
            </button>
            {openMenu === "type" && (
              <div className={`${menuPanel} left-0`}>
                {(
                  [
                    ["candles", "ローソク足"],
                    ["bars", "バー（OHLC）"],
                    ["line", "ライン"],
                    ["area", "エリア"],
                  ] as [ChartType, string][]
                ).map(([t, label]) => (
                  <button
                    key={t}
                    type="button"
                    className={menuItem}
                    onClick={() => {
                      patch({ chartType: t });
                      setOpenMenu(null);
                    }}
                  >
                    <ChartTypeIcon type={t} /> {label}
                    {ui.chartType === t && <Check size={14} className="ml-auto text-[#2962ff]" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* インジケーター */}
          <div className="relative order-5 md:order-none">
            <button
              type="button"
              aria-label="インジケーター"
              className={btn}
              onClick={() => setOpenMenu(openMenu === "ind" ? null : "ind")}
            >
              <Sigma size={16} />
              <span className="hidden xl:inline">インジケーター</span>
              <ChevronDown size={13} className="text-[#787b86]" />
            </button>
            {openMenu === "ind" && (
              <IndicatorMenu
                ui={ui}
                patch={patch}
                addIndicator={addIndicator}
                patchMargin={patchMargin}
                patchNs={patchNs}
                close={() => setOpenMenu(null)}
              />
            )}
          </div>

          {/* レイアウト */}
          <div className="relative hidden md:block">
            <button
              type="button"
              aria-label="レイアウト"
              className={btn}
              onClick={() => setOpenMenu(openMenu === "layout" ? null : "layout")}
            >
              <LayoutGrid size={16} />
              <span className="hidden xl:inline">レイアウト</span>
            </button>
            {openMenu === "layout" && (
              <div className={`${menuPanel} left-0`}>
                <button
                  type="button"
                  className={menuItem}
                  onClick={() => patch({ showRight: !ui.showRight })}
                >
                  {ui.showRight ? <EyeOff size={15} /> : <Eye size={15} />}
                  右パネルを{ui.showRight ? "隠す" : "表示"}
                </button>
                {(
                  [
                    ["watch", "ウォッチリスト"],
                    ["detail", "銘柄詳細"],
                    ["margin", "信用需給"],
                    ["board", "板・歩み値"],
                    ["alerts", "アラート"],
                    ["paper", "ペーパートレード"],
                  ] as [RightTab, string][]
                ).map(([tab, label]) => (
                  <button
                    key={tab}
                    type="button"
                    className={menuItem}
                    onClick={() => {
                      patch({ rightTab: tab, showRight: true });
                      setOpenMenu(null);
                    }}
                  >
                    <span className="w-[15px]" /> {label}
                    {ui.rightTab === tab && <Check size={14} className="ml-auto text-[#2962ff]" />}
                  </button>
                ))}
                <div className="my-1 border-t border-[#2a2e39]" />
                <button
                  type="button"
                  className={menuItem}
                  onClick={() => {
                    chartRef.current?.resetView();
                    setOpenMenu(null);
                  }}
                >
                  <Activity size={15} /> ビューをリセット
                </button>
                <button
                  type="button"
                  className={menuItem}
                  onClick={() => {
                    setHelpOpen(true);
                    setOpenMenu(null);
                  }}
                >
                  <Keyboard size={15} /> ショートカット一覧
                </button>
              </div>
            )}
          </div>

          {/* 設定 */}
          <div className="relative order-6 md:order-none">
            <button
              type="button"
              aria-label="設定"
              className={btn}
              onClick={() => setOpenMenu(openMenu === "settings" ? null : "settings")}
            >
              <Settings size={16} />
            </button>
            {openMenu === "settings" && (
              <div className={`${menuPanel} right-0`}>
                <p className="px-2 pb-1 pt-1.5 text-[11px] font-semibold text-[#787b86]">表示設定</p>
                <ToggleRow
                  label="上昇を赤で表示（日本式）"
                  checked={ui.settings.upIsRed}
                  onChange={(v) => patchSettings({ upIsRed: v })}
                />
                <ToggleRow
                  label="グリッド"
                  checked={ui.settings.showGrid}
                  onChange={(v) => patchSettings({ showGrid: v })}
                />
                <ToggleRow
                  label="前日終値ライン"
                  checked={ui.settings.showPrevClose}
                  onChange={(v) => patchSettings({ showPrevClose: v })}
                />
                <ToggleRow
                  label="対数スケール"
                  checked={ui.settings.logScale}
                  onChange={(v) => patchSettings({ logScale: v })}
                />
                <ToggleRow
                  label="マグネット（描画吸着）"
                  checked={ui.settings.magnet}
                  onChange={(v) => patchSettings({ magnet: v })}
                />
                <ToggleRow
                  label="自動更新（取引時間中・60秒）"
                  checked={ui.settings.autoRefresh}
                  onChange={(v) => patchSettings({ autoRefresh: v })}
                />
              </div>
            )}
          </div>

          <div className="order-2 ml-auto flex shrink-0 items-center gap-2 md:order-none">
            {quote?.price != null && (
              <div className="num whitespace-nowrap text-right leading-tight">
                <span
                  key={quote.price}
                  className={`text-[15px] font-semibold text-white ${
                    (quote.change ?? 0) >= 0 ? "flash-up" : "flash-down"
                  } rounded px-1`}
                >
                  {fmtPrice(quote.price)}
                </span>
                <span className="ml-1 text-[12px]" style={{ color: colorOf(quote.change) }}>
                  <span className="hidden sm:inline">{fmtSigned(quote.change)} </span>({fmtPct(quote.changePct)})
                </span>
              </div>
            )}
            <button
              type="button"
              aria-label="データを更新"
              className={iconBtn}
              onClick={refreshAll}
              disabled={chartQuery.isFetching}
            >
              <RefreshCw size={16} className={chartQuery.isFetching ? "animate-spin" : ""} />
            </button>
          </div>
        </div>
        {openMenu && (
          <button
            type="button"
            aria-label="メニューを閉じる"
            className="fixed inset-0 z-[-1] cursor-default"
            onClick={() => setOpenMenu(null)}
          />
        )}
      </header>

      {/* ===== 本体 ===== */}
      <div className="relative flex min-h-0 flex-1">
        {/* 左ツールバー（デスクトップ） */}
        <div className="hidden w-11 shrink-0 flex-col items-center gap-1 border-r border-[#2a2e39] bg-[#1e222d] py-2 md:flex">
          <ToolButtons
            tool={tool}
            setTool={setTool}
            magnet={ui.settings.magnet}
            toggleMagnet={() => patchSettings({ magnet: !ui.settings.magnet })}
            selectedDrawingId={selectedDrawingId}
            onDeleteSelected={() => {
              patch({ drawings: ui.drawings.filter((d) => d.id !== selectedDrawingId) });
              setSelectedDrawingId(null);
              toast("描画を削除しました");
            }}
            onClearDrawings={() => {
              patch({ drawings: ui.drawings.filter((d) => d.symbol !== ui.symbol) });
              setSelectedDrawingId(null);
              toast(`${symbolName} の描画を全て削除しました`);
            }}
            drawingCount={symbolDrawings.length}
            vertical
          />
          {selectedDrawingId && (
            <DrawingColorPicker
              drawing={ui.drawings.find((d) => d.id === selectedDrawingId)}
              onColor={(color) =>
                patch({
                  drawings: ui.drawings.map((d) =>
                    d.id === selectedDrawingId ? { ...d, color } : d,
                  ),
                })
              }
            />
          )}
        </div>

        {/* チャート列 */}
        <div className="relative flex min-w-0 flex-1 flex-col">
          {/* モバイル描画ツール行 */}
          <div className="flex items-center gap-1 overflow-x-auto border-b border-[#2a2e39] bg-[#1e222d] px-2 py-1 md:hidden">
            <ToolButtons
              tool={tool}
              setTool={setTool}
              magnet={ui.settings.magnet}
              toggleMagnet={() => patchSettings({ magnet: !ui.settings.magnet })}
              selectedDrawingId={selectedDrawingId}
              onDeleteSelected={() => {
                patch({ drawings: ui.drawings.filter((d) => d.id !== selectedDrawingId) });
                setSelectedDrawingId(null);
              }}
              onClearDrawings={() => {
                patch({ drawings: ui.drawings.filter((d) => d.symbol !== ui.symbol) });
                setSelectedDrawingId(null);
              }}
              drawingCount={symbolDrawings.length}
            />
          </div>

          <div className="relative min-h-0 flex-1">
            <Chart
              ref={chartRef}
              bars={bars}
              tf={ui.tf}
              chartType={ui.chartType}
              indicators={indicators}
              drawings={symbolDrawings}
              tool={tool}
              magnet={ui.settings.magnet}
              upColor={upColor}
              downColor={downColor}
              showGrid={ui.settings.showGrid}
              showPrevClose={ui.settings.showPrevClose}
              logScale={ui.settings.logScale}
              lastPrice={quote?.price ?? null}
              prevClose={quote?.prevClose ?? null}
              alertLines={symbolAlerts.map((a) => ({ price: a.price, cond: a.cond }))}
              avgCost={position ? position.avgCost : null}
              selectedDrawingId={selectedDrawingId}
              symbol={ui.symbol}
              viewKey={`${ui.symbol}:${ui.tf}`}
              margin={
                marginEnabled
                  ? {
                      rows: (marginData?.rows ?? []) as MarginRow[],
                      settings: ui.settings.margin,
                      kind: marginData?.kind ?? "stock",
                      message:
                        marginData?.message ??
                        (marginQuery.isError
                          ? `信用残の取得に失敗しました: ${(marginQuery.error as Error).message}`
                          : null),
                      loading: marginQuery.isFetching && !marginData,
                    }
                  : null
              }
              onMarginHeight={(h) => patchMargin({ height: Math.round(h) })}
              ns={
                ui.settings.ns.enabled
                  ? {
                      points: (nsData?.points ?? []) as NsPoint[],
                      settings: ui.settings.ns,
                      message: nsQuery.isError
                        ? `N/S倍率は取得不可です: ${(nsQuery.error as Error).message}`
                        : null,
                      loading: nsQuery.isFetching && !nsData,
                    }
                  : null
              }
              onNsHeight={(h) => patchNs({ height: Math.round(h) })}
              onSelectDrawing={setSelectedDrawingId}
              onAddDrawing={(d: Drawing) => {
                patch({ drawings: [...ui.drawings, d] });
                setSelectedDrawingId(d.id);
              }}
              onUpdateDrawing={(d: Drawing) =>
                setUi((s) => ({
                  ...s,
                  drawings: s.drawings.map((x) => (x.id === d.id ? d : x)),
                }))
              }
              onHover={setHoverIndex}
            />

            {/* レジェンド */}
            <div className="pointer-events-none absolute left-2 top-1.5 z-10 max-w-[calc(100%-76px)] text-[12px] leading-[1.45]">
              <div className="num flex flex-wrap items-baseline gap-x-2">
                <span className="text-[13px] font-semibold text-white">
                  {symbolName} {displayCode(ui.symbol)}
                </span>
                <span className="text-[#787b86]">
                  {TF_LIST.find((t) => t.tf === ui.tf)?.label} ・ 東証
                </span>
                {hoverBar && (
                  <>
                    <span className="text-[#787b86]">
                      始 <span className="text-[#d1d4dc]">{fmtPrice(hoverBar.o)}</span>
                    </span>
                    <span className="text-[#787b86]">
                      高 <span className="text-[#d1d4dc]">{fmtPrice(hoverBar.h)}</span>
                    </span>
                    <span className="text-[#787b86]">
                      安 <span className="text-[#d1d4dc]">{fmtPrice(hoverBar.l)}</span>
                    </span>
                    <span className="text-[#787b86]">
                      終{" "}
                      <span style={{ color: colorOf(hoverBar.c - hoverBar.o) }}>
                        {fmtPrice(hoverBar.c)}
                      </span>
                    </span>
                    {barChangePct !== null && (
                      <span style={{ color: colorOf(barChangePct) }}>{fmtPct(barChangePct)}</span>
                    )}
                    <span className="hidden text-[#787b86] sm:inline">
                      出来高 <span className="text-[#d1d4dc]">{fmtVolume(hoverBar.v)}</span>
                    </span>
                  </>
                )}
              </div>
              {indicators
                .filter((i) => i.paneKind === "overlay")
                .map((ind) => {
                  const idx = hoverIndex ?? bars.length - 1;
                  return (
                    <div key={ind.cfg.id} className="num pointer-events-auto flex items-center gap-1.5">
                      <span style={{ color: ind.color }}>{ind.label}</span>
                      {ind.lines.map((line) => {
                        const v = line.series[idx];
                        return v !== null && v !== undefined ? (
                          <span key={line.name} style={{ color: line.color }}>
                            {ind.lines.length > 1 ? `${line.name} ` : ""}
                            {fmtPrice(v)}
                          </span>
                        ) : null;
                      })}
                      <button
                        type="button"
                        aria-label={`${ind.label} を削除`}
                        className="flex h-4 w-4 items-center justify-center rounded text-[#787b86] hover:bg-[#2a2e39] hover:text-white"
                        onClick={() =>
                          patch({ indicators: ui.indicators.filter((x) => x.id !== ind.cfg.id) })
                        }
                      >
                        <X size={11} />
                      </button>
                    </div>
                  );
                })}
              {chartQuery.isError && (
                <div className="pointer-events-auto mt-1 rounded bg-[#f23645]/15 px-2 py-1 text-[#ff8a94]">
                  データ取得エラー: {(chartQuery.error as Error).message}
                  <button type="button" className="ml-2 underline" onClick={refreshAll}>
                    再試行
                  </button>
                </div>
              )}
              {chartQuery.isPending && loaded && (
                <div className="mt-1 text-[#787b86]">読み込み中…</div>
              )}
            </div>

            {/* モバイル: パネルオーバーレイ */}
            {mobileTab !== "chart" && (
              <div className="absolute inset-0 z-20 flex flex-col bg-[#1e222d] md:hidden">
                <div className="flex items-center justify-between border-b border-[#2a2e39] px-3 py-2">
                  <span className="font-semibold text-white">
                    {mobileTab === "watch"
                      ? "ウォッチリスト"
                      : mobileTab === "detail"
                        ? "銘柄詳細"
                        : mobileTab === "margin"
                          ? "信用需給"
                          : mobileTab === "board"
                          ? "板・歩み値"
                          : mobileTab === "alerts"
                            ? "アラート"
                            : "ペーパートレード"}
                  </span>
                  <button
                    type="button"
                    aria-label="パネルを閉じる"
                    className={iconBtn}
                    onClick={() => setMobileTab("chart")}
                  >
                    <X size={17} />
                  </button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto thin-scroll">{rightPanel}</div>
              </div>
            )}
          </div>
        </div>

        {/* 右パネル（デスクトップ） */}
        {ui.showRight && (
          <aside className="hidden w-[302px] shrink-0 flex-col border-l border-[#2a2e39] bg-[#1e222d] md:flex">
            <div className="flex border-b border-[#2a2e39]" role="tablist" aria-label="右パネル">
              {(
                [
                  ["watch", List, "ウォッチ"],
                  ["detail", Info, "詳細"],
                  ["margin", Scale, "需給"],
                  ["board", AlignJustify, "板"],
                  ["alerts", Bell, "アラート"],
                  ["paper", Wallet, "ペーパー"],
                ] as [RightTab, typeof List, string][]
              ).map(([tab, Icon, label]) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={ui.rightTab === tab}
                  aria-label={label}
                  className={`flex flex-1 flex-col items-center gap-0.5 py-1.5 text-[10px] ${
                    ui.rightTab === tab
                      ? "border-b-2 border-[#2962ff] text-white"
                      : "text-[#787b86] hover:text-[#d1d4dc]"
                  }`}
                  onClick={() => patch({ rightTab: tab })}
                >
                  <Icon size={16} />
                  {label}
                </button>
              ))}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto thin-scroll">{rightPanel}</div>
          </aside>
        )}
      </div>

      {/* ===== ステータスバー ===== */}
      <footer className="flex items-center gap-3 border-t border-[#2a2e39] bg-[#1e222d] px-3 py-1 text-[11px] text-[#787b86]">
        <span className="truncate">
          {chartData ? (
            <>
              <span className="hidden sm:inline">
                {chartData.sourceLabel} ・ 基準 {fmtDateTimeJst(chartData.asOf)} JST
                {chartData.stale ? " ・ キャッシュ表示中（更新失敗）" : ""}
              </span>
              <span className="sm:hidden">
                {chartData.source === "sim" ? "シミュレーション補完分足" : "Yahoo Finance（遅延）"} ・{" "}
                {fmtDateTimeJst(chartData.asOf).slice(5)} JST{chartData.stale ? " ・ キャッシュ" : ""}
              </span>
            </>
          ) : (
            "データ取得中…"
          )}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-2">
          <span
            className="inline-block h-2 w-2 rounded-full"
            style={{ background: mkt.open ? GREEN : "#787b86" }}
          />
          {mkt.label}
          <span className="hidden items-center gap-1 sm:flex">
            <Clock size={12} />
            <JstClock />
          </span>
        </span>
      </footer>

      {/* モバイル下部タブ */}
      <nav
        aria-label="モバイルタブ"
        className="pb-safe grid grid-cols-7 border-t border-[#2a2e39] bg-[#1e222d] md:hidden"
      >
        {(
          [
            ["chart", Activity, "チャート"],
            ["watch", List, "ウォッチ"],
            ["detail", Info, "詳細"],
            ["margin", Scale, "需給"],
            ["board", AlignJustify, "板"],
            ["alerts", Bell, "アラート"],
            ["paper", Wallet, "ペーパー"],
          ] as [("chart" | RightTab), typeof List, string][]
        ).map(([tab, Icon, label]) => (
          <button
            key={tab}
            type="button"
            aria-label={label}
            aria-pressed={mobileTab === tab}
            className={`flex flex-col items-center gap-0.5 py-1.5 text-[10px] ${
              mobileTab === tab ? "text-[#2962ff]" : "text-[#787b86]"
            }`}
            onClick={() => {
              setMobileTab(tab);
              if (tab !== "chart") patch({ rightTab: tab });
            }}
          >
            <Icon size={18} />
            {label}
          </button>
        ))}
      </nav>

      {/* 検索ダイアログ */}
      {searchOpen && (
        <SearchDialog
          ui={ui}
          patch={patch}
          onClose={() => setSearchOpen(false)}
          onSelect={selectSymbol}
        />
      )}
      {helpOpen && <ShortcutHelp onClose={() => setHelpOpen(false)} />}

      {/* トースト */}
      <div className="pointer-events-none fixed bottom-16 left-1/2 z-50 flex w-[min(92vw,480px)] -translate-x-1/2 flex-col gap-2 md:bottom-8">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`toast-in rounded-md border px-3 py-2 text-[13px] shadow-xl ${
              t.kind === "alert"
                ? "border-[#ff9800]/60 bg-[#3a2a12] text-[#ffd9a0]"
                : t.kind === "error"
                  ? "border-[#f23645]/60 bg-[#3a1418] text-[#ffb3ba]"
                  : "border-[#363a45] bg-[#262b3a] text-white"
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}

function JstClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return <span className="num">{fmtTimeJst(now)} JST</span>;
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 rounded px-2 py-1.5 text-[13px] hover:bg-[#2a2e39]">
      {label}
      <input
        type="checkbox"
        aria-label={label}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-[#2962ff]"
      />
    </label>
  );
}

function ToolButtons(props: {
  tool: Tool;
  setTool: (t: Tool) => void;
  magnet: boolean;
  toggleMagnet: () => void;
  selectedDrawingId: string | null;
  onDeleteSelected: () => void;
  onClearDrawings: () => void;
  drawingCount: number;
  vertical?: boolean;
}) {
  const tools: { tool: Tool; label: string; icon: React.ReactNode }[] = [
    { tool: "cursor", label: "カーソル (V)", icon: <MousePointer2 size={17} /> },
    { tool: "trend", label: "トレンドライン (T)", icon: <TrendingUp size={17} /> },
    { tool: "hline", label: "水平線 (H)", icon: <Minus size={17} /> },
    { tool: "rect", label: "矩形 (R)", icon: <Square size={17} /> },
    { tool: "fib", label: "フィボナッチ・リトレースメント (F)", icon: <FibIcon /> },
  ];
  return (
    <>
      {tools.map(({ tool, label, icon }) => (
        <button
          key={tool}
          type="button"
          aria-label={label}
          title={label}
          aria-pressed={props.tool === tool}
          className={`${iconBtn} shrink-0 ${props.tool === tool ? "bg-[#2962ff] text-white hover:bg-[#2962ff]" : ""}`}
          onClick={() => props.setTool(tool)}
        >
          {icon}
        </button>
      ))}
      <div className={props.vertical ? "my-1 h-px w-6 bg-[#2a2e39]" : "mx-1 h-6 w-px bg-[#2a2e39]"} />
      <button
        type="button"
        aria-label="マグネット（吸着）"
        title="マグネット（吸着）"
        aria-pressed={props.magnet}
        className={`${iconBtn} shrink-0 ${props.magnet ? "text-[#2962ff]" : ""}`}
        onClick={props.toggleMagnet}
      >
        <Magnet size={16} />
      </button>
      <button
        type="button"
        aria-label="選択中の描画を削除"
        title="選択中の描画を削除 (Delete)"
        className={`${iconBtn} shrink-0`}
        disabled={!props.selectedDrawingId}
        onClick={props.onDeleteSelected}
      >
        <Trash2 size={16} />
      </button>
      <button
        type="button"
        aria-label="この銘柄の描画を全削除"
        title="この銘柄の描画を全削除"
        className={`${iconBtn} shrink-0`}
        disabled={props.drawingCount === 0}
        onClick={props.onClearDrawings}
      >
        <Eraser size={16} />
      </button>
    </>
  );
}

function DrawingColorPicker({
  drawing,
  onColor,
}: {
  drawing: Drawing | undefined;
  onColor: (c: string) => void;
}) {
  if (!drawing || drawing.kind === "fib") return null;
  const colors = ["#2962ff", "#f23645", "#089981", "#ff9800", "#e040fb", "#ffd600", "#d1d4dc"];
  return (
    <div className="mt-2 flex flex-col items-center gap-1.5 border-t border-[#2a2e39] pt-2">
      {colors.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={`描画の色 ${c}`}
          className={`h-4 w-4 rounded-full ${drawing.color === c ? "ring-2 ring-white" : ""}`}
          style={{ background: c }}
          onClick={() => onColor(c)}
        />
      ))}
    </div>
  );
}

function IndicatorMenu({
  ui,
  patch,
  addIndicator,
  patchMargin,
  patchNs,
  close,
}: {
  ui: UiState;
  patch: (p: Partial<UiState>) => void;
  addIndicator: (k: IndicatorKind) => void;
  patchMargin: (p: Partial<MarginSettings>) => void;
  patchNs: (p: Partial<NsSettings>) => void;
  close: () => void;
}) {
  const mg = ui.settings.margin;
  const ns = ui.settings.ns;
  const addable: { kind: IndicatorKind; label: string; single?: boolean }[] = [
    { kind: "sma", label: "SMA（単純移動平均）" },
    { kind: "ema", label: "EMA（指数移動平均）" },
    { kind: "bb", label: "ボリンジャーバンド", single: true },
    { kind: "vwap", label: "VWAP", single: true },
    { kind: "ichimoku", label: "一目均衡表", single: true },
    { kind: "rsi", label: "RSI" },
    { kind: "macd", label: "MACD", single: true },
    { kind: "stoch", label: "ストキャスティクス", single: true },
    { kind: "volume", label: "出来高", single: true },
  ];
  const update = (id: string, p: Partial<IndicatorCfg>) =>
    patch({ indicators: ui.indicators.map((x) => (x.id === id ? { ...x, ...p } : x)) });
  return (
    <div className={`${menuPanel} left-0 max-h-[70dvh] w-[300px] overflow-y-auto thin-scroll`}>
      <p className="px-2 pb-1 pt-1.5 text-[11px] font-semibold text-[#787b86]">表示中</p>
      {ui.indicators.length === 0 && (
        <p className="px-2 py-1 text-[12px] text-[#787b86]">インジケーターはありません</p>
      )}
      {ui.indicators.map((cfg) => (
        <div key={cfg.id} className="rounded px-2 py-1.5 hover:bg-[#2a2e39]">
          <div className="flex items-center gap-1.5">
            <span className="flex-1 text-[13px]">{indicatorLabel(cfg)}</span>
            <button
              type="button"
              aria-label={`${indicatorLabel(cfg)} の表示切替`}
              className={iconBtn}
              onClick={() => update(cfg.id, { visible: !cfg.visible })}
            >
              {cfg.visible ? <Eye size={15} /> : <EyeOff size={15} />}
            </button>
            <button
              type="button"
              aria-label={`${indicatorLabel(cfg)} を削除`}
              className={iconBtn}
              onClick={() => patch({ indicators: ui.indicators.filter((x) => x.id !== cfg.id) })}
            >
              <Trash2 size={15} />
            </button>
          </div>
          {(cfg.kind === "sma" || cfg.kind === "ema" || cfg.kind === "rsi" || cfg.kind === "stoch" || cfg.kind === "volume") && (
            <label className="mt-1 flex items-center gap-2 text-[12px] text-[#787b86]">
              期間
              <input
                type="number"
                aria-label={`${indicatorLabel(cfg)} の期間`}
                className={`${inputCls} h-7 w-20`}
                min={2}
                max={500}
                value={cfg.period}
                onChange={(e) => {
                  const v = Math.max(2, Math.min(500, Number(e.target.value) || 2));
                  update(cfg.id, { period: v });
                }}
              />
            </label>
          )}
          {cfg.kind === "bb" && (
            <div className="mt-1 flex items-center gap-3 text-[12px] text-[#787b86]">
              <label className="flex items-center gap-1.5">
                期間
                <input
                  type="number"
                  aria-label="ボリンジャーバンドの期間"
                  className={`${inputCls} h-7 w-[64px]`}
                  min={2}
                  max={200}
                  value={cfg.period}
                  onChange={(e) => update(cfg.id, { period: Math.max(2, Number(e.target.value) || 20) })}
                />
              </label>
              <label className="flex items-center gap-1.5">
                σ
                <input
                  type="number"
                  aria-label="ボリンジャーバンドの偏差"
                  className={`${inputCls} h-7 w-[64px]`}
                  min={0.5}
                  max={5}
                  step={0.5}
                  value={cfg.mult}
                  onChange={(e) => update(cfg.id, { mult: Math.max(0.5, Number(e.target.value) || 2) })}
                />
              </label>
            </div>
          )}
          {cfg.kind === "macd" && (
            <div className="mt-1 flex items-center gap-3 text-[12px] text-[#787b86]">
              <label className="flex items-center gap-1.5">
                短期
                <input
                  type="number"
                  aria-label="MACD短期期間"
                  className={`${inputCls} h-7 w-[60px]`}
                  min={2}
                  max={100}
                  value={cfg.period}
                  onChange={(e) => update(cfg.id, { period: Math.max(2, Number(e.target.value) || 12) })}
                />
              </label>
              <label className="flex items-center gap-1.5">
                長期
                <input
                  type="number"
                  aria-label="MACD長期期間"
                  className={`${inputCls} h-7 w-[60px]`}
                  min={3}
                  max={200}
                  value={cfg.period2}
                  onChange={(e) => update(cfg.id, { period2: Math.max(3, Number(e.target.value) || 26) })}
                />
              </label>
            </div>
          )}
        </div>
      ))}
      <div className="my-1.5 border-t border-[#2a2e39]" />
      <p className="px-2 pb-1 text-[11px] font-semibold text-[#787b86]">追加</p>
      {addable.map(({ kind, label, single }) => {
        const exists = single && ui.indicators.some((x) => x.kind === kind);
        return (
          <button
            key={kind}
            type="button"
            className={`${menuItem} disabled:opacity-40`}
            disabled={exists}
            onClick={() => addIndicator(kind)}
          >
            <Plus size={14} /> {label}
            {exists && <span className="ml-auto text-[11px] text-[#787b86]">表示中</span>}
          </button>
        );
      })}
      <div className="my-1.5 border-t border-[#2a2e39]" />
      <p className="px-2 pb-1 text-[11px] font-semibold text-[#787b86]">
        信用需給（週次・チャート下ペイン）
      </p>
      <ToggleRow
        label="信用需給ペインを表示"
        checked={mg.enabled}
        onChange={(v) => patchMargin({ enabled: v })}
      />
      {mg.enabled && (
        <>
          <ToggleRow
            label="買い残"
            checked={mg.showBuy}
            onChange={(v) => patchMargin({ showBuy: v })}
          />
          <ToggleRow
            label="売り残"
            checked={mg.showSell}
            onChange={(v) => patchMargin({ showSell: v })}
          />
          <ToggleRow
            label="信用倍率（別軸・破線）"
            checked={mg.showRatio}
            onChange={(v) => patchMargin({ showRatio: v })}
          />
          <ToggleRow
            label="期日売り圧力（推定バー）"
            checked={mg.showDeadline}
            onChange={(v) => patchMargin({ showDeadline: v })}
          />
          <label className="flex items-center gap-2 rounded px-2 py-1.5 text-[13px]">
            ペイン高さ
            <input
              type="range"
              aria-label="信用需給ペインの高さ"
              min={64}
              max={320}
              step={4}
              value={mg.height}
              onChange={(e) => patchMargin({ height: Number(e.target.value) })}
              className="flex-1 accent-[#2962ff]"
            />
            <span className="num w-10 text-right text-[12px] text-[#787b86]">{mg.height}px</span>
          </label>
          <p className="px-2 pb-1 text-[11px] leading-relaxed text-[#787b86]">
            ペイン上端のドラッグでも高さを変えられます。信用残は週次データのため、分足でも階段状に表示します。
          </p>
        </>
      )}
      <div className="my-1.5 border-t border-[#2a2e39]" />
      <p className="px-2 pb-1 text-[11px] font-semibold text-[#787b86]">
        N/S倍率（日経平均÷S&P 500・日次）
      </p>
      <ToggleRow
        label="N/S倍率ペインを表示"
        checked={ns.enabled}
        onChange={(v) => patchNs({ enabled: v })}
      />
      {ns.enabled && (
        <>
          <ToggleRow
            label="25日移動平均"
            checked={ns.showMa25}
            onChange={(v) => patchNs({ showMa25: v })}
          />
          <label className="flex items-center gap-2 rounded px-2 py-1.5 text-[13px]">
            ペイン高さ
            <input
              type="range"
              aria-label="N/S倍率ペインの高さ"
              min={56}
              max={320}
              step={4}
              value={ns.height}
              onChange={(e) => patchNs({ height: Number(e.target.value) })}
              className="flex-1 accent-[#2962ff]"
            />
            <span className="num w-10 text-right text-[12px] text-[#787b86]">{ns.height}px</span>
          </label>
          <p className="px-2 pb-1 text-[11px] leading-relaxed text-[#787b86]">
            上昇は日本株が米国株より相対的に強い、下落は相対的に弱いことを示します。日次指標のため分足でも階段状に表示します。詳しくは需給タブのN/S倍率カードへ。
          </p>
        </>
      )}
      <button type="button" className={`${menuItem} justify-center text-[#787b86]`} onClick={close}>
        閉じる
      </button>
    </div>
  );
}

function SearchDialog({
  ui,
  patch,
  onClose,
  onSelect,
}: {
  ui: UiState;
  patch: (p: Partial<UiState>) => void;
  onClose: () => void;
  onSelect: (symbol: string, name?: string) => void;
}) {
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(q.trim()), 350);
    return () => window.clearTimeout(id);
  }, [q]);
  const serverSearch = useQuery({
    queryKey: ["search", debounced],
    queryFn: () => api.searchSymbols({ q: debounced }),
    enabled: debounced.length >= 1,
    staleTime: 60_000,
  });
  const local = useMemo(() => {
    const query = q.trim().toLowerCase();
    if (!query) return CATALOG.slice(0, 16);
    return CATALOG.filter(
      (c) =>
        c.name.toLowerCase().includes(query) ||
        c.symbol.toLowerCase().replace(".t", "").includes(query),
    ).slice(0, 12);
  }, [q]);
  const results = useMemo(() => {
    const seen = new Set<string>();
    const out: { symbol: string; name: string; exchange?: string | null }[] = [];
    const codeMatch = /^([0-9]{4}[A-Za-z]?)$/.exec(q.trim());
    if (codeMatch?.[1]) {
      const sym = `${codeMatch[1].toUpperCase()}.T`;
      out.push({ symbol: sym, name: catalogName(sym) ?? `コード ${codeMatch[1].toUpperCase()} を開く` });
      seen.add(sym);
    }
    for (const c of local) {
      if (!seen.has(c.symbol)) {
        out.push(c);
        seen.add(c.symbol);
      }
    }
    for (const r of serverSearch.data?.results ?? []) {
      if (!seen.has(r.symbol)) {
        out.push(r);
        seen.add(r.symbol);
      }
    }
    return out.slice(0, 18);
  }, [local, serverSearch.data, q]);

  const toggleWatch = (symbol: string) => {
    patch({
      watchlist: ui.watchlist.includes(symbol)
        ? ui.watchlist.filter((s) => s !== symbol)
        : [...ui.watchlist, symbol],
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-3 pt-[8dvh]" role="dialog" aria-label="銘柄検索">
      <div className="w-full max-w-[560px] rounded-lg border border-[#363a45] bg-[#1e222d] shadow-2xl">
        <div className="flex items-center gap-2 border-b border-[#2a2e39] px-3 py-2">
          <Search size={17} className="text-[#787b86]" />
          <input
            {...FIELDS.searchSymbols.q}
            autoFocus
            aria-label="銘柄名またはコードで検索"
            className="h-9 flex-1 bg-transparent text-[15px] text-white outline-none placeholder:text-[#787b86]"
            placeholder="銘柄名・コードで検索（例: 村田、6981、トヨタ）"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && results[0]) onSelect(results[0].symbol, results[0].name);
              if (e.key === "Escape") onClose();
            }}
          />
          <button type="button" aria-label="検索を閉じる" className={iconBtn} onClick={onClose}>
            <X size={17} />
          </button>
        </div>
        <div className="max-h-[55dvh] overflow-y-auto p-1.5 thin-scroll">
          {results.length === 0 && (
            <p className="px-3 py-4 text-center text-[13px] text-[#787b86]">
              {serverSearch.isFetching ? "検索中…" : "候補がありません。コード（4桁）でも検索できます。"}
            </p>
          )}
          {results.map((r) => (
            <div key={r.symbol} className="flex items-center rounded hover:bg-[#2a2e39]">
              <button
                type="button"
                className="flex flex-1 items-baseline gap-2 px-2 py-2 text-left"
                onClick={() => onSelect(r.symbol, catalogName(r.symbol) ?? r.name)}
              >
                <span className="num font-semibold text-white">{displayCode(r.symbol)}</span>
                <span className="truncate text-[13px]">{catalogName(r.symbol) ?? r.name}</span>
                {r.exchange && <span className="ml-auto shrink-0 text-[11px] text-[#787b86]">{r.exchange}</span>}
              </button>
              <button
                type="button"
                aria-label={`${r.name} をウォッチリスト${ui.watchlist.includes(r.symbol) ? "から外す" : "に追加"}`}
                className={iconBtn}
                onClick={() => toggleWatch(r.symbol)}
              >
                <Star
                  size={15}
                  className={ui.watchlist.includes(r.symbol) ? "fill-[#ffd600] text-[#ffd600]" : ""}
                />
              </button>
            </div>
          ))}
        </div>
        <p className="border-t border-[#2a2e39] px-3 py-1.5 text-[11px] text-[#787b86]">
          Enterで先頭候補を開く ・ ☆でウォッチリスト追加/削除
        </p>
      </div>
    </div>
  );
}

function ShortcutHelp({ onClose }: { onClose: () => void }) {
  const rows: [string, string][] = [
    ["1〜7", "時間足切替（1分〜月足）"],
    ["[ / ]", "ウォッチリストの前/次の銘柄"],
    ["V / T / H / R / F", "カーソル / トレンドライン / 水平線 / 矩形 / フィボナッチ"],
    ["+ / −", "ズームイン / アウト"],
    ["← / →", "パン（Shiftで大きく）"],
    ["End", "最新バーへ移動"],
    ["Delete", "選択中の描画を削除"],
    ["Esc", "描画キャンセル・メニューを閉じる"],
    ["ホイール", "カーソル位置中心にズーム"],
    ["ドラッグ", "パン（描画ツール時は描画）"],
    ["価格軸ドラッグ", "価格スケール変更（ダブルクリックで自動に戻す）"],
    ["ピンチ", "スマホでズーム"],
  ];
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3" role="dialog" aria-label="ショートカット一覧">
      <div className="w-full max-w-[440px] rounded-lg border border-[#363a45] bg-[#1e222d] p-4 shadow-2xl">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-semibold text-white">キーボードショートカット</h2>
          <button type="button" aria-label="閉じる" className={iconBtn} onClick={onClose}>
            <X size={17} />
          </button>
        </div>
        <table className="w-full text-[13px]">
          <tbody>
            {rows.map(([k, v]) => (
              <tr key={k} className="border-b border-[#2a2e39] last:border-0">
                <td className="num py-1.5 pr-3 font-semibold text-white">{k}</td>
                <td className="py-1.5 text-[#b2b5be]">{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ================= 右パネル =================

interface PanelProps {
  ui: UiState;
  patch: (p: Partial<UiState>) => void;
  quotesMap: Map<string, Quote & { spark: number[] }>;
  quote: Quote | null;
  bars: { t: number; o: number; h: number; l: number; c: number; v: number }[];
  symbolName: string;
  upColor: string;
  downColor: string;
  colorOf: (v: number | null | undefined) => string;
  selectSymbol: (symbol: string, name?: string) => void;
  toast: (text: string, kind?: "info" | "alert" | "error") => void;
  sourceLabel: string;
  asOf: number | null;
  marginData: {
    kind: "stock" | "market" | "unavailable";
    rows: MarginRow[];
    sourceLabel: string;
    basisNote: string;
    asOf: string | null;
    stale: boolean;
    message: string | null;
  } | null;
  marginAnalysis: MarginAnalysis | null;
  marginLoading: boolean;
  marginError: string | null;
  marginLatestMap: Map<
    string,
    { available: boolean; date: string | null; ratio: number | null; buyChangePct: number | null }
  >;
  patchMargin: (p: Partial<MarginSettings>) => void;
  nsData: {
    points: NsPoint[];
    current: {
      ratio: number;
      nikkei: number;
      nikkeiTime: number;
      spx: number;
      spxTime: number;
    };
    sourceLabel: string;
    basisNote: string;
    stale: boolean;
  } | null;
  nsAnalysis: NsAnalysis | null;
  nsLoading: boolean;
  nsError: string | null;
  patchNs: (p: Partial<NsSettings>) => void;
}

function RightPanel(props: PanelProps) {
  const { ui } = props;
  switch (ui.rightTab) {
    case "watch":
      return <WatchPanel {...props} />;
    case "detail":
      return <DetailPanel {...props} />;
    case "margin":
      return <MarginPanel {...props} />;
    case "board":
      return <BoardPanel {...props} />;
    case "alerts":
      return <AlertsPanel {...props} />;
    case "paper":
      return <PaperPanel {...props} />;
  }
}

function Sparkline({ data, color }: { data: number[]; color: string }) {
  if (data.length < 2) return <span className="w-[42px]" />;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const pts = data
    .map((v, i) => `${(i / (data.length - 1)) * 42},${20 - ((v - min) / range) * 18}`)
    .join(" ");
  return (
    <svg width="42" height="22" aria-hidden="true" className="shrink-0">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.3" />
    </svg>
  );
}

function WatchPanel({ ui, patch, quotesMap, colorOf, selectSymbol, toast, marginLatestMap, nsData, nsAnalysis, nsError }: PanelProps) {
  const [filter, setFilter] = useState("");
  const [dragSymbol, setDragSymbol] = useState<string | null>(null);
  const rows = useMemo(() => {
    let list = [...ui.watchlist];
    if (ui.watchSort === "changePct") {
      list.sort(
        (a, b) => (quotesMap.get(b)?.changePct ?? -Infinity) - (quotesMap.get(a)?.changePct ?? -Infinity),
      );
    } else if (ui.watchSort === "code") {
      list.sort((a, b) => a.localeCompare(b));
    }
    const q = filter.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (s) =>
          s.toLowerCase().includes(q) ||
          (catalogName(s) ?? ui.names[s] ?? "").toLowerCase().includes(q),
      );
    }
    return list;
  }, [ui.watchlist, ui.watchSort, ui.names, quotesMap, filter]);

  const move = (from: string, to: string) => {
    if (from === to) return;
    const list = [...ui.watchlist];
    const fi = list.indexOf(from);
    const ti = list.indexOf(to);
    if (fi < 0 || ti < 0) return;
    list.splice(fi, 1);
    list.splice(ti, 0, from);
    patch({ watchlist: list, watchSort: "manual" });
  };

  return (
    <div>
      <div className="flex items-center gap-1.5 border-b border-[#2a2e39] px-2.5 py-2">
        <h2 className="text-[13px] font-semibold text-white">ウォッチリスト</h2>
        <span className="text-[11px] text-[#787b86]">{ui.watchlist.length}銘柄</span>
        <div className="ml-auto flex items-center gap-1">
          <ArrowUpDown size={13} className="text-[#787b86]" />
          <select
            aria-label="ウォッチリストの並び替え"
            className="h-7 rounded border border-[#363a45] bg-[#131722] px-1 text-[12px] text-[#d1d4dc]"
            value={ui.watchSort}
            onChange={(e) => patch({ watchSort: e.target.value as UiState["watchSort"] })}
          >
            <option value="manual">手動順</option>
            <option value="changePct">前日比率順</option>
            <option value="code">コード順</option>
          </select>
        </div>
      </div>
      <div className="border-b border-[#2a2e39] px-2.5 py-1.5">
        <input
          aria-label="ウォッチリスト内検索"
          className={`${inputCls} w-full`}
          placeholder="リスト内検索"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>
      <div className="num grid grid-cols-[1fr_auto] px-2.5 py-1 text-[10px] text-[#787b86]">
        <span>銘柄</span>
        <span>現在値 / 前日比</span>
      </div>
      <ul>
        {rows.map((symbol) => {
          const q = quotesMap.get(symbol);
          const name = catalogName(symbol) ?? ui.names[symbol] ?? q?.name ?? "";
          const selected = symbol === ui.symbol;
          return (
            <li
              key={symbol}
              draggable={ui.watchSort === "manual"}
              onDragStart={() => setDragSymbol(symbol)}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragSymbol && dragSymbol !== symbol) move(dragSymbol, symbol);
              }}
              onDragEnd={() => setDragSymbol(null)}
              className={`group flex items-center gap-1 border-b border-[#2a2e39]/60 px-1.5 py-1.5 ${
                selected ? "bg-[#2962ff]/15" : "hover:bg-[#262b3a]"
              }`}
            >
              <GripVertical size={13} className="shrink-0 cursor-grab text-[#4c525e]" aria-hidden="true" />
              <button
                type="button"
                aria-label={`${name} ${displayCode(symbol)} を表示`}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
                onClick={() => selectSymbol(symbol)}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-white">
                    {displayCode(symbol)}
                    <span className="ml-1.5 font-normal text-[#b2b5be]">{name}</span>
                  </span>
                  <span className="block text-[11px]" style={{ color: colorOf(q?.change) }}>
                    {fmtSigned(q?.change)} ({fmtPct(q?.changePct)})
                  </span>
                  {(() => {
                    const mg = marginLatestMap.get(symbol);
                    if (!mg) return null;
                    if (!mg.available)
                      return <span className="block text-[10px] text-[#4c525e]">信用残 取得不可</span>;
                    return (
                      <span className="block text-[10px] text-[#787b86]">
                        {symbol === "^N225" ? "市場全体 " : ""}倍率{" "}
                        <span style={{ color: MARGIN_COLORS.ratio }}>
                          {mg.ratio !== null ? mg.ratio.toFixed(2) : "—"}倍
                        </span>{" "}
                        買残{" "}
                        <span style={{ color: colorOf(mg.buyChangePct) }}>
                          {fmtPct(mg.buyChangePct)}
                        </span>
                      </span>
                    );
                  })()}
                  {symbol === "^N225" &&
                    (nsData && nsAnalysis ? (
                      <span className="block text-[10px] text-[#787b86]">
                        N/S倍率{" "}
                        <span style={{ color: NS_COLOR }}>
                          {nsData.current.ratio.toFixed(3)}倍
                        </span>{" "}
                        <span style={{ color: colorOf(nsAnalysis.dayChangePct) }}>
                          {fmtPct(nsAnalysis.dayChangePct)}
                        </span>
                      </span>
                    ) : (
                      <span className="block text-[10px] text-[#4c525e]">
                        N/S倍率 {nsError ? "取得不可" : "取得中…"}
                      </span>
                    ))}
                </span>
                <Sparkline data={q?.spark ?? []} color={colorOf(q?.change)} />
                <span className="w-[66px] shrink-0 text-right text-[13px] font-medium text-white">
                  {fmtPrice(q?.price)}
                </span>
              </button>
              <button
                type="button"
                aria-label={`${name} をウォッチリストから削除`}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-[#787b86] opacity-0 hover:bg-[#2a2e39] hover:text-white focus:opacity-100 group-hover:opacity-100"
                onClick={() => {
                  patch({ watchlist: ui.watchlist.filter((s) => s !== symbol) });
                  toast(`${name} をウォッチリストから削除しました`);
                }}
              >
                <X size={13} />
              </button>
            </li>
          );
        })}
      </ul>
      {rows.length === 0 && (
        <p className="px-3 py-4 text-center text-[12px] text-[#787b86]">該当銘柄がありません</p>
      )}
      {!ui.watchlist.includes(ui.symbol) && (
        <button
          type="button"
          className="m-2.5 flex w-[calc(100%-20px)] items-center justify-center gap-1.5 rounded border border-[#363a45] py-2 text-[13px] hover:bg-[#2a2e39]"
          onClick={() => patch({ watchlist: [...ui.watchlist, ui.symbol] })}
        >
          <Plus size={14} /> 表示中の銘柄を追加
        </button>
      )}
      <p className="px-2.5 py-2 text-[11px] leading-relaxed text-[#787b86]">
        行をドラッグで並び替え（手動順）。価格は遅延データです。
      </p>
    </div>
  );
}

function StatRow({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="flex items-baseline justify-between border-b border-[#2a2e39]/60 py-1.5">
      <span className="text-[12px] text-[#787b86]">{label}</span>
      <span className="num text-[13px] font-medium" style={{ color: color ?? "#fff" }}>
        {value}
      </span>
    </div>
  );
}

function DetailPanel({ ui, patch, quote, bars, symbolName, colorOf, sourceLabel, asOf, toast, marginData, marginAnalysis }: PanelProps) {
  const last = bars[bars.length - 1];
  const periodHi = bars.length ? Math.max(...bars.map((b) => b.h)) : null;
  const periodLo = bars.length ? Math.min(...bars.map((b) => b.l)) : null;
  const avgVol =
    bars.length >= 20 ? bars.slice(-20).reduce((s, b) => s + b.v, 0) / 20 : null;
  const rsiVals = useMemo(() => rsi(bars.map((b) => b.c), 14), [bars]);
  const rsiNow = rsiVals[rsiVals.length - 1];
  const w52Pos =
    quote?.price != null && quote.week52High != null && quote.week52Low != null && quote.week52High > quote.week52Low
      ? ((quote.price - quote.week52Low) / (quote.week52High - quote.week52Low)) * 100
      : null;
  const inWatch = ui.watchlist.includes(ui.symbol);
  return (
    <div className="px-3 py-2.5">
      <h2 className="text-[15px] font-semibold text-white">
        {symbolName}
        <span className="num ml-2 text-[13px] font-normal text-[#787b86]">{displayCode(ui.symbol)}</span>
      </h2>
      <p className="text-[11px] text-[#787b86]">{quote?.exchange ?? "東京証券取引所"} ・ {quote?.currency ?? "JPY"}</p>
      <div className="num mt-2 flex items-baseline gap-2">
        <span className="text-[26px] font-semibold leading-none text-white">{fmtPrice(quote?.price)}</span>
        <span className="text-[13px]" style={{ color: colorOf(quote?.change) }}>
          {fmtSigned(quote?.change)} ({fmtPct(quote?.changePct)})
        </span>
      </div>
      <div className="mt-2 flex gap-1.5">
        <button
          type="button"
          className="flex flex-1 items-center justify-center gap-1 rounded border border-[#363a45] py-1.5 text-[12px] hover:bg-[#2a2e39]"
          onClick={() => {
            patch({
              watchlist: inWatch
                ? ui.watchlist.filter((s) => s !== ui.symbol)
                : [...ui.watchlist, ui.symbol],
            });
            toast(inWatch ? "ウォッチリストから削除しました" : "ウォッチリストに追加しました");
          }}
        >
          <Star size={13} className={inWatch ? "fill-[#ffd600] text-[#ffd600]" : ""} />
          {inWatch ? "ウォッチ中" : "ウォッチ追加"}
        </button>
        <button
          type="button"
          className="flex flex-1 items-center justify-center gap-1 rounded border border-[#363a45] py-1.5 text-[12px] hover:bg-[#2a2e39]"
          onClick={() => patch({ rightTab: "alerts" })}
        >
          <Bell size={13} /> アラート
        </button>
        <button
          type="button"
          className="flex flex-1 items-center justify-center gap-1 rounded bg-[#2962ff] py-1.5 text-[12px] font-medium text-white hover:bg-[#1e53e5]"
          onClick={() => patch({ rightTab: "paper" })}
        >
          <Wallet size={13} /> ペーパー注文
        </button>
      </div>

      <div className="mt-3">
        <StatRow label="始値（当日）" value={fmtPrice(last?.o)} />
        <StatRow label="高値（当日）" value={fmtPrice(quote?.dayHigh ?? last?.h)} />
        <StatRow label="安値（当日）" value={fmtPrice(quote?.dayLow ?? last?.l)} />
        <StatRow label="前日終値" value={fmtPrice(quote?.prevClose)} />
        <StatRow label="出来高（当日）" value={fmtVolume(quote?.volume ?? last?.v)} />
        <StatRow label="平均出来高（直近20本）" value={fmtVolume(avgVol)} />
        <StatRow label="表示期間 高値" value={fmtPrice(periodHi)} />
        <StatRow label="表示期間 安値" value={fmtPrice(periodLo)} />
        <StatRow
          label="RSI(14) 現在値"
          value={rsiNow !== null && rsiNow !== undefined ? rsiNow.toFixed(1) : "—"}
          color={rsiNow !== null && rsiNow !== undefined ? (rsiNow >= 70 ? RED : rsiNow <= 30 ? GREEN : "#fff") : undefined}
        />
      </div>

      {quote?.week52High != null && quote?.week52Low != null && (
        <div className="mt-3">
          <div className="flex justify-between text-[11px] text-[#787b86]">
            <span>52週安値 {fmtPrice(quote.week52Low)}</span>
            <span>52週高値 {fmtPrice(quote.week52High)}</span>
          </div>
          <div className="relative mt-1 h-1.5 rounded bg-[#2a2e39]">
            {w52Pos !== null && (
              <div
                className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#131722] bg-[#2962ff]"
                style={{ left: `${Math.max(0, Math.min(100, w52Pos))}%` }}
              />
            )}
          </div>
        </div>
      )}

      <div className="mt-4 rounded border border-[#2a2e39] p-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-[12px] font-semibold text-white">
            信用需給{marginData?.kind === "market" ? "（市場全体）" : ""}
          </h3>
          <button
            type="button"
            className="text-[11px] text-[#5b8cff] hover:underline"
            onClick={() => patch({ rightTab: "margin" })}
          >
            詳しく見る
          </button>
        </div>
        {marginAnalysis ? (
          <div className="num mt-1.5 grid grid-cols-3 gap-2 text-center">
            <div>
              <div className="text-[10px] text-[#787b86]">信用倍率</div>
              <div className="text-[14px] font-semibold" style={{ color: MARGIN_COLORS.ratio }}>
                {marginAnalysis.latest.ratio !== null
                  ? `${marginAnalysis.latest.ratio.toFixed(2)}倍`
                  : "—"}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#787b86]">買い残</div>
              <div className="text-[14px] font-semibold" style={{ color: MARGIN_COLORS.buy }}>
                {fmtShares(marginAnalysis.latest.buy)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#787b86]">需給判定</div>
              <div className="text-[13px] font-semibold text-white">{marginAnalysis.verdict}</div>
            </div>
          </div>
        ) : (
          <p className="mt-1 text-[11px] text-[#787b86]">
            {marginData?.message ?? "信用残を取得中…"}
          </p>
        )}
        {marginData?.asOf && (
          <p className="mt-1 text-[10px] text-[#787b86]">{marginData.asOf} 申込分（週次）</p>
        )}
      </div>

      <p className="mt-4 text-[11px] leading-relaxed text-[#787b86]">
        取得元: {sourceLabel || "—"}
        {asOf && (
          <>
            <br />
            基準時刻: {fmtDateTimeJst(asOf)} JST（遅延データ）
          </>
        )}
      </p>
    </div>
  );
}

function NsCard({ ui, colorOf, nsData, nsAnalysis, nsLoading, nsError, patchNs }: PanelProps) {
  const [helpOpen, setHelpOpen] = useState(false);
  const a = nsAnalysis;
  const cur = nsData?.current;
  const dateMismatch =
    a !== null && a.latest.nikkeiDate !== a.latest.spxDate;
  return (
    <section
      aria-label="N/S倍率"
      className="mb-3 rounded border border-[#363a45] p-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[12px] font-semibold text-white">
          N/S倍率
          <span className="ml-1.5 text-[11px] font-normal text-[#787b86]">
            日経平均 ÷ S&P 500（市場全体・日次）
          </span>
        </h3>
        <label className="flex shrink-0 cursor-pointer items-center gap-1 text-[11px] text-[#787b86]">
          ペイン
          <input
            type="checkbox"
            aria-label="N/S倍率ペインを表示"
            checked={ui.settings.ns.enabled}
            onChange={(e) => patchNs({ enabled: e.target.checked })}
            className="h-4 w-4 accent-[#2962ff]"
          />
        </label>
      </div>

      {nsError && !nsData && (
        <p className="mt-2 rounded bg-[#f23645]/15 px-2 py-1.5 text-[12px] leading-relaxed text-[#ff8a94]">
          N/S倍率は取得不可です: {nsError}
        </p>
      )}
      {!nsData && !nsError && (
        <p className="py-3 text-center text-[12px] text-[#787b86]">N/S倍率を取得中…</p>
      )}

      {nsData && cur && a && (
        <>
          <div className="num mt-1.5 flex flex-wrap items-baseline gap-x-2">
            <span className="text-[24px] font-semibold leading-none" style={{ color: NS_COLOR }}>
              {cur.ratio.toFixed(3)}
              <span className="text-[13px]">倍</span>
            </span>
            <span className="text-[12px]" style={{ color: colorOf(a.dayChange) }}>
              前日比 {a.dayChange !== null ? `${a.dayChange > 0 ? "+" : ""}${a.dayChange.toFixed(3)}` : "—"} (
              {fmtPct(a.dayChangePct)})
            </span>
            {nsData.stale && (
              <span className="text-[10px] text-[#ffcc80]">キャッシュ表示中（更新失敗）</span>
            )}
            {nsLoading && <span className="text-[10px] text-[#787b86]">更新中…</span>}
          </div>

          <div className="num mt-2 space-y-0.5 text-[11px] leading-relaxed text-[#b2b5be]">
            <p>
              計算式: 日経平均{" "}
              {cur.nikkei.toLocaleString("ja-JP", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{" "}
              ÷ S&P 500{" "}
              {cur.spx.toLocaleString("ja-JP", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ={" "}
              <span style={{ color: NS_COLOR }}>{cur.ratio.toFixed(3)}倍</span>
            </p>
            <p className="text-[#787b86]">
              日経平均の基準: {fmtDateTimeJst(cur.nikkeiTime)} JST（{a.latest.nikkeiDate}）
              <br />
              S&P 500の基準: {fmtDateTimeJst(cur.spxTime)} JST（米国 {a.latest.spxDate}）
            </p>
            {dateMismatch && (
              <p className="text-[#ffcc80]">
                ※ 両市場の取引日がずれています（日経 {a.latest.nikkeiDate} / 米国 {a.latest.spxDate}
                ）。同時刻の比較ではありません。
              </p>
            )}
          </div>

          <div className="mt-2">
            <StatRow label="1週変化" value={fmtPct(a.weekChangePct)} color={colorOf(a.weekChangePct)} />
            <StatRow label="1か月変化" value={fmtPct(a.monthChangePct)} color={colorOf(a.monthChangePct)} />
            <StatRow label="3か月変化" value={fmtPct(a.quarterChangePct)} color={colorOf(a.quarterChangePct)} />
            <StatRow
              label="25日移動平均"
              value={
                a.ma25 !== null
                  ? `${a.ma25.toFixed(3)}倍（乖離 ${fmtPct(a.ma25DiffPct)}・${(a.ma25DiffPct ?? 0) >= 0 ? "平均より上" : "平均より下"}）`
                  : "—"
              }
              color={NS_MA_COLOR}
            />
            <StatRow
              label="直近3か月 高値 / 安値"
              value={`${a.range3mHigh.toFixed(3)}（${a.range3mHighDate.slice(5).replace("-", "/")}）/ ${a.range3mLow.toFixed(3)}（${a.range3mLowDate.slice(5).replace("-", "/")}）`}
            />
            <StatRow
              label="直近1年 高値 / 安値"
              value={`${a.range1yHigh.toFixed(3)} / ${a.range1yLow.toFixed(3)}`}
            />
          </div>

          {a.range3mPosPct !== null && (
            <div className="mt-2">
              <div className="flex justify-between text-[10px] text-[#787b86]">
                <span>3か月安値 {a.range3mLow.toFixed(2)}</span>
                <span>レンジ内位置 {a.range3mPosPct.toFixed(0)}%</span>
                <span>3か月高値 {a.range3mHigh.toFixed(2)}</span>
              </div>
              <div className="relative mt-1 h-1.5 rounded bg-[#2a2e39]">
                <div
                  className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#131722]"
                  style={{
                    left: `${Math.max(0, Math.min(100, a.range3mPosPct))}%`,
                    background: NS_COLOR,
                  }}
                />
              </div>
            </div>
          )}

          <p className="mt-2 text-[10px] leading-relaxed text-[#787b86]">
            履歴: {nsData.points[0]?.date} 〜 {a.latest.date}（日次 {nsData.points.length}点）
            <br />
            取得元: {nsData.sourceLabel}。{nsData.basisNote}。
          </p>
        </>
      )}

      <button
        type="button"
        aria-expanded={helpOpen}
        className="mt-2 flex items-center gap-1 text-[11px] text-[#5b8cff] hover:underline"
        onClick={() => setHelpOpen(!helpOpen)}
      >
        <Info size={12} /> N/S倍率の読み方と対応付けルール
      </button>
      {helpOpen && (
        <div className="mt-1.5 space-y-1.5 text-[11px] leading-relaxed text-[#b2b5be]">
          <p>
            <strong className="text-white">読み方:</strong>{" "}
            上昇は日経平均がS&P 500より相対的に強い（日本株優位）、下落は相対的に弱い（米国株優位）ことを示します。水準そのものより、25日移動平均との位置や直近高安に対する位置、変化の向きで読みます。
          </p>
          <p>
            <strong className="text-white">対応付けルール:</strong>{" "}
            日経平均とS&P 500の日足終値を、各市場の現地日付（日本時間／米国東部時間）で対応付けます。片方が休場の日は、直近の確定終値を繰り越して計算します。日本と米国は取引時間がずれるため、同時刻の比較ではありません。最新日は現在値（遅延あり）ベースです。
          </p>
          <p>
            <strong className="text-white">時間足:</strong>{" "}
            日次指標です。分足では階段状に表示し、存在しない分足の変化は作りません。週足・月足でも集計せず、日次系列をそのまま時間軸に重ねます。
          </p>
          <p>
            <strong className="text-white">注意:</strong>{" "}
            為替（円安は日経平均を押し上げやすい）や指数構成（日経平均は値がさ株の影響が大きい）の違いが倍率に混ざります。単独で売買判断せず、信用需給や価格の形と合わせて見てください。投資助言ではありません。
          </p>
        </div>
      )}
    </section>
  );
}

function MarginPanel(props: PanelProps) {
  const {
    ui,
    patch,
    symbolName,
    colorOf,
    marginData,
    marginAnalysis,
    marginLoading,
    marginError,
    patchMargin,
  } = props;
  const [helpOpen, setHelpOpen] = useState(false);
  const mg = ui.settings.margin;
  const a = marginAnalysis;
  const verdictColor =
    a?.verdict === "買い残増加警戒" || a?.verdict === "戻り売り警戒"
      ? "#ff8a94"
      : a?.verdict === "整理進行" || a?.verdict === "比較的軽い"
        ? "#26c6a2"
        : "#d1d4dc";
  const futureProjections = (a?.projections ?? []).filter((p) => p.future).slice(0, 8);
  const maxProjection = Math.max(...futureProjections.map((p) => p.amount), 1);
  const recentRows = [...(marginData?.rows ?? [])].reverse().slice(0, 8);

  return (
    <div className="px-3 py-2.5">
      <h2 className="text-[13px] font-semibold text-white">
        信用需給 — {symbolName}
        {marginData?.kind === "market" && (
          <span className="ml-1.5 text-[11px] font-normal text-[#787b86]">市場全体（二市場合計）</span>
        )}
      </h2>

      <NsCard {...props} />

      {marginError && !marginData && (
        <p className="mt-2 rounded bg-[#f23645]/15 px-2 py-1.5 text-[12px] text-[#ff8a94]">
          取得エラー: {marginError}
        </p>
      )}
      {!marginData && !marginError && (
        <p className="py-4 text-center text-[12px] text-[#787b86]">信用残を取得中…</p>
      )}
      {marginData && marginData.kind === "unavailable" && (
        <p className="mt-2 rounded bg-[#ff9800]/10 px-2 py-1.5 text-[12px] leading-relaxed text-[#ffcc80]">
          {marginData.message ?? "この銘柄の信用残は取得不可です。"}
        </p>
      )}

      {a && marginData && (
        <>
          <p className="mt-0.5 text-[11px] text-[#787b86]">
            {a.latest.date} 申込分（週次）{marginData.stale ? " ・ キャッシュ表示中（更新失敗）" : ""}
            {marginLoading ? " ・ 更新中…" : ""}
          </p>

          <div className="num mt-2 grid grid-cols-3 gap-2 text-center">
            <div className="rounded bg-[#262b3a] px-1 py-2">
              <div className="text-[10px] text-[#787b86]">信用倍率</div>
              <div className="text-[16px] font-semibold" style={{ color: MARGIN_COLORS.ratio }}>
                {a.latest.ratio !== null ? `${a.latest.ratio.toFixed(2)}倍` : "—"}
              </div>
              <div className="text-[10px] text-[#787b86]">
                前回 {a.prev?.ratio !== null && a.prev?.ratio !== undefined ? `${a.prev.ratio.toFixed(2)}倍` : "—"}
              </div>
            </div>
            <div className="rounded bg-[#262b3a] px-1 py-2">
              <div className="text-[10px] text-[#787b86]">買い残</div>
              <div className="text-[15px] font-semibold" style={{ color: MARGIN_COLORS.buy }}>
                {fmtShares(a.latest.buy)}
              </div>
              <div className="text-[10px]" style={{ color: colorOf(a.buyChangePct) }}>
                {fmtSharesSigned(a.latest.buyChange)} ({fmtPct(a.buyChangePct)})
              </div>
            </div>
            <div className="rounded bg-[#262b3a] px-1 py-2">
              <div className="text-[10px] text-[#787b86]">売り残</div>
              <div className="text-[15px] font-semibold" style={{ color: MARGIN_COLORS.sell }}>
                {fmtShares(a.latest.sell)}
              </div>
              <div className="text-[10px]" style={{ color: colorOf(a.sellChangePct) }}>
                {fmtSharesSigned(a.latest.sellChange)} ({fmtPct(a.sellChangePct)})
              </div>
            </div>
          </div>

          <div className="mt-2.5">
            <StatRow
              label="買い残 4週変化"
              value={fmtPct(a.buy4wPct)}
              color={colorOf(a.buy4wPct)}
            />
            <StatRow
              label="売り残 4週変化"
              value={fmtPct(a.sell4wPct)}
              color={colorOf(a.sell4wPct)}
            />
            <StatRow
              label="価格 4週変化（申込日終値）"
              value={fmtPct(a.price4wPct)}
              color={colorOf(a.price4wPct)}
            />
            <StatRow
              label="買い残 回転日数（÷20日平均出来高）"
              value={a.turnoverDays !== null ? `${a.turnoverDays.toFixed(1)}日` : "—"}
            />
            {a.latest.buyStd !== null || a.latest.buyNeg !== null ? (
              <>
                <StatRow label="制度信用 買い残" value={fmtShares(a.latest.buyStd)} />
                <StatRow label="一般信用 買い残" value={fmtShares(a.latest.buyNeg)} />
                <StatRow label="制度信用 売り残" value={fmtShares(a.latest.sellStd)} />
                <StatRow label="一般信用 売り残" value={fmtShares(a.latest.sellNeg)} />
              </>
            ) : (
              <p className="border-b border-[#2a2e39]/60 py-1.5 text-[11px] leading-relaxed text-[#787b86]">
                制度信用／一般信用の内訳は、銘柄別では取得不可です（JPX日次公表PDFのみに掲載され、機械可読な時系列がありません）。倍率は合計ベースです。
              </p>
            )}
          </div>

          <div className="mt-3 rounded border border-[#363a45] p-2.5">
            <div className="flex items-baseline justify-between">
              <span className="text-[11px] text-[#787b86]">需給判定（目安）</span>
              <span className="text-[15px] font-semibold" style={{ color: verdictColor }}>
                {a.verdict}
              </span>
            </div>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] leading-relaxed text-[#b2b5be]">
              {a.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </div>

          <h3 className="mt-4 text-[12px] font-semibold text-white">
            期日売り圧力（推定）
          </h3>
          <p className="num mt-0.5 text-[11px] text-[#787b86]">
            今後4週の期日接近量:{" "}
            <span className="text-[#ff8a94]">{fmtShares(a.deadlineNext4w)}</span>
            {a.deadlineNext4wPct !== null && `（買い残の${a.deadlineNext4wPct.toFixed(0)}%）`}
          </p>
          {futureProjections.length > 0 ? (
            <div className="num mt-1.5 space-y-1">
              {futureProjections.map((p) => (
                <div key={p.date} className="flex items-center gap-2 text-[11px]">
                  <span className="w-[86px] shrink-0 text-[#787b86]">{p.date} 頃</span>
                  <span className="relative h-3 flex-1 rounded-sm bg-[#262b3a]">
                    <span
                      className="absolute left-0 top-0 h-full rounded-sm"
                      style={{
                        width: `${(p.amount / maxProjection) * 100}%`,
                        background: "rgba(242,54,69,0.55)",
                      }}
                    />
                  </span>
                  <span className="w-[76px] shrink-0 text-right text-[#d1d4dc]">
                    {fmtShares(p.amount)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-1 text-[11px] text-[#787b86]">
              直近26週に買い残の純増がなく、投影できる期日圧力はありません。
            </p>
          )}
          <p className="mt-1.5 text-[10px] leading-relaxed text-[#787b86]">
            制度信用の約6か月（26週）期日を前提に、過去の買い残純増分を26週後へ投影した推定です。一般信用（期日なし・長期）や期日前の返済は分からないため、実際の期日売りはこれより小さくなります。
          </p>

          <h3 className="mt-4 text-[12px] font-semibold text-white">直近の推移</h3>
          <div className="num mt-1 text-[11px]">
            <div className="grid grid-cols-[74px_1fr_1fr_52px] gap-1 pb-1 text-[10px] text-[#787b86]">
              <span>申込日</span>
              <span className="text-right">買残</span>
              <span className="text-right">売残</span>
              <span className="text-right">倍率</span>
            </div>
            {recentRows.map((r) => (
              <div
                key={r.date}
                className="grid grid-cols-[74px_1fr_1fr_52px] gap-1 border-b border-[#2a2e39]/50 py-[3px]"
              >
                <span className="text-[#787b86]">{r.date.slice(2)}</span>
                <span className="text-right" style={{ color: MARGIN_COLORS.buy }}>
                  {fmtShares(r.buy)}
                </span>
                <span className="text-right" style={{ color: MARGIN_COLORS.sell }}>
                  {fmtShares(r.sell)}
                </span>
                <span className="text-right" style={{ color: MARGIN_COLORS.ratio }}>
                  {r.ratio !== null ? r.ratio.toFixed(2) : "—"}
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="mt-4 rounded border border-[#2a2e39] p-2.5">
        <h3 className="text-[12px] font-semibold text-white">チャート下ペイン</h3>
        <ToggleRow
          label="信用需給ペインを表示"
          checked={mg.enabled}
          onChange={(v) => patchMargin({ enabled: v })}
        />
        {mg.enabled && (
          <>
            <ToggleRow label="買い残" checked={mg.showBuy} onChange={(v) => patchMargin({ showBuy: v })} />
            <ToggleRow label="売り残" checked={mg.showSell} onChange={(v) => patchMargin({ showSell: v })} />
            <ToggleRow label="信用倍率" checked={mg.showRatio} onChange={(v) => patchMargin({ showRatio: v })} />
            <ToggleRow
              label="期日売り圧力（推定）"
              checked={mg.showDeadline}
              onChange={(v) => patchMargin({ showDeadline: v })}
            />
          </>
        )}
        <button
          type="button"
          className="mt-1 text-[11px] text-[#5b8cff] hover:underline"
          onClick={() => patch({ rightTab: "watch" })}
        >
          ウォッチリストで倍率を一覧する
        </button>
      </div>

      <button
        type="button"
        aria-expanded={helpOpen}
        className="mt-3 flex items-center gap-1 text-[12px] text-[#5b8cff] hover:underline"
        onClick={() => setHelpOpen(!helpOpen)}
      >
        <Info size={13} /> 判定ロジックとデータの説明
      </button>
      {helpOpen && (
        <div className="mt-1.5 space-y-1.5 text-[11px] leading-relaxed text-[#b2b5be]">
          <p>
            <strong className="text-white">データ:</strong>{" "}
            {marginData
              ? `${marginData.sourceLabel}。${marginData.basisNote}。`
              : "週次・申込日基準です。"}{" "}
            信用残は週次公表のため、日足未満の時間足でも階段状に表示し、分足の変化は作りません。最新申込分は原則として翌週に公表されます。
          </p>
          <p>
            <strong className="text-white">回転日数:</strong>{" "}
            買い残 ÷ 直近20営業日の平均出来高。大きいほど、買い残の整理に時間がかかる目安です。
          </p>
          <p>
            <strong className="text-white">判定（優先順）:</strong>
          </p>
          <ul className="list-disc space-y-0.5 pl-4">
            <li>買い残増加警戒: 価格4週変化がマイナスで、買い残が4週で+3%超増加</li>
            <li>整理進行: 買い残が4週で-3%超減少し、価格が-2%以内（戻りでの整理）</li>
            <li>戻り売り警戒: 倍率5倍以上で買い残が4週-1%未満しか減っていない、または今後4週の期日接近量（推定）が買い残の15%以上</li>
            <li>比較的軽い: 倍率3倍未満かつ回転日数5日未満</li>
            <li>上記以外は中立</li>
          </ul>
          <p>
            閾値は需給を読むための目安であり、投資助言ではありません。信用倍率は売り残が小さい銘柄では大きく振れるため、買い残の水準・回転日数と合わせて見てください。
          </p>
        </div>
      )}

      {marginData && (
        <p className="mt-3 text-[10px] leading-relaxed text-[#787b86]">
          取得元: {marginData.sourceLabel}
          <br />
          {marginData.basisNote}
          {marginData.rows.length > 0 && ` ・ 時系列 ${marginData.rows.length}週分`}
        </p>
      )}
    </div>
  );
}

function BoardPanel({ ui, quote, bars, symbolName, upColor, downColor, colorOf }: PanelProps) {
  const price = quote?.price ?? bars[bars.length - 1]?.c ?? null;
  const book = useMemo(() => {
    if (price === null) return null;
    const tick = tickSize(price);
    // 決定的な疑似数量（銘柄と価格帯で固定）
    let seed = 0;
    for (const ch of ui.symbol) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    seed = (seed ^ Math.floor(price / tick)) >>> 0;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const asks = Array.from({ length: 10 }, (_, i) => ({
      price: price + tick * (10 - i),
      qty: Math.round((rand() * 900 + 10) / 10) * 100,
    }));
    const bids = Array.from({ length: 10 }, (_, i) => ({
      price: price - tick * (i + 1),
      qty: Math.round((rand() * 900 + 10) / 10) * 100,
    }));
    return { asks, bids, tick };
  }, [price, ui.symbol]);
  const prints = bars.slice(-20).reverse();
  const maxQty = book ? Math.max(...book.asks.map((a) => a.qty), ...book.bids.map((b) => b.qty)) : 1;
  return (
    <div className="px-3 py-2.5">
      <h2 className="text-[13px] font-semibold text-white">板・歩み値 — {symbolName}</h2>
      <p className="mt-1 rounded bg-[#ff9800]/10 px-2 py-1 text-[11px] leading-relaxed text-[#ffcc80]">
        板は現在値を中心に生成したシミュレーション表示です（実板ではありません）。歩み値は直近バーの終値推移です。
      </p>
      {book && price !== null ? (
        <div className="num mt-2 text-[12px]">
          <div className="grid grid-cols-[1fr_auto_auto] gap-2 pb-1 text-[10px] text-[#787b86]">
            <span>気配値</span>
            <span>数量（株）</span>
            <span className="w-10" />
          </div>
          {book.asks.map((a) => (
            <div key={`a${a.price}`} className="relative grid grid-cols-[1fr_auto_auto] items-center gap-2 py-[2px]">
              <span style={{ color: downColor }}>{fmtPrice(a.price)}</span>
              <span className="text-[#d1d4dc]">{a.qty.toLocaleString("ja-JP")}</span>
              <span className="relative h-3 w-10">
                <span
                  className="absolute right-0 top-0 h-full rounded-sm"
                  style={{ width: `${(a.qty / maxQty) * 100}%`, background: `${downColor}55` }}
                />
              </span>
            </div>
          ))}
          <div className="my-1 flex items-baseline justify-between border-y border-[#363a45] py-1">
            <span className="text-[11px] text-[#787b86]">現在値</span>
            <span className="text-[15px] font-semibold" style={{ color: colorOf(quote?.change) }}>
              {fmtPrice(price)}
            </span>
            <span className="text-[11px]" style={{ color: colorOf(quote?.change) }}>
              {fmtPct(quote?.changePct)}
            </span>
          </div>
          {book.bids.map((b) => (
            <div key={`b${b.price}`} className="relative grid grid-cols-[1fr_auto_auto] items-center gap-2 py-[2px]">
              <span style={{ color: upColor }}>{fmtPrice(b.price)}</span>
              <span className="text-[#d1d4dc]">{b.qty.toLocaleString("ja-JP")}</span>
              <span className="relative h-3 w-10">
                <span
                  className="absolute right-0 top-0 h-full rounded-sm"
                  style={{ width: `${(b.qty / maxQty) * 100}%`, background: `${upColor}55` }}
                />
              </span>
            </div>
          ))}
          <p className="mt-1 text-[10px] text-[#787b86]">呼値（概算）: {book.tick}円</p>
        </div>
      ) : (
        <p className="py-4 text-center text-[12px] text-[#787b86]">価格データがありません</p>
      )}

      <h3 className="mt-4 text-[12px] font-semibold text-white">歩み値（直近バーの終値）</h3>
      <div className="num mt-1 text-[12px]">
        <div className="grid grid-cols-[auto_1fr_auto] gap-2 pb-1 text-[10px] text-[#787b86]">
          <span>時刻</span>
          <span className="text-right">価格</span>
          <span className="w-16 text-right">出来高</span>
        </div>
        {prints.map((b, i) => {
          const prev = prints[i + 1];
          const col = prev ? colorOf(b.c - prev.c) : "#d1d4dc";
          const jp = new Date(b.t + 9 * 3600_000);
          const time =
            ui.tf === "1d" || ui.tf === "1w" || ui.tf === "1mo"
              ? `${jp.getUTCFullYear()}/${jp.getUTCMonth() + 1}/${jp.getUTCDate()}`
              : `${String(jp.getUTCHours()).padStart(2, "0")}:${String(jp.getUTCMinutes()).padStart(2, "0")}`;
          return (
            <div key={b.t} className="grid grid-cols-[auto_1fr_auto] gap-2 border-b border-[#2a2e39]/50 py-[3px]">
              <span className="text-[#787b86]">{time}</span>
              <span className="text-right font-medium" style={{ color: col }}>
                {fmtPrice(b.c)}
              </span>
              <span className="w-16 text-right text-[#b2b5be]">{fmtVolume(b.v)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AlertsPanel({ ui, patch, quote, symbolName, toast, selectSymbol }: PanelProps) {
  const [priceInput, setPriceInput] = useState("");
  const current = quote?.price ?? null;
  const add = () => {
    const price = Number(priceInput.replace(/,/g, ""));
    if (!Number.isFinite(price) || price <= 0) {
      toast("アラート価格を正しく入力してください", "error");
      return;
    }
    const cond: AlertCfg["cond"] = current !== null && price < current ? "below" : "above";
    const alert: AlertCfg = {
      id: uid(),
      symbol: ui.symbol,
      price,
      cond,
      active: true,
      triggeredAt: null,
      createdAt: Date.now(),
    };
    patch({ alerts: [alert, ...ui.alerts] });
    setPriceInput("");
    toast(
      `${symbolName} が ${fmtPrice(price)}円を${cond === "above" ? "上回ったら" : "下回ったら"}通知します`,
    );
  };
  return (
    <div className="px-3 py-2.5">
      <h2 className="text-[13px] font-semibold text-white">価格アラート</h2>
      <p className="mt-0.5 text-[11px] text-[#787b86]">
        {symbolName}（現在 {fmtPrice(current)}円）— 遅延データで判定します
      </p>
      <div className="mt-2 flex gap-1.5">
        <input
          aria-label="アラート価格（円）"
          className={`${inputCls} num flex-1`}
          inputMode="decimal"
          placeholder={current !== null ? `例: ${fmtPrice(Math.round(current * 1.05))}` : "価格（円）"}
          value={priceInput}
          onChange={(e) => setPriceInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
        />
        <button
          type="button"
          className="rounded bg-[#2962ff] px-3 text-[13px] font-medium text-white hover:bg-[#1e53e5]"
          onClick={add}
        >
          追加
        </button>
      </div>
      <div className="mt-2 flex gap-1.5">
        {[0.95, 0.98, 1.02, 1.05].map((r) => (
          <button
            key={r}
            type="button"
            className="flex-1 rounded border border-[#363a45] py-1 text-[11px] hover:bg-[#2a2e39]"
            disabled={current === null}
            onClick={() => current !== null && setPriceInput(String(Math.round(current * r)))}
          >
            {r < 1 ? `${Math.round((1 - r) * 100)}%安` : `${Math.round((r - 1) * 100)}%高`}
          </button>
        ))}
      </div>

      <ul className="mt-3">
        {ui.alerts.map((a) => {
          const name = catalogName(a.symbol) ?? ui.names[a.symbol] ?? displayCode(a.symbol);
          return (
            <li
              key={a.id}
              className="flex items-center gap-2 border-b border-[#2a2e39]/60 py-2 text-[12px]"
            >
              <Bell size={14} className={a.active ? "text-[#ff9800]" : "text-[#4c525e]"} />
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                onClick={() => selectSymbol(a.symbol)}
                aria-label={`${name} のチャートを表示`}
              >
                <span className="block truncate text-white">
                  {name} <span className="num">{fmtPrice(a.price)}円</span>
                  {a.cond === "above" ? " 以上" : " 以下"}
                </span>
                <span className="block text-[11px] text-[#787b86]">
                  {a.active
                    ? "待機中"
                    : a.triggeredAt
                      ? `発動済み ${fmtDateTimeJst(a.triggeredAt)}`
                      : "停止中"}
                </span>
              </button>
              <button
                type="button"
                aria-label={`アラートを${a.active ? "停止" : "再開"}`}
                className="rounded border border-[#363a45] px-2 py-1 text-[11px] hover:bg-[#2a2e39]"
                onClick={() =>
                  patch({
                    alerts: ui.alerts.map((x) =>
                      x.id === a.id ? { ...x, active: !x.active, triggeredAt: null } : x,
                    ),
                  })
                }
              >
                {a.active ? "停止" : "再開"}
              </button>
              <button
                type="button"
                aria-label="アラートを削除"
                className={iconBtn}
                onClick={() => patch({ alerts: ui.alerts.filter((x) => x.id !== a.id) })}
              >
                <Trash2 size={14} />
              </button>
            </li>
          );
        })}
      </ul>
      {ui.alerts.length === 0 && (
        <p className="py-4 text-center text-[12px] text-[#787b86]">
          アラートはまだありません。価格を入力して追加してください。
        </p>
      )}
    </div>
  );
}

function PaperPanel({ ui, patch, quote, quotesMap, symbolName, colorOf, toast, selectSymbol }: PanelProps) {
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [qtyInput, setQtyInput] = useState("100");
  const [confirmReset, setConfirmReset] = useState(false);
  const price = quote?.price ?? null;
  const qty = Math.floor(Number(qtyInput) || 0);
  const isIndex = ui.symbol.startsWith("^");
  const position = ui.paper.positions.find((p) => p.symbol === ui.symbol);
  const amount = price !== null && qty > 0 ? price * qty : 0;

  const equity = useMemo(() => {
    let posValue = 0;
    let posCost = 0;
    for (const p of ui.paper.positions) {
      const pr = quotesMap.get(p.symbol)?.price ?? p.avgCost;
      posValue += pr * p.qty;
      posCost += p.avgCost * p.qty;
    }
    return { total: ui.paper.cash + posValue, posValue, unrealized: posValue - posCost };
  }, [ui.paper, quotesMap]);

  const execute = () => {
    if (price === null || qty <= 0) {
      toast("数量を正しく入力してください", "error");
      return;
    }
    if (side === "buy") {
      if (amount > ui.paper.cash) {
        toast(`現金が不足しています（必要 ${fmtYen(amount)} / 現金 ${fmtYen(ui.paper.cash)}）`, "error");
        return;
      }
      const positions = position
        ? ui.paper.positions.map((p) =>
            p.symbol === ui.symbol
              ? { ...p, qty: p.qty + qty, avgCost: (p.avgCost * p.qty + price * qty) / (p.qty + qty) }
              : p,
          )
        : [...ui.paper.positions, { symbol: ui.symbol, qty, avgCost: price }];
      patch({
        paper: {
          cash: ui.paper.cash - amount,
          positions,
          orders: [
            { id: uid(), ts: Date.now(), symbol: ui.symbol, side, qty, price },
            ...ui.paper.orders,
          ].slice(0, 100),
        },
      });
      toast(`ペーパー買い約定: ${symbolName} ${qty.toLocaleString("ja-JP")}株 @ ${fmtPrice(price)}円`);
    } else {
      if (!position || position.qty < qty) {
        toast(`保有株数が不足しています（保有 ${position?.qty ?? 0}株）`, "error");
        return;
      }
      const positions =
        position.qty === qty
          ? ui.paper.positions.filter((p) => p.symbol !== ui.symbol)
          : ui.paper.positions.map((p) =>
              p.symbol === ui.symbol ? { ...p, qty: p.qty - qty } : p,
            );
      patch({
        paper: {
          cash: ui.paper.cash + amount,
          positions,
          orders: [
            { id: uid(), ts: Date.now(), symbol: ui.symbol, side, qty, price },
            ...ui.paper.orders,
          ].slice(0, 100),
        },
      });
      toast(`ペーパー売り約定: ${symbolName} ${qty.toLocaleString("ja-JP")}株 @ ${fmtPrice(price)}円`);
    }
  };

  return (
    <div className="px-3 py-2.5">
      <h2 className="text-[13px] font-semibold text-white">ペーパートレード</h2>
      <p className="mt-1 rounded bg-[#2962ff]/10 px-2 py-1 text-[11px] leading-relaxed text-[#9db9ff]">
        シミュレーション専用です。実際の注文は一切できません。約定価格は遅延データの現在値です。
      </p>

      <div className="num mt-2 grid grid-cols-3 gap-2 text-center">
        <div className="rounded bg-[#262b3a] px-1 py-2">
          <div className="text-[10px] text-[#787b86]">資産総額</div>
          <div className="text-[13px] font-semibold text-white">{fmtYen(equity.total)}</div>
        </div>
        <div className="rounded bg-[#262b3a] px-1 py-2">
          <div className="text-[10px] text-[#787b86]">現金</div>
          <div className="text-[13px] font-semibold text-white">{fmtYen(ui.paper.cash)}</div>
        </div>
        <div className="rounded bg-[#262b3a] px-1 py-2">
          <div className="text-[10px] text-[#787b86]">評価損益</div>
          <div className="text-[13px] font-semibold" style={{ color: colorOf(equity.unrealized) }}>
            {equity.unrealized >= 0 ? "+" : "-"}
            {fmtYen(Math.abs(equity.unrealized))}
          </div>
        </div>
      </div>

      <div className="mt-3 rounded border border-[#363a45] p-2.5">
        <p className="text-[12px] text-[#b2b5be]">
          {symbolName} <span className="num text-white">{fmtPrice(price)}円</span>
          {position && (
            <span className="ml-1 text-[#787b86]">
              （保有 {position.qty.toLocaleString("ja-JP")}株 / 平均 {fmtPrice(position.avgCost)}円）
            </span>
          )}
        </p>
        {isIndex ? (
          <p className="mt-2 text-[12px] leading-relaxed text-[#ffcc80]">
            指数そのものは売買できません。日経レバ（1570）や日経225ETF（1321）をお試しください。
          </p>
        ) : (
          <>
            <div className="mt-2 grid grid-cols-2 gap-1.5" role="group" aria-label="売買区分">
              <button
                type="button"
                aria-pressed={side === "buy"}
                className={`rounded py-2 text-[13px] font-semibold ${
                  side === "buy" ? "bg-[#089981] text-white" : "bg-[#262b3a] text-[#787b86]"
                }`}
                onClick={() => setSide("buy")}
              >
                買い
              </button>
              <button
                type="button"
                aria-pressed={side === "sell"}
                className={`rounded py-2 text-[13px] font-semibold ${
                  side === "sell" ? "bg-[#f23645] text-white" : "bg-[#262b3a] text-[#787b86]"
                }`}
                onClick={() => setSide("sell")}
              >
                売り
              </button>
            </div>
            <label className="mt-2 flex items-center gap-2 text-[12px] text-[#787b86]">
              数量（株）
              <input
                aria-label="注文数量（株）"
                className={`${inputCls} num flex-1`}
                inputMode="numeric"
                value={qtyInput}
                onChange={(e) => setQtyInput(e.target.value.replace(/[^0-9]/g, ""))}
              />
            </label>
            <div className="mt-1.5 flex gap-1.5">
              {[100, 300, 500, 1000].map((v) => (
                <button
                  key={v}
                  type="button"
                  className="flex-1 rounded border border-[#363a45] py-1 text-[11px] hover:bg-[#2a2e39]"
                  onClick={() => setQtyInput(String(v))}
                >
                  {v.toLocaleString("ja-JP")}株
                </button>
              ))}
              {side === "sell" && position && (
                <button
                  type="button"
                  className="flex-1 rounded border border-[#363a45] py-1 text-[11px] hover:bg-[#2a2e39]"
                  onClick={() => setQtyInput(String(position.qty))}
                >
                  全株
                </button>
              )}
            </div>
            <p className="num mt-2 text-[12px] text-[#787b86]">
              概算金額: <span className="text-white">{fmtYen(amount)}</span>（成行・手数料なし）
            </p>
            <button
              type="button"
              className={`mt-2 w-full rounded py-2.5 text-[14px] font-semibold text-white ${
                side === "buy" ? "bg-[#089981] hover:bg-[#067a6a]" : "bg-[#f23645] hover:bg-[#d92c3a]"
              } disabled:opacity-40`}
              disabled={price === null || qty <= 0}
              onClick={execute}
            >
              {side === "buy" ? "ペーパーで買う" : "ペーパーで売る"}
            </button>
          </>
        )}
      </div>

      <h3 className="mt-4 text-[12px] font-semibold text-white">保有ポジション</h3>
      {ui.paper.positions.length === 0 ? (
        <p className="py-2 text-[12px] text-[#787b86]">保有はありません（初期資金1,000万円）</p>
      ) : (
        <ul>
          {ui.paper.positions.map((p) => {
            const pr = quotesMap.get(p.symbol)?.price ?? null;
            const pnl = pr !== null ? (pr - p.avgCost) * p.qty : null;
            const pnlPct = pr !== null && p.avgCost > 0 ? ((pr - p.avgCost) / p.avgCost) * 100 : null;
            const name = catalogName(p.symbol) ?? ui.names[p.symbol] ?? displayCode(p.symbol);
            return (
              <li key={p.symbol} className="border-b border-[#2a2e39]/60 py-2 text-[12px]">
                <button
                  type="button"
                  className="w-full text-left"
                  aria-label={`${name} のチャートを表示`}
                  onClick={() => selectSymbol(p.symbol)}
                >
                  <span className="flex items-baseline justify-between">
                    <span className="font-medium text-white">
                      {name} <span className="num text-[#787b86]">{displayCode(p.symbol)}</span>
                    </span>
                    <span className="num font-semibold" style={{ color: colorOf(pnl) }}>
                      {pnl !== null ? `${pnl >= 0 ? "+" : "-"}${fmtYen(Math.abs(pnl))}` : "—"}
                      {pnlPct !== null && ` (${fmtPct(pnlPct)})`}
                    </span>
                  </span>
                  <span className="num mt-0.5 block text-[#787b86]">
                    {p.qty.toLocaleString("ja-JP")}株 ・ 平均 {fmtPrice(p.avgCost)}円 → 現在 {fmtPrice(pr)}円
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <h3 className="mt-4 text-[12px] font-semibold text-white">注文履歴</h3>
      {ui.paper.orders.length === 0 ? (
        <p className="py-2 text-[12px] text-[#787b86]">履歴はありません</p>
      ) : (
        <ul className="num text-[12px]">
          {ui.paper.orders.slice(0, 20).map((o) => (
            <li key={o.id} className="flex items-baseline gap-2 border-b border-[#2a2e39]/50 py-1.5">
              <span style={{ color: o.side === "buy" ? GREEN : RED }} className="font-semibold">
                {o.side === "buy" ? "買" : "売"}
              </span>
              <span className="flex-1 truncate text-[#d1d4dc]">
                {catalogName(o.symbol) ?? displayCode(o.symbol)} {o.qty.toLocaleString("ja-JP")}株 @{" "}
                {fmtPrice(o.price)}円
              </span>
              <span className="text-[10px] text-[#787b86]">{fmtDateTimeJst(o.ts)}</span>
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        className={`mt-4 w-full rounded border py-2 text-[12px] ${
          confirmReset
            ? "border-[#f23645] bg-[#f23645]/15 text-[#ff8a94]"
            : "border-[#363a45] text-[#787b86] hover:bg-[#2a2e39]"
        }`}
        onClick={() => {
          if (!confirmReset) {
            setConfirmReset(true);
            window.setTimeout(() => setConfirmReset(false), 4000);
            return;
          }
          patch({ paper: { cash: 10_000_000, positions: [], orders: [] } });
          setConfirmReset(false);
          toast("ペーパートレードを初期化しました（資金1,000万円）");
        }}
      >
        {confirmReset ? "本当に初期化しますか？（もう一度押す）" : "ペーパートレードを初期化"}
      </button>
    </div>
  );
}
