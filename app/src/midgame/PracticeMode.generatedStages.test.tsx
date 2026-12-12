// @vitest-environment jsdom
/**
 * 中盤練習ステージ一覧に、定石ステージの後ろへ実戦中盤ステージ
 * (`public/midgame-stages.json`)が並ぶことを検証する。
 * モック方針は`PracticeMode.reviewFilter.test.tsx`と同じ(Board/engineをスタブ化、
 * 定石DBは合成DB、生成ステージの読み込みは固定データに差し替え)。
 */
import { render } from 'preact'
import { act } from 'preact/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildJosekiDb } from '../joseki/buildDb.ts'
import type { RawJosekiLine } from '../joseki/types.ts'
import type { GeneratedMidgameStageFile } from './generatedStages.ts'

vi.mock('../components/Board.tsx', () => ({
  Board: () => (
    <button type="button" data-testid="stub-board">
      board
    </button>
  ),
}))

const SYNTHETIC_LINES: RawJosekiLine[] = [
  { name: 'テスト定石A', aliases: [], moves: ['f5', 'f4'], firstMoveBasis: 'f5', depth: 2 },
  { name: 'テスト定石B', aliases: [], moves: ['f5', 'd6'], firstMoveBasis: 'f5', depth: 2 },
]
const SYNTHETIC_DB = buildJosekiDb(SYNTHETIC_LINES)

const GENERATED: GeneratedMidgameStageFile = {
  generatedAt: '2026-12-12T00:00:00.000Z',
  stages: [
    {
      board: { black: '0x000000000001ffff', white: '0x00000003fffe0000' },
      sideToMove: 'black',
      empties: 30,
      bestMove: 'c4',
      bestEval: 1,
      bestGap: 3,
    },
    {
      board: { black: '0x00000000000fffff', white: '0x0000000ffff00000' },
      sideToMove: 'white',
      empties: 28,
      bestMove: 'e6',
      bestEval: -2,
      bestGap: 2.5,
    },
  ],
}

vi.mock('../joseki/lookup.ts', () => ({
  loadJosekiDb: () => Promise.resolve(SYNTHETIC_DB),
  lookupJosekiNode: () => null,
}))

vi.mock('./generatedStages.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./generatedStages.ts')>()),
  loadGeneratedMidgameStages: () => Promise.resolve(GENERATED),
}))

vi.mock('../engine/sharedClient.ts', () => ({
  getSharedEngineClient: () => ({
    requestAnalyzeAll: () => Promise.reject(new Error('このテストでは使用しない')),
    requestAnalyze: () => Promise.reject(new Error('このテストでは使用しない')),
    requestFeatureSet: () => Promise.reject(new Error('このテストでは使用しない')),
    requestEvalTerms: () => Promise.reject(new Error('このテストでは使用しない')),
    terminate: () => {},
  }),
}))

async function flushAsyncEffects(rounds = 10): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

describe('中盤練習: 実戦中盤ステージの追加', () => {
  let container: HTMLDivElement

  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('othello-trainer:midgame-stage-stars-migrated', '1')
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(() => {
    render(null, container)
    container.remove()
  })

  it('定石ステージの後ろに、通し番号の続きで「実戦中盤 空きN」として並ぶ', async () => {
    const { PracticeMode } = await import('./PracticeMode.tsx')
    await act(async () => {
      render(<PracticeMode />, container)
    })
    await flushAsyncEffects()

    expect(container.textContent).toContain('全4問')
    const cells = Array.from(container.querySelectorAll<HTMLElement>('.midgame-stage-grid__cell'))
    expect(cells.map((cell) => cell.querySelector('.midgame-stage-grid__number')?.textContent)).toEqual([
      '1',
      '2',
      '3',
      '4',
    ])
    expect(cells.map((cell) => cell.querySelector('.midgame-stage-grid__name')?.textContent)).toEqual([
      'テスト定石A',
      'テスト定石B',
      '実戦中盤 空き30',
      '実戦中盤 空き28',
    ])
  })
})
