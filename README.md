# Lifro

筋トレの記録と成果の可視化を行う個人用 PWA。種目・記録・ルーティン・タイマー・統計を扱う。

## 開発

前提: Bun。デプロイには Cloudflare アカウントを使う。

```bash
bun install
bunx wrangler d1 migrations apply lifro --local
bun dev
```

`bunx wrangler d1 migrations apply ... --local` はローカル D1 の初回セットアップ時だけ必要。`bun dev` は `@cloudflare/vite-plugin` 経由で `wrangler.toml` の D1 バインディングを使う。認証には次の環境変数が必須で、未設定時は起動時に throw する。

- `BETTER_AUTH_SECRET`
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `BETTER_AUTH_URL`（本番のみ必須。例: `https://<worker>.workers.dev`）

コマンドと依存関係の正本は `package.json`。DB スキーマは `src/server/infrastructure/database/drizzle/schema.ts`、マイグレーションは `drizzle/`。

## ドキュメント

- `docs/requirements/`: 要求定義・要件定義
- `docs/design/画面遷移図.md`: 画面導線
- `docs/adr/`: 設計判断の履歴
- `docs/deployment.md`: デプロイと運用

## デプロイ

`main` への push で GitHub Actions が Cloudflare Workers へデプロイする。手順とロールバックは `docs/deployment.md`。
