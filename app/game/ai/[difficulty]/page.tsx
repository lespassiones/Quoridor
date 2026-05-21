import { createClient } from "@/lib/supabase/server"
import { redirect } from "next/navigation"
import { AIDifficulty } from "@/lib/ai-engine"
import AIGameClient from "./ai-game-client"

interface Props { params: Promise<{ difficulty: string }> }

const VALID: AIDifficulty[] = ["easy", "medium", "hard", "god"]

export default async function AIGamePage({ params }: Props) {
  const { difficulty } = await params
  if (!VALID.includes(difficulty as AIDifficulty)) redirect("/lobby")

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect("/auth/login")

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single()

  return <AIGameClient profile={profile} difficulty={difficulty as AIDifficulty} />
}
