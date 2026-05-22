/**
 * Quoridor AI self-test harness.
 *
 *   npx tsx scripts/ai-selftest.ts match
 *       → runs the AI-vs-AI benchmark suite (new engine vs old engine, etc.)
 *
 *   npx tsx scripts/ai-selftest.ts play <difficulty> [move ...]
 *       → you are Player 1 (bottom, ↑). The AI is Player 2 (top, ↓).
 *         Each `move` is "r,c" for a pawn step or "r,c,h" / "r,c,v" for a wall.
 *         The game is replayed deterministically; pass more moves to continue.
 */
import {
  createInitialGameState, getValidMoves, isValidWall,
  applyMove, applyWall, BOARD_SIZE,
} from '@/lib/game-engine'
import {
  searchBestMove, computeAIMove, bfsPathLength, searchStats, debugRootScores,
  MoveAction, SearchOptions,
} from '@/lib/ai-engine'
import * as OldAI from '@/scripts/ai-engine-old'
import { GameState, PlayerNumber, Position } from '@/types'

// ─── helpers ─────────────────────────────────────────────────────────────────

function applyAction(state: GameState, playerId: string, a: MoveAction): GameState {
  return a.type === 'move'
    ? applyMove(state, playerId, a.position)
    : applyWall(state, playerId, a.wall)
}

function pathOf(state: GameState, playerId: string): number {
  const p = state.players.find(x => x.id === playerId)!
  return bfsPathLength(p.position, p.playerNumber, state.walls)
}

function fmt(a: MoveAction): string {
  return a.type === 'move'
    ? `move(${a.position.row},${a.position.col})`
    : `wall(${a.wall.row},${a.wall.col},${a.wall.orientation[0]})`
}

function renderBoard(state: GameState): string {
  const p1 = state.players.find(p => p.playerNumber === 1)!
  const p2 = state.players.find(p => p.playerNumber === 2)!
  const wallH = (r: number, c: number) =>
    state.walls.some(w => w.orientation === 'horizontal' && w.row === r && (w.col === c || w.col === c - 1))
  const wallV = (r: number, c: number) =>
    state.walls.some(w => w.orientation === 'vertical' && w.col === c && (w.row === r || w.row === r - 1))

  let out = '    ' + Array.from({ length: 9 }, (_, c) => ` ${c} `).join('') + '\n'
  for (let r = 0; r < BOARD_SIZE; r++) {
    let line = ` ${r}  `
    for (let c = 0; c < BOARD_SIZE; c++) {
      let cell = ' . '
      if (p1.position.row === r && p1.position.col === c) cell = ' ① '
      if (p2.position.row === r && p2.position.col === c) cell = ' ② '
      line += cell
      if (c < 8) line += wallV(r, c) ? '┃' : ' '
    }
    out += line + '\n'
    if (r < 8) {
      let gap = '    '
      for (let c = 0; c < BOARD_SIZE; c++) {
        gap += wallH(r, c) ? '━━━' : '   '
        if (c < 8) gap += ' '
      }
      out += gap + '\n'
    }
  }
  return out
}

// ─── strategies ──────────────────────────────────────────────────────────────

type Strategy = (state: GameState, playerId: string) => MoveAction

function fixedDepth(maxDepth: number, wallPlyLimit = 99): Strategy {
  const opts: SearchOptions = { maxDepth, timeMs: 10 ** 7, wallPlyLimit }
  return (state, id) => searchBestMove(state, id, opts)
}

function oldEngine(difficulty: OldAI.AIDifficulty): Strategy {
  return (state, id) => OldAI.computeAIMove(state, id, difficulty) as MoveAction
}

function prodEngine(difficulty: 'easy' | 'medium' | 'hard' | 'god'): Strategy {
  return (state, id) => computeAIMove(state, id, difficulty)
}

// Pure shortest-path runner — never places walls. A solid "racer" baseline.
const shortestRacer: Strategy = (state, id) => {
  const p = state.players.find(x => x.id === id)!
  const moves = getValidMoves(state, id)
  let best = moves[0]
  let bestLen = Infinity
  for (const m of moves) {
    const len = bfsPathLength(m, p.playerNumber, state.walls)
    if (len < bestLen) { bestLen = len; best = m }
  }
  return { type: 'move', position: best }
}

// ─── game runner ─────────────────────────────────────────────────────────────

interface GameResult {
  winner: 'P1' | 'P2' | 'draw'
  plies: number
  maxMoveMs: number
  state: GameState
}

function playGame(p1: Strategy, p2: Strategy, maxPlies = 260): GameResult {
  let state = createInitialGameState(['P1', 'P2'], 2, 10)
  let plies = 0
  let maxMoveMs = 0

  while (state.status !== 'finished' && plies < maxPlies) {
    const cur = state.currentTurn
    const strat = cur === 'P1' ? p1 : p2
    const t0 = performance.now()
    const action = strat(state, cur)
    maxMoveMs = Math.max(maxMoveMs, performance.now() - t0)
    state = applyAction(state, cur, action)
    plies++
  }

  let winner: 'P1' | 'P2' | 'draw'
  if (state.winner === 'P1') winner = 'P1'
  else if (state.winner === 'P2') winner = 'P2'
  else {
    const d1 = pathOf(state, 'P1')
    const d2 = pathOf(state, 'P2')
    winner = d1 < d2 ? 'P1' : d2 < d1 ? 'P2' : 'draw'
  }
  return { winner, plies, maxMoveMs, state }
}

// A duel = two games, each strategy plays P1 once (P1 moves first = advantage).
function duel(nameA: string, a: Strategy, nameB: string, b: Strategy) {
  const g1 = playGame(a, b)
  const g2 = playGame(b, a)
  const aWins = (g1.winner === 'P1' ? 1 : 0) + (g2.winner === 'P2' ? 1 : 0)
  const bWins = (g1.winner === 'P2' ? 1 : 0) + (g2.winner === 'P1' ? 1 : 0)
  console.log(
    `  ${nameA} vs ${nameB}:  ${aWins}-${bWins}` +
    `   [game1 ${nameA}=P1 → ${g1.winner} in ${g1.plies}p` +
    ` | game2 ${nameB}=P1 → ${g2.winner} in ${g2.plies}p]` +
    `   slowest move: ${Math.max(g1.maxMoveMs, g2.maxMoveMs).toFixed(0)}ms`
  )
  return { aWins, bWins }
}

function runMatchSuite() {
  console.log('\n═══ Quoridor AI benchmark ═══\n')

  console.log('1) New engine vs OLD engine — the rewrite must clearly win:')
  duel('prod-god', prodEngine('god'), 'old-god', oldEngine('god'))
  duel('prod-hard', prodEngine('hard'), 'old-hard', oldEngine('hard'))
  duel('prod-hard', prodEngine('hard'), 'old-god', oldEngine('god'))

  console.log('\n2) Difficulty ladder — each tier must beat the one below it:')
  duel('prod-god', prodEngine('god'), 'prod-hard', prodEngine('hard'))
  duel('prod-hard', prodEngine('hard'), 'medium', prodEngine('medium'))

  console.log('\n3) Depth must help (fixed depth, fully deterministic):')
  duel('d6', fixedDepth(6), 'd4', fixedDepth(4))
  duel('d8', fixedDepth(8), 'd5', fixedDepth(5))

  console.log('\n4) Sanity vs a pure shortest-path racer (never walls):')
  duel('prod-god', prodEngine('god'), 'shortest-racer', shortestRacer)
  duel('prod-hard', prodEngine('hard'), 'shortest-racer', shortestRacer)

  console.log('\nDone.\n')
}

// ─── diagnostics ─────────────────────────────────────────────────────────────

function search(maxDepth: number, wallPlyLimit: number): Strategy {
  const opts: SearchOptions = { maxDepth, timeMs: 10 ** 7, wallPlyLimit }
  return (state, id) => searchBestMove(state, id, opts)
}

function runDiag() {
  console.log('\n═══ DIAGNOSTICS ═══\n')

  console.log('A) Fixed depth vs old-god(d3) — looking for an odd/even or depth pattern:')
  for (let d = 2; d <= 10; d++) {
    const r = duel(`d${d}`, search(d, 2), 'old-god', oldEngine('god'))
    void r
  }

  console.log('\nB) Same depth 6, varying wallPlyLimit, vs old-god(d3):')
  for (const wpl of [2, 3, 4, 6, 12]) {
    duel(`d6/wpl${wpl}`, search(6, wpl), 'old-god', oldEngine('god'))
  }

  console.log('\nC) Head-to-head: high wallPlyLimit vs low, same depth 6:')
  duel('d6/wpl12', search(6, 12), 'd6/wpl2', search(6, 2))
  duel('d8/wpl12', search(8, 12), 'd8/wpl2', search(8, 2))

  console.log('\nD) Depth ladder, all with wallPlyLimit 12 (walls modelled at every ply):')
  duel('d8/wpl12', search(8, 12), 'd6/wpl12', search(6, 12))
  duel('d8/wpl12', search(8, 12), 'd4/wpl12', search(4, 12))
  duel('d10/wpl12', search(10, 12), 'd6/wpl12', search(6, 12))

  console.log('\nE) prod-god reached-depth over one game vs old-god:')
  let state = createInitialGameState(['P1', 'P2'], 2, 10)
  const depths: number[] = []
  let plies = 0
  while (state.status !== 'finished' && plies < 200) {
    const cur = state.currentTurn
    if (cur === 'P1') {
      const a = computeAIMove(state, 'P1', 'god')
      depths.push(searchStats.depth)
      state = applyAction(state, 'P1', a)
    } else {
      state = applyAction(state, 'P2', OldAI.computeAIMove(state, 'P2', 'god') as MoveAction)
    }
    plies++
  }
  console.log(`  prod-god depths reached per move: ${depths.join(' ')}`)
  console.log(`  min ${Math.min(...depths)}  max ${Math.max(...depths)}`)
  console.log(`  game result: ${state.winner ?? 'unfinished'} in ${plies} plies`)

  console.log('\nDone.\n')
}

// Resolve a strategy name into a strategy + whether it reports searchStats.
function resolveStrategy(name: string): { strat: Strategy; stats: boolean } {
  if (name === 'god') return { strat: prodEngine('god'), stats: true }
  if (name === 'hard') return { strat: prodEngine('hard'), stats: true }
  if (name === 'medium') return { strat: prodEngine('medium'), stats: false }
  if (name === 'oldgod') return { strat: oldEngine('god'), stats: false }
  if (name === 'oldhard') return { strat: oldEngine('hard'), stats: false }
  if (name === 'shortest') return { strat: shortestRacer, stats: false }
  const m = /^d(\d+)$/.exec(name)
  if (m) return { strat: search(+m[1], 99), stats: true }
  throw new Error(`unknown strategy: ${name}`)
}

function runTrace(p1Name: string, p2Name: string) {
  const a = resolveStrategy(p1Name)
  const b = resolveStrategy(p2Name)
  let state = createInitialGameState(['P1', 'P2'], 2, 10)
  let plies = 0
  console.log(`\n═══ TRACE: ${p1Name} (P1) vs ${p2Name} (P2) ═══\n`)
  while (state.status !== 'finished' && plies < 220) {
    const cur = state.currentTurn
    const side = cur === 'P1' ? a : b
    const action = side.strat(state, cur)
    const info = side.stats
      ? ` [d${searchStats.depth} score=${searchStats.score} ${searchStats.ms.toFixed(0)}ms]`
      : ''
    state = applyAction(state, cur, action)
    plies++
    const d1 = pathOf(state, 'P1')
    const d2 = pathOf(state, 'P2')
    const w1 = state.players.find(p => p.id === 'P1')!.wallsLeft
    const w2 = state.players.find(p => p.id === 'P2')!.wallsLeft
    console.log(
      `${String(plies).padStart(3)}. ${(cur === 'P1' ? p1Name : p2Name).padEnd(8)} ${fmt(action).padEnd(16)}`
      + ` | P1 path=${d1} w=${w1} | P2 path=${d2} w=${w2}${info}`
    )
    if (plies % 20 === 0) console.log('\n' + renderBoard(state))
  }
  console.log('\n' + renderBoard(state))
  console.log(`🏁 ${state.winner ?? 'unfinished'} in ${plies} plies\n`)
}

function runWhy(humanTokens: string[], depth: number) {
  // Replay human (P1) tokens with the AI (P2) answering at a FIXED depth (8),
  // then dump every AI action scored at the requested analysis depth.
  const aiOpts: SearchOptions = { maxDepth: 8, timeMs: 10 ** 7, wallPlyLimit: 99 }
  let state = createInitialGameState(['P1', 'P2'], 2, 10)
  let idx = 0
  while (state.status !== 'finished') {
    if (state.currentTurn === 'P1') {
      if (idx >= humanTokens.length) break
      state = applyAction(state, 'P1', parseMove(humanTokens[idx++]))
    } else {
      if (idx >= humanTokens.length) break // stop at the AI-to-move position
      state = applyAction(state, 'P2', searchBestMove(state, 'P2', aiOpts))
    }
  }
  console.log('\n' + renderBoard(state))
  if (state.currentTurn !== 'P2') { console.log('(not the AI\'s turn)'); return }
  console.log(`AI (P2) to move — every action scored at depth ${depth}`
    + ` (positive = good for AI):\n`)
  const scores = debugRootScores(state, 'P2', depth)
  for (const s of scores) {
    console.log(`  ${fmt(s.action).padEnd(18)} score ${s.score}`)
  }
}

// ─── interactive "Claude plays" mode ─────────────────────────────────────────

function parseMove(token: string): MoveAction {
  const parts = token.split(',').map(s => s.trim())
  if (parts.length === 2) {
    return { type: 'move', position: { row: +parts[0], col: +parts[1] } }
  }
  if (parts.length === 3) {
    const orientation = parts[2].toLowerCase().startsWith('v') ? 'vertical' : 'horizontal'
    return { type: 'wall', wall: { row: +parts[0], col: +parts[1], orientation } }
  }
  throw new Error(`bad move token: "${token}"`)
}

function runPlayMode(difficulty: string, humanTokens: string[]) {
  // Human = P1 (moves first). AI = P2. Deterministic depth so replays are stable.
  // Fixed depth so replays stay deterministic when more moves are appended.
  const aiSearch: SearchOptions =
    difficulty === 'god' ? { maxDepth: 8, timeMs: 10 ** 7, wallPlyLimit: 99 }
    : difficulty === 'hard' ? { maxDepth: 5, timeMs: 10 ** 7, wallPlyLimit: 99 }
    : { maxDepth: 3, timeMs: 10 ** 7, wallPlyLimit: 99 }

  let state = createInitialGameState(['P1', 'P2'], 2, 10)
  const log: string[] = []
  let humanIdx = 0

  while (state.status !== 'finished') {
    if (state.currentTurn === 'P1') {
      if (humanIdx >= humanTokens.length) break // ran out of human moves
      const action = parseMove(humanTokens[humanIdx++])
      // validate
      if (action.type === 'wall') {
        if (!isValidWall(state, action.wall)) {
          console.log(`\n❌ ILLEGAL human wall: ${fmt(action)}`)
          break
        }
      } else {
        const vm = getValidMoves(state, 'P1')
        if (!vm.some(m => m.row === action.position.row && m.col === action.position.col)) {
          console.log(`\n❌ ILLEGAL human move: ${fmt(action)}`)
          console.log(`   legal: ${vm.map(m => `${m.row},${m.col}`).join('  ')}`)
          break
        }
      }
      state = applyAction(state, 'P1', action)
      log.push(`P1(you) ${fmt(action)}`)
    } else {
      const t0 = performance.now()
      const action = searchBestMove(state, 'P2', aiSearch)
      const ms = performance.now() - t0
      state = applyAction(state, 'P2', action)
      log.push(`P2(AI ${difficulty}) ${fmt(action)}  [${ms.toFixed(0)}ms]`)
    }
  }

  console.log('\n═══ Claude vs AI (' + difficulty + ') ═══\n')
  log.forEach((l, i) => console.log(`  ${String(i + 1).padStart(3)}. ${l}`))
  console.log('\n' + renderBoard(state))

  const p1 = state.players.find(p => p.id === 'P1')!
  const p2 = state.players.find(p => p.id === 'P2')!
  console.log(`P1 (you): pos ${p1.position.row},${p1.position.col}  walls ${p1.wallsLeft}  shortest-path ${pathOf(state, 'P1')}`)
  console.log(`P2 (AI):  pos ${p2.position.row},${p2.position.col}  walls ${p2.wallsLeft}  shortest-path ${pathOf(state, 'P2')}`)

  if (state.status === 'finished') {
    console.log(`\n🏁 WINNER: ${state.winner === 'P1' ? 'YOU (P1)' : 'AI (P2)'}`)
  } else if (state.currentTurn === 'P1') {
    const vm = getValidMoves(state, 'P1')
    console.log(`\n→ Your turn. Legal pawn moves: ${vm.map(m => `${m.row},${m.col}`).join('  ')}`)
  }
}

// ─── entry point ─────────────────────────────────────────────────────────────

const [, , cmd, ...rest] = process.argv
if (cmd === 'match') {
  runMatchSuite()
} else if (cmd === 'diag') {
  runDiag()
} else if (cmd === 'trace') {
  runTrace(rest[0] ?? 'god', rest[1] ?? 'oldgod')
} else if (cmd === 'why') {
  runWhy(rest.slice(1), parseInt(rest[0], 10) || 8)
} else if (cmd === 'play') {
  runPlayMode(rest[0] ?? 'god', rest.slice(1))
} else {
  console.log('usage: tsx scripts/ai-selftest.ts match | diag | play <difficulty> [move ...]')
}
