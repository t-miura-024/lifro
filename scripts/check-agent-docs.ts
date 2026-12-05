import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

/**
 * エージェント向けドキュメントのドリフト検出。
 *
 * 方針: 技術スタック・コマンド・スキーマはコードを正本とし、ドキュメントへ
 * 複写しない。ADR と tmp の履歴は対象外（決定の記録・作業メモのため）。
 *
 * 検出するもの:
 * 1. 削除済みスタックへの言及（コードと矛盾する記述）
 * 2. 存在しない docs/*.md への参照（リンク切れ）
 * 3. 常時読みファイルの合計バイト超過（prose の再膨張）
 */

const root = process.cwd()

/** 常時読みされるルートファイル。合計サイズも監視する。 */
const ALWAYS_ON_FILES = ['.cursorrules', '.roorules', 'CONTEXT.md', 'README.md']

/** エージェントが参照する設計・要件ドキュメント。 */
const DOC_DIRS = ['docs/design', 'docs/requirements']
const EXTRA_DOCS = ['docs/deployment.md']

/** 常時読みファイルの合計バイト上限。超えたら内容を削るか on-demand へ移す。 */
const ALWAYS_ON_BUDGET_BYTES = 9000

const REMOVED_STACK = [
  { token: 'Next.js', replacement: 'TanStack Start（package.json）' },
  { token: 'NextAuth', replacement: 'better-auth（src/auth.ts）' },
  {
    token: 'Prisma',
    replacement: 'Drizzle（src/server/infrastructure/database/drizzle/schema.ts）',
  },
  { token: 'PostgreSQL', replacement: 'D1（wrangler.toml）' },
  { token: 'Neon', replacement: 'D1（wrangler.toml）' },
  { token: 'Upstash', replacement: 'クライアント state キャッシュ（ADR 0014）' },
  { token: 'Redis', replacement: 'クライアント state キャッシュ（ADR 0014）' },
  { token: 'Vercel', replacement: 'Cloudflare Workers（wrangler.toml）' },
  { token: 'Hono', replacement: 'oRPC（src/server/orpc）' },
  { token: '@serwist/next', replacement: '@serwist/vite（vite.config.mts）' },
  { token: 'Bun Test', replacement: 'Vitest（vitest.config.mts）' },
]

function listMarkdown(dir: string): string[] {
  if (!existsSync(dir)) {
    return []
  }
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      return listMarkdown(path)
    }
    return entry.name.endsWith('.md') ? [path] : []
  })
}

const targets = [
  ...ALWAYS_ON_FILES.map((file) => join(root, file)),
  ...DOC_DIRS.flatMap((dir) => listMarkdown(join(root, dir))),
  ...EXTRA_DOCS.map((file) => join(root, file)),
].filter((file) => existsSync(file))

const problems: string[] = []

for (const file of targets) {
  const label = relative(root, file)
  const text = readFileSync(file, 'utf8')

  for (const { token, replacement } of REMOVED_STACK) {
    if (text.toLowerCase().includes(token.toLowerCase())) {
      problems.push(
        `${label}: 削除済みスタック「${token}」への言及。正本は ${replacement}。記述を削除する。`,
      )
    }
  }

  for (const match of text.matchAll(/docs\/[^\s`'"()[\]<>]+\.md/g)) {
    const referenced = match[0].replace(/[.,:;]+$/, '')
    if (!existsSync(join(root, referenced))) {
      problems.push(`${label}: 存在しない参照「${referenced}」。リンクを削除するか実在パスへ直す。`)
    }
  }
}

const alwaysOnBytes = ALWAYS_ON_FILES.reduce((total, file) => {
  const path = join(root, file)
  return existsSync(path) ? total + statSync(path).size : total
}, 0)

if (alwaysOnBytes > ALWAYS_ON_BUDGET_BYTES) {
  problems.push(
    `常時読みファイルの合計が ${alwaysOnBytes} bytes（上限 ${ALWAYS_ON_BUDGET_BYTES}）。常時読みに残すのはチェックで拾えない判断だけにし、詳細は on-demand の docs へ移す。`,
  )
}

if (problems.length > 0) {
  console.error(`agent docs check: ${problems.length} 件のドリフト`)
  for (const problem of problems) {
    console.error(`- ${problem}`)
  }
  process.exit(1)
}

console.log(
  `agent docs check: OK（${targets.length} files、常時読み ${alwaysOnBytes}/${ALWAYS_ON_BUDGET_BYTES} bytes）`,
)
