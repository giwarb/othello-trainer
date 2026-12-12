/**
 * 短手数の詰めオセロ(3手詰め・5手詰め)の問題データ組み立て。
 *
 * 通常の詰めオセロ(`assemble.ts`、空き6〜20)は「最善で+N」を最後まで維持する
 * 形式で手数が長く、正解以外の手でもたいてい勝ててしまう(石差が減るだけ)。
 * こちらは次の条件を全て満たす局面だけを採用する、短く鋭い練習用の問題集:
 *
 * - 手数 = 空きマス数(詰めオセロの一般的な数え方。自分と相手の手を合わせて数える)。
 *   3手詰め=空き3、5手詰め=空き5。
 * - 出題局面の手番側が、完全読みで勝てる(最終石差 > 0)。
 * - 勝てる手(最終石差 > 0)がちょうど1つだけ。
 * - それ以外の合法手は全て負け(最終石差 < 0。引き分けになる手がある局面は除外)。
 * - 合法手が一定数以上ある(3手詰めは2手以上、5手詰めは3手以上)。選択肢が1つだけの
 *   局面は練習にならないため。
 *
 * 入力は `engine/src/bin/puzzlegen.rs evaluate` の生データ(完全読み済み)で、
 * 出力は通常の詰めオセロと同じ `Puzzle` 形式に `mateLength` を足したもの。
 * プレイ中の判定は既存の `judgePuzzleMove`(最善結果の維持)をそのまま使う。
 */

import { computeApparentRankAndTrap } from './assemble.ts'
import { bucketDifficultyThresholds, difficultyRawScore, levelForScore } from './difficulty.ts'
import { analyzeMoveOutcomes } from './filters.ts'
import { obfToSerializedBoard } from './obf.ts'
import { deriveTagsFromMultiple } from './tags.ts'
import type { MateLength, PuzzleMove, RawPuzzleGenCandidate, ShortPuzzle } from './types.ts'

/** 手数ごとの、出題局面に必要な合法手の最小数。 */
export const MIN_LEGAL_MOVES: Readonly<Record<MateLength, number>> = { 3: 2, 5: 3 }

export interface ShortAssembleStats {
  readonly totalCandidates: number
  readonly acceptedCount: number
  /** 空きマス数が手数と一致しない候補の件数。 */
  readonly rejectedEmpties: number
  /** 合法手が少なすぎる候補の件数。 */
  readonly rejectedFewMoves: number
  /** 勝てない、勝ち手が2つ以上、または引き分けの手がある候補の件数。 */
  readonly rejectedNotSharp: number
  /** 同じ局面の重複の件数。 */
  readonly rejectedDuplicate: number
}

/**
 * 各手の完全読み値(手番側視点の最終石差)から、
 * 「勝てる手がちょうど1つで、残りは全て負け」を満たすかを判定する。
 * 満たす場合は勝ち手のインデックス、満たさない場合は `null` を返す。
 */
export function onlyWinningMoveIndex(values: readonly number[]): number | null {
  let winner: number | null = null
  for (let i = 0; i < values.length; i++) {
    const v = values[i]!
    if (v > 0) {
      if (winner !== null) return null
      winner = i
    } else if (v === 0) {
      return null
    }
  }
  return winner
}

/**
 * `rawCandidates` から `mateLength` 手詰めの問題を組み立てる。
 * `limit` を指定すると、採用順に先頭からその件数までに切り詰める。
 * `idPrefix` を省略すると `short{mateLength}-` を使う(IDは採用順の通し番号)。
 */
export function assembleShortPuzzles(
  rawCandidates: readonly RawPuzzleGenCandidate[],
  mateLength: MateLength,
  options: { limit?: number; idPrefix?: string } = {},
): { puzzles: ShortPuzzle[]; stats: ShortAssembleStats } {
  const idPrefix = options.idPrefix ?? `short${mateLength}-`
  let rejectedEmpties = 0
  let rejectedFewMoves = 0
  let rejectedNotSharp = 0
  let rejectedDuplicate = 0
  const seen = new Set<string>()

  const drafts: Array<{ raw: RawPuzzleGenCandidate; winner: number; rawScore: number }> = []
  for (const raw of rawCandidates) {
    if (options.limit !== undefined && drafts.length >= options.limit) break
    if (raw.empties !== mateLength) {
      rejectedEmpties++
      continue
    }
    if (raw.moves.length < MIN_LEGAL_MOVES[mateLength]) {
      rejectedFewMoves++
      continue
    }
    const winner = onlyWinningMoveIndex(raw.moves.map((m) => m.valueForMover))
    if (winner === null) {
      rejectedNotSharp++
      continue
    }
    const key = `${raw.board}_${raw.sideToMove}`
    if (seen.has(key)) {
      rejectedDuplicate++
      continue
    }
    seen.add(key)

    const { apparentRank, trapScore } = computeApparentRankAndTrap(raw.moves, [winner])
    const rawScore = difficultyRawScore({ empties: raw.empties, apparentRank, trapScore })
    drafts.push({ raw, winner, rawScore })
  }

  const thresholds = bucketDifficultyThresholds(drafts.map((d) => d.rawScore))

  const puzzles: ShortPuzzle[] = drafts.map((d, index) => {
    const { raw, winner } = d
    const values = raw.moves.map((m) => m.valueForMover)
    const analysis = analyzeMoveOutcomes(values)
    const moves: PuzzleMove[] = raw.moves.map((m, i) => ({
      square: m.square,
      discDiffForMover: m.valueForMover,
      isBest: i === winner,
    }))
    return {
      id: `${idPrefix}${index + 1}`,
      board: obfToSerializedBoard(raw.board),
      sideToMove: raw.sideToMove,
      empties: raw.empties,
      correctMoves: [raw.moves[winner]!.square],
      bestDiscDiff: analysis.best,
      outcome: 'win',
      clarityMargin: analysis.clarityMargin,
      moves,
      difficulty: levelForScore(d.rawScore, thresholds),
      difficultyRawScore: d.rawScore,
      tags: deriveTagsFromMultiple([raw.moves[winner]!]),
      mateLength,
    }
  })

  return {
    puzzles,
    stats: {
      totalCandidates: rawCandidates.length,
      acceptedCount: puzzles.length,
      rejectedEmpties,
      rejectedFewMoves,
      rejectedNotSharp,
      rejectedDuplicate,
    },
  }
}
