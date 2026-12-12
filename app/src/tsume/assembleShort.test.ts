import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { assembleShortPuzzles, MIN_LEGAL_MOVES, onlyWinningMoveIndex } from './assembleShort.ts'
import type { RawPuzzleGenCandidate, ShortPuzzleFile } from './types.ts'

function move(square: string, valueForMover: number, shallowEval = 0) {
  return { square, valueForMover, shallowEval, cornerSacrificeCandidate: false, stableGain: false }
}

function cand(id: string, empties: number, values: number[], board = `${id}`.padEnd(64, '-')): RawPuzzleGenCandidate {
  return {
    id,
    board,
    sideToMove: 'black',
    empties,
    moves: values.map((v, i) => move(['a1', 'b1', 'c1', 'd1', 'e1'][i]!, v, i)),
  }
}

describe('tsume/assembleShort: onlyWinningMoveIndex', () => {
  it('勝ち手が1つで残りが全て負けならその位置を返す', () => {
    expect(onlyWinningMoveIndex([-2, 4, -10])).toBe(1)
  })
  it('勝ち手が2つ以上なら null', () => {
    expect(onlyWinningMoveIndex([2, 4, -10])).toBeNull()
  })
  it('引き分けの手があれば null', () => {
    expect(onlyWinningMoveIndex([0, 4, -10])).toBeNull()
  })
  it('勝てる手が無ければ null', () => {
    expect(onlyWinningMoveIndex([-2, -4])).toBeNull()
  })
})

describe('tsume/assembleShort: assembleShortPuzzles', () => {
  it('勝ち手1つ・他は全て負けの局面だけを採用し、理由ごとに数える', () => {
    const { puzzles, stats } = assembleShortPuzzles(
      [
        cand('ok', 3, [6, -2, -4]),
        cand('two-winners', 3, [6, 2]),
        cand('draw', 3, [6, 0]),
        cand('few', 3, [6]),
        cand('wrong-empties', 5, [6, -2, -4]),
        cand('ok', 3, [6, -2, -4]),
      ],
      3,
    )
    expect(puzzles.map((p) => p.id)).toEqual(['short3-1'])
    expect(puzzles[0]!.correctMoves).toEqual(['a1'])
    expect(puzzles[0]!.mateLength).toBe(3)
    expect(puzzles[0]!.outcome).toBe('win')
    expect(puzzles[0]!.clarityMargin).toBe(8)
    expect(stats).toEqual({
      totalCandidates: 6,
      acceptedCount: 1,
      rejectedEmpties: 1,
      rejectedFewMoves: 1,
      rejectedNotSharp: 2,
      rejectedDuplicate: 1,
    })
  })

  it('5手詰めは合法手3手以上を要求する', () => {
    expect(MIN_LEGAL_MOVES[5]).toBe(3)
    const { puzzles } = assembleShortPuzzles([cand('a', 5, [6, -2]), cand('b', 5, [6, -2, -8])], 5)
    expect(puzzles.map((p) => p.board)).toHaveLength(1)
  })

  it('limit で採用数を打ち切る', () => {
    const raws = ['p', 'q', 'r'].map((id) => cand(id, 3, [6, -2]))
    expect(assembleShortPuzzles(raws, 3, { limit: 2 }).puzzles).toHaveLength(2)
  })
})

describe('tsume/assembleShort: 生成済みデータ(public/tsume-short.json)', () => {
  const file = JSON.parse(
    readFileSync(new URL('../../public/tsume-short.json', import.meta.url), 'utf-8'),
  ) as ShortPuzzleFile

  it('3手詰め・5手詰めがそれぞれ300問ある', () => {
    expect(file.puzzles.filter((p) => p.mateLength === 3)).toHaveLength(300)
    expect(file.puzzles.filter((p) => p.mateLength === 5)).toHaveLength(300)
  })

  it('全問が「空き=手数」「勝ち手1つ」「他の手は全て負け」を満たし、IDが重複しない', () => {
    const ids = new Set<string>()
    for (const p of file.puzzles) {
      expect(p.empties).toBe(p.mateLength)
      expect(p.moves.length).toBeGreaterThanOrEqual(MIN_LEGAL_MOVES[p.mateLength])
      const winners = p.moves.filter((m) => m.discDiffForMover > 0)
      expect(winners.map((m) => m.square)).toEqual(p.correctMoves)
      expect(p.moves.filter((m) => !m.isBest).every((m) => m.discDiffForMover < 0)).toBe(true)
      expect(ids.has(p.id)).toBe(false)
      ids.add(p.id)
    }
  })
})
