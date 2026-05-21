import {
  GameState, Position, Wall, PlayerState, PlayerNumber
} from '@/types'
import {
  getValidMoves, isValidWall, applyMove, applyWall,
  BOARD_SIZE, PLAYER_GOAL_ROW, PLAYER_GOAL_COL,
} from '@/lib/game-engine'

export type AIDifficulty = 'easy' | 'medium' | 'hard' | 'god'

// ─── BFS shortest path ───────────────────────────────────────────────────────

function isGoal(pos: Position, playerNumber: PlayerNumber): boolean {
  if (playerNumber <= 2) return pos.row === PLAYER_GOAL_ROW[playerNumber]
  return pos.col === PLAYER_GOAL_COL[playerNumber]
}

export function bfsPathLength(
  start: Position,
  playerNumber: PlayerNumber,
  walls: Wall[]
): number {
  const visited = new Set<string>()
  const queue: { pos: Position; dist: number }[] = [{ pos: start, dist: 0 }]
  visited.add(`${start.row},${start.col}`)

  while (queue.length > 0) {
    const { pos, dist } = queue.shift()!
    if (isGoal(pos, playerNumber)) return dist

    const dirs: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1]]
    for (const [dr, dc] of dirs) {
      const next: Position = { row: pos.row + dr, col: pos.col + dc }
      if (next.row < 0 || next.row >= BOARD_SIZE || next.col < 0 || next.col >= BOARD_SIZE) continue
      const key = `${next.row},${next.col}`
      if (visited.has(key)) continue
      if (isWallBlocking(pos, next, walls)) continue
      visited.add(key)
      queue.push({ pos: next, dist: dist + 1 })
    }
  }
  return 999 // unreachable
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
    if (isGoal(pos, playerNumber)) {
      return path[0] ?? null
    }

    const dirs: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1]]
    for (const [dr, dc] of dirs) {
      const next: Position = { row: pos.row + dr, col: pos.col + dc }
      if (next.row < 0 || next.row >= BOARD_SIZE || next.col < 0 || next.col >= BOARD_SIZE) continue
      const key = `${next.row},${next.col}`
      if (visited.has(key)) continue
      if (isWallBlocking(pos, next, walls)) continue
      // First step must be in allowedMoves
      if (path.length === 0 && !allowedMoves.some(m => m.row === next.row && m.col === next.col)) continue
      visited.add(key)
      queue.push({ pos: next, path: path.length === 0 ? [next] : [...path, next] })
    }
  }
  return null
}

// Local wall-blocking check (avoids circular import issues)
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

// ─── Wall candidates (walls near opponent's path) ────────────────────────────

function getWallCandidates(state: GameState, targetId: string): Wall[] {
  const target = state.players.find(p => p.id === targetId)!
  const validMoves = getValidMoves(state, targetId)

  // BFS path to find which cells the target traverses
  const pathCells = new Set<string>()
  const queue: { pos: Position; path: Position[] }[] = [{ pos: target.position, path: [] }]
  const visited = new Set<string>()
  visited.add(`${target.position.row},${target.position.col}`)

  while (queue.length > 0) {
    const { pos, path } = queue.shift()!
    pathCells.add(`${pos.row},${pos.col}`)
    if (path.length >= 4) continue // only look 4 steps ahead
    if (isGoal(pos, target.playerNumber)) break

    const dirs: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1]]
    for (const [dr, dc] of dirs) {
      const next: Position = { row: pos.row + dr, col: pos.col + dc }
      if (next.row < 0 || next.row >= BOARD_SIZE || next.col < 0 || next.col >= BOARD_SIZE) continue
      const key = `${next.row},${next.col}`
      if (visited.has(key) || isWallBlocking(pos, next, state.walls)) continue
      visited.add(key)
      queue.push({ pos: next, path: [...path, next] })
    }
  }

  const candidates: Wall[] = []
  const orientations: Wall['orientation'][] = ['horizontal', 'vertical']

  for (const key of pathCells) {
    const [r, c] = key.split(',').map(Number)
    for (const orientation of orientations) {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const wall: Wall = { row: r + dr, col: c + dc, orientation }
          if (wall.row < 0 || wall.row > BOARD_SIZE - 2) continue
          if (wall.col < 0 || wall.col > BOARD_SIZE - 2) continue
          if (isValidWall(state, wall)) {
            candidates.push(wall)
          }
        }
      }
    }
  }

  // Deduplicate
  const seen = new Set<string>()
  return candidates.filter(w => {
    const k = `${w.row},${w.col},${w.orientation}`
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

function getRandomValidWall(state: GameState, aiId: string): Wall | null {
  const player = state.players.find(p => p.id === aiId)!
  if (player.wallsLeft <= 0) return null

  const candidates: Wall[] = []
  const orientations: Wall['orientation'][] = ['horizontal', 'vertical']
  // Try random positions
  for (let i = 0; i < 50; i++) {
    const row = Math.floor(Math.random() * (BOARD_SIZE - 1))
    const col = Math.floor(Math.random() * (BOARD_SIZE - 1))
    const orientation = orientations[Math.floor(Math.random() * 2)]
    const wall: Wall = { row, col, orientation }
    if (isValidWall(state, wall)) candidates.push(wall)
    if (candidates.length >= 5) break
  }
  return candidates.length > 0 ? candidates[Math.floor(Math.random() * candidates.length)] : null
}

// ─── Evaluation ──────────────────────────────────────────────────────────────

function evaluate(state: GameState, aiId: string): number {
  const ai = state.players.find(p => p.id === aiId)!
  const opponent = state.players.find(p => p.id !== aiId)!

  if (state.winner === aiId) return 10000
  if (state.winner && state.winner !== aiId) return -10000

  const aiPath = bfsPathLength(ai.position, ai.playerNumber, state.walls)
  const oppPath = bfsPathLength(opponent.position, opponent.playerNumber, state.walls)

  // Higher score = better for AI (opponent has longer path, AI has shorter path)
  return (oppPath - aiPath) * 10 + (ai.wallsLeft - opponent.wallsLeft)
}

// ─── Minimax with alpha-beta ──────────────────────────────────────────────────

interface MinimaxResult { score: number; move?: MoveAction }
type MoveAction =
  | { type: 'move'; position: Position }
  | { type: 'wall'; wall: Wall }

function minimax(
  state: GameState,
  depth: number,
  alpha: number,
  beta: number,
  isMaximizing: boolean,
  aiId: string,
  opponentId: string
): MinimaxResult {
  if (depth === 0 || state.status === 'finished') {
    return { score: evaluate(state, aiId) }
  }

  const currentId = isMaximizing ? aiId : opponentId
  const moves = getValidMoves(state, currentId)
  const currentPlayer = state.players.find(p => p.id === currentId)!

  let best: MinimaxResult = { score: isMaximizing ? -Infinity : Infinity }

  // Pawn moves
  for (const pos of moves) {
    const newState = applyMove(state, currentId, pos)
    const result = minimax(newState, depth - 1, alpha, beta, !isMaximizing, aiId, opponentId)

    if (isMaximizing) {
      if (result.score > best.score) best = { score: result.score, move: { type: 'move', position: pos } }
      alpha = Math.max(alpha, best.score)
    } else {
      if (result.score < best.score) best = { score: result.score, move: { type: 'move', position: pos } }
      beta = Math.min(beta, best.score)
    }
    if (beta <= alpha) break
  }

  // Wall placements (only consider candidates, limit to 12 best)
  if (currentPlayer.wallsLeft > 0 && depth >= 1) {
    const targetId = isMaximizing ? opponentId : aiId
    const wallCandidates = getWallCandidates(state, targetId).slice(0, 12)

    for (const wall of wallCandidates) {
      const newState = applyWall(state, currentId, wall)
      const result = minimax(newState, depth - 1, alpha, beta, !isMaximizing, aiId, opponentId)

      if (isMaximizing) {
        if (result.score > best.score) best = { score: result.score, move: { type: 'wall', wall } }
        alpha = Math.max(alpha, best.score)
      } else {
        if (result.score < best.score) best = { score: result.score, move: { type: 'wall', wall } }
        beta = Math.min(beta, best.score)
      }
      if (beta <= alpha) break
    }
  }

  return best
}

// ─── Difficulty strategies ────────────────────────────────────────────────────

function easyMove(state: GameState, aiId: string): MoveAction {
  const validMoves = getValidMoves(state, aiId)
  const player = state.players.find(p => p.id === aiId)!
  const rand = Math.random()

  // 15%: random wall
  if (rand < 0.15 && player.wallsLeft > 0) {
    const wall = getRandomValidWall(state, aiId)
    if (wall) return { type: 'wall', wall }
  }

  // 35%: random valid move
  if (rand < 0.5) {
    return { type: 'move', position: validMoves[Math.floor(Math.random() * validMoves.length)] }
  }

  // 50%: BFS step toward goal
  const best = bfsNextStep(player.position, player.playerNumber, state.walls, validMoves)
  if (best) return { type: 'move', position: best }

  return { type: 'move', position: validMoves[Math.floor(Math.random() * validMoves.length)] }
}

function mediumMove(state: GameState, aiId: string): MoveAction {
  const validMoves = getValidMoves(state, aiId)
  const player = state.players.find(p => p.id === aiId)!
  const opponent = state.players.find(p => p.id !== aiId)!

  // Place a wall if opponent is getting close AND we have walls
  if (player.wallsLeft > 0) {
    const aiPath = bfsPathLength(player.position, player.playerNumber, state.walls)
    const oppPath = bfsPathLength(opponent.position, opponent.playerNumber, state.walls)

    if (oppPath < aiPath + 2) {
      const candidates = getWallCandidates(state, opponent.id)
      if (candidates.length > 0) {
        // Pick wall that maximises opponent path gain
        let bestWall: Wall | null = null
        let bestGain = 0
        for (const wall of candidates.slice(0, 10)) {
          const newWalls = [...state.walls, wall]
          const gain = bfsPathLength(opponent.position, opponent.playerNumber, newWalls) - oppPath
          if (gain > bestGain) { bestGain = gain; bestWall = wall }
        }
        if (bestWall && bestGain >= 2) return { type: 'wall', wall: bestWall }
      }
    }
  }

  // Always move toward goal
  const best = bfsNextStep(player.position, player.playerNumber, state.walls, validMoves)
  if (best) return { type: 'move', position: best }
  return { type: 'move', position: validMoves[0] }
}

function hardMove(state: GameState, aiId: string): MoveAction {
  const opponentId = state.players.find(p => p.id !== aiId)!.id
  const result = minimax(state, 2, -Infinity, Infinity, true, aiId, opponentId)
  if (result.move) return result.move

  // Fallback to medium
  return mediumMove(state, aiId)
}

function godMove(state: GameState, aiId: string): MoveAction {
  const opponentId = state.players.find(p => p.id !== aiId)!.id
  const result = minimax(state, 3, -Infinity, Infinity, true, aiId, opponentId)
  if (result.move) return result.move

  return hardMove(state, aiId)
}

// ─── Public API ───────────────────────────────────────────────────────────────

export const AI_THINK_DELAY: Record<AIDifficulty, number> = {
  easy: 400,
  medium: 700,
  hard: 1000,
  god: 1500,
}

export const AI_LABELS: Record<AIDifficulty, string> = {
  easy: 'Facile',
  medium: 'Moyen',
  hard: 'Difficile',
  god: 'God Mode',
}

export function computeAIMove(state: GameState, aiId: string, difficulty: AIDifficulty): MoveAction {
  switch (difficulty) {
    case 'easy':   return easyMove(state, aiId)
    case 'medium': return mediumMove(state, aiId)
    case 'hard':   return hardMove(state, aiId)
    case 'god':    return godMove(state, aiId)
  }
}
