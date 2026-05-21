create or replace function public.increment_player_stats(
  winner_id uuid,
  p1_id uuid,
  p2_id uuid
)
returns void
language plpgsql
security definer
as $$
begin
  -- Increment games_played for all players
  update public.profiles set games_played = games_played + 1
  where id in (p1_id, p2_id);

  -- Increment games_won for winner
  update public.profiles set games_won = games_won + 1
  where id = winner_id;
end;
$$;
