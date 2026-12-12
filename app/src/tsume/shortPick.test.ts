import { describe, expect, it } from 'vitest'
import { pickShortPuzzle, shortPoolStats } from './shortPick.ts'
import type { StageProgress } from './stageProgress.ts'
import type { MateLength, ShortPuzzle } from './types.ts'

function puzzle(id: string, mateLength: MateLength): ShortPuzzle {
  return {
    id,
    board: { black: '0x0', white: '0x0' },
    sideToMove: 'black',
    empties: mateLength,
    correctMoves: ['a1'],
    bestDiscDiff: 2,
    outcome: 'win',
    clarityMargin: 4,
    moves: [],
    difficulty: 1,
    difficultyRawScore: 0,
    tags: [],
    mateLength,
  }
}

const cleared = {
  firstClearedAt: '2026-12-12T00:00:00Z',
  lastClearedAt: '2026-12-12T00:00:00Z',
  clearCount: 1,
  failCount: 0,
  lastResult: 'clear',
  lastAttemptAt: '2026-12-12T00:00:00Z',
} as const
const pool = [puzzle('s3-1', 3), puzzle('s3-2', 3), puzzle('s3-3', 3), puzzle('s5-1', 5)]

describe('tsume/shortPick', () => {
  it('指定した手数の問題だけから選ぶ', () => {
    expect(pickShortPuzzle(pool, 5, {}).id).toBe('s5-1')
  })

  it('未クリアの問題を優先する', () => {
    const progress = { 's3-1': cleared, 's3-2': cleared } satisfies StageProgress
    for (const r of [0, 0.5, 0.99]) {
      expect(pickShortPuzzle(pool, 3, progress, null, () => r).id).toBe('s3-3')
    }
  })

  it('全問クリア済みなら全問から選び、直前と同じ問題は避ける', () => {
    const progress = { 's3-1': cleared, 's3-2': cleared, 's3-3': cleared } satisfies StageProgress
    const picked = new Set([0, 0.4, 0.9].map((r) => pickShortPuzzle(pool, 3, progress, 's3-1', () => r).id))
    expect(picked.has('s3-1')).toBe(false)
    expect(picked.size).toBe(2)
  })

  it('問題が1問しか無ければ直前と同じでもそれを返す', () => {
    expect(pickShortPuzzle(pool, 5, {}, 's5-1').id).toBe('s5-1')
  })

  it('その手数の問題が無ければ RangeError', () => {
    expect(() => pickShortPuzzle([puzzle('a', 3)], 5, {})).toThrow(RangeError)
  })

  it('問題数とクリア数を数える', () => {
    const progress = { 's3-1': cleared } satisfies StageProgress
    expect(shortPoolStats(pool, 3, progress)).toEqual({ total: 3, cleared: 1 })
  })
})
