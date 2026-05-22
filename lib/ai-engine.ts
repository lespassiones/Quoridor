import {
  GameState, Position, Wall, PlayerNumber,
} from '@/types'
import {
  getValidMoves, isValidWall, applyMove, applyWall,
  BOARD_SIZE, PLAYER_GOAL_ROW, PLAYER_GOAL_COL,
} from '@/lib/game-engine'

export type AIDifficulty = 'easy' | 'medium' | 'hard' | 'god'

export type MoveAction =
  | { type: 'move'; position: Position }
  | { type: 'wall'; wall: Wall }

// ─── BFS shortest path (legacy helpers, used by easy / medium) ────────────────

function isGoal(pos: Position, playerNumber: PlayerNumber): boolean {
  if (playerNumber <= 2) return pos.row === PLAYER_GOAL_ROW[playerNumber]
  return pos.col === PLAYER_GOAL_COL[playerNumber]
}

export function bfsPathLength(
  start: Position,
  playerNumber: PlayerNumber,
  walls: Wall[]
): number {
  return pathLen(start, playerNumber, buildBlocked(walls))
}

export function bfsNextStep(
  start: Position,
  playerNumber: PlayerNumber,
  walls: Wall[],
  allowedMoves: Position[]
): Position | null {
  const visited = new Set<string>()
  const queue: { pos: Position; path: Position[] }[] = [{ pos: start, path: [] }]
  visited.add(`${start.row},${start.col}`)

  while (queue.length > 0) {
    const { pos, path } = queue.shift()!
    if (isGoal(pos, playerNumber)) return path[0] ?? null

    const dirs: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1]]
    for (const [dr, dc] of dirs) {
      const next: Position = { row: pos.row + dr, col: pos.col + dc }
      if (next.row < 0 || next.row >= BOARD_SIZE || next.col < 0 || next.col >= BOARD_SIZE) continue
      const key = `${next.row},${next.col}`
      if (visited.has(key)) continue
      if (isWallBlocking(pos, next, walls)) continue
      if (path.length === 0 && !allowedMoves.some(m => m.row === next.row && m.col === next.col)) continue
      visited.add(key)
      queue.push({ pos: next, path: path.length === 0 ? [next] : [...path, next] })
    }
  }
  return null
}

function isWallBlocking(from: Position, to: Position, walls: Wall[]): boolean {
  const dr = to.row - from.row
  const dc = to.col - from.col
  for (const wall of walls) {
    if (dr === 1 && dc === 0) {
      if (wall.orientation === 'horizontal' && wall.row === from.row &&
        (wall.col === from.col || wall.col === from.col - 1)) return true
    } else if (dr === -1 && dc === 0) {
      if (wall.orientation === 'horizontal' && wall.row === to.row &&
        (wall.col === from.col || wall.col === from.col - 1)) return true
    } else if (dc === 1 && dr === 0) {
      if (wall.orientation === 'vertical' && wall.col === from.col &&
        (wall.row === from.row || wall.row === from.row - 1)) return true
    } else if (dc === -1 && dr === 0) {
      if (wall.orientation === 'vertical' && wall.col === to.col &&
        (wall.row === from.row || wall.row === from.row - 1)) return true
    }
  }
  return false
}

// ════════════════════════════════════════════════════════════════════════════
//  STRONG ENGINE  (hard / god)
//
//  Negamax + alpha-beta pruning + iterative deepening + transposition table
//  + a path/tempo-aware evaluation + targeted, scored wall pruning.
//
//  Design notes (see academic background on Quoridor AI):
//   - Quoridor is fundamentally a race; the dominant evaluation term is the
//     difference of the two shortest paths to goal. The side to move owns a
//     half-step "tempo" advantage which decides equal races.
//   - The branching factor is huge mostly because of walls (~128 raw slots).
//     We only ever consider walls that actually lengthen the victim's
//     shortest path, scored and capped — this is what makes deep search
//     feasible while keeping the strong moves.
//   - Iterative deepening + a transposition table give us strong move
//     ordering, so alpha-beta prunes aggressively.
// ════════════════════════════════════════════════════════════════════════════

const N = BOARD_SIZE // 9

// ─── Fast blocked-edge model ─────────────────────────────────────────────────

// Canonical key for the edge between two orthogonally-adjacent cells.
function edgeKey(r1: number, c1: number, r2: number, c2: number): number {
  const a = r1 * N + c1
  const b = r2 * N + c2
  return a < b ? a * 81 + b : b * 81 + a
}

// Turn a list of walls into a set of blocked edges for O(1) lookup during BFS.
function buildBlocked(walls: Wall[]): Set<number> {
  const blocked = new Set<number>()
  for (const w of walls) {
    if (w.orientation === 'horizontal') {
      blocked.add(edgeKey(w.row, w.col, w.row + 1, w.col))
      blocked.add(edgeKey(w.row, w.col + 1, w.row + 1, w.col + 1))
    } else {
      blocked.add(edgeKey(w.row, w.col, w.row, w.col + 1))
      blocked.add(edgeKey(w.row + 1, w.col, w.row + 1, w.col + 1))
    }
  }
  return blocked
}

// Reusable BFS scratch buffers (the engine is single-threaded / non-reentrant).
const _dist = new Int16Array(81)
const _mark = new Int32Array(81)
const _parent = new Int16Array(81)
let _stamp = 0
const DR = [-1, 1, 0, 0]
const DC = [0, 0, -1, 1]

// Length of the shortest path from `start` to the player's goal line.
function pathLen(start: Position, pn: PlayerNumber, blocked: Set<number>): number {
  _stamp++
  const startCell = start.row * N + start.col
  _mark[startCell] = _stamp
  _dist[startCell] = 0
  const q = [startCell]
  let head = 0
  const goalRow = pn <= 2 ? PLAYER_GOAL_ROW[pn] : -1
  const goalCol = pn <= 2 ? -1 : PLAYER_GOAL_COL[pn]

  while (head < q.length) {
    const cell = q[head++]
    const r = (cell / N) | 0
    const c = cell % N
    if (r === goalRow || c === goalCol) return _dist[cell]
    const nd = _dist[cell] + 1
    for (let i = 0; i < 4; i++) {
      const nr = r + DR[i]
      const nc = c + DC[i]
      if (nr < 0 || nr >= N || nc < 0 || nc >= N) continue
      const ncell = nr * N + nc
      if (_mark[ncell] === _stamp) continue
      if (blocked.has(edgeKey(r, c, nr, nc))) continue
      _mark[ncell] = _stamp
      _dist[ncell] = nd
      q.push(ncell)
    }
  }
  return 999 // unreachable
}

// The actual cells of one shortest path (start .. goal), as cell indices.
function shortestPathCells(start: Position, pn: PlayerNumber, blocked: Set<number>): number[] {
  _stamp++
  const startCell = start.row * N + start.col
  _mark[startCell] = _stamp
  _parent[startCell] = -1
  const q = [startCell]
  let head = 0
  let goalCell = -1
  const goalRow = pn <= 2 ? PLAYER_GOAL_ROW[pn] : -1
  const goalCol = pn <= 2 ? -1 : PLAYER_GOAL_COL[pn]

  while (head < q.length) {
    const cell = q[head++]
    const r = (cell / N) | 0
    const c = cell % N
    if (r === goalRow || c === goalCol) { goalCell = cell; break }
    for (let i = 0; i < 4; i++) {
      const nr = r + DR[i]
      const nc = c + DC[i]
      if (nr < 0 || nr >= N || nc < 0 || nc >= N) continue
      const ncell = nr * N + nc
      if (_mark[ncell] === _stamp) continue
      if (blocked.has(edgeKey(r, c, nr, nc))) continue
      _mark[ncell] = _stamp
      _parent[ncell] = cell
      q.push(ncell)
    }
  }
  if (goalCell < 0) return []
  const path: number[] = []
  let cur = goalCell
  while (cur >= 0) { path.push(cur); cur = _parent[cur] }
  return path.reverse()
}

// ─── Evaluation ──────────────────────────────────────────────────────────────

const WIN = 1_000_000
const PATH_W = 10  // weight of one step of shortest-path advantage
const TEMPO = 5    // half-step bonus for the side to move (decides equal races)
const WALL_W = 6   // value of holding one wall in reserve

// Static evaluation, ALWAYS from the perspective of the side to move.
function evaluate(state: GameState): number {
  const players = state.players
  const me = players[0].id === state.currentTurn ? players[0] : players[1]
  const opp = players[0].id === state.currentTurn ? players[1] : players[0]

  const blocked = buildBlocked(state.walls)
  const myLen = pathLen(me.position, me.playerNumber, blocked)
  const oppLen = pathLen(opp.position, opp.playerNumber, blocked)

  let score = (oppLen - myLen) * PATH_W
  score += TEMPO // the side to move gets to act first
  score += (me.wallsLeft - opp.wallsLeft) * WALL_W
  return score
}

// ─── Wall shape validation (overlap / cross), without the reachability BFS ────

function wallShapeValid(walls: Wall[], wall: Wall): boolean {
  const { row, col, orientation } = wall
  if (row < 0 || row > BOARD_SIZE - 2 || col < 0 || col > BOARD_SIZE - 2) return false
  for (const w of walls) {
    if (w.orientation === orientation) {
      if (orientation === 'horizontal') {
        if (w.row === row && Math.abs(w.col - col) <= 1) return false
      } else {
        if (w.col === col && Math.abs(w.row - row) <= 1) return false
      }
    } else if (w.row === row && w.col === col) {
      return false
    }
  }
  return true
}

// ─── Wall candidate generation (targeted + scored) ───────────────────────────

interface ScoredWall { wall: Wall; delta: number }

// Encoded anchors (orient*64 + row*8 + col) of the ≤2 walls blocking one edge.
function edgeBlockers(ar: number, ac: number, br: number, bc: number, out: number[]) {
  const h = (r: number, c: number) => { if (r >= 0 && r <= 7 && c >= 0 && c <= 7) out.push(r * 8 + c) }
  const v = (r: number, c: number) => { if (r >= 0 && r <= 7 && c >= 0 && c <= 7) out.push(64 + r * 8 + c) }
  if (br === ar + 1) { h(ar, ac); h(ar, ac - 1) }       // step down
  else if (br === ar - 1) { h(br, ac); h(br, ac - 1) }  // step up
  else if (bc === ac + 1) { v(ar, ac); v(ar - 1, ac) }  // step right
  else { v(ar, ac - 1); v(ar - 1, ac - 1) }             // step left
}

// Walls worth considering for `mover`: only a wall blocking an edge of the
// victim's current shortest path can possibly lengthen that path. Each
// candidate is validated and scored by how much it hurts the victim, net of
// the self-damage it does to the mover.
function wallCandidates(
  state: GameState,
  mover: { position: Position; playerNumber: PlayerNumber },
  victim: { position: Position; playerNumber: PlayerNumber },
  limit: number
): ScoredWall[] {
  const blocked = buildBlocked(state.walls)
  const victimBase = pathLen(victim.position, victim.playerNumber, blocked)
  const moverBase = pathLen(mover.position, mover.playerNumber, blocked)
  const path = shortestPathCells(victim.position, victim.playerNumber, blocked)
  if (path.length < 2) return []

  const anchorList: number[] = []
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i]
    const b = path[i + 1]
    edgeBlockers((a / N) | 0, a % N, (b / N) | 0, b % N, anchorList)
  }

  const out: ScoredWall[] = []
  const seen = new Set<number>()
  for (const enc of anchorList) {
    if (seen.has(enc)) continue
    seen.add(enc)
    const orientation: Wall['orientation'] = enc >= 64 ? 'vertical' : 'horizontal'
    const baseI = enc & 63
    const wall: Wall = { row: (baseI / 8) | 0, col: baseI % 8, orientation }
    if (!wallShapeValid(state.walls, wall)) continue

    const nb = buildBlocked([...state.walls, wall])
    const victimLen = pathLen(victim.position, victim.playerNumber, nb)
    if (victimLen >= 999) continue // would trap the victim → illegal
    const moverLen = pathLen(mover.position, mover.playerNumber, nb)
    if (moverLen >= 999) continue  // would trap the mover → illegal

    const delta = (victimLen - victimBase) - (moverLen - moverBase)
    if (delta < 1) continue
    out.push({ wall, delta })
  }

  out.sort((a, b) => b.delta - a.delta)
  return out.length > limit ? out.slice(0, limit) : out
}

// Per-search cache of the full scored wall list, keyed by position.
let _wallCache = new Map<string, ScoredWall[]>()

function cachedWallCandidates(state: GameState, key: string): ScoredWall[] {
  const hit = _wallCache.get(key)
  if (hit) return hit
  const players = state.players
  const mover = players[0].id === state.currentTurn ? players[0] : players[1]
  const victim = players[0].id === state.currentTurn ? players[1] : players[0]
  const list = wallCandidates(state, mover, victim, 999)
  _wallCache.set(key, list)
  return list
}

// ─── Transposition table ─────────────────────────────────────────────────────

const FLAG_EXACT = 0
const FLAG_LOWER = 1
const FLAG_UPPER = 2

interface TTEntry { depth: number; score: number; flag: number; move: MoveAction | null }

let _tt = new Map<string, TTEntry>()

function stateKey(state: GameState): string {
  const a = state.players[0]
  const b = state.players[1]
  let s = `${a.position.row}${a.position.col}${b.position.row}${b.position.col}`
    + `.${a.wallsLeft}.${b.wallsLeft}.${state.currentTurn === a.id ? 0 : 1}|`
  if (state.walls.length) {
    const ws = state.walls.map(w => `${w.row}${w.col}${w.orientation === 'horizontal' ? 'h' : 'v'}`)
    ws.sort()
    s += ws.join('')
  }
  return s
}

// ─── Search ──────────────────────────────────────────────────────────────────

export interface SearchOptions {
  maxDepth: number
  timeMs: number
  /** plies (from the search root) at which wall placements are still generated */
  wallPlyLimit?: number
}

const now: () => number =
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? () => performance.now()
    : () => Date.now()

// Diagnostics from the most recent search (read by the self-test harness).
export const searchStats = { depth: 0, nodes: 0, ms: 0, score: 0 }

let _deadline = 0
let _nodes = 0
let _aborted = false
let _wallPlyLimit = 99

function timeUp(): boolean {
  if (_aborted) return true
  if ((_nodes & 2047) === 0 && now() >= _deadline) _aborted = true
  return _aborted
}

function actionKey(a: MoveAction): string {
  return a.type === 'move'
    ? `m${a.position.row},${a.position.col}`
    : `w${a.wall.row},${a.wall.col},${a.wall.orientation}`
}

// Build the move list for a node, ordered for good alpha-beta pruning:
// transposition-table move first, then the best pawn step, the best wall,
// then the remaining pawn moves and walls.
function orderedMoves(
  state: GameState, ply: number, ttMove: MoveAction | null, key: string
): MoveAction[] {
  const players = state.players
  const mover = players[0].id === state.currentTurn ? players[0] : players[1]
  const blocked = buildBlocked(state.walls)

  // Pawn moves, ordered by the resulting shortest path (shortest first).
  const pawnMoves = getValidMoves(state, mover.id)
  const pawnScored = pawnMoves.map(pos => ({
    action: { type: 'move', position: pos } as MoveAction,
    len: pathLen(pos, mover.playerNumber, blocked),
  }))
  pawnScored.sort((x, y) => x.len - y.len)

  // Walls. Modelled at EVERY ply (within wallPlyLimit) so the opponent always
  // gets to defend — otherwise the search hallucinates "free" races to goal.
  let wallActions: MoveAction[] = []
  if (mover.wallsLeft > 0 && ply <= _wallPlyLimit) {
    const limit = ply <= 1 ? 16 : ply <= 3 ? 11 : ply <= 5 ? 8 : 6
    const all = cachedWallCandidates(state, key)
    const sliced = all.length > limit ? all.slice(0, limit) : all
    wallActions = sliced.map(c => ({ type: 'wall', wall: c.wall } as MoveAction))
  }

  const result: MoveAction[] = []
  const seen = new Set<string>()
  const push = (a: MoveAction | null) => {
    if (!a) return
    const k = actionKey(a)
    if (seen.has(k)) return
    seen.add(k)
    result.push(a)
  }

  push(ttMove)
  if (pawnScored.length) push(pawnScored[0].action)
  if (wallActions.length) push(wallActions[0])
  for (let i = 1; i < pawnScored.length; i++) push(pawnScored[i].action)
  for (let i = 1; i < wallActions.length; i++) push(wallActions[i])
  return result
}

function applyAction(state: GameState, playerId: string, action: MoveAction): GameState {
  return action.type === 'move'
    ? applyMove(state, playerId, action.position)
    : applyWall(state, playerId, action.wall)
}

function negamax(state: GameState, depth: number, alpha: number, beta: number, ply: number): number {
  _nodes++

  // Terminal: the player who just moved reached the goal, so the side to
  // move here has lost. Prefer faster wins / slower losses via `ply`.
  if (state.status === 'finished') return -(WIN - ply)
  if (timeUp()) return 0
  if (depth <= 0) return evaluate(state)

  const alphaOrig = alpha
  const key = stateKey(state)
  const tt = _tt.get(key)
  let ttMove: MoveAction | null = null
  if (tt) {
    ttMove = tt.move
    if (tt.depth >= depth) {
      if (tt.flag === FLAG_EXACT) return tt.score
      if (tt.flag === FLAG_LOWER) { if (tt.score > alpha) alpha = tt.score }
      else if (tt.flag === FLAG_UPPER) { if (tt.score < beta) beta = tt.score }
      if (alpha >= beta) return tt.score
    }
  }

  const moves = orderedMoves(state, ply, ttMove, key)
  let best = -Infinity
  let bestMove: MoveAction | null = null

  for (const m of moves) {
    const child = applyAction(state, state.currentTurn, m)
    const v = -negamax(child, depth - 1, -beta, -alpha, ply + 1)
    if (_aborted) return 0
    if (v > best) { best = v; bestMove = m }
    if (best > alpha) alpha = best
    if (alpha >= beta) break
  }

  if (best === -Infinity) return evaluate(state) // no legal action (shouldn't happen)

  let flag = FLAG_EXACT
  if (best <= alphaOrig) flag = FLAG_UPPER
  else if (best >= beta) flag = FLAG_LOWER
  _tt.set(key, { depth, score: best, flag, move: bestMove })
  return best
}

// Full search for the best action of `aiId` in `state`.
export function searchBestMove(state: GameState, aiId: string, opts: SearchOptions): MoveAction {
  const me = state.players.find(p => p.id === aiId)!
  const validMoves = getValidMoves(state, aiId)

  // Fast path: a move that wins immediately.
  for (const pos of validMoves) {
    if (isGoal(pos, me.playerNumber)) return { type: 'move', position: pos }
  }

  // Fast path: nobody has walls left → pure race, just walk the shortest path.
  if (state.players.every(p => p.wallsLeft <= 0)) {
    const step = bfsNextStep(me.position, me.playerNumber, state.walls, validMoves)
    if (step) return { type: 'move', position: step }
  }

  _tt = new Map()
  _wallCache = new Map()
  _wallPlyLimit = opts.wallPlyLimit ?? 99
  const started = now()
  _deadline = started + opts.timeMs
  _aborted = false
  _nodes = 0

  let bestMove: MoveAction = { type: 'move', position: validMoves[0] }
  let bestScore = -Infinity
  let reachedDepth = 0

  for (let depth = 1; depth <= opts.maxDepth; depth++) {
    _aborted = false
    const rootKey = stateKey(state)
    const ttMove = _tt.get(rootKey)?.move ?? bestMove
    const moves = orderedMoves(state, 0, ttMove, rootKey)

    let localBest = -Infinity
    let localBestMove: MoveAction | null = null
    let alpha = -Infinity

    for (const m of moves) {
      const child = applyAction(state, aiId, m)
      const v = -negamax(child, depth - 1, -Infinity, -alpha, 1)
      if (_aborted) break
      if (v > localBest) { localBest = v; localBestMove = m }
      if (v > alpha) alpha = v
    }

    if (_aborted) break // depth incomplete → keep the previous depth's result
    if (localBestMove) {
      bestMove = localBestMove
      bestScore = localBest
      reachedDepth = depth
      _tt.set(rootKey, { depth, score: localBest, flag: FLAG_EXACT, move: localBestMove })
    }
    if (bestScore >= WIN - 1000) break  // forced win found — stop early
    if (bestScore <= -WIN + 1000) break // forced loss — deeper search won't help
    if (now() >= _deadline) break
  }

  searchStats.depth = reachedDepth
  searchStats.nodes = _nodes
  searchStats.ms = now() - started
  searchStats.score = bestScore
  return bestMove
}

// Diagnostic: negamax score of every root action at a fixed depth.
export function debugRootScores(
  state: GameState, aiId: string, depth: number
): { action: MoveAction; score: number }[] {
  _tt = new Map()
  _wallCache = new Map()
  _wallPlyLimit = 99
  _deadline = now() + 1e7
  _aborted = false
  _nodes = 0
  const rootKey = stateKey(state)
  const moves = orderedMoves(state, 0, null, rootKey)
  const out: { action: MoveAction; score: number }[] = []
  for (const m of moves) {
    const child = applyAction(state, aiId, m)
    out.push({ action: m, score: -negamax(child, depth - 1, -Infinity, Infinity, 1) })
  }
  out.sort((a, b) => b.score - a.score)
  return out
}

// ─── Wall helpers reused by easy / medium ────────────────────────────────────

// Legacy-style candidate list (around the target's shortest path), used by the
// lighter difficulties. Returns plain walls without scores.
function getWallCandidates(state: GameState, targetId: string): Wall[] {
  const target = state.players.find(p => p.id === targetId)!
  const other = state.players.find(p => p.id !== targetId)!
  return wallCandidates(state, other, target, 24).map(c => c.wall)
}

function getRandomValidWall(state: GameState, aiId: string): Wall | null {
  const player = state.players.find(p => p.id === aiId)!
  if (player.wallsLeft <= 0) return null
  const candidates: Wall[] = []
  const orientations: Wall['orientation'][] = ['horizontal', 'vertical']
  for (let i = 0; i < 60; i++) {
    const row = Math.floor(Math.random() * (BOARD_SIZE - 1))
    const col = Math.floor(Math.random() * (BOARD_SIZE - 1))
    const orientation = orientations[Math.floor(Math.random() * 2)]
    const wall: Wall = { row, col, orientation }
    if (isValidWall(state, wall)) candidates.push(wall)
    if (candidates.length >= 5) break
  }
  return candidates.length > 0 ? candidates[Math.floor(Math.random() * candidates.length)] : null
}

// ─── Difficulty strategies ────────────────────────────────────────────────────

function easyMove(state: GameState, aiId: string): MoveAction {
  const validMoves = getValidMoves(state, aiId)
  const player = state.players.find(p => p.id === aiId)!
  const rand = Math.random()

  if (rand < 0.15 && player.wallsLeft > 0) {
    const wall = getRandomValidWall(state, aiId)
    if (wall) return { type: 'wall', wall }
  }
  if (rand < 0.5) {
    return { type: 'move', position: validMoves[Math.floor(Math.random() * validMoves.length)] }
  }
  const best = bfsNextStep(player.position, player.playerNumber, state.walls, validMoves)
  if (best) return { type: 'move', position: best }
  return { type: 'move', position: validMoves[Math.floor(Math.random() * validMoves.length)] }
}

function mediumMove(state: GameState, aiId: string): MoveAction {
  const validMoves = getValidMoves(state, aiId)
  const player = state.players.find(p => p.id === aiId)!
  const opponent = state.players.find(p => p.id !== aiId)!
  const blocked = buildBlocked(state.walls)

  if (player.wallsLeft > 0) {
    const aiPath = pathLen(player.position, player.playerNumber, blocked)
    const oppPath = pathLen(opponent.position, opponent.playerNumber, blocked)

    if (oppPath <= aiPath + 1) {
      const candidates = getWallCandidates(state, opponent.id)
      let bestWall: Wall | null = null
      let bestGain = 0
      for (const wall of candidates.slice(0, 12)) {
        const gain = pathLen(opponent.position, opponent.playerNumber,
          buildBlocked([...state.walls, wall])) - oppPath
        if (gain > bestGain) { bestGain = gain; bestWall = wall }
      }
      if (bestWall && bestGain >= 2) return { type: 'wall', wall: bestWall }
    }
  }

  const best = bfsNextStep(player.position, player.playerNumber, state.walls, validMoves)
  if (best) return { type: 'move', position: best }
  return { type: 'move', position: validMoves[0] }
}

// hard — solid mid-depth search; walls modelled at every ply for soundness.
const HARD_OPTS: SearchOptions = { maxDepth: 5, timeMs: 500 }
// god — deeper search bounded by time; typically reaches depth 7-10.
const GOD_OPTS: SearchOptions = { maxDepth: 12, timeMs: 1200 }

function hardMove(state: GameState, aiId: string): MoveAction {
  if (state.players.length !== 2) return mediumMove(state, aiId)
  return searchBestMove(state, aiId, HARD_OPTS)
}

function godMove(state: GameState, aiId: string): MoveAction {
  if (state.players.length !== 2) return hardMove(state, aiId)
  return searchBestMove(state, aiId, GOD_OPTS)
}

// ─── Public API ───────────────────────────────────────────────────────────────

// Perceived "thinking" pause shown by the UI. hard/god add their own compute
// time on top, so their explicit delay is kept short.
export const AI_THINK_DELAY: Record<AIDifficulty, number> = {
  easy: 420,
  medium: 600,
  hard: 380,
  god: 220,
}

export const AI_LABELS: Record<AIDifficulty, string> = {
  easy: 'Facile',
  medium: 'Moyen',
  hard: 'Difficile',
  god: 'God Mode',
}

export function computeAIMove(state: GameState, aiId: string, difficulty: AIDifficulty): MoveAction {
  let action: MoveAction
  switch (difficulty) {
    case 'easy':   action = easyMove(state, aiId); break
    case 'medium': action = mediumMove(state, aiId); break
    case 'hard':   action = hardMove(state, aiId); break
    case 'god':    action = godMove(state, aiId); break
    default:       action = mediumMove(state, aiId)
  }

  // Safety net: never hand the game an illegal action. AI walls are applied
  // by the client without re-validation, so this guard must always hold.
  const player = state.players.find(p => p.id === aiId)!
  const validMoves = getValidMoves(state, aiId)
  const fallback = (): MoveAction => {
    const step = bfsNextStep(player.position, player.playerNumber, state.walls, validMoves)
    return { type: 'move', position: step ?? validMoves[0] }
  }

  if (action.type === 'wall') {
    if (player.wallsLeft <= 0 || !isValidWall(state, action.wall)) return fallback()
    return action
  }
  if (!validMoves.some(m => m.row === action.position.row && m.col === action.position.col)) {
    return fallback()
  }
  return action
}
