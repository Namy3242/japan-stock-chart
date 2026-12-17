import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// ユーザー状態（選択銘柄・時間足・インジケーター・描画・ウォッチリスト・
// アラート・ペーパートレード等）を JSON で保持する KV。
export const appState = sqliteTable("app_state", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// 外部取得したチャート/気配ペイロードのキャッシュ（symbol+tf ごとに最新1件）。
export const chartCache = sqliteTable("chart_cache", {
  cacheKey: text("cache_key").primaryKey(),
  payload: text("payload").notNull(),
  fetchedAt: integer("fetched_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
