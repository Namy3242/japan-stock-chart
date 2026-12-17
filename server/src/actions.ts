// チャートアプリのサーバーアクション。
// 主系: Yahoo Finance chart/spark/search API（公開Web、遅延あり）。
// 副系: ctx.tool.finance_ticker（Yahoo取得失敗時）。分足が実データで取れない
// 場合のみ、30分足OHLCを保存する補完生成を行い source='sim' と明示する。

import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { eq } from "drizzle-orm";
import * as schema from "./schema";

const TF = z.enum(["1m", "5m", "15m", "60m", "1d", "1w", "1mo"]);
type Tf = z.infer<typeof TF>;

const barSchema = z.object({
  t: z.number(),
  o: z.number(),
  h: z.number(),
  l: z.number(),
  c: z.number(),
  v: z.number(),
});
type Bar = z.infer<typeof barSchema>;

const quoteSchema = z.object({
  symbol: z.string(),
  name: z.string().nullable(),
  price: z.number().nullable(),
  prevClose: z.number().nullable(),
  change: z.number().nullable(),
  changePct: z.number().nullable(),
  dayHigh: z.number().nullable(),
  dayLow: z.number().nullable(),
  volume: z.number().nullable(),
  week52High: z.number().nullable(),
  week52Low: z.number().nullable(),
  marketTime: z.number().nullable(),
  currency: z.string().nullable(),
  exchange: z.string().nullable(),
});
type Quote = z.infer<typeof quoteSchema>;

const symbolSchema = z
  .string()
  .trim()
  .min(1)
  .max(16)
  .regex(/^[A-Za-z0-9.\-^=]+$/, "銘柄コードの形式が不正です");

const YAHOO_TF: Record<Tf, { interval: string; range: string }> = {
  "1m": { interval: "1m", range: "5d" },
  "5m": { interval: "5m", range: "1mo" },
  "15m": { interval: "15m", range: "3mo" },
  "60m": { interval: "60m", range: "1y" },
  "1d": { interval: "1d", range: "5y" },
  "1w": { interval: "1wk", range: "10y" },
  "1mo": { interval: "1mo", range: "max" },
};

function ttlMs(tf: Tf): number {
  return tf === "1d" || tf === "1w" || tf === "1mo" ? 180_000 : 45_000;
}

async function yahooFetch(path: string): Promise<unknown> {
  let lastErr: unknown = null;
  for (const host of ["query1.finance.yahoo.com", "query2.finance.yahoo.com"]) {
    try {
      const res = await fetch(`https://${host}${path}`, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; ChartApp/1.0)", Accept: "application/json" },
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as unknown;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Yahoo Finance へ接続できませんでした");
}

function num(x: unknown): number | null {
  return typeof x === "number" && Number.isFinite(x) ? x : null;
}
function str(x: unknown): string | null {
  return typeof x === "string" && x.length > 0 ? x : null;
}
function rec(x: unknown): Record<string, unknown> {
  return x !== null && typeof x === "object" ? (x as Record<string, unknown>) : {};
}
function arr(x: unknown): unknown[] {
  return Array.isArray(x) ? x : [];
}

function quoteFromMeta(symbol: string, meta: Record<string, unknown>, prevCloseOverride?: number | null): Quote {
  const price = num(meta.regularMarketPrice);
  const prevClose = prevCloseOverride ?? num(meta.previousClose) ?? num(meta.chartPreviousClose);
  const change = price !== null && prevClose !== null ? price - prevClose : num(meta.fulldayChange);
  const changePct =
    change !== null && prevClose !== null && prevClose !== 0
      ? (change / prevClose) * 100
      : num(meta.regularMarketChangePercent);
  const mt = num(meta.regularMarketTime);
  return {
    symbol,
    name: str(meta.longName) ?? str(meta.shortName),
    price,
    prevClose,
    change,
    changePct,
    dayHigh: num(meta.regularMarketDayHigh),
    dayLow: num(meta.regularMarketDayLow),
    volume: num(meta.regularMarketVolume),
    week52High: num(meta.fiftyTwoWeekHigh),
    week52Low: num(meta.fiftyTwoWeekLow),
    marketTime: mt !== null ? mt * 1000 : null,
    currency: str(meta.currency),
    exchange: str(meta.fullExchangeName) ?? str(meta.exchangeName),
  };
}

async function fetchYahooChart(symbol: string, tf: Tf): Promise<{ bars: Bar[]; quote: Quote }> {
  const { interval, range } = YAHOO_TF[tf];
  const data = rec(
    await yahooFetch(
      `/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${interval}&range=${range}&includePrePost=false`,
    ),
  );
  const result = rec(arr(rec(data.chart).result)[0]);
  const meta = rec(result.meta);
  const ts = arr(result.timestamp);
  const q = rec(arr(rec(result.indicators).quote)[0]);
  const opens = arr(q.open);
  const highs = arr(q.high);
  const lows = arr(q.low);
  const closes = arr(q.close);
  const volumes = arr(q.volume);
  const bars: Bar[] = [];
  for (let i = 0; i < ts.length; i++) {
    const t = num(ts[i]);
    const o = num(opens[i]);
    const h = num(highs[i]);
    const l = num(lows[i]);
    const c = num(closes[i]);
    if (t === null || o === null || h === null || l === null || c === null) continue;
    bars.push({ t: t * 1000, o, h, l, c, v: num(volumes[i]) ?? 0 });
  }
  if (bars.length === 0) throw new Error("チャートデータが空でした");
  // 前日終値: 日足以外では meta.previousClose、日足では直前バーの終値が正確。
  let prevClose = num(meta.previousClose);
  if (tf === "1d" && bars.length >= 2) prevClose = bars[bars.length - 2]?.c ?? prevClose;
  return { bars: bars.slice(-2600), quote: quoteFromMeta(symbol, meta, prevClose) };
}

// ---- フォールバック: ctx.tool.finance_ticker ----

function seededRand(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 30分足1本を sub 本に分割。OHLCを厳密に保存する決定的補完（シミュレーション）。 */
function subdivide(bar: Bar, sub: number, stepMs: number): Bar[] {
  const rand = seededRand(Math.floor(bar.t / 1000) ^ Math.floor(bar.c * 100));
  // 経路: O → (上昇なら L→H、下落なら H→L) → C を細分点でつなぐ
  const waypoints =
    bar.c >= bar.o ? [bar.o, bar.l, bar.h, bar.c] : [bar.o, bar.h, bar.l, bar.c];
  const pts: number[] = [];
  const total = sub * 4;
  for (let i = 0; i <= total; i++) {
    const pos = (i / total) * (waypoints.length - 1);
    const idx = Math.min(Math.floor(pos), waypoints.length - 2);
    const frac = pos - idx;
    const a = waypoints[idx] ?? bar.o;
    const b = waypoints[idx + 1] ?? bar.c;
    let v = a + (b - a) * frac;
    if (i > 0 && i < total) v += (rand() - 0.5) * (bar.h - bar.l) * 0.08;
    pts.push(Math.min(bar.h, Math.max(bar.l, v)));
  }
  pts[0] = bar.o;
  pts[total] = bar.c;
  // 高値・安値が必ず現れるよう waypoint 位置を強制
  const out: Bar[] = [];
  for (let sIdx = 0; sIdx < sub; sIdx++) {
    const seg = pts.slice(sIdx * 4, sIdx * 4 + 5);
    const o = seg[0] ?? bar.o;
    const c = seg[seg.length - 1] ?? bar.c;
    out.push({
      t: bar.t + sIdx * stepMs,
      o,
      h: Math.max(...seg),
      l: Math.min(...seg),
      c,
      v: Math.round(bar.v / sub),
    });
  }
  return out;
}

async function fetchFallbackChart(
  ctx: Ctx,
  symbol: string,
  tf: Tf,
): Promise<{ bars: Bar[]; quote: Quote; sim: boolean }> {
  if (symbol.startsWith("^")) {
    throw new Error("指数は副系データ源で取得できません（主系の復旧をお待ちください）");
  }
  const sinceDays = tf === "1w" ? 365 * 5 : tf === "1mo" ? 365 * 5 : 370;
  const since = new Date(Date.now() - sinceDays * 86400_000).toISOString().slice(0, 10);
  const interval: "1m" | "30m" | "1d" | "1w" | "1mo" =
    tf === "1d" ? "1d" : tf === "1w" ? "1w" : tf === "1mo" ? "1mo" : tf === "60m" ? "30m" : "1m";
  const res = await ctx.tool.finance_ticker(symbol, { interval, since });
  const ins = res.content.instrument;
  if (!ins) throw new Error("銘柄が見つかりませんでした");
  const pts = (ins.history?.points ?? []).filter(
    (p) => p.date && p.open != null && p.high != null && p.low != null && p.close != null,
  );
  let bars: Bar[] = pts.map((p) => ({
    t: Date.parse(p.date as string),
    o: p.open as number,
    h: p.high as number,
    l: p.low as number,
    c: p.close as number,
    v: p.volume ?? 0,
  }));
  let sim = false;
  if (tf === "60m") {
    const agg: Bar[] = [];
    for (let i = 0; i < bars.length; i += 2) {
      const a = bars[i];
      const b = bars[i + 1];
      if (!a) continue;
      agg.push(
        b
          ? { t: a.t, o: a.o, h: Math.max(a.h, b.h), l: Math.min(a.l, b.l), c: b.c, v: a.v + b.v }
          : a,
      );
    }
    bars = agg;
  }
  if ((tf === "1m" || tf === "5m" || tf === "15m") && bars.length === 0) {
    // 引け後など1分足が無い場合: 30分足から補完生成（明示する）
    const res30 = await ctx.tool.finance_ticker(symbol, { interval: "30m", since });
    const pts30 = (res30.content.instrument?.history?.points ?? []).filter(
      (p) => p.date && p.open != null && p.high != null && p.low != null && p.close != null,
    );
    const sub = tf === "1m" ? 30 : tf === "5m" ? 6 : 2;
    const stepMs = (tf === "1m" ? 1 : tf === "5m" ? 5 : 15) * 60_000;
    bars = pts30.flatMap((p) =>
      subdivide(
        {
          t: Date.parse(p.date as string),
          o: p.open as number,
          h: p.high as number,
          l: p.low as number,
          c: p.close as number,
          v: p.volume ?? 0,
        },
        sub,
        stepMs,
      ),
    );
    sim = true;
  }
  if (bars.length === 0) throw new Error("チャートデータが空でした");
  const price = ins.price ?? null;
  const change = ins.change ?? null;
  const prevClose = price !== null && change !== null ? price - change : null;
  // 当日足が履歴に無い場合、quote から形成足を追加（始値は前日終値で代用）
  const last = bars[bars.length - 1];
  if (tf === "1d" && price !== null && prevClose !== null && last) {
    const todayJst = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
    const lastJst = new Date(last.t + 9 * 3600_000).toISOString().slice(0, 10);
    if (lastJst < todayJst) {
      bars = [
        ...bars,
        {
          t: Date.parse(`${todayJst}T00:00:00+09:00`),
          o: prevClose,
          h: ins.high ?? Math.max(prevClose, price),
          l: ins.low ?? Math.min(prevClose, price),
          c: price,
          v: 0,
        },
      ];
    }
  }
  return {
    bars,
    sim,
    quote: {
      symbol,
      name: ins.name,
      price,
      prevClose,
      change,
      changePct: ins.change_percent ?? null,
      dayHigh: ins.high ?? null,
      dayLow: ins.low ?? null,
      volume: null,
      week52High: ins.week_52_high ?? null,
      week52Low: ins.week_52_low ?? null,
      marketTime: ins.as_of ? Date.parse(ins.as_of) : null,
      currency: ins.currency ?? null,
      exchange: null,
    },
  };
}

// ---- キャッシュ ----

async function readCache(ctx: Ctx, key: string): Promise<{ payload: string; fetchedAt: number } | null> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.chartCache).where(eq(schema.chartCache.cacheKey, key)).limit(1);
  const row = rows[0];
  return row ? { payload: row.payload, fetchedAt: row.fetchedAt.getTime() } : null;
}

async function writeCache(ctx: Ctx, key: string, payload: string): Promise<void> {
  const db = ctx.db<typeof schema>();
  await db
    .insert(schema.chartCache)
    .values({ cacheKey: key, payload, fetchedAt: new Date() })
    .onConflictDoUpdate({
      target: schema.chartCache.cacheKey,
      set: { payload, fetchedAt: new Date() },
    });
}

// ---- 信用需給（信用残・信用倍率） ----
// 銘柄別: Yahoo!ファイナンス 信用残時系列（週次・申込日基準、二次集計）。
// JPX一次情報の銘柄別残高は日次PDFのみで機械可読でないため時系列には使えない。
// 市場全体（日経平均表示時）: JPX 信用取引現在高 Excel（週次、一次情報）。

const marginRowSchema = z.object({
  date: z.string(), // 申込日 YYYY-MM-DD
  sell: z.number(), // 信用売り残（株）
  buy: z.number(), // 信用買い残（株）
  sellChange: z.number().nullable(), // 前回比（株）
  buyChange: z.number().nullable(),
  ratio: z.number().nullable(), // 信用倍率（買残/売残）
  // 制度/一般内訳（市場全体のみ取得可。銘柄別は null）
  sellStd: z.number().nullable(),
  buyStd: z.number().nullable(),
  sellNeg: z.number().nullable(),
  buyNeg: z.number().nullable(),
});
type MarginRow = z.infer<typeof marginRowSchema>;

const marginResponse = z.object({
  symbol: z.string(),
  kind: z.enum(["stock", "market", "unavailable"]),
  rows: z.array(marginRowSchema), // 申込日の昇順
  sourceLabel: z.string(),
  basisNote: z.string(),
  asOf: z.string().nullable(), // 最新申込日
  stale: z.boolean(),
  message: z.string().nullable(),
});
type MarginResponse = z.infer<typeof marginResponse>;

const MARGIN_TTL_MS = 12 * 3600_000;
const JP_STOCK_RE = /^[0-9][0-9A-Za-z]{3}\.T$/; // 6981.T / 285A.T 等

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": "ja,en;q=0.8",
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.text();
}

function parseYahooMarginPage(html: string): MarginRow[] {
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ");
  const rows: MarginRow[] = [];
  const re =
    /(20\d\d)\/(\d{1,2})\/(\d{1,2}) ([\d,]+) ([\d,]+) ([+-]?[\d,]+) ([+-]?[\d,]+) ([\d.]+|―|-)/g;
  for (const m of text.matchAll(re)) {
    const [, y, mo, d, sell, buy, sellCh, buyCh, ratio] = m;
    const numOf = (s: string | undefined) =>
      s === undefined ? null : Number(s.replace(/,/g, ""));
    const sellN = numOf(sell);
    const buyN = numOf(buy);
    if (sellN === null || buyN === null || !Number.isFinite(sellN) || !Number.isFinite(buyN)) continue;
    rows.push({
      date: `${y}-${(mo ?? "1").padStart(2, "0")}-${(d ?? "1").padStart(2, "0")}`,
      sell: sellN,
      buy: buyN,
      sellChange: numOf(sellCh),
      buyChange: numOf(buyCh),
      ratio: ratio === "―" || ratio === "-" || ratio === undefined ? null : Number(ratio),
      sellStd: null,
      buyStd: null,
      sellNeg: null,
      buyNeg: null,
    });
  }
  return rows;
}

async function fetchStockMargin(symbol: string, pages: number): Promise<MarginRow[]> {
  const byDate = new Map<string, MarginRow>();
  // 3ページずつ並行取得（相手先への負荷を抑える）
  for (let start = 1; start <= pages; start += 3) {
    const batch = [start, start + 1, start + 2].filter((p) => p <= pages);
    const results = await Promise.all(
      batch.map(async (page) => {
        try {
          const html = await fetchText(
            `https://finance.yahoo.co.jp/quote/${encodeURIComponent(symbol)}/history?styl=margin&page=${page}`,
          );
          return parseYahooMarginPage(html);
        } catch {
          return [] as MarginRow[];
        }
      }),
    );
    for (const rows of results) for (const r of rows) byDate.set(r.date, r);
    // 1ページ目が空なら信用残データなし（非信用銘柄等）
    if (start === 1 && byDate.size === 0) break;
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

// 最小xlsxリーダー（zip + deflate-raw + sharedStrings / sheet1）
async function unzipEntries(buf: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);
  // EOCD を末尾から探す
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("xlsx形式を読み取れませんでした");
  const count = view.getUint16(eocd + 10, true);
  let off = view.getUint32(eocd + 16, true);
  const out = new Map<string, Uint8Array>();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(off, true) !== 0x02014b50) break;
    const method = view.getUint16(off + 10, true);
    const compSize = view.getUint32(off + 20, true);
    const nameLen = view.getUint16(off + 28, true);
    const extraLen = view.getUint16(off + 30, true);
    const commentLen = view.getUint16(off + 32, true);
    const localOff = view.getUint32(off + 42, true);
    const name = dec.decode(bytes.slice(off + 46, off + 46 + nameLen));
    const lNameLen = view.getUint16(localOff + 26, true);
    const lExtraLen = view.getUint16(localOff + 28, true);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    const comp = bytes.slice(dataStart, dataStart + compSize);
    if (method === 0) {
      out.set(name, comp);
    } else if (method === 8) {
      const stream = new Blob([comp.buffer.slice(comp.byteOffset, comp.byteOffset + comp.byteLength) as ArrayBuffer])
        .stream()
        .pipeThrough(new DecompressionStream("deflate-raw"));
      out.set(name, new Uint8Array(await new Response(stream).arrayBuffer()));
    }
    off += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

function xmlUnescape(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");
}

/** xlsx sheet1 を セル参照 -> 値（文字列） の Map にする */
async function readXlsxCells(buf: ArrayBuffer): Promise<Map<string, string>> {
  const entries = await unzipEntries(buf);
  const dec = new TextDecoder();
  const shared: string[] = [];
  const ssBuf = entries.get("xl/sharedStrings.xml");
  if (ssBuf) {
    const xml = dec.decode(ssBuf);
    for (const si of xml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
      const parts = [...(si[1] ?? "").matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) =>
        xmlUnescape(t[1] ?? ""),
      );
      shared.push(parts.join(""));
    }
  }
  const sheetName = [...entries.keys()].find((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k));
  if (!sheetName) throw new Error("xlsxにシートがありません");
  const sheetBuf = entries.get(sheetName);
  if (!sheetBuf) throw new Error("xlsxシートを読めませんでした");
  const xml = dec.decode(sheetBuf);
  const cells = new Map<string, string>();
  for (const c of xml.matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const ref = c[1] ?? "";
    const attrs = c[2] ?? "";
    const inner = c[3] ?? "";
    const vMatch = /<v>([\s\S]*?)<\/v>/.exec(inner);
    const isMatch = /<is>[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>/.exec(inner);
    if (vMatch) {
      const raw = vMatch[1] ?? "";
      cells.set(ref, /t="s"/.test(attrs) ? (shared[Number(raw)] ?? "") : raw);
    } else if (isMatch) {
      cells.set(ref, xmlUnescape(isMatch[1] ?? ""));
    }
  }
  return cells;
}

function excelSerialToDate(serial: number): string {
  const ms = Date.UTC(1899, 11, 30) + Math.round(serial) * 86400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

async function fetchXlsx(url: string): Promise<Map<string, string>> {
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; ChartApp/1.0)" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return readXlsxCells(await res.arrayBuffer());
}

function cellNum(cells: Map<string, string>, ref: string): number | null {
  const v = cells.get(ref);
  if (v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** JPX 信用取引現在高（市場全体・二市場合計、週次）。単位は千株→株へ換算。 */
async function fetchMarketMargin(): Promise<MarginRow[]> {
  const byDate = new Map<string, MarginRow>();
  const push = (
    date: string,
    sellK: number | null,
    buyK: number | null,
    sellStdK: number | null,
    buyStdK: number | null,
    sellNegK: number | null,
    buyNegK: number | null,
  ) => {
    if (sellK === null || buyK === null) return;
    const sell = sellK * 1000;
    const buy = buyK * 1000;
    byDate.set(date, {
      date,
      sell,
      buy,
      sellChange: null,
      buyChange: null,
      ratio: sell > 0 ? buy / sell : null,
      sellStd: sellStdK === null ? null : sellStdK * 1000,
      buyStd: buyStdK === null ? null : buyStdK * 1000,
      sellNeg: sellNegK === null ? null : sellNegK * 1000,
      buyNeg: buyNegK === null ? null : buyNegK * 1000,
    });
  };
  // 過去推移表（直近約10週）
  try {
    const html = await fetchText("https://www.jpx.co.jp/markets/statistics-equities/margin/05.html");
    const histHref = /href="([^"]*mtcurrent_hist\.xlsx)"/.exec(html)?.[1];
    if (histHref) {
      const cells = await fetchXlsx(`https://www.jpx.co.jp${histHref}`);
      for (let r = 11; r <= 40; r++) {
        const serial = cellNum(cells, `A${r}`);
        if (serial === null || serial < 40000) continue;
        const add = (a: number | null, b: number | null) =>
          a === null && b === null ? null : (a ?? 0) + (b ?? 0);
        push(
          excelSerialToDate(serial),
          cellNum(cells, `N${r}`),
          cellNum(cells, `P${r}`),
          add(cellNum(cells, `B${r}`), cellNum(cells, `F${r}`)),
          add(cellNum(cells, `D${r}`), cellNum(cells, `H${r}`)),
          cellNum(cells, `J${r}`),
          cellNum(cells, `L${r}`),
        );
      }
    }
  } catch {
    // 週次ファイル側で補う
  }
  // 直近週次ファイル（5件）
  const html = await fetchText("https://www.jpx.co.jp/markets/statistics-equities/margin/04.html");
  const hrefs = [...html.matchAll(/href="([^"]*mtcurrent\.xlsx)"/g)].map((m) => m[1] ?? "");
  await Promise.all(
    hrefs.slice(0, 5).map(async (href) => {
      try {
        const cells = await fetchXlsx(`https://www.jpx.co.jp${href}`);
        const serial = cellNum(cells, "B1");
        if (serial === null) return;
        const add = (a: number | null, b: number | null) =>
          a === null && b === null ? null : (a ?? 0) + (b ?? 0);
        push(
          excelSerialToDate(serial),
          cellNum(cells, "E14"),
          cellNum(cells, "G14"),
          add(cellNum(cells, "E8"), cellNum(cells, "E10")),
          add(cellNum(cells, "G8"), cellNum(cells, "G10")),
          cellNum(cells, "E12"),
          cellNum(cells, "G12"),
        );
      } catch {
        // 個別ファイル失敗は無視
      }
    }),
  );
  const rows = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  for (let i = 1; i < rows.length; i++) {
    const cur = rows[i];
    const prev = rows[i - 1];
    if (cur && prev) {
      cur.sellChange = cur.sell - prev.sell;
      cur.buyChange = cur.buy - prev.buy;
    }
  }
  return rows;
}

async function loadMargin(ctx: Ctx, symbol: string, force: boolean): Promise<MarginResponse> {
  const key = `margin:${symbol}`;
  const cached = await readCache(ctx, key);
  const cachedParsed = cached
    ? (() => {
        try {
          const p = marginResponse.safeParse(JSON.parse(cached.payload));
          return p.success ? p.data : null;
        } catch {
          return null;
        }
      })()
    : null;
  if (!force && cached && cachedParsed && Date.now() - cached.fetchedAt < MARGIN_TTL_MS) {
    return { ...cachedParsed, stale: false };
  }
  try {
    let out: MarginResponse;
    if (symbol === "^N225") {
      const rows = await fetchMarketMargin();
      if (rows.length === 0) throw new Error("市場全体の信用残を取得できませんでした");
      out = {
        symbol,
        kind: "market",
        rows,
        sourceLabel: "JPX 信用取引現在高（二市場合計）",
        basisNote: "週次・申込日基準。日経平均自体の信用残はないため市場全体を表示",
        asOf: rows[rows.length - 1]?.date ?? null,
        stale: false,
        message: null,
      };
    } else if (JP_STOCK_RE.test(symbol)) {
      const rows = await fetchStockMargin(symbol, 6);
      if (rows.length === 0) {
        out = {
          symbol,
          kind: "unavailable",
          rows: [],
          sourceLabel: "Yahoo!ファイナンス 信用残時系列",
          basisNote: "週次・申込日基準",
          asOf: null,
          stale: false,
          message: "この銘柄の信用残データは取得できませんでした（非信用銘柄の可能性があります）",
        };
      } else {
        out = {
          symbol,
          kind: "stock",
          rows,
          sourceLabel: "Yahoo!ファイナンス 信用残時系列（JPX公表値の二次集計）",
          basisNote: "週次・金曜申込分が原則、翌週公表。制度/一般の内訳は取得不可",
          asOf: rows[rows.length - 1]?.date ?? null,
          stale: false,
          message: null,
        };
      }
    } else {
      out = {
        symbol,
        kind: "unavailable",
        rows: [],
        sourceLabel: "—",
        basisNote: "信用残は日本株のみ対応",
        asOf: null,
        stale: false,
        message: "この銘柄は信用残の取得対象外です（日本株・日経平均のみ）",
      };
    }
    await writeCache(ctx, key, JSON.stringify(out));
    return out;
  } catch (e) {
    if (cachedParsed) return { ...cachedParsed, stale: true };
    throw new Error(
      `信用残データを取得できませんでした（${e instanceof Error ? e.message : "接続エラー"}）。時間をおいて更新してください。`,
    );
  }
}

// ---- N/S倍率（日経平均株価 ÷ S&P 500） ----
// 両指数の日足終値を各市場の現地日付で対応付け、休場日は直近の確定終値を
// 繰り越す。日本と米国は取引時間がずれるため同時刻比較ではない。
// 最新日は regularMarketPrice（現在値・遅延あり）で置き換える
// （日経平均は引け後も当日バーの終値が null のことがあるため）。

const nsPointSchema = z.object({
  date: z.string(), // 対応付け日 YYYY-MM-DD
  nikkei: z.number(),
  spx: z.number(),
  ratio: z.number(),
  nikkeiDate: z.string(), // 日経平均の実際の取引日（繰り越し時は過去日）
  spxDate: z.string(), // S&P 500 の実際の取引日
});

const nsResponse = z.object({
  points: z.array(nsPointSchema), // 日付昇順
  current: z.object({
    ratio: z.number(),
    nikkei: z.number(),
    nikkeiTime: z.number(), // epoch ms
    spx: z.number(),
    spxTime: z.number(),
  }),
  sourceLabel: z.string(),
  basisNote: z.string(),
  stale: z.boolean(),
});
type NsResponse = z.infer<typeof nsResponse>;

const NS_TTL_MS = 180_000;

function localDateKey(ms: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(ms));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "01";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

async function fetchIndexDaily(
  symbol: string,
  timeZone: string,
): Promise<{ closes: Map<string, number>; price: number; marketTime: number }> {
  const data = rec(
    await yahooFetch(
      `/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=5y&includePrePost=false`,
    ),
  );
  const result = rec(arr(rec(data.chart).result)[0]);
  const meta = rec(result.meta);
  const ts = arr(result.timestamp);
  const q = rec(arr(rec(result.indicators).quote)[0]);
  const closesArr = arr(q.close);
  const closes = new Map<string, number>();
  for (let i = 0; i < ts.length; i++) {
    const t = num(ts[i]);
    const c = num(closesArr[i]);
    if (t === null || c === null) continue;
    closes.set(localDateKey(t * 1000, timeZone), c);
  }
  const price = num(meta.regularMarketPrice);
  const mt = num(meta.regularMarketTime);
  if (price === null || mt === null || closes.size < 30) {
    throw new Error(`${symbol} の日足データを取得できませんでした`);
  }
  const marketTime = mt * 1000;
  // 最新日は現在値で置き換える（形成中バー／終値null対策）
  closes.set(localDateKey(marketTime, timeZone), price);
  return { closes, price, marketTime };
}

async function loadNsRatio(ctx: Ctx, force: boolean): Promise<NsResponse> {
  const key = "ns-ratio";
  const cached = await readCache(ctx, key);
  const cachedParsed = cached
    ? (() => {
        try {
          const p = nsResponse.safeParse(JSON.parse(cached.payload));
          return p.success ? p.data : null;
        } catch {
          return null;
        }
      })()
    : null;
  if (!force && cached && cachedParsed && Date.now() - cached.fetchedAt < NS_TTL_MS) {
    return { ...cachedParsed, stale: false };
  }
  try {
    const [nikkei, spx] = await Promise.all([
      fetchIndexDaily("^N225", "Asia/Tokyo"),
      fetchIndexDaily("^GSPC", "America/New_York"),
    ]);
    const dates = [...new Set([...nikkei.closes.keys(), ...spx.closes.keys()])].sort();
    const points: z.infer<typeof nsPointSchema>[] = [];
    let lastN: { date: string; value: number } | null = null;
    let lastS: { date: string; value: number } | null = null;
    for (const date of dates) {
      const nv = nikkei.closes.get(date);
      if (nv !== undefined) lastN = { date, value: nv };
      const sv = spx.closes.get(date);
      if (sv !== undefined) lastS = { date, value: sv };
      if (!lastN || !lastS) continue;
      points.push({
        date,
        nikkei: lastN.value,
        spx: lastS.value,
        ratio: lastN.value / lastS.value,
        nikkeiDate: lastN.date,
        spxDate: lastS.date,
      });
    }
    if (points.length < 30) throw new Error("N/S倍率の時系列を構成できませんでした");
    const out: NsResponse = {
      points,
      current: {
        ratio: nikkei.price / spx.price,
        nikkei: nikkei.price,
        nikkeiTime: nikkei.marketTime,
        spx: spx.price,
        spxTime: spx.marketTime,
      },
      sourceLabel: "Yahoo Finance（遅延あり）",
      basisNote:
        "日経平均（^N225）とS&P 500（^GSPC）の日足終値を各市場の現地日付で対応付け、休場日は直近の確定終値を繰り越し。最新日は現在値ベース。同時刻比較ではありません",
      stale: false,
    };
    await writeCache(ctx, key, JSON.stringify(out));
    return out;
  } catch (e) {
    if (cachedParsed) return { ...cachedParsed, stale: true };
    throw new Error(
      `N/S倍率を取得できませんでした（${e instanceof Error ? e.message : "接続エラー"}）。シミュレーションでは埋めません。時間をおいて更新してください。`,
    );
  }
}

const chartResponse = z.object({
  symbol: z.string(),
  tf: TF,
  bars: z.array(barSchema),
  quote: quoteSchema,
  source: z.enum(["yahoo", "fallback", "sim"]),
  sourceLabel: z.string(),
  asOf: z.number(),
  stale: z.boolean(),
});

export const Actions = {
  getChart: defineAction({
    description: "銘柄と時間足を指定してOHLCVバーと現在値を取得する（実データ、キャッシュ付き）。",
    request: z.object({ symbol: symbolSchema, tf: TF, force: z.boolean().default(false) }),
    response: chartResponse,
    async handler(ctx, args): Promise<z.infer<typeof chartResponse>> {
      const key = `chart:${args.symbol}:${args.tf}`;
      const cached = await readCache(ctx, key);
      if (!args.force && cached && Date.now() - cached.fetchedAt < ttlMs(args.tf)) {
        const parsed = chartResponse.safeParse(JSON.parse(cached.payload));
        if (parsed.success) return { ...parsed.data, stale: false };
      }
      try {
        const { bars, quote } = await fetchYahooChart(args.symbol, args.tf);
        const out: z.infer<typeof chartResponse> = {
          symbol: args.symbol,
          tf: args.tf,
          bars,
          quote,
          source: "yahoo",
          sourceLabel: "Yahoo Finance（遅延あり）",
          asOf: quote.marketTime ?? Date.now(),
          stale: false,
        };
        await writeCache(ctx, key, JSON.stringify(out));
        return out;
      } catch (yahooErr) {
        try {
          const fb = await fetchFallbackChart(ctx, args.symbol, args.tf);
          const out: z.infer<typeof chartResponse> = {
            symbol: args.symbol,
            tf: args.tf,
            bars: fb.bars,
            quote: fb.quote,
            source: fb.sim ? "sim" : "fallback",
            sourceLabel: fb.sim
              ? "シミュレーション補完分足（30分足OHLCから生成）"
              : "副系データ源（遅延あり）",
            asOf: fb.quote.marketTime ?? Date.now(),
            stale: false,
          };
          await writeCache(ctx, key, JSON.stringify(out));
          return out;
        } catch {
          if (cached) {
            const parsed = chartResponse.safeParse(JSON.parse(cached.payload));
            if (parsed.success) return { ...parsed.data, stale: true };
          }
          throw new Error(
            `データを取得できませんでした（${yahooErr instanceof Error ? yahooErr.message : "接続エラー"}）。時間をおいて更新してください。`,
          );
        }
      }
    },
  }),

  getQuotes: defineAction({
    description: "複数銘柄の現在値・前日比・ミニチャート用終値系列を一括取得する。",
    request: z.object({
      symbols: z.array(symbolSchema).min(1).max(40),
      force: z.boolean().default(false),
    }),
    response: z.object({
      quotes: z.array(quoteSchema.extend({ spark: z.array(z.number()) })),
      asOf: z.number(),
      sourceLabel: z.string(),
      stale: z.boolean(),
    }),
    async handler(ctx, args) {
      const key = `quotes:${[...args.symbols].sort().join(",")}`;
      const cached = await readCache(ctx, key);
      const cachedParsed = cached
        ? (() => {
            try {
              return JSON.parse(cached.payload) as {
                quotes: (Quote & { spark: number[] })[];
                asOf: number;
                sourceLabel: string;
              };
            } catch {
              return null;
            }
          })()
        : null;
      if (!args.force && cached && cachedParsed && Date.now() - cached.fetchedAt < 45_000) {
        return { ...cachedParsed, stale: false };
      }
      try {
        const data = rec(
          await yahooFetch(
            `/v7/finance/spark?symbols=${args.symbols.map(encodeURIComponent).join(",")}&range=1mo&interval=1d`,
          ),
        );
        const results = arr(rec(data.spark).result);
        const bySymbol = new Map<string, Quote & { spark: number[] }>();
        for (const r of results) {
          const rr = rec(r);
          const sym = str(rr.symbol);
          const resp = rec(arr(rr.response)[0]);
          const meta = rec(resp.meta);
          const closes = arr(rec(rec(resp.indicators).quote)[0] ? rec(arr(rec(resp.indicators).quote)[0]).close : resp.close)
            .map(num)
            .filter((x): x is number => x !== null);
          if (!sym) continue;
          const prevClose = closes.length >= 2 ? (closes[closes.length - 2] ?? null) : null;
          bySymbol.set(sym, {
            ...quoteFromMeta(sym, meta, prevClose),
            spark: closes.slice(-24),
          });
        }
        const quotes = args.symbols.map(
          (s) =>
            bySymbol.get(s) ?? {
              symbol: s,
              name: null,
              price: null,
              prevClose: null,
              change: null,
              changePct: null,
              dayHigh: null,
              dayLow: null,
              volume: null,
              week52High: null,
              week52Low: null,
              marketTime: null,
              currency: null,
              exchange: null,
              spark: [],
            },
        );
        const out = { quotes, asOf: Date.now(), sourceLabel: "Yahoo Finance（遅延あり）" };
        await writeCache(ctx, key, JSON.stringify(out));
        return { ...out, stale: false };
      } catch {
        // 副系: finance_ticker を銘柄ごとに（指数は取得不可のため null）
        try {
          const quotes = await Promise.all(
            args.symbols.map(async (s): Promise<Quote & { spark: number[] }> => {
              const empty: Quote & { spark: number[] } = {
                symbol: s,
                name: null,
                price: null,
                prevClose: null,
                change: null,
                changePct: null,
                dayHigh: null,
                dayLow: null,
                volume: null,
                week52High: null,
                week52Low: null,
                marketTime: null,
                currency: null,
                exchange: null,
                spark: [],
              };
              if (s.startsWith("^")) return empty;
              try {
                const res = await ctx.tool.finance_ticker(s, { interval: "1d" });
                const ins = res.content.instrument;
                if (!ins) return empty;
                const price = ins.price ?? null;
                const change = ins.change ?? null;
                return {
                  ...empty,
                  name: ins.name,
                  price,
                  prevClose: price !== null && change !== null ? price - change : null,
                  change,
                  changePct: ins.change_percent ?? null,
                  dayHigh: ins.high ?? null,
                  dayLow: ins.low ?? null,
                  week52High: ins.week_52_high ?? null,
                  week52Low: ins.week_52_low ?? null,
                  marketTime: ins.as_of ? Date.parse(ins.as_of) : null,
                  currency: ins.currency ?? null,
                  spark: (ins.history?.points ?? [])
                    .map((p) => p.close)
                    .filter((x): x is number => x != null)
                    .slice(-24),
                };
              } catch {
                return empty;
              }
            }),
          );
          if (quotes.every((q) => q.price === null)) throw new Error("all failed");
          const out = { quotes, asOf: Date.now(), sourceLabel: "副系データ源（遅延あり）" };
          await writeCache(ctx, key, JSON.stringify(out));
          return { ...out, stale: false };
        } catch {
          if (cachedParsed) return { ...cachedParsed, stale: true };
          throw new Error("気配を取得できませんでした。時間をおいて更新してください。");
        }
      }
    },
  }),

  searchSymbols: defineAction({
    description: "銘柄名・コードで検索し、候補（コード・名称・市場）を返す。",
    request: z.object({ q: z.string().trim().min(1).max(40) }),
    response: z.object({
      results: z.array(
        z.object({ symbol: z.string(), name: z.string(), exchange: z.string().nullable() }),
      ),
    }),
    async handler(_ctx, args) {
      try {
        const data = rec(
          await yahooFetch(
            `/v1/finance/search?q=${encodeURIComponent(args.q)}&quotesCount=12&newsCount=0`,
          ),
        );
        const results = arr(data.quotes)
          .map((x) => rec(x))
          .filter((x) => ["EQUITY", "ETF", "INDEX"].includes(str(x.quoteType) ?? ""))
          .map((x) => ({
            symbol: str(x.symbol) ?? "",
            name: str(x.longname) ?? str(x.shortname) ?? str(x.symbol) ?? "",
            exchange: str(x.exchDisp) ?? str(x.exchange),
          }))
          .filter((x) => x.symbol.length > 0)
          .sort((a, b) => {
            const aj = a.symbol.endsWith(".T") || a.symbol === "^N225" ? 0 : 1;
            const bj = b.symbol.endsWith(".T") || b.symbol === "^N225" ? 0 : 1;
            return aj - bj;
          })
          .slice(0, 10);
        return { results };
      } catch {
        return { results: [] };
      }
    },
  }),

  getMargin: defineAction({
    description: "銘柄の信用買い残・売り残・信用倍率の週次時系列を取得する（日経平均はJPX市場全体）。",
    request: z.object({ symbol: symbolSchema, force: z.boolean().default(false) }),
    response: marginResponse,
    async handler(ctx, args): Promise<MarginResponse> {
      return loadMargin(ctx, args.symbol, args.force);
    },
  }),

  getMarginLatest: defineAction({
    description: "複数銘柄の信用残最新値（倍率・買い残前回比）を一括取得する（ウォッチリスト表示用）。",
    request: z.object({
      symbols: z.array(symbolSchema).min(1).max(40),
      force: z.boolean().default(false),
    }),
    response: z.object({
      items: z.array(
        z.object({
          symbol: z.string(),
          available: z.boolean(),
          date: z.string().nullable(),
          sell: z.number().nullable(),
          buy: z.number().nullable(),
          ratio: z.number().nullable(),
          buyChangePct: z.number().nullable(),
          sellChangePct: z.number().nullable(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const items: {
        symbol: string;
        available: boolean;
        date: string | null;
        sell: number | null;
        buy: number | null;
        ratio: number | null;
        buyChangePct: number | null;
        sellChangePct: number | null;
      }[] = [];
      // 4銘柄ずつ並行取得。フル時系列キャッシュがあれば流用し、なければ1ページのみ。
      for (let i = 0; i < args.symbols.length; i += 4) {
        const batch = args.symbols.slice(i, i + 4);
        const results = await Promise.all(
          batch.map(async (symbol) => {
            const empty = {
              symbol,
              available: false,
              date: null,
              sell: null,
              buy: null,
              ratio: null,
              buyChangePct: null,
              sellChangePct: null,
            };
            try {
              let rows: MarginRow[];
              if (symbol === "^N225") {
                rows = (await loadMargin(ctx, symbol, args.force)).rows;
              } else if (JP_STOCK_RE.test(symbol)) {
                const cached = await readCache(ctx, `margin:${symbol}`);
                const parsed = cached
                  ? marginResponse.safeParse(JSON.parse(cached.payload))
                  : null;
                if (
                  !args.force &&
                  cached &&
                  parsed?.success &&
                  Date.now() - cached.fetchedAt < MARGIN_TTL_MS &&
                  parsed.data.rows.length > 0
                ) {
                  rows = parsed.data.rows;
                } else {
                  const key1 = `margin1:${symbol}`;
                  const cached1 = await readCache(ctx, key1);
                  if (!args.force && cached1 && Date.now() - cached1.fetchedAt < MARGIN_TTL_MS) {
                    rows = JSON.parse(cached1.payload) as MarginRow[];
                  } else {
                    rows = await fetchStockMargin(symbol, 1);
                    await writeCache(ctx, key1, JSON.stringify(rows));
                  }
                }
              } else {
                return empty;
              }
              const last = rows[rows.length - 1];
              if (!last) return empty;
              const pct = (change: number | null, cur: number) =>
                change === null || cur - change === 0
                  ? null
                  : (change / (cur - change)) * 100;
              return {
                symbol,
                available: true,
                date: last.date,
                sell: last.sell,
                buy: last.buy,
                ratio: last.ratio,
                buyChangePct: pct(last.buyChange, last.buy),
                sellChangePct: pct(last.sellChange, last.sell),
              };
            } catch {
              return empty;
            }
          }),
        );
        items.push(...results);
      }
      return { items };
    },
  }),

  getNsRatio: defineAction({
    description:
      "N/S倍率（日経平均株価÷S&P 500）の日次時系列（約5年）と現在値を取得する。休場日は直近終値を繰り越し、取得失敗時はエラー（シミュレーションで埋めない）。",
    request: z.object({ force: z.boolean().default(false) }),
    response: nsResponse,
    async handler(ctx, args): Promise<NsResponse> {
      return loadNsRatio(ctx, args.force);
    },
  }),

  getState: defineAction({
    description: "保存済みのUI状態（選択銘柄・描画・ウォッチリスト・ペーパー保有等）を返す。",
    request: z.object({}),
    response: z.object({ state: z.string().nullable() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.appState).where(eq(schema.appState.key, "ui-v1")).limit(1);
      return { state: rows[0]?.value ?? null };
    },
  }),

  saveState: defineAction({
    description: "UI状態を保存する（JSON文字列）。",
    request: z.object({ state: z.string().max(600_000) }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      JSON.parse(args.state); // 不正JSONは弾く
      const db = ctx.db<typeof schema>();
      await db
        .insert(schema.appState)
        .values({ key: "ui-v1", value: args.state, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: schema.appState.key,
          set: { value: args.state, updatedAt: new Date() },
        });
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
