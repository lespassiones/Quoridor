import Link from "next/link"
import { createClient } from "@/lib/supabase/server"
import { redirect } from "next/navigation"

export default async function LandingPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (user) redirect("/lobby")

  return (
    <main className="min-h-screen flex flex-col items-center justify-center px-4 py-16">
      <div className="w-full max-w-md flex flex-col items-center gap-10 anim-slide-up">

        <div className="flex flex-col items-center gap-4">
          <div className="neu w-20 h-20 flex items-center justify-center">
            <BoardIcon />
          </div>
          <div className="text-center">
            <h1 className="text-4xl font-bold tracking-tight text-accent-title">
              Quoridor
            </h1>
            <p className="text-sm mt-1 text-muted-foreground">
              Jeu de stratégie combinatoire
            </p>
          </div>
        </div>

        <div className="flex flex-wrap justify-center gap-3">
          {["Multijoueur", "Parties privées", "Matchmaking", "2 ou 4 joueurs"].map((f) => (
            <span key={f} className="neu-sm px-4 py-1.5 text-xs font-medium text-muted-foreground">
              {f}
            </span>
          ))}
        </div>

        <div className="neu w-full p-8 flex flex-col gap-4">
          <Link href="/auth/login">
            <button type="button" className="neu-btn-primary w-full py-3 text-sm">
              Se connecter
            </button>
          </Link>
          <Link href="/auth/register">
            <button type="button" className="neu-btn w-full py-3 text-sm">
              Créer un compte
            </button>
          </Link>
        </div>

        <p className="text-xs text-center text-muted-foreground">
          Gratuit · Aucune installation · Jouez maintenant
        </p>
      </div>
    </main>
  )
}

function BoardIcon() {
  return (
    <svg width="40" height="40" viewBox="0 0 40 40" fill="none">
      {[0, 1, 2, 3].map(r =>
        [0, 1, 2, 3].map(c => (
          <rect
            key={`${r}-${c}`}
            x={4 + c * 9}
            y={4 + r * 9}
            width="7"
            height="7"
            rx="1.5"
            fill={
              (r === 0 && c === 1) ? "#667eea" :
              (r === 3 && c === 2) ? "#f56565" :
              "var(--neu-shadow-dark)"
            }
            opacity={(r === 0 && c === 1) || (r === 3 && c === 2) ? 1 : 0.35}
          />
        ))
      )}
      <rect x="15" y="8" width="1.5" height="16" rx="0.75" fill="#667eea" opacity="0.6" />
    </svg>
  )
}
