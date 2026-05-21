"use client"
import { useState, useEffect, useCallback, useRef } from "react"
import { useRouter } from "next/navigation"
import { motion, AnimatePresence } from "framer-motion"
import { Profile, GameState, Position, Wall } from "@/types"
import {
  createInitialGameState, getValidMoves, isValidWall,
  applyMove, applyWall, checkWinner,
} from "@/lib/game-engine"
import {
  AIDifficulty, AI_LABELS, AI_THINK_DELAY, computeAIMove,
} from "@/lib/ai-engine"
import { useGameStore } from "@/store/game-store"
import Board from "@/components/game/Board"
import { ArrowLeft, RefreshCcw, Bot } from "lucide-react"
import { toast } from "sonner"

const AI_ID = "ai-opponent"
const PLAYER_COLORS = ["#667eea", "#f56565"]

const DIFFICULTY_COLORS: Record<AIDifficulty, string> = {
  easy:   "#48bb78",
  medium: "#667eea",
  hard:   "#ed8936",
  god:    "#e53e3e",
}

interface Props {
  profile: Profile
  difficulty: AIDifficulty
  wallCount: number
}

export default function AIGameClient({ profile, difficulty, wallCount }: Props) {
  const router = useRouter()
  const { selectedAction, wallOrientation, setSelectedAction, toggleWallOrientation, reset } = useGameStore()

  const [gameState, setGameState] = useState<GameState>(() =>
    createInitialGameState([profile.id, AI_ID], 2, wallCount)
  )
  const [aiThinking, setAiThinking] = useState(false)
  const [moveCount, setMoveCount] = useState(0)
  const aiTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Cleanup on unmount
  useEffect(() => () => {
    reset()
    if (aiTimerRef.current) clearTimeout(aiTimerRef.current)
  }, [reset])

  const isMyTurn = gameState.currentTurn === profile.id && gameState.status === "active"
  const myPlayer = gameState.players.find(p => p.id === profile.id)!
  const aiPlayer = gameState.players.find(p => p.id === AI_ID)!

  // Trigger AI move whenever it's AI's turn
  useEffect(() => {
    if (gameState.currentTurn !== AI_ID || gameState.status !== "active") return

    setAiThinking(true)
    aiTimerRef.current = setTimeout(() => {
      const action = computeAIMove(gameState, AI_ID, difficulty)
      let newState: GameState

      if (action.type === "move") {
        newState = applyMove(gameState, AI_ID, action.position)
      } else {
        newState = applyWall(gameState, AI_ID, action.wall)
      }

      setGameState(newState)
      setMoveCount(c => c + 1)
      setAiThinking(false)
    }, AI_THINK_DELAY[difficulty])

    return () => { if (aiTimerRef.current) clearTimeout(aiTimerRef.current) }
  }, [gameState, difficulty])

  const handleMove = useCallback((position: Position) => {
    if (!isMyTurn || aiThinking) return

    const validMoves = getValidMoves(gameState, profile.id)
    if (!validMoves.some(m => m.row === position.row && m.col === position.col)) {
      toast.error("Mouvement invalide")
      return
    }

    const newState = applyMove(gameState, profile.id, position)
    setGameState(newState)
    setMoveCount(c => c + 1)
  }, [gameState, profile.id, isMyTurn, aiThinking])

  const handleWall = useCallback((wall: Wall) => {
    if (!isMyTurn || aiThinking) return
    if (myPlayer.wallsLeft <= 0) { toast.error("Plus de murs disponibles"); return }
    if (!isValidWall(gameState, wall)) { toast.error("Placement invalide"); return }

    const newState = applyWall(gameState, profile.id, wall)
    setGameState(newState)
    setMoveCount(c => c + 1)
  }, [gameState, profile.id, isMyTurn, aiThinking, myPlayer.wallsLeft])

  const restart = useCallback(() => {
    if (aiTimerRef.current) clearTimeout(aiTimerRef.current)
    setGameState(createInitialGameState([profile.id, AI_ID], 2, wallCount))
    setMoveCount(0)
    setAiThinking(false)
    setSelectedAction("move")
  }, [profile.id, wallCount, setSelectedAction])

  const winner = gameState.winner
  const iWon = winner === profile.id
  const aiWon = winner === AI_ID

  return (
    <main className="min-h-screen flex flex-col items-center py-4 px-2 gap-4">

      {/* Header */}
      <div className="w-full max-w-2xl flex items-center justify-between px-2">
        <button type="button" onClick={() => router.push("/lobby")} className="neu-sm p-2">
          <ArrowLeft size={16} />
        </button>
        <div className="flex items-center gap-2">
          <Bot size={14} className="text-muted-foreground" />
          <span className="text-sm font-semibold" style={{ color: DIFFICULTY_COLORS[difficulty] }}>
            {AI_LABELS[difficulty]}
          </span>
          <span className="text-xs text-muted-foreground">· {moveCount} coups</span>
        </div>
        <button type="button" onClick={restart} className="neu-sm p-2" title="Recommencer">
          <RefreshCcw size={16} />
        </button>
      </div>

      {/* Players */}
      <div className="w-full max-w-2xl flex gap-3">
        {/* AI player */}
        <div className={`neu-sm flex items-center gap-3 px-4 py-2.5 flex-1 transition-all`}
          style={{ borderBottom: !isMyTurn && !aiWon ? `3px solid ${PLAYER_COLORS[1]}` : "3px solid transparent" }}>
          <div className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
            style={{ background: PLAYER_COLORS[1] }}>
            <Bot size={13} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold truncate">IA — {AI_LABELS[difficulty]}</div>
            <div className="text-xs text-muted-foreground">{aiPlayer.wallsLeft} murs</div>
          </div>
          {aiThinking && (
            <div className="flex gap-0.5 items-center">
              {[0, 1, 2].map(i => (
                <motion.div key={i} className="w-1.5 h-1.5 rounded-full"
                  style={{ background: PLAYER_COLORS[1] }}
                  animate={{ opacity: [0.3, 1, 0.3] }}
                  transition={{ repeat: Infinity, duration: 0.9, delay: i * 0.2 }} />
              ))}
            </div>
          )}
        </div>

        {/* Human player */}
        <div className="neu-sm flex items-center gap-3 px-4 py-2.5 flex-1"
          style={{ borderBottom: isMyTurn ? `3px solid ${PLAYER_COLORS[0]}` : "3px solid transparent" }}>
          <div className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
            style={{ background: PLAYER_COLORS[0] }}>
            1
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold truncate">{profile.username} <span className="text-muted-foreground font-normal">(vous)</span></div>
            <div className="text-xs text-muted-foreground">{myPlayer.wallsLeft} murs</div>
          </div>
          {isMyTurn && (
            <div className="w-2 h-2 rounded-full anim-pulse" style={{ background: PLAYER_COLORS[0] }} />
          )}
        </div>
      </div>

      {/* Board */}
      <div className="neu p-4 overflow-auto">
        <Board
          gameState={gameState}
          myPlayerId={profile.id}
          onMove={handleMove}
          onWall={handleWall}
          disabled={!isMyTurn || aiThinking || gameState.status === "finished"}
        />
      </div>

      {/* Controls */}
      {gameState.status === "active" && (
        <div className="neu-sm p-4 flex items-center gap-3 flex-wrap justify-center">
          <span className="text-xs text-muted-foreground font-medium mr-1">
            {isMyTurn ? "Votre tour" : aiThinking ? "L'IA réfléchit…" : "Tour IA"}
          </span>

          <button type="button" onClick={() => setSelectedAction("move")}
            data-active={selectedAction === "move"} disabled={!isMyTurn}
            className="neu-btn px-4 py-2 text-xs font-semibold disabled:opacity-40">
            Déplacer
          </button>

          <button type="button"
            onClick={() => { setSelectedAction("wall"); if (wallOrientation !== "horizontal") toggleWallOrientation() }}
            data-active={selectedAction === "wall" && wallOrientation === "horizontal"}
            disabled={!isMyTurn || myPlayer.wallsLeft === 0}
            className="neu-btn px-4 py-2 text-xs font-semibold disabled:opacity-40">
            _ Horizontal ({myPlayer.wallsLeft})
          </button>

          <button type="button"
            onClick={() => { setSelectedAction("wall"); if (wallOrientation !== "vertical") toggleWallOrientation() }}
            data-active={selectedAction === "wall" && wallOrientation === "vertical"}
            disabled={!isMyTurn || myPlayer.wallsLeft === 0}
            className="neu-btn px-4 py-2 text-xs font-semibold disabled:opacity-40">
            | Vertical ({myPlayer.wallsLeft})
          </button>
        </div>
      )}

      {/* Win overlay */}
      <AnimatePresence>
        {gameState.status === "finished" && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
            className="fixed inset-0 flex items-center justify-center z-50"
            style={{ background: "rgba(232,236,241,0.88)", backdropFilter: "blur(4px)" }}>
            <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 260, damping: 20 }}
              className="neu p-10 flex flex-col items-center gap-6 text-center max-w-sm mx-4">

              <div className="text-5xl anim-pop">
                {iWon ? "🏆" : "🤖"}
              </div>
              <div>
                <p className="text-2xl font-bold">
                  {iWon ? "Victoire !" : "L'IA gagne"}
                </p>
                <p className="text-sm text-muted-foreground mt-1">
                  {iWon
                    ? `Vous avez battu le niveau ${AI_LABELS[difficulty]} en ${moveCount} coups`
                    : `${AI_LABELS[difficulty]} vous a battu en ${moveCount} coups`}
                </p>
              </div>

              <div className="flex gap-3">
                <button type="button" onClick={restart} className="neu-btn-primary px-6 py-2.5 text-sm">
                  Rejouer
                </button>
                <button type="button" onClick={() => router.push("/lobby")} className="neu-btn px-6 py-2.5 text-sm">
                  Lobby
                </button>
              </div>

              {!iWon && difficulty !== "god" && (
                <button type="button"
                  onClick={() => router.push(`/game/ai/${(["easy","medium","hard","god"] as AIDifficulty[]).find(d => d !== difficulty) ?? "easy"}`)}
                  className="text-xs text-muted-foreground underline">
                  Essayer un niveau plus facile
                </button>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  )
}
