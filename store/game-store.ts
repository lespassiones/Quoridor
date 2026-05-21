import { create } from 'zustand'
import { Game, GameState, Wall, Position, Profile } from '@/types'

interface GameStore {
  game: Game | null
  gameState: GameState | null
  currentProfile: Profile | null
  selectedAction: 'move' | 'wall'
  wallOrientation: 'horizontal' | 'vertical'
  validMoves: Position[]
  hoveredCell: Position | null
  hoveredWall: Wall | null
  isMyTurn: boolean

  setGame: (game: Game) => void
  setGameState: (state: GameState) => void
  setCurrentProfile: (profile: Profile) => void
  setSelectedAction: (action: 'move' | 'wall') => void
  toggleWallOrientation: () => void
  setValidMoves: (moves: Position[]) => void
  setHoveredCell: (cell: Position | null) => void
  setHoveredWall: (wall: Wall | null) => void
  setIsMyTurn: (v: boolean) => void
  reset: () => void
}

export const useGameStore = create<GameStore>((set) => ({
  game: null,
  gameState: null,
  currentProfile: null,
  selectedAction: 'move',
  wallOrientation: 'horizontal',
  validMoves: [],
  hoveredCell: null,
  hoveredWall: null,
  isMyTurn: false,

  setGame: (game) => set({ game }),
  setGameState: (gameState) => set({ gameState }),
  setCurrentProfile: (currentProfile) => set({ currentProfile }),
  setSelectedAction: (selectedAction) => set({ selectedAction }),
  toggleWallOrientation: () =>
    set((s) => ({ wallOrientation: s.wallOrientation === 'horizontal' ? 'vertical' : 'horizontal' })),
  setValidMoves: (validMoves) => set({ validMoves }),
  setHoveredCell: (hoveredCell) => set({ hoveredCell }),
  setHoveredWall: (hoveredWall) => set({ hoveredWall }),
  setIsMyTurn: (isMyTurn) => set({ isMyTurn }),
  reset: () => set({
    game: null, gameState: null, selectedAction: 'move',
    wallOrientation: 'horizontal', validMoves: [], hoveredCell: null,
    hoveredWall: null, isMyTurn: false,
  }),
}))
