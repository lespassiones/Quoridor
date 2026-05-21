import { createClient } from "@/lib/supabase/server"
import { NextResponse } from "next/server"
import { createInitialGameState } from "@/lib/game-engine"

export async function POST(req: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })

  const { playerCount, wallCount } = await req.json()
  const count: 2 | 4 = playerCount === 4 ? 4 : 2
  const walls: number = typeof wallCount === "number" ? Math.max(0, Math.min(20, wallCount)) : 10

  const { data: profile } = await supabase
    .from("profiles")
    .select("elo")
    .eq("id", user.id)
    .single()

  // Remove from queue if already there
  await supabase.from("matchmaking_queue").delete().eq("player_id", user.id)

  // Look for an existing entry in queue
  const { data: existing } = await supabase
    .from("matchmaking_queue")
    .select("*")
    .eq("player_count", count)
    .neq("player_id", user.id)
    .order("created_at", { ascending: true })
    .limit(count - 1)

  if (existing && existing.length >= count - 1) {
    // We have enough players — create the game
    const allPlayerIds = [existing[0].player_id, user.id]
    if (count === 4) {
      allPlayerIds.push(existing[1]?.player_id, existing[2]?.player_id)
    }
    const validIds = allPlayerIds.filter(Boolean)

    const gameState = createInitialGameState(validIds, count, walls)

    const insertData: Record<string, unknown> = {
      mode: "matchmaking",
      player_count: count,
      wall_count: walls,
      player1_id: validIds[0],
      player2_id: validIds[1],
      current_turn: validIds[0],
      status: "active",
      game_state: gameState,
    }
    if (count === 4) {
      insertData.player3_id = validIds[2] ?? null
      insertData.player4_id = validIds[3] ?? null
    }

    const { data: game, error } = await supabase
      .from("games")
      .insert(insertData)
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    // Remove matched players from queue
    await supabase
      .from("matchmaking_queue")
      .delete()
      .in("player_id", existing.map(e => e.player_id))

    return NextResponse.json({ gameId: game.id })
  }

  // No match yet — join queue
  await supabase.from("matchmaking_queue").insert({
    player_id: user.id,
    elo: profile?.elo ?? 1000,
    player_count: count,
    wall_count: walls,
  })

  return NextResponse.json({ queued: true })
}

export async function DELETE() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })

  await supabase.from("matchmaking_queue").delete().eq("player_id", user.id)
  return NextResponse.json({ ok: true })
}
