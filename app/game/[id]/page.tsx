import { createClient } from "@/lib/supabase/server"
import { redirect, notFound } from "next/navigation"
import GameClient from "./game-client"

interface Props { params: Promise<{ id: string }> }

export default async function GamePage({ params }: Props) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect("/auth/login")

  const { data: game } = await supabase
    .from("games")
    .select("*")
    .eq("id", id)
    .single()

  if (!game) notFound()

  const isParticipant = [game.player1_id, game.player2_id, game.player3_id, game.player4_id]
    .includes(user.id)

  if (!isParticipant) redirect("/lobby")

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single()

  // Fetch opponent profiles
  const playerIds = [game.player1_id, game.player2_id, game.player3_id, game.player4_id]
    .filter(Boolean)

  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, username, elo, avatar_url")
    .in("id", playerIds)

  return (
    <GameClient
      initialGame={game}
      myProfile={profile}
      profiles={profiles ?? []}
    />
  )
}
