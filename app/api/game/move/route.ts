import { createClient } from "@/lib/supabase/server"
import { NextResponse } from "next/server"
import {
  getValidMoves, isValidWall, applyMove, applyWall
} from "@/lib/game-engine"
import { GameState, Position, Wall } from "@/types"

export async function POST(req: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })

  const { gameId, type, position, wall } = await req.json()

  const { data: game, error } = await supabase
    .from("games")
    .select("*")
    .eq("id", gameId)
    .single()

  if (error || !game) return NextResponse.json({ error: "Partie introuvable" }, { status: 404 })
  if (game.status !== "active") return NextResponse.json({ error: "Partie terminée" }, { status: 400 })
  if (game.current_turn !== user.id) return NextResponse.json({ error: "Ce n'est pas votre tour" }, { status: 403 })

  const state: GameState = game.game_state
  const player = state.players.find(p => p.id === user.id)
  if (!player) return NextResponse.json({ error: "Joueur introuvable" }, { status: 403 })

  let newState: GameState

  if (type === "move") {
    const pos: Position = position
    const validMoves = getValidMoves(state, user.id)
    const isValid = validMoves.some(m => m.row === pos.row && m.col === pos.col)
    if (!isValid) return NextResponse.json({ error: "Mouvement invalide" }, { status: 400 })
    newState = applyMove(state, user.id, pos)
  } else if (type === "wall") {
    const w: Wall = wall
    if (player.wallsLeft <= 0) return NextResponse.json({ error: "Plus de murs disponibles" }, { status: 400 })
    if (!isValidWall(state, w)) return NextResponse.json({ error: "Placement de mur invalide" }, { status: 400 })
    newState = applyWall(state, user.id, w)
  } else {
    return NextResponse.json({ error: "Type d'action invalide" }, { status: 400 })
  }

  // Count moves for numbering
  const { count } = await supabase
    .from("moves")
    .select("*", { count: "exact", head: true })
    .eq("game_id", gameId)

  const moveData = type === "move" ? { type: "move", position } : { type: "wall", wall }

  await supabase.from("moves").insert({
    game_id: gameId,
    player_id: user.id,
    move_type: type,
    move_data: moveData,
    move_number: (count ?? 0) + 1,
  })

  const updatePayload: Record<string, unknown> = {
    game_state: newState,
    current_turn: newState.currentTurn,
    status: newState.status,
  }
  if (newState.winner) {
    updatePayload.winner_id = newState.winner
    // Update stats
    await supabase.rpc("increment_player_stats", {
      winner_id: newState.winner,
      p1_id: game.player1_id,
      p2_id: game.player2_id,
    })
  }

  await supabase.from("games").update(updatePayload).eq("id", gameId)

  return NextResponse.json({ ok: true, state: newState })
}
