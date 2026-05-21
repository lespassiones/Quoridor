import { createClient } from "@/lib/supabase/server"
import { NextResponse } from "next/server"
import { createInitialGameState } from "@/lib/game-engine"

export async function POST(req: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })

  const { inviteCode } = await req.json()

  const { data: game, error } = await supabase
    .from("games")
    .select("*")
    .eq("invite_code", inviteCode)
    .eq("status", "waiting")
    .single()

  if (error || !game) return NextResponse.json({ error: "Code invalide ou partie introuvable" }, { status: 404 })
  if (game.player1_id === user.id) return NextResponse.json({ error: "Vous êtes déjà dans cette partie" }, { status: 400 })

  const playerIds = [game.player1_id, user.id]
  const gameState = createInitialGameState(playerIds, 2, game.wall_count ?? 10)

  const { error: updateError } = await supabase
    .from("games")
    .update({
      player2_id: user.id,
      status: "active",
      current_turn: game.player1_id,
      game_state: gameState,
    })
    .eq("id", game.id)

  if (updateError) return NextResponse.json({ error: updateError.message }, { status: 500 })
  return NextResponse.json({ gameId: game.id })
}
