import { createClient } from "@/lib/supabase/server"
import { NextResponse } from "next/server"
import { createInitialGameState } from "@/lib/game-engine"

function generateCode() {
  return Math.random().toString(36).substring(2, 8).toUpperCase()
}

export async function POST(req: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })

  const { mode, playerCount } = await req.json()

  if (mode === "private") {
    const inviteCode = generateCode()
    const gameState = {} // filled when game starts

    const { data: game, error } = await supabase
      .from("games")
      .insert({
        mode: "private",
        player_count: playerCount ?? 2,
        invite_code: inviteCode,
        player1_id: user.id,
        status: "waiting",
        game_state: gameState,
      })
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ gameId: game.id, inviteCode })
  }

  return NextResponse.json({ error: "Mode invalide" }, { status: 400 })
}
