#!/usr/bin/env node
// 中盤練習の追加ステージ(実戦形の中盤局面)の生成。
//
// 実行: リポジトリルートから
//   `node --experimental-strip-types puzzlegen/generate-midgame.ts`
// (`app/` 配下の `npm run midgame:stages:build` でも同じ。`cargo` がPATHに通っている必要がある)。
//
// 流れ:
//   1. `engine/src/bin/puzzlegen.rs midgame` を候補番号の区切り(BATCH件)ごとに呼び、
//      自己対戦で作った中盤局面を、アプリの中盤練習と同じ探索条件で全手評価する。
//   2. 区切りごとに結果をチェックポイント(OSの一時ディレクトリ)へ追記する。途中で止めても、
//      次に実行すると終わった区切りは飛ばして続きから再開する。
//   3. `app/src/midgame/generatedStages.ts` の条件(互角に近く、最善手がはっきりしている)で選び、
//      `app/public/midgame-stages.json` に書き出す。
//
// 4コアで1候補あたり約1秒(並列4)。候補1400件で6分前後。

import { spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  MAX_EMPTIES,
  MIN_EMPTIES,
  selectMidgameStageCandidates,
  type RawMidgameCandidate,
} from '../app/src/midgame/generatedStages.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..')
const outputPath = path.resolve(repoRoot, 'app/public/midgame-stages.json')
const weightsPath = path.resolve(repoRoot, 'app/public/pattern_v7.bin')

const SEED = 20261212
const TARGET = 200
const TOTAL_CANDIDATES = 1400
const BATCH = 100
const WORKERS = Math.max(1, Math.min(8, os.cpus().length))
const checkpointPath = path.join(os.tmpdir(), `othello-trainer-midgame-${SEED}-${TOTAL_CANDIDATES}.jsonl`)
const doneMarkerPath = `${checkpointPath}.batches`

function main(): void {
  const doneBatches = new Set(
    existsSync(doneMarkerPath) ? readFileSync(doneMarkerPath, 'utf-8').split('\n').filter(Boolean).map(Number) : [],
  )
  for (let start = 0; start < TOTAL_CANDIDATES; start += BATCH) {
    if (doneBatches.has(start)) continue
    const result = spawnSync(
      'cargo',
      [
        'run', '--release', '--bin', 'puzzlegen', '--', 'midgame',
        '--skip', String(start),
        '--count', String(Math.min(TOTAL_CANDIDATES, start + BATCH)),
        '--min-empties', String(MIN_EMPTIES),
        '--max-empties', String(MAX_EMPTIES),
        '--seed', String(SEED),
        '--weights', weightsPath,
        '--workers', String(WORKERS),
      ],
      { cwd: repoRoot, encoding: 'utf-8', maxBuffer: 1024 * 1024 * 256, stdio: ['ignore', 'pipe', 'inherit'] },
    )
    if (result.status !== 0) throw new Error(`puzzlegen midgame failed with exit code ${result.status}`)
    appendFileSync(checkpointPath, result.stdout, 'utf-8')
    appendFileSync(doneMarkerPath, `${start}\n`, 'utf-8')
    console.log(`[puzzlegen:midgame] batch ${start}-${start + BATCH - 1} done (checkpoint: ${checkpointPath})`)
  }

  const raws = readFileSync(checkpointPath, 'utf-8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as RawMidgameCandidate)
  const unique = [...new Map(raws.map((r) => [r.seq, r])).values()]
  const stages = selectMidgameStageCandidates(unique, TARGET)
  console.log(`[puzzlegen:midgame] candidates=${unique.length} accepted=${stages.length}`)
  if (stages.length < TARGET) {
    console.warn(`[puzzlegen:midgame] warning: ${stages.length}/${TARGET} しか集まりませんでした(TOTAL_CANDIDATES を増やしてください)`)
  }
  writeFileSync(outputPath, `${JSON.stringify({ generatedAt: new Date().toISOString(), stages })}\n`, 'utf-8')
  console.log(`[puzzlegen:midgame] wrote ${stages.length} stages to ${outputPath}`)
}

main()
