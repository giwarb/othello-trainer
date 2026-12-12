// @vitest-environment jsdom
/**
 * ホーム画面の中盤練習カードの「クリア x/N」が、中盤練習画面と同じく
 * 実戦中盤ステージ(`public/midgame-stages.json`)も含めた総数になることを検証する。
 * モック方針は`app.home.progress.test.tsx`と同じ。
 */
import 'fake-indexeddb/auto'
import { render } from 'preact'
import { act } from 'preact/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildJosekiDb } from './joseki/buildDb.ts'
import type { RawJosekiLine } from './joseki/types.ts'
import type { GeneratedMidgameStageFile } from './midgame/generatedStages.ts'
import type { Puzzle, PuzzleFile } from './tsume/types.ts'

vi.mock('./components/Board.tsx', () => ({
  Board: () => <button type="button" data-testid="stub-board" />,
  FLIP_ANIMATION_MS: 0,
  DISPLAY_GAP_MS: 0,
}))

vi.mock('./engine/sharedClient.ts', () => ({
  getSharedEngineClient: () => ({
    requestAnalyze: () => Promise.reject(new Error('ホーム進捗テストでは使用しない')),
    requestAnalyzeAll: () => Promise.resolve([]),
    terminate: () => {},
  }),
}))

// 2ラインの定石DB(due計算・中盤ステージ集計の両方に使う、`buildMidgameStagePool`が
// これを終端局面2件として列挙する想定)。
const LINES: RawJosekiLine[] = [
  { name: 'ライン1', aliases: [], moves: ['f5', 'f6'], firstMoveBasis: 'f5', depth: 2 },
  { name: 'ライン2', aliases: [], moves: ['f5', 'd6'], firstMoveBasis: 'f5', depth: 2 },
]
const JOSEKI_DB = buildJosekiDb(LINES)

vi.mock('./joseki/lookup.ts', () => ({
  loadJosekiDb: () => Promise.resolve(JOSEKI_DB),
  // T151: 対局モード(本テストでは未使用)が参照する拡張ブックのローダー。
  loadOpeningBookDb: () => Promise.resolve(JOSEKI_DB),
  lookupJosekiNode: () => null,
}))

function makePuzzle(id: string, difficulty: Puzzle['difficulty']): Puzzle {
  return {
    id,
    board: { black: '0x0000000810000000', white: '0x0000001008000000' },
    sideToMove: 'black',
    empties: 60,
    correctMoves: ['f5'],
    bestDiscDiff: 4,
    outcome: 'win',
    clarityMargin: 4,
    moves: [],
    difficulty,
    difficultyRawScore: 0,
    tags: [],
  }
}

const TSUME_PUZZLES: Puzzle[] = [makePuzzle('tsume-1', 1), makePuzzle('tsume-2', 2), makePuzzle('tsume-3', 3)]

vi.mock('./tsume/loadPuzzles.ts', () => ({
  loadPuzzles: () =>
    Promise.resolve<PuzzleFile>({ generatedAt: '2026-07-18T00:00:00.000Z', puzzles: TSUME_PUZZLES }),
}))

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
  ],
}

vi.mock('./midgame/generatedStages.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./midgame/generatedStages.ts')>()),
  loadGeneratedMidgameStages: () => Promise.resolve(GENERATED),
}))

/** Promiseチェーン越しのstate更新・`setTimeout(0)`を数ラウンド分待つ(他ファイルと同じ方針)。 */
async function flushAsyncEffects(rounds = 10): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

function cardProgressText(container: HTMLDivElement, label: string): string | undefined {
  const card = Array.from(container.querySelectorAll<HTMLButtonElement>('.title-screen__card')).find((btn) =>
    btn.querySelector('.title-screen__card-label')?.textContent === label,
  )
  return card?.querySelector('.title-screen__card-progress')?.textContent ?? undefined
}

describe('ホーム画面の中盤練習カード: 実戦中盤ステージも数える', () => {
  let container: HTMLDivElement

  beforeEach(() => {
    localStorage.clear()
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(() => {
    render(null, container)
    container.remove()
  })

  it('定石ステージ2問と実戦中盤ステージ1問を合わせた数を出す', async () => {
    const { App } = await import('./app.tsx')
    await act(async () => {
      render(<App />, container)
    })
    await flushAsyncEffects()

    expect(cardProgressText(container, '中盤練習')).toBe('クリア 0/3')
  })
})
