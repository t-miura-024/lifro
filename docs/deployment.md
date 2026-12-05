# デプロイ

`main` への push を契機に、GitHub Actions が本番（Cloudflare Workers）へデプロイする。ワークフローは `.github/workflows/deploy.yml` が正本。

- 実行内容: `bun install --frozen-lockfile` → `bun run lint` → `bun run typecheck` → `bun run build` → D1 マイグレーション適用 → `wrangler deploy`。
- lint / typecheck / build / マイグレーションのいずれかが失敗すると、デプロイは実行されない。
- 同時実行は `production-deploy` グループで直列化する。

## 初回セットアップ

### 1. Cloudflare API トークン

Cloudflare ダッシュボード → My Profile → API Tokens → Create Custom Token で作成する。

- 名前: `lifro-github-actions`
- 権限:
  - Account > Workers Scripts > Edit
  - Account > D1 > Edit
  - Account > Account Settings > Read
  - User > User Details > Read
  - User > Memberships > Read
- Account resources: 対象アカウント
- TTL: 無期限（自動デプロイを止めないため）

### 2. GitHub Secrets

```bash
gh secret set CLOUDFLARE_API_TOKEN -R t-miura-024/lifro
gh secret set CLOUDFLARE_ACCOUNT_ID -R t-miura-024/lifro --body "c708ddec3406bb26aea6efe401f759ac"
```

`gh secret list -R t-miura-024/lifro` で登録を確認できる。

### 3. D1 データベース

```bash
bunx wrangler d1 create lifro
```

出力の `database_id` を `wrangler.toml` の `[[d1_databases]]` に設定する。マイグレーションはデプロイ時に自動適用される。

### 4. 初回デプロイ

Secrets 設定後に `main` へ push する。`Deploy production` が起動し、成功すると本番が更新される。

## 通常運用

- `main` への push はすべてデプロイ対象（docs のみの変更も含む）。
- 手動で再実行する場合は、GitHub Actions の `Deploy production` → `Run workflow` を `main` で実行する。
- 通知は GitHub の標準通知（メール / Actions 画面）を使う。

## 失敗時

- 本番は直前の成功バージョンのまま残る。
- D1 マイグレーションは自動ロールバックされない。途中で失敗した場合、それ以前に適用済みのマイグレーションは残る。D1 Time Travel で戻すか、失敗した文を手動で補う。
- マイグレーション成功後にデプロイだけが失敗した場合、DB は新スキーマのまま旧コードが動く。後方互換の原則で吸収する。
- 原因を修正して `main` へ再 push する。

## ロールバック

コードのみを戻す場合:

```bash
bunx wrangler rollback
```

D1 のデータも戻す場合は D1 Time Travel を別途使う。ロールバックは自動化していない（手動判断）。

## D1 マイグレーションの原則

- 後方互換（列・テーブルの追加など）を原則とする。
- 破壊的変更（列削除・型変更など）は、旧コードと新コードが共存できる2段階デプロイにする。
- マイグレーションはデプロイ前に自動適用される。
- D1 のマイグレーションはトランザクションではない。失敗時はそれ以前の適用分が残る前提で復旧する。

## 手動デプロイ（非常用）

通常は自動デプロイを使う。GitHub Actions が使えない場合の非常口:

```bash
bun run deploy
```

`bun run deploy` は build → D1 マイグレーション → `wrangler deploy` を実行する。Cloudflare の OAuth ログイン（`bunx wrangler login`）が必要。

## 補足

- 本番のみ。プレビュー環境は作らない。
- Cloudflare は Free プラン、公開は `workers.dev` のみ。課金を避けるため Paid プランに上げない。
- 使用量は Cloudflare ダッシュボードの Metrics を正本とする。上限超過時は停止・縮退し、日次リセット後に `/api/health` → ログイン → 主要導線の順で復旧を確認する。
