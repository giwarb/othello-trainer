// @vitest-environment jsdom
/**
 * 短手数の詰めオセロ(3手詰め・5手詰め)の設定画面カードと出題のコンポーネントテスト。
 * Board/エンジンは他の`tsume/PlayMode.*.test.tsx`と同じ方針でモックする。
 */
import { render } from 'preact'
import { act } from 'preact/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bigintToHex } from '../engine/hex.ts'
import { initialBoard } from '../game/othello.ts'
import { PlayMode } from './PlayMode.tsx'
import { recordStageAttempt } from './stageProgress.ts'
import type { MateLength, PuzzleFile, ShortPuzzle, ShortPuzzleFile } from './types.ts'

vi.mock('../components/Board.tsx', () => ({
  Board: () => <button type="button" data-testid="stub-board" />,
}))

vi.mock('../engine/sharedClient.ts', () => ({
  getSharedEngineClient: () => ({
    requestAnalyzeAll: () => new Promise(() => {}),
  }),
}))

function makeShort(id: string, mateLength: MateLength): ShortPuzzle {
  const board = initialBoard()
  return {
    id,
    board: { black: bigintToHex(board.black), white: bigintToHex(board.white) },
    sideToMove: 'white',
    empties: mateLength,
    correctMoves: ['f5'],
    bestDiscDiff: 6,
    outcome: 'win',
    clarityMargin: 10,
    moves: [],
    difficulty: 2,
    difficultyRawScore: 0,
    tags: [],
    mateLength,
  }
}

const SHORT: ShortPuzzle[] = [makeShort('short3-1', 3), makeShort('short3-2', 3), makeShort('short5-1', 5)]

vi.mock('./loadPuzzles.ts', () => ({
  loadPuzzles: () => Promise.resolve<PuzzleFile>({ generatedAt: '2026-12-12T00:00:00.000Z', puzzles: [] }),
  loadShortPuzzles: () => Promise.resolve<ShortPuzzleFile>({ generatedAt: '2026-12-12T00:00:00.000Z', puzzles: SHORT }),
}))

async function flushAsyncEffects(rounds = 5): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

describe('短手数の詰めオセロ', () => {
  let container: HTMLDivElement

  beforeEach(() => {
    localStorage.clear()
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(() => {
    render(null, container)
    container.remove()
    vi.restoreAllMocks()
  })

  it('3手詰め・5手詰めのカードに問題数とクリア数が出る', async () => {
    recordStageAttempt(localStorage, 'short3-1', 'clear')
    await act(async () => {
      render(<PlayMode />, container)
    })
    await flushAsyncEffects()

    const cards = Array.from(container.querySelectorAll<HTMLButtonElement>('button.tsume-short-card'))
    expect(cards.map((c) => c.textContent)).toEqual([
      '3手詰め空き3マス・勝ち手は1つクリア 1/2',
      '5手詰め空き5マス・勝ち手は1つクリア 0/1',
    ])
    expect(cards.every((c) => !c.disabled)).toBe(true)
  })

  it('3手詰めを押すと未クリアの3手詰めが「勝てる手は1つだけ」のお題で出題される', async () => {
    recordStageAttempt(localStorage, 'short3-1', 'clear')
    await act(async () => {
      render(<PlayMode />, container)
    })
    await flushAsyncEffects()

    const card = container.querySelector<HTMLButtonElement>('button.tsume-short-card')!
    await act(async () => {
      card.click()
    })
    await flushAsyncEffects()

    expect(container.querySelector('.tsume-prompt-card__goal')?.textContent).toBe('白番、3手詰め(勝てる手は1つだけ)')
    expect(container.querySelector('.tsume-prompt-card__meta')?.textContent).toBe('難易度2 / 空き3マス')
  })
})
