#!/usr/bin/env node
// 短手数の詰めオセロ(3手詰め・5手詰め)の問題データ生成。
//
// 実行: リポジトリルートから
//   `node --experimental-strip-types puzzlegen/generate-short.ts`
// (`app/` 配下の `npm run puzzles:short:build` でも同じ。`cargo` がPATHに通っている必要がある)。
//
// 流れ:
//   1. `engine/src/bin/puzzlegen.rs candidates` で空き3・空き5の候補局面を自己対戦から集める。
//   2. `engine/src/bin/puzzlegen.rs evaluate` で全候補の全合法手を完全読みする。
//   3. `app/src/tsume/assembleShort.ts` で「勝てる手がちょうど1つ、他は全て負け」の局面だけを採用する。
//   4. `app/public/tsume-short.json` に書き出す。
//
// 空き3・5の完全読みは一瞬で終わる(候補数千件で1秒程度)ため、通常版のような
// 階層分けやチェックポイントは不要。シードは固定なので、同じエンジンなら
// 何度実行しても同じ問題・同じIDになる(挑戦記録はIDで保存されるため)。

import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { assembleShortPuzzles } from '../app/src/tsume/assembleShort.ts'
import type { MateLength, RawPuzzleGenCandidate, ShortPuzzle } from '../app/src/tsume/types.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..')
const outputPath = path.resolve(repoRoot, 'app/public/tsume-short.json')

/** 手数ごとの採用目標数・候補数・シード。採用率は実測で3手詰め約6%、5手詰め約3%。 */
const PLANS: ReadonlyArray<{ mateLength: MateLength; target: number; candidates: number; seed: number }> = [
  { mateLength: 3, target: 300, candidates: 8000, seed: 20261212 + 3 },
  { mateLength: 5, target: 300, candidates: 16000, seed: 20261212 + 5 },
]

function runPuzzlegenBin(subArgs: string[], stdin?: string): string {
  const result = spawnSync('cargo', ['run', '--release', '--bin', 'puzzlegen', '--', ...subArgs], {
    cwd: repoRoot,
    input: stdin,
    encoding: 'utf-8',
    maxBuffer: 1024 * 1024 * 512,
    stdio: ['pipe', 'pipe', 'inherit'],
  })
  if (result.status !== 0) {
    throw new Error(`puzzlegen ${subArgs[0]} failed with exit code ${result.status}`)
  }
  return result.stdout
}

function main(): void {
  const all: ShortPuzzle[] = []
  for (const plan of PLANS) {
    const candidates = runPuzzlegenBin([
      'candidates',
      '--min-empties',
      String(plan.mateLength),
      '--max-empties',
      String(plan.mateLength),
      '--target-per-empties',
      String(plan.candidates),
      '--seed',
      String(plan.seed),
    ])
    const raw = JSON.parse(
      runPuzzlegenBin(['evaluate', '--workers', '4', '--per-candidate-timeout-secs', '20'], candidates),
    ) as RawPuzzleGenCandidate[]
    const { puzzles, stats } = assembleShortPuzzles(raw, plan.mateLength, { limit: plan.target })
    console.log(`[puzzlegen:short] ${plan.mateLength}手詰め: ${JSON.stringify(stats)}`)
    if (puzzles.length < plan.target) {
      console.warn(`[puzzlegen:short] warning: ${plan.mateLength}手詰めは ${puzzles.length}/${plan.target} 問しか集まりませんでした`)
    }
    all.push(...puzzles)
  }

  const output = { generatedAt: new Date().toISOString(), puzzles: all }
  writeFileSync(outputPath, `${JSON.stringify(output)}\n`, 'utf-8')
  console.log(`[puzzlegen:short] wrote ${all.length} puzzles to ${outputPath}`)
}

main()
