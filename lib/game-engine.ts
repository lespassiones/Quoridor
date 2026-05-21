import { GameState, Position, Wall, WallOrientation, PlayerState, PlayerNumber } from '@/types'

export const BOARD_SIZE = 9
export const WALLS_PER_PLAYER_2 = 10
export const WALLS_PER_PLAYER_4 = 5

// Starting positions and goal rows for each player
export const PLAYER_START: Record<PlayerNumber, Position> = {
  1: { row: 8, col: 4 }, // bottom, goes to row 0
  2: { row: 0, col: 4 }, // top, goes to row 8
  3: { row: 4, col: 0 }, // left, goes to col 8
  4: { row: 4, col: 8 }, // right, goes to col 0
}

export const PLAYER_GOAL_ROW: Record<PlayerNumber, number> = {
  1: 0,
  2: 8,
  3: -1, // uses col
  4: -1, // uses col
}

export const PLAYER_GOAL_COL: Record<PlayerNumber, number> = {
  1: -1,
  2: -1,
  3: 8,
  4: 0,
}

export function createInitialGameState(playerIds: string[], playerCount: 2 | 4, wallsPerPlayer?: number): GameState {
  const defaultWalls = playerCount === 2 ? WALLS_PER_PLAYER_2 : WALLS_PER_PLAYER_4
  const walls = wallsPerPlayer !== undefined ? Math.max(0, Math.min(20, wallsPerPlayer)) : defaultWalls
  const players: PlayerState[] = playerIds.map((id, idx) => {
    const playerNumber = (idx + 1) as PlayerNumber
    return {
      id,
      position: { ...PLAYER_START[playerNumber] },
      wallsLeft: walls,
      playerNumber,
    }
  })

  return {
    players,
    walls: [],
    currentTurn: playerIds[0],
    status: 'active',
    winner: null,
    playerCount,
  }
}

// Check if a wall blocks movement between two adjacent cells
function isBlockedByWall(from: Position, to: Position, walls: Wall[]): boolean {
  const dr = to.row - from.row
  const dc = to.col - from.col

  for (const wall of walls) {
    if (dr === 1 && dc === 0) {
      // Moving down: blocked by horizontal wall at (from.row, col) or (from.row, col-1)
      if (wall.orientation === 'horizontal') {
        if (wall.row === from.row && (wall.col === from.col || wall.col === from.col - 1)) return true
      }
    } else if (dr === -1 && dc === 0) {
      // Moving up: blocked by horizontal wall at (to.row, col) or (to.row, col-1)
      if (wall.orientation === 'horizontal') {
        if (wall.row === to.row && (wall.col === from.col || wall.col === from.col - 1)) return true
      }
    } else if (dc === 1 && dr === 0) {
      // Moving right: blocked by vertical wall at (row, from.col) or (row-1, from.col)
      if (wall.orientation === 'vertical') {
        if (wall.col === from.col && (wall.row === from.row || wall.row === from.row - 1)) return true
      }
    } else if (dc === -1 && dr === 0) {
      // Moving left: blocked by vertical wall at (row, to.col) or (row-1, to.col)
      if (wall.orientation === 'vertical') {
        if (wall.col === to.col && (wall.row === from.row || wall.row === from.row - 1)) return true
      }
    }
  }
  return false
}

function inBounds(pos: Position): boolean {
  return pos.row >= 0 && pos.row < BOARD_SIZE && pos.col >= 0 && pos.col < BOARD_SIZE
}

// Get all valid moves for a pawn from its current position
export function getValidMoves(state: GameState, playerId: string): Position[] {
  const player = state.players.find(p => p.id === playerId)
  if (!player) return []

  const { position, } = player
  const opponents = state.players.filter(p => p.id !== playerId)
  const opponentPositions = opponents.map(p => p.position)

  const moves: Position[] = []
  const directions: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1]]

  for (const [dr, dc] of directions) {
    const next: Position = { row: position.row + dr, col: position.col + dc }
    if (!inBounds(next)) continue
    if (isBlockedByWall(position, next, state.walls)) continue

    const occupied = opponentPositions.find(op => op.row === next.row && op.col === next.col)
    if (occupied) {
      // Try to jump over
      const jump: Position = { row: next.row + dr, col: next.col + dc }
      if (inBounds(jump) && !isBlockedByWall(next, jump, state.walls)) {
        const jumpOccupied = opponentPositions.find(op => op.row === jump.row && op.col === jump.col)
        if (!jumpOccupied) {
          moves.push(jump)
          continue
        }
      }
      // Can't jump forward — try diagonal jumps
      const sideDirs: [number, number][] = dr !== 0 ? [[0, -1], [0, 1]] : [[-1, 0], [1, 0]]
      for (const [sdr, sdc] of sideDirs) {
        const side: Position = { row: next.row + sdr, col: next.col + sdc }
        if (!inBounds(side)) continue
        if (isBlockedByWall(next, side, state.walls)) continue
        const sideOccupied = opponentPositions.find(op => op.row === side.row && op.col === side.col)
        if (!sideOccupied) moves.push(side)
      }
    } else {
      moves.push(next)
    }
  }

  return moves
}

// BFS: verify player can reach their goal
function canReachGoal(playerId: string, playerNumber: PlayerNumber, startPos: Position, walls: Wall[]): boolean {
  const visited = new Set<string>()
  const queue: Position[] = [startPos]
  visited.add(`${startPos.row},${startPos.col}`)

  while (queue.length > 0) {
    const current = queue.shift()!

    // Check win condition
    if (playerNumber <= 2) {
      const goalRow = PLAYER_GOAL_ROW[playerNumber]
      if (current.row === goalRow) return true
    } else {
      const goalCol = PLAYER_GOAL_COL[playerNumber]
      if (current.col === goalCol) return true
    }

    const dirs: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1]]
    for (const [dr, dc] of dirs) {
      const next: Position = { row: current.row + dr, col: current.col + dc }
      if (!inBounds(next)) continue
      const key = `${next.row},${next.col}`
      if (visited.has(key)) continue
      if (isBlockedByWall(current, next, walls)) continue
      visited.add(key)
      queue.push(next)
    }
  }
  return false
}

// Check if a wall placement is valid
export function isValidWall(state: GameState, wall: Wall): boolean {
  const { row, col, orientation } = wall

  // Wall anchor must be within valid range (0..7 for both row and col)
  if (row < 0 || row > BOARD_SIZE - 2 || col < 0 || col > BOARD_SIZE - 2) return false

  // Check overlap with existing walls
  for (const w of state.walls) {
    if (w.orientation === orientation) {
      if (orientation === 'horizontal') {
        // Horizontal walls span (row, col) and (row, col+1)
        if (w.row === row && Math.abs(w.col - col) <= 1) return false
      } else {
        // Vertical walls span (row, col) and (row+1, col)
        if (w.col === col && Math.abs(w.row - row) <= 1) return false
      }
    } else {
      // Cross check: walls cross at the center point
      if (orientation === 'horizontal' && w.orientation === 'vertical') {
        if (w.row === row && w.col === col) return false
      } else if (orientation === 'vertical' && w.orientation === 'horizontal') {
        if (w.row === row && w.col === col) return false
      }
    }
  }

  // Check that all players can still reach their goal after placing the wall
  const newWalls = [...state.walls, wall]
  for (const player of state.players) {
    if (!canReachGoal(player.id, player.playerNumber, player.position, newWalls)) {
      return false
    }
  }

  return true
}

export function checkWinner(state: GameState): string | null {
  for (const player of state.players) {
    const { playerNumber, position } = player
    if (playerNumber <= 2) {
      if (position.row === PLAYER_GOAL_ROW[playerNumber]) return player.id
    } else {
      if (position.col === PLAYER_GOAL_COL[playerNumber]) return player.id
    }
  }
  return null
}

export function applyMove(state: GameState, playerId: string, position: Position): GameState {
  const players = state.players.map(p => {
    if (p.id === playerId) return { ...p, position: { ...position } }
    return p
  })

  const nextTurn = getNextTurn(state, playerId)
  const newState: GameState = { ...state, players, currentTurn: nextTurn }
  const winner = checkWinner(newState)

  return { ...newState, winner, status: winner ? 'finished' : 'active' }
}

export function applyWall(state: GameState, playerId: string, wall: Wall): GameState {
  const players = state.players.map(p => {
    if (p.id === playerId) return { ...p, wallsLeft: p.wallsLeft - 1 }
    return p
  })
  // eslint-disable-next-line no-param-reassign
  wall = { ...wall, playerId }
  const walls = [...state.walls, wall]
  const nextTurn = getNextTurn(state, playerId)

  return { ...state, players, walls, currentTurn: nextTurn }
}

function getNextTurn(state: GameState, currentPlayerId: string): string {
  const idx = state.players.findIndex(p => p.id === currentPlayerId)
  return state.players[(idx + 1) % state.players.length].id
}

export function getPlayerNumber(state: GameState, playerId: string): PlayerNumber | null {
  const player = state.players.find(p => p.id === playerId)
  return player ? player.playerNumber : null
}
