export type PlayerNumber = 1 | 2 | 3 | 4

export type WallOrientation = 'horizontal' | 'vertical'

export interface Position {
  row: number
  col: number
}

export interface Wall {
  row: number
  col: number
  orientation: WallOrientation
  playerId?: string
}

export interface PlayerState {
  id: string
  position: Position
  wallsLeft: number
  playerNumber: PlayerNumber
}

export interface GameState {
  players: PlayerState[]
  walls: Wall[]
  currentTurn: string // player_id
  status: 'waiting' | 'active' | 'finished'
  winner: string | null
  playerCount: 2 | 4
}

export interface MoveData {
  type: 'move'
  position: Position
}

export interface WallData {
  type: 'wall'
  wall: Wall
}

export type ActionData = MoveData | WallData

export interface Profile {
  id: string
  username: string
  avatar_url: string | null
  elo: number
  games_played: number
  games_won: number
  created_at: string
}

export interface Game {
  id: string
  status: 'waiting' | 'active' | 'finished'
  mode: 'private' | 'matchmaking'
  player_count: 2 | 4
  invite_code: string | null
  player1_id: string | null
  player2_id: string | null
  player3_id: string | null
  player4_id: string | null
  current_turn: string | null
  winner_id: string | null
  game_state: GameState
  created_at: string
  updated_at: string
}

export interface Move {
  id: string
  game_id: string
  player_id: string
  move_type: 'move' | 'wall'
  move_data: ActionData
  move_number: number
  created_at: string
}

export interface MatchmakingEntry {
  id: string
  player_id: string
  elo: number
  player_count: 2 | 4
  created_at: string
}
