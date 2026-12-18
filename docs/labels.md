# ラベル作成コマンド

`gh` が使える環境で、リポジトリ所有者が実行する想定。

```bash
gh label create "agent:ready" --repo Namy3242/japan-stock-chart --color 0E8A16 --description "内容が固まりエージェントに割り当ててよい（人間だけが付ける）"
gh label create "status:plan-review" --repo Namy3242/japan-stock-chart --color FBCA04 --description "計画・調査結果の確認待ち"
gh label create "status:needs-info" --repo Namy3242/japan-stock-chart --color D93F0B --description "情報不足で停止中"
gh label create "area:data" --repo Namy3242/japan-stock-chart --color 1D76DB --description "データ源・取得・基準日時"
gh label create "area:chart" --repo Namy3242/japan-stock-chart --color 1D76DB --description "チャート描画・指標・描画ツール"
gh label create "area:margin" --repo Namy3242/japan-stock-chart --color 5319E7 --description "信用需給・期日圧力・N/S倍率"
gh label create "area:standalone" --repo Namy3242/japan-stock-chart --color 0052CC --description "Space外で単独実行できる形への分離"
gh label create "type:bug" --repo Namy3242/japan-stock-chart --color D73A4A --description "バグ"
gh label create "type:feature" --repo Namy3242/japan-stock-chart --color A2EEEF --description "機能追加・改善"
gh label create "type:chore" --repo Namy3242/japan-stock-chart --color FEF2C0 --description "整備・雑務"
```

ルール: `agent:*` は人間が次工程を許可した証拠。エージェント自身に付けさせない。
