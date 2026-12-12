import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { legalMoves, squareToNotation } from '../game/othello.ts'
import { hashBoard } from '../joseki/normalize.ts'
import {
  appendGeneratedStages,
  MAX_ABS_BEST_EVAL,
  MAX_EMPTIES,
  MIN_BEST_GAP,
  MIN_EMPTIES,
  MIN_LEGAL_MOVES,
  selectMidgameStageCandidates,
  toMidgameStage,
  type GeneratedMidgameStageFile,
  type RawMidgameCandidate,
} from './generatedStages.ts'
import type { MidgameStage } from './stagePool.ts'

// 空き30マスの適当な盤面(OBF)。採用判定だけを見るので局面の妥当性は問わない。
const BOARD_30 = `${'X'.repeat(17)}${'O'.repeat(17)}${'-'.repeat(30)}`

function raw(overrides: Partial<RawMidgameCandidate> = {}): RawMidgameCandidate {
  return {
    seq: 0,
    board: BOARD_30,
    sideToMove: 'black',
    empties: 30,
    moves: [
      { move: 'c4', discDiff: 2, type: 'midgame' },
      { move: 'd3', discDiff: -1, type: 'midgame' },
      { move: 'e6', discDiff: -3, type: 'midgame' },
      { move: 'f5', discDiff: -4, type: 'midgame' },
      { move: 'g2', discDiff: -12, type: 'midgame' },
    ],
    ...overrides,
  }
}

describe('toMidgameStage', () => {
  it('条件を満たす局面を、最善手・評価値・次善手との差つきで返す', () => {
    const stage = toMidgameStage(raw())
    expect(stage).toEqual({
      board: { black: '0x000000000001ffff', white: '0x00000003fffe0000' },
      sideToMove: 'black',
      empties: 30,
      bestMove: 'c4',
      bestEval: 2,
      bestGap: 3,
    })
  })

  it('最善手と次善手の差が小さい局面は採用しない', () => {
    const moves = raw().moves.map((m, i) => (i === 1 ? { ...m, discDiff: 2 - MIN_BEST_GAP + 0.5 } : m))
    expect(toMidgameStage(raw({ moves }))).toBeNull()
  })

  it('最善でも大差がつく(互角でない)局面は採用しない', () => {
    const moves = raw().moves.map((m) => ({ ...m, discDiff: m.discDiff + MAX_ABS_BEST_EVAL }))
    expect(toMidgameStage(raw({ moves }))).toBeNull()
  })

  it('合法手が少ない・完全読みが混ざる・空きマスが範囲外の局面は採用しない', () => {
    expect(toMidgameStage(raw({ moves: raw().moves.slice(0, MIN_LEGAL_MOVES - 1) }))).toBeNull()
    expect(toMidgameStage(raw({ moves: raw().moves.map((m) => ({ ...m, type: 'exact' })) }))).toBeNull()
    expect(toMidgameStage(raw({ empties: MIN_EMPTIES - 1 }))).toBeNull()
    expect(toMidgameStage(raw({ empties: MAX_EMPTIES + 1 }))).toBeNull()
  })
})

describe('selectMidgameStageCandidates', () => {
  it('seq順に選び、同じ局面は1つにまとめ、件数を上限で切る', () => {
    const picked = selectMidgameStageCandidates(
      [raw({ seq: 2, sideToMove: 'white' }), raw({ seq: 1 }), raw({ seq: 3 }), raw({ seq: 4, empties: 50 })],
      5,
    )
    expect(picked.map((s) => s.sideToMove)).toEqual(['black', 'white'])
    expect(selectMidgameStageCandidates([raw({ seq: 1 }), raw({ seq: 2, sideToMove: 'white' })], 1)).toHaveLength(1)
  })
})

describe('appendGeneratedStages', () => {
  const base: MidgameStage[] = [
    {
      key: hashBoard({ black: 0x0000000810000000n, white: 0x0000001008000000n }, 'black'),
      stageNumber: 1,
      board: { black: 0x0000000810000000n, white: 0x0000001008000000n },
      sideToMove: 'black',
      josekiNames: ['テストライン'],
    },
  ]

  it('定石ステージの後ろに通し番号の続きで並べ、表示名に空きマス数を入れる', () => {
    const generated = toMidgameStage(raw())!
    const pool = appendGeneratedStages(base, [generated])
    expect(pool).toHaveLength(2)
    expect(pool[1]).toMatchObject({
      key: hashBoard({ black: 0x1ffffn, white: 0x3fffe0000n }, 'black'),
      stageNumber: 2,
      sideToMove: 'black',
      josekiNames: [],
      label: '実戦中盤 空き30',
    })
  })

  it('定石ステージと同じ局面は追加しない', () => {
    const dup = {
      board: { black: '0x0000000810000000', white: '0x0000001008000000' },
      sideToMove: 'black' as const,
      empties: 30,
      bestMove: 'c4',
      bestEval: 0,
      bestGap: 3,
    }
    expect(appendGeneratedStages(base, [dup])).toHaveLength(1)
  })
})

describe('public/midgame-stages.json(生成済みデータ)', () => {
  const file = JSON.parse(
    readFileSync(path.resolve(__dirname, '../../public/midgame-stages.json'), 'utf-8'),
  ) as GeneratedMidgameStageFile

  it('200問あり、どれも採用条件を満たし、合法手のある手番で、重複がない', () => {
    expect(file.stages).toHaveLength(200)
    const keys = new Set<string>()
    for (const stage of file.stages) {
      const board = { black: BigInt(stage.board.black), white: BigInt(stage.board.white) }
      expect(board.black & board.white).toBe(0n)
      const empties = 64 - (board.black | board.white).toString(2).split('1').length + 1
      expect(empties).toBe(stage.empties)
      expect(stage.empties).toBeGreaterThanOrEqual(MIN_EMPTIES)
      expect(stage.empties).toBeLessThanOrEqual(MAX_EMPTIES)
      expect(Math.abs(stage.bestEval)).toBeLessThanOrEqual(MAX_ABS_BEST_EVAL)
      expect(stage.bestGap).toBeGreaterThanOrEqual(MIN_BEST_GAP)
      expect(legalMoves(board, stage.sideToMove).map(squareToNotation)).toContain(stage.bestMove)
      keys.add(hashBoard(board, stage.sideToMove))
    }
    expect(keys.size).toBe(file.stages.length)
  })
})
