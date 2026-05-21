import { createClient } from "@/lib/supabase/server"
import { redirect } from "next/navigation"
import LobbyClient from "./lobby-client"

export default async function LobbyPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect("/auth/login")

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single()

  return <LobbyClient profile={profile} />
}
