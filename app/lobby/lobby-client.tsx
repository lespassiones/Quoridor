"use client"
import { useState, useEffect, useCallback } from "react"
import { useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { Profile } from "@/types"
import { AIDifficulty, AI_LABELS } from "@/lib/ai-engine"
import { toast } from "sonner"
import { LogOut, Users, Swords, Copy, Check, Bot, ChevronRight } from "lucide-react"
import { motion, AnimatePresence } from "framer-motion"

interface Props { profile: Profile }

type Mode = "idle" | "matchmaking" | "private-host" | "private-join" | "vs-ai"
type PlayerCount = 2 | 4

const DIFFICULTY_COLORS: Record<AIDifficulty, string> = {
  easy:   "#48bb78",
  medium: "#667eea",
  hard:   "#ed8936",
  god:    "#e53e3e",
}

const DIFFICULTY_DESC: Record<AIDifficulty, string> = {
  easy:   "Mouvements aléatoires, idéal pour apprendre",
  medium: "Joue vers son but, pose des murs stratégiques",
  hard:   "Minimax 2 coups, adversaire solide",
  god:    "Minimax 3 coups + alpha-beta, très difficile à battre",
}

export default function LobbyClient({ profile }: Props) {
  const router = useRouter()
  const supabase = createClient()
  const [mode, setMode] = useState<Mode>("idle")
  const [playerCount, setPlayerCount] = useState<PlayerCount>(2)
  const [inviteCode, setInviteCode] = useState("")
  const [joinCode, setJoinCode] = useState("")
  const [copied, setCopied] = useState(false)
  const [loading, setLoading] = useState(false)
  const [wallCount, setWallCount] = useState(10)

  const handleLogout = async () => {
    await supabase.auth.signOut()
    router.push("/")
    router.refresh()
  }

  const startMatchmaking = useCallback(async () => {
    setLoading(true)
    const res = await fetch("/api/matchmaking", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ playerCount, wallCount }),
    })
    const data = await res.json()
    if (data.gameId) { router.push(`/game/${data.gameId}`); return }
    if (data.queued) setMode("matchmaking")
    else toast.error(data.error || "Erreur matchmaking")
    setLoading(false)
  }, [playerCount, wallCount, router])

  const cancelMatchmaking = useCallback(async () => {
    await fetch("/api/matchmaking", { method: "DELETE" })
    setMode("idle")
  }, [])

  const createPrivateGame = useCallback(async () => {
    setLoading(true)
    const res = await fetch("/api/game", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "private", playerCount, wallCount }),
    })
    const data = await res.json()
    if (data.inviteCode) { setInviteCode(data.inviteCode); setMode("private-host") }
    else toast.error(data.error || "Erreur création partie")
    setLoading(false)
  }, [playerCount, wallCount])

  const joinPrivateGame = useCallback(async () => {
    if (!joinCode.trim()) return
    setLoading(true)
    const res = await fetch("/api/game/join", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inviteCode: joinCode.trim().toUpperCase() }),
    })
    const data = await res.json()
    if (data.gameId) router.push(`/game/${data.gameId}`)
    else { toast.error(data.error || "Code invalide"); setLoading(false) }
  }, [joinCode, router])

  const startAiGame = useCallback((difficulty: AIDifficulty) => {
    router.push(`/game/ai/${difficulty}?walls=${wallCount}`)
  }, [router, wallCount])

  const copyCode = () => {
    navigator.clipboard.writeText(inviteCode)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  // Listen for opponent joining private game
  useEffect(() => {
    if (mode !== "private-host" || !inviteCode) return
    const channel = supabase
      .channel("private-lobby")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "games", filter: `invite_code=eq.${inviteCode}` },
        (payload) => { if (payload.new.status === "active") router.push(`/game/${payload.new.id}`) })
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [mode, inviteCode, supabase, router])

  // Listen for matchmaking match
  useEffect(() => {
    if (mode !== "matchmaking") return
    const channel = supabase
      .channel("matchmaking-listen")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "games" },
        (payload) => {
          const g = payload.new
          if (g.status === "active" && [g.player1_id, g.player2_id, g.player3_id, g.player4_id].includes(profile.id))
            router.push(`/game/${g.id}`)
        })
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [mode, profile.id, supabase, router])

  return (
    <main className="min-h-screen flex flex-col">
      <header className="flex items-center justify-between px-6 py-4 neu-sm mx-4 mt-4">
        <span className="font-bold text-lg text-accent-title">Quoridor</span>
        <div className="flex items-center gap-3">
          <div className="neu-sm px-3 py-1.5 flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-green-400" />
            <span className="text-sm font-medium">{profile.username}</span>
            <span className="text-xs text-muted-foreground">#{profile.elo}</span>
          </div>
          <button type="button" onClick={handleLogout} className="neu-btn p-2">
            <LogOut size={16} />
          </button>
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-md flex flex-col gap-6">
          <AnimatePresence mode="wait">

            {/* ── IDLE ── */}
            {mode === "idle" && (
              <motion.div key="idle" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} className="flex flex-col gap-5">

                <div className="neu p-5 flex flex-col gap-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Nombre de joueurs</p>
                  <div className="flex gap-3">
                    {([2, 4] as PlayerCount[]).map(n => (
                      <button key={n} type="button" onClick={() => setPlayerCount(n)}
                        className="neu-btn flex-1 py-2.5 text-sm font-medium" data-active={playerCount === n}>
                        {n} joueurs
                      </button>
                    ))}
                  </div>
                </div>

                <div className="neu p-5 flex flex-col gap-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Murs par joueur</p>
                  <div className="flex items-center gap-3">
                    <button type="button" onClick={() => setWallCount(w => Math.max(0, w - 1))}
                      className="neu-btn w-9 h-9 flex items-center justify-center text-lg font-bold shrink-0">−</button>
                    <div className="neu-inset flex-1 py-2 text-center font-bold text-lg">{wallCount}</div>
                    <button type="button" onClick={() => setWallCount(w => Math.min(20, w + 1))}
                      className="neu-btn w-9 h-9 flex items-center justify-center text-lg font-bold shrink-0">+</button>
                  </div>
                  <div className="flex gap-2 justify-center">
                    {[0, 5, 7, 10, 15, 20].map(n => (
                      <button key={n} type="button" onClick={() => setWallCount(n)}
                        data-active={wallCount === n}
                        className="neu-btn px-2.5 py-1 text-xs font-semibold">{n}</button>
                    ))}
                  </div>
                </div>

                <div className="neu p-5 flex flex-col gap-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Mode multijoueur</p>
                  <button type="button" onClick={startMatchmaking} disabled={loading}
                    className="neu-btn-primary w-full py-3.5 flex items-center justify-center gap-2 text-sm font-semibold disabled:opacity-60">
                    <Swords size={16} /> Matchmaking rapide
                  </button>
                  <div className="flex gap-3">
                    <button type="button" onClick={createPrivateGame} disabled={loading}
                      className="neu-btn flex-1 py-3 flex items-center justify-center gap-2 text-sm disabled:opacity-60">
                      <Users size={15} /> Créer salon
                    </button>
                    <button type="button" onClick={() => setMode("private-join")} className="neu-btn flex-1 py-3 text-sm">
                      Rejoindre
                    </button>
                  </div>
                </div>

                {/* VS AI button */}
                <button type="button" onClick={() => setMode("vs-ai")}
                  className="neu p-5 flex items-center gap-4 w-full text-left hover:scale-[1.01] transition-transform">
                  <div className="w-10 h-10 neu-sm flex items-center justify-center shrink-0">
                    <Bot size={20} className="text-accent-title" />
                  </div>
                  <div className="flex-1">
                    <p className="font-semibold text-sm">Jouer contre l&apos;IA</p>
                    <p className="text-xs text-muted-foreground mt-0.5">4 niveaux de difficulté</p>
                  </div>
                  <ChevronRight size={16} className="text-muted-foreground" />
                </button>

                <div className="neu p-5 grid grid-cols-3 gap-4 text-center">
                  {[{ label: "Parties", val: profile.games_played }, { label: "Victoires", val: profile.games_won }, { label: "ELO", val: profile.elo }].map(s => (
                    <div key={s.label}>
                      <div className="text-xl font-bold">{s.val}</div>
                      <div className="text-xs text-muted-foreground mt-0.5">{s.label}</div>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}

            {/* ── VS AI difficulty picker ── */}
            {mode === "vs-ai" && (
              <motion.div key="vs-ai" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="flex flex-col gap-4">
                <div className="text-center">
                  <p className="font-semibold">Choisir la difficulté</p>
                  <p className="text-xs text-muted-foreground mt-1">Vous jouez en bas (bleu) · L&apos;IA joue en haut (rouge)</p>
                </div>

                {(["easy", "medium", "hard", "god"] as AIDifficulty[]).map((diff) => (
                  <button key={diff} type="button" onClick={() => startAiGame(diff)}
                    className="neu p-4 flex items-center gap-4 w-full text-left hover:scale-[1.01] transition-transform">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 text-white text-xs font-bold diff-badge-${diff}`}>
                      {diff === "god" ? "👑" : diff[0].toUpperCase()}
                    </div>
                    <div className="flex-1">
                      <p className="font-semibold text-sm">{AI_LABELS[diff]}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{DIFFICULTY_DESC[diff]}</p>
                    </div>
                    <ChevronRight size={16} className="text-muted-foreground shrink-0" />
                  </button>
                ))}

                <button type="button" onClick={() => setMode("idle")} className="neu-btn w-full py-2.5 text-sm">
                  Retour
                </button>
              </motion.div>
            )}

            {/* ── MATCHMAKING ── */}
            {mode === "matchmaking" && (
              <motion.div key="matchmaking" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
                className="neu p-10 flex flex-col items-center gap-6 text-center">
                <div className="w-14 h-14 neu-sm flex items-center justify-center">
                  <Swords size={24} className="text-accent-title anim-pulse" />
                </div>
                <div>
                  <p className="font-semibold">Recherche d&apos;adversaire…</p>
                  <p className="text-sm text-muted-foreground mt-1">{playerCount} joueurs · ELO {profile.elo}</p>
                </div>
                <button type="button" onClick={cancelMatchmaking} className="neu-btn px-6 py-2.5 text-sm">Annuler</button>
              </motion.div>
            )}

            {/* ── PRIVATE HOST ── */}
            {mode === "private-host" && (
              <motion.div key="host" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
                className="neu p-8 flex flex-col items-center gap-6 text-center">
                <p className="font-semibold">Salon créé</p>
                <p className="text-sm text-muted-foreground">Partagez ce code à votre ami</p>
                <div className="neu-inset px-8 py-4 flex items-center gap-3">
                  <span className="text-2xl font-bold tracking-[0.2em] text-accent-title">{inviteCode}</span>
                  <button type="button" onClick={copyCode} className="neu-btn p-2">
                    {copied ? <Check size={15} className="text-green-500" /> : <Copy size={15} />}
                  </button>
                </div>
                <p className="text-xs text-muted-foreground anim-pulse">En attente d&apos;un joueur…</p>
                <button type="button" onClick={() => { setMode("idle"); setInviteCode("") }} className="neu-btn px-6 py-2.5 text-sm">Annuler</button>
              </motion.div>
            )}

            {/* ── PRIVATE JOIN ── */}
            {mode === "private-join" && (
              <motion.div key="join" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
                className="neu p-8 flex flex-col gap-5">
                <p className="font-semibold text-center">Rejoindre une partie privée</p>
                <input type="text" className="neu-input text-center uppercase tracking-[0.2em] font-bold text-lg"
                  placeholder="CODE" maxLength={6} value={joinCode}
                  onChange={e => setJoinCode(e.target.value.toUpperCase())} />
                <button type="button" onClick={joinPrivateGame} disabled={loading || joinCode.length < 6}
                  className="neu-btn-primary w-full py-3 text-sm disabled:opacity-60">
                  {loading ? "Connexion…" : "Rejoindre"}
                </button>
                <button type="button" onClick={() => setMode("idle")} className="neu-btn w-full py-2.5 text-sm">Retour</button>
              </motion.div>
            )}

          </AnimatePresence>
        </div>
      </div>
    </main>
  )
}
