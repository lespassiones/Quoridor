"use client"
import { useEffect, useState, useCallback, useRef } from "react"
import { useRouter } from "next/navigation"
import { motion, AnimatePresence } from "framer-motion"
import { createClient } from "@/lib/supabase/client"
import { Game, GameState, Profile, Position, Wall } from "@/types"
import { useGameStore } from "@/store/game-store"
import { applyMove, applyWall } from "@/lib/game-engine"
import Board from "@/components/game/Board"
import { toast } from "sonner"
import { ArrowLeft, Swords } from "lucide-react"

const PLAYER_COLORS = ["#667eea", "#f56565", "#48bb78", "#ed8936"]

interface Props {
  initialGame: Game
  myProfile: Profile
  profiles: Pick<Profile, "id" | "username" | "elo" | "avatar_url">[]
}

export default function GameClient({ initialGame, myProfile, profiles }: Props) {
  const router = useRouter()
  const supabase = createClient()
  const { selectedAction, wallOrientation, setSelectedAction, toggleWallOrientation } = useGameStore()

  const [game, setGame] = useState<Game>(initialGame)
  const [gameState, setGameState] = useState<GameState | null>(
    initialGame.game_state?.players ? initialGame.game_state : null
  )
  const [profileList, setProfileList] = useState(profiles)

  const lastStateKeyRef = useRef<string>(
    initialGame.game_state?.players ? JSON.stringify(initialGame.game_state) : ""
  )
  const gameStateRef = useRef(gameState)
  gameStateRef.current = gameState

  const applyState = useCallback((next: GameState) => {
    const key = JSON.stringify(next)
    if (key === lastStateKeyRef.current) return
    lastStateKeyRef.current = key
    setGameState(next)
  }, [])

  const isMyTurn = gameState?.currentTurn === myProfile.id
  const myPlayer = gameState?.players.find(p => p.id === myProfile.id)

  // Real-time subscription
  useEffect(() => {
    const channel = supabase
      .channel(`game-${game.id}`)
      .on("postgres_changes", {
        event: "UPDATE",
        schema: "public",
        table: "games",
        filter: `id=eq.${game.id}`,
      }, (payload) => {
        const updated = payload.new as Game
        setGame(updated)
        if (updated.game_state?.players) {
          applyState(updated.game_state)
        }
      })
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [game.id, supabase, applyState])

  // Backfill any missing player profile (e.g. the opponent who joined after
  // this page was loaded) so every name always resolves.
  useEffect(() => {
    if (!gameState) return
    const have = new Set(profileList.map(p => p.id))
    const missing = gameState.players.map(p => p.id).filter(id => !have.has(id))
    if (missing.length === 0) return
    let cancelled = false
    supabase
      .from("profiles")
      .select("id, username, elo, avatar_url")
      .in("id", missing)
      .then(({ data }) => {
        if (cancelled || !data || data.length === 0) return
        setProfileList(prev => {
          const seen = new Set(prev.map(p => p.id))
          return [...prev, ...data.filter(d => !seen.has(d.id))]
        })
      })
    return () => { cancelled = true }
  }, [gameState, profileList, supabase])

  const handleMove = useCallback(async (position: Position) => {
    const current = gameStateRef.current
    if (!current || current.currentTurn !== myProfile.id) return

    const previous = current
    const previousKey = lastStateKeyRef.current
    applyState(applyMove(current, myProfile.id, position))

    try {
      const res = await fetch("/api/game/move", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gameId: game.id, type: "move", position }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        lastStateKeyRef.current = previousKey
        setGameState(previous)
        toast.error(data.error || "Coup refusé")
        return
      }
      const data = await res.json()
      if (data.state) applyState(data.state)
    } catch {
      lastStateKeyRef.current = previousKey
      setGameState(previous)
      toast.error("Erreur réseau")
    }
  }, [game.id, myProfile.id, applyState])

  const handleWall = useCallback(async (wall: Wall) => {
    const current = gameStateRef.current
    if (!current || current.currentTurn !== myProfile.id) return

    const previous = current
    const previousKey = lastStateKeyRef.current
    applyState(applyWall(current, myProfile.id, wall))

    try {
      const res = await fetch("/api/game/move", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gameId: game.id, type: "wall", wall }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        lastStateKeyRef.current = previousKey
        setGameState(previous)
        toast.error(data.error || "Mur refusé")
        return
      }
      const data = await res.json()
      if (data.state) applyState(data.state)
    } catch {
      lastStateKeyRef.current = previousKey
      setGameState(previous)
      toast.error("Erreur réseau")
    }
  }, [game.id, myProfile.id, applyState])

  const getProfile = (id: string) => profileList.find(p => p.id === id)

  // Waiting for opponent in private game
  if (game.status === "waiting") {
    return (
      <main className="min-h-screen flex items-center justify-center px-4">
        <div className="neu p-10 flex flex-col items-center gap-6 text-center max-w-sm w-full">
          <div className="w-12 h-12 neu-sm flex items-center justify-center">
            <Swords size={22} className="text-accent-title anim-pulse" />
          </div>
          <div>
            <p className="font-semibold">En attente d&apos;un adversaire</p>
            <p className="text-sm text-muted-foreground mt-1">
              Code : <span className="font-bold tracking-wider text-accent-title">{game.invite_code}</span>
            </p>
          </div>
          <button type="button" onClick={() => router.push("/lobby")} className="neu-btn px-6 py-2.5 text-sm flex items-center gap-2">
            <ArrowLeft size={14} /> Lobby
          </button>
        </div>
      </main>
    )
  }

  if (!gameState) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <div className="neu p-8 text-center">
          <p className="text-muted-foreground">Chargement…</p>
        </div>
      </main>
    )
  }

  const winner = gameState.winner ? getProfile(gameState.winner) : null

  // In a 2-player game, player 2 sees the board rotated 180° so their own
  // pawn is always at the bottom.
  const myIndex = gameState.players.findIndex(p => p.id === myProfile.id)
  const flip = gameState.players.length === 2 && myIndex === 1

  return (
    <main className="min-h-screen flex flex-col items-center py-4 px-2 gap-4">
      {/* Header */}
      <div className="w-full max-w-2xl flex items-center justify-between px-2">
        <button type="button" onClick={() => router.push("/lobby")} className="neu-sm p-2">
          <ArrowLeft size={16} />
        </button>
        <span className="text-sm font-semibold text-muted-foreground">
          {game.mode === "private" ? "Partie privée" : "Matchmaking"} · {game.player_count}J
        </span>
        <div className="w-8" />
      </div>

      {/* Players row */}
      <div className="w-full max-w-2xl flex gap-3 flex-wrap justify-center">
        {gameState.players.map((player, idx) => {
          const prof = getProfile(player.id)
          const isMe = player.id === myProfile.id
          const isTurn = gameState.currentTurn === player.id
          // 2-player: you are always blue, the opponent red (matches the board).
          const color = gameState.players.length === 2
            ? PLAYER_COLORS[isMe ? 0 : 1]
            : PLAYER_COLORS[idx % PLAYER_COLORS.length]

          return (
            <div
              key={player.id}
              className="neu-sm flex items-center gap-3 px-4 py-2.5 flex-1 min-w-[140px]"
              style={{ borderBottom: isTurn ? `3px solid ${color}` : "3px solid transparent" }}
            >
              <div style={{
                width: 28, height: 28, borderRadius: "50%",
                background: color, display: "flex", alignItems: "center",
                justifyContent: "center", color: "white", fontWeight: 700, fontSize: 12,
                flexShrink: 0,
              }}>
                {idx + 1}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold truncate">
                  {prof?.username ?? "Joueur"}{isMe && " (vous)"}
                </div>
                <div className="text-xs text-muted-foreground">
                  {player.wallsLeft} mur{player.wallsLeft !== 1 ? "s" : ""}
                </div>
              </div>
              {isTurn && (
                <div className="w-2 h-2 rounded-full anim-pulse" style={{ background: color }} />
              )}
            </div>
          )
        })}
      </div>

      {/* Board */}
      <div className="neu p-4 overflow-auto">
        <Board
          gameState={gameState}
          myPlayerId={myProfile.id}
          onMove={handleMove}
          onWall={handleWall}
          disabled={!isMyTurn || gameState.status === "finished"}
          flip={flip}
        />
      </div>

      {/* Controls */}
      {gameState.status === "active" && (
        <div className="neu-sm p-4 flex items-center gap-3 flex-wrap justify-center">
          <span className="text-xs text-muted-foreground font-medium">
            {isMyTurn ? "Votre tour" : "Tour adverse"}
          </span>

          <button
            type="button"
            onClick={() => setSelectedAction("move")}
            data-active={selectedAction === "move"}
            disabled={!isMyTurn}
            className="neu-btn px-4 py-2 text-xs font-semibold disabled:opacity-40"
          >
            Déplacer
          </button>

          <button
            type="button"
            onClick={() => { setSelectedAction("wall"); if (wallOrientation !== "horizontal") toggleWallOrientation() }}
            data-active={selectedAction === "wall" && wallOrientation === "horizontal"}
            disabled={!isMyTurn || (myPlayer?.wallsLeft ?? 0) === 0}
            className="neu-btn px-4 py-2 text-xs font-semibold disabled:opacity-40"
          >
            _ Horizontal ({myPlayer?.wallsLeft ?? 0})
          </button>

          <button
            type="button"
            onClick={() => { setSelectedAction("wall"); if (wallOrientation !== "vertical") toggleWallOrientation() }}
            data-active={selectedAction === "wall" && wallOrientation === "vertical"}
            disabled={!isMyTurn || (myPlayer?.wallsLeft ?? 0) === 0}
            className="neu-btn px-4 py-2 text-xs font-semibold disabled:opacity-40"
          >
            | Vertical ({myPlayer?.wallsLeft ?? 0})
          </button>
        </div>
      )}

      {/* Win overlay */}
      <AnimatePresence>
        {gameState.status === "finished" && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="fixed inset-0 flex items-center justify-center z-50"
            style={{ background: "rgba(232,236,241,0.85)", backdropFilter: "blur(4px)" }}
          >
            <motion.div
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 260, damping: 20 }}
              className="neu p-10 flex flex-col items-center gap-6 text-center max-w-sm mx-4"
            >
              <div className="text-4xl">
                {gameState.winner === myProfile.id ? "🏆" : "😔"}
              </div>
              <div>
                <p className="text-xl font-bold">
                  {gameState.winner === myProfile.id ? "Victoire !" : `${winner?.username ?? "Adversaire"} gagne`}
                </p>
                <p className="text-sm text-muted-foreground mt-1">Partie terminée</p>
              </div>
              <div className="flex gap-3">
                <button type="button" onClick={() => router.push("/lobby")} className="neu-btn-primary px-6 py-2.5 text-sm">
                  Rejouer
                </button>
                <button type="button" onClick={() => router.push("/lobby")} className="neu-btn px-6 py-2.5 text-sm">
                  Lobby
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  )
}
