/**
 * 短手数の詰めオセロ(3手詰め・5手詰め)の出題選択。
 *
 * 「たくさん解きたい」用途なので、まだクリアしていない問題を優先してランダムに選ぶ。
 * 全問クリア済みなら、その手数の全問からランダムに選ぶ。直前と同じ問題は
 * (他に候補があれば)避ける。
 */

import { stageStatus, type StageProgress } from './stageProgress.ts'
import type { MateLength, ShortPuzzle } from './types.ts'

/** `pool` のうち `mateLength` 手詰めの問題数と、そのうちクリア済みの数。 */
export function shortPoolStats(
  pool: readonly ShortPuzzle[],
  mateLength: MateLength,
  progress: StageProgress,
): { total: number; cleared: number } {
  const subset = pool.filter((p) => p.mateLength === mateLength)
  return { total: subset.length, cleared: subset.filter((p) => stageStatus(progress, p.id) === 'cleared').length }
}

/**
 * `pool` から `mateLength` 手詰めの問題を1問選ぶ。
 *
 * @throws {RangeError} その手数の問題が1問も無い場合。
 */
export function pickShortPuzzle(
  pool: readonly ShortPuzzle[],
  mateLength: MateLength,
  progress: StageProgress,
  previousId: string | null = null,
  random: () => number = Math.random,
): ShortPuzzle {
  const subset = pool.filter((p) => p.mateLength === mateLength)
  if (subset.length === 0) {
    throw new RangeError(`pickShortPuzzle: no ${mateLength}-move puzzles`)
  }
  const uncleared = subset.filter((p) => stageStatus(progress, p.id) !== 'cleared')
  const base = uncleared.length > 0 ? uncleared : subset
  const candidates = base.length > 1 ? base.filter((p) => p.id !== previousId) : base
  const index = Math.min(candidates.length - 1, Math.floor(random() * candidates.length))
  return candidates[index]!
}
