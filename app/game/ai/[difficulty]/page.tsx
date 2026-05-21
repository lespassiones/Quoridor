import { createClient } from "@/lib/supabase/server"
import { redirect } from "next/navigation"
import { AIDifficulty } from "@/lib/ai-engine"
import AIGameClient from "./ai-game-client"

interface Props {
  params: Promise<{ difficulty: string }>
  searchParams: Promise<{ walls?: string }>
}

const VALID: AIDifficulty[] = ["easy", "medium", "hard", "god"]

export default async function AIGamePage({ params, searchParams }: Props) {
  const { difficulty } = await params
  const { walls } = await searchParams
  if (!VALID.includes(difficulty as AIDifficulty)) redirect("/lobby")

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect("/auth/login")

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single()

  const wallCount = walls !== undefined ? Math.max(0, Math.min(20, parseInt(walls, 10) || 10)) : 10

  return <AIGameClient profile={profile} difficulty={difficulty as AIDifficulty} wallCount={wallCount} />
}
