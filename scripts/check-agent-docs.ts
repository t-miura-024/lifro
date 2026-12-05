import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * エージェント向けドキュメントのドリフト検出。
 *
 * `package.json`・`src/`・`drizzle/` が正本である主張を文章へ複製すると、
 * スタック移行のたびに実装と食い違う。ここでは次の3点だけを機械的に検査する。
 *
 * 1. 廃止済みスタックへの言及（正本の置き換え先をエラーに書く）
 * 2. リポジトリ内パス参照の実在
 * 3. 常時読みファイルの合計バイト数
 *
 * ADR は意思決定の履歴なので検査対象から外す。
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const ALWAYS_ON = ['.cursorrules', '.roorules', 'CONTEXT.md', 'README.md']
const ALWAYS_ON_LIMIT = 6000
const HISTORY_PREFIXES = ['docs/adr']

const STALE_STACK: { pattern: RegExp; replacement: string }[] = [
  { pattern: /Next\.js|next\/|turbopack/i, replacement: 'TanStack Start（`package.json`）' },
  { pattern: /NextAuth/i, replacement: 'better-auth（`src/auth.ts`、ADR 0008）' },
  {
    pattern: /Prisma/i,
    replacement: 'Drizzle（`src/server/infrastructure/database/drizzle/schema.ts`）',
  },
  { pattern: /PostgreSQL|Neon\b/i, replacement: 'D1（`wrangler.toml`、ADR 0012）' },
  {
    pattern: /Upstash|Redis/i,
    replacement: 'Workers Cache（ADR 0013）とクライアント state キャッシュ（ADR 0014）',
  },
  { pattern: /Vercel/i, replacement: 'Cloudflare Workers（ADR 0011）' },
  { pattern: /\bHono\b/i, replacement: 'oRPC（`src/server/orpc/router.ts`、ADR 0009）' },
  {
    pattern: /@serwist\/next|Bun Test\b|tsyringe|Storybook/i,
    replacement: '`package.json` の現行依存',
  },
]

const REPO_PATH = /`([^`\n]+)`/g
const REPO_PATH_PREFIX = /^(?:\.\/)?(?:src|docs|scripts|drizzle|public|\.github)\//

function listFiles(dir: string, acc: string[]): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const relative = path.posix.join(dir, entry.name)
    if (HISTORY_PREFIXES.some((prefix) => relative === prefix || relative.startsWith(`${prefix}/`)))
      continue
    if (entry.isDirectory()) listFiles(relative, acc)
    else if (entry.isFile() && entry.name.endsWith('.md')) acc.push(relative)
  }
  return acc
}

const files = [...ALWAYS_ON, ...listFiles('docs', [])]
const problems: string[] = []

for (const file of files) {
  const content = readFileSync(path.join(root, file), 'utf8')

  content.split('\n').forEach((line, index) => {
    for (const { pattern, replacement } of STALE_STACK) {
      if (!pattern.test(line)) continue
      problems.push(`${file}:${index + 1}: 廃止済みスタックへの言及。正本は ${replacement}`)
    }

    for (const match of line.matchAll(REPO_PATH)) {
      const token = match[1].replace(/:\d+(?:-\d+)?$/, '')
      if (!REPO_PATH_PREFIX.test(token)) continue
      if (/[*<>${}]/.test(token)) continue
      const target = token.replace(/\/$/, '')
      if (!existsSync(path.join(root, target))) {
        problems.push(`${file}:${index + 1}: 存在しないパス \`${token}\``)
      }
    }
  })
}

const alwaysOnBytes = ALWAYS_ON.reduce(
  (total, file) => total + Buffer.byteLength(readFileSync(path.join(root, file), 'utf8')),
  0,
)
if (alwaysOnBytes > ALWAYS_ON_LIMIT) {
  problems.push(
    `常時読みファイルの合計が ${alwaysOnBytes} bytes（上限 ${ALWAYS_ON_LIMIT}）。判断できない規則だけを残し、コード・型・lint で強制できる主張は削除する。`,
  )
}

if (problems.length > 0) {
  console.error(`agent docs check: ${problems.length} 件のドリフト`)
  for (const problem of problems) console.error(`- ${problem}`)
  process.exit(1)
}

console.log(
  `agent docs check: OK（${files.length} files、常時読み ${alwaysOnBytes}/${ALWAYS_ON_LIMIT} bytes）`,
)
