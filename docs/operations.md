# japan-stock-chart 改修運用

対象: https://github.com/Namy3242/japan-stock-chart （public、初期コミット e8cdedb）

## 先に押さえる制約

- Copilot Automations は private / internal リポジトリ専用で、public では使えない（GitHub公式ドキュメントで2026-12-18確認）。
  https://docs.github.com/en/copilot/how-tos/use-copilot-agents/cloud-agent/create-automations
- したがって public のままラベル駆動にするなら、経路は次のどちらか。
  1. 人間が Issue を Copilot に直接割り当てる（追加設定なし。まずこれで十分）
  2. GitHub Actions の `issues: labeled` で Copilot へ割り当てる（PAT を secret に置く必要があり、管理コストが増える）
- public リポジトリでは誰でも Issue を作れるが、ラベル付けは権限のある人だけ。念のため workflow 側でも「ラベルを付けたのが所有者本人か」を判定する。

## 推奨の進め方（段階）

1. まず Issue テンプレート＋ラベル＋PR テンプレートだけ入れる（このパックの `.github/`）。
2. 改修は Issue を作り、内容が固まったら Copilot に割り当てる。`agent:ready` ラベルは「割り当ててよい状態」の目印として人間だけが付ける。
3. 割り当て作業自体が面倒になってから、Actions 自動割り当て（`assign-to-copilot.yml.draft`）を有効化するか判断する。PAT の権限・失効管理が増えるので最初からは入れない。

## ラベル案

| ラベル | 意味 | 付ける人 |
|---|---|---|
| `agent:ready` | 内容が固まり、エージェントに割り当ててよい | 人間だけ |
| `status:plan-review` | 計画・調査結果の確認待ち | エージェント／人間 |
| `status:needs-info` | 情報不足で止まっている | エージェント／人間 |
| `area:data` | データ源・取得・基準日時まわり | 人間 |
| `area:chart` | チャート描画・指標・描画ツール | 人間 |
| `area:margin` | 信用需給・期日圧力・N/S倍率 | 人間 |
| `area:standalone` | Space外で単独実行できる形への分離 | 人間 |
| `type:bug` / `type:feature` / `type:chore` | 種別 | 人間 |

ルール: エージェントが自分で次の工程の `agent:*` ラベルを付けない。次工程の許可は人間が出す。

## 最初の Issue 候補（優先順のたたき台）

1. `area:standalone` — `@hatch/space-sdk` 依存の分離方針を決める。現状 clone しても `bun install` できない（公開npmに無い）。SDK利用箇所は client 3ファイル＋build＋server actions。分離するなら API 境界を自前HTTPに置き換える設計が要る。まず調査Issueとして切る。
2. `type:chore` — `icon.webp` がリポジトリ未投入（バイナリpush経路の制約）。手元から1回pushすれば済む。
3. `area:margin` — N/S倍率・信用倍率・期日投影の計算に単体テストを付ける。現状テストスクリプトが無く、数値の正しさは目視確認のみ。計算部分を純関数に切り出せば Space 外でもテストできる。
4. `type:chore` — ライセンス未設定。public なので、付けるか付けないか（付けない＝All rights reserved）を明示するか決める。

## このパックの中身

- `.github/ISSUE_TEMPLATE/feature.yml` / `bug.yml` / `investigation.yml`
- `.github/pull_request_template.md`
- `.github/workflows/assign-to-copilot.yml.draft`（有効化は要判断・PAT必要）
- `docs/labels.md`（ラベル作成コマンド集）

この運用を初期運用として採用する。自動割り当てworkflowは下書きのまま保留し、有効化は別途判断する。
