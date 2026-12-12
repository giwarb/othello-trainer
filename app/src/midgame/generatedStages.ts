/**
 * 中盤練習の追加ステージ(自己対戦で作った実戦形の中盤局面)。
 *
 * 定石DBの終端局面から作るステージ(`stagePool.ts`、111問・序盤寄り)に加えて、
 * `puzzlegen/generate-midgame.ts` が作った `public/midgame-stages.json` の局面を
 * ステージとして後ろに並べる。生成時は、アプリの中盤練習と同じ探索条件
 * (`MIDGAME_ANALYZE_LIMIT` 相当、本番パターン重み)で全合法手を評価し、
 * 次の条件を満たす局面だけを採用する(`selectMidgameStageCandidates`):
 *
 * - 空きマス数が26〜40(定石ステージより後の、本当の中盤)。
 * - 互角に近い: 最善手の評価値の絶対値が `MAX_ABS_BEST_EVAL` 石以下。
 * - 最善手がはっきりしている: 最善手と次善手の差が `MIN_BEST_GAP` 石以上。
 * - 合法手が `MIN_LEGAL_MOVES` 手以上ある。
 * - 全ての手が中盤探索で評価されている(完全読みが混ざっていない)。
 */

import type { Side } from '../game/othello.ts'
import { hashBoard } from '../joseki/normalize.ts'
import type { MidgameStage } from './stagePool.ts'
import type { SerializedBoard } from './types.ts'

export const MIN_EMPTIES = 26
export const MAX_EMPTIES = 40
export const MAX_ABS_BEST_EVAL = 6
export const MIN_BEST_GAP = 2
export const MIN_LEGAL_MOVES = 5

/** `engine/src/bin/puzzlegen.rs midgame` が出す1局面ぶんの生データ。 */
export interface RawMidgameCandidate {
  readonly seq: number
  /** OBF形式(64文字 `X`/`O`/`-`)。 */
  readonly board: string
  readonly sideToMove: Side
  readonly empties: number
  readonly moves: ReadonlyArray<{ readonly move: string; readonly discDiff: number; readonly type: string }>
}

/** `public/midgame-stages.json` の1件。 */
export interface GeneratedMidgameStage {
  readonly board: SerializedBoard
  readonly sideToMove: Side
  readonly empties: number
  /** 生成時の最善手(参考情報。プレイ中の判定はその場のエンジン解析で行う)。 */
  readonly bestMove: string
  /** 生成時の最善手の評価値(手番視点の石差)。 */
  readonly bestEval: number
  /** 生成時の最善手と次善手の差(石)。 */
  readonly bestGap: number
}

/** `public/midgame-stages.json` 全体の形。 */
export interface GeneratedMidgameStageFile {
  readonly generatedAt: string
  readonly stages: readonly GeneratedMidgameStage[]
}

function obfToHex(obf: string): SerializedBoard {
  let black = 0n
  let white = 0n
  for (let i = 0; i < 64; i++) {
    const c = obf[i]
    if (c === 'X') black |= 1n << BigInt(i)
    else if (c === 'O') white |= 1n << BigInt(i)
  }
  const hex = (v: bigint) => `0x${v.toString(16).padStart(16, '0')}`
  return { black: hex(black), white: hex(white) }
}

/** 1局面が採用条件を満たすか判定し、満たせばステージデータにして返す(満たさなければ `null`)。 */
export function toMidgameStage(raw: RawMidgameCandidate): GeneratedMidgameStage | null {
  if (raw.empties < MIN_EMPTIES || raw.empties > MAX_EMPTIES) return null
  if (raw.moves.length < MIN_LEGAL_MOVES) return null
  if (raw.moves.some((m) => m.type !== 'midgame')) return null
  const sorted = [...raw.moves].sort((a, b) => b.discDiff - a.discDiff)
  const best = sorted[0]!
  const second = sorted[1]!
  if (Math.abs(best.discDiff) > MAX_ABS_BEST_EVAL) return null
  const gap = best.discDiff - second.discDiff
  if (gap < MIN_BEST_GAP) return null
  return {
    board: obfToHex(raw.board),
    sideToMove: raw.sideToMove,
    empties: raw.empties,
    bestMove: best.move,
    bestEval: Math.round(best.discDiff * 100) / 100,
    bestGap: Math.round(gap * 100) / 100,
  }
}

/** 生データ(`seq`順に並べ替える)から採用条件を満たす局面を、重複を除いて最大 `limit` 件選ぶ。 */
export function selectMidgameStageCandidates(
  raws: readonly RawMidgameCandidate[],
  limit: number,
): GeneratedMidgameStage[] {
  const out: GeneratedMidgameStage[] = []
  const seen = new Set<string>()
  for (const raw of [...raws].sort((a, b) => a.seq - b.seq)) {
    if (out.length >= limit) break
    const stage = toMidgameStage(raw)
    if (!stage) continue
    const key = `${stage.board.black}_${stage.board.white}_${stage.sideToMove}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(stage)
  }
  return out
}

/** 生成ステージの一覧表示名。 */
export function generatedStageLabel(stage: GeneratedMidgameStage): string {
  return `実戦中盤 空き${stage.empties}`
}

/**
 * 定石ステージ(`buildMidgameStagePool`の結果)の後ろに生成ステージを並べる。
 * キーは定石ステージと同じ`hashBoard`形式(`${blackHex}_${whiteHex}_${side}`)なので、
 * 進捗記録(`stageProgress.ts`)はそのまま使える。既にあるキーと重なる局面は飛ばす。
 * `stageNumber`は定石ステージの続きの通し番号にする。
 */
export function appendGeneratedStages(
  base: readonly MidgameStage[],
  generated: readonly GeneratedMidgameStage[],
): MidgameStage[] {
  const out = [...base]
  const seen = new Set(base.map((stage) => stage.key))
  for (const stage of generated) {
    const board = { black: BigInt(stage.board.black), white: BigInt(stage.board.white) }
    const key = hashBoard(board, stage.sideToMove)
    if (seen.has(key)) continue
    seen.add(key)
    out.push({
      key,
      stageNumber: out.length + 1,
      board,
      sideToMove: stage.sideToMove,
      josekiNames: [],
      label: generatedStageLabel(stage),
    })
  }
  return out
}

const cachedGeneratedStages: { current: Promise<GeneratedMidgameStageFile> | null } = { current: null }

/** `public/midgame-stages.json` を読み込む(成功した結果だけキャッシュする)。 */
export function loadGeneratedMidgameStages(
  fetchImpl: typeof fetch = fetch,
  basePath: string = import.meta.env.BASE_URL,
): Promise<GeneratedMidgameStageFile> {
  if (cachedGeneratedStages.current) return cachedGeneratedStages.current
  const promise = fetchImpl(`${basePath}midgame-stages.json`).then(async (response) => {
    if (!response.ok) throw new Error(`midgame-stages.json: HTTP ${response.status}`)
    return (await response.json()) as GeneratedMidgameStageFile
  })
  cachedGeneratedStages.current = promise
  promise.catch(() => {
    if (cachedGeneratedStages.current === promise) cachedGeneratedStages.current = null
  })
  return promise
}

/** テスト専用: `loadGeneratedMidgameStages` のキャッシュをリセットする。 */
export function resetGeneratedMidgameStagesCacheForTest(): void {
  cachedGeneratedStages.current = null
}
