# Lifro

筋トレの記録・種目管理・統計・タイマーをまとめた個人用 PWA。

## 開発

```bash
bun install
bun dev
```

必須環境変数は `src/auth.ts` の `requireEnv` / `resolveAuthURL` を正本とする。未設定時は起動時に失敗する。
シード用の `DEV_USER_EMAIL` は `src/server/infrastructure/database/drizzle/seed.ts` を参照する。

## チェック

`package.json` の `scripts` が正本。

```bash
bun run lint
bun run typecheck
bun run test
```

## ドキュメント

- 要求・要件: `docs/requirements/`
- 画面遷移: `docs/design/画面遷移図.md`
- デプロイ: `docs/deployment.md`
- 意思決定の履歴: `docs/adr/`
