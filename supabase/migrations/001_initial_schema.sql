-- Enable UUID extension
create extension if not exists "pgcrypto";

-- Profiles table
create table if not exists public.profiles (
  id uuid references auth.users(id) on delete cascade primary key,
  username text unique not null,
  avatar_url text,
  elo integer not null default 1000,
  games_played integer not null default 0,
  games_won integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Profiles are viewable by everyone" on public.profiles
  for select using (true);

create policy "Users can insert their own profile" on public.profiles
  for insert with check (auth.uid() = id);

create policy "Users can update their own profile" on public.profiles
  for update using (auth.uid() = id);

-- Auto-create profile on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, username)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1))
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Games table
create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'waiting' check (status in ('waiting', 'active', 'finished')),
  mode text not null default 'matchmaking' check (mode in ('private', 'matchmaking')),
  player_count integer not null default 2 check (player_count in (2, 4)),
  invite_code text unique,
  player1_id uuid references public.profiles(id),
  player2_id uuid references public.profiles(id),
  player3_id uuid references public.profiles(id),
  player4_id uuid references public.profiles(id),
  current_turn uuid references public.profiles(id),
  winner_id uuid references public.profiles(id),
  game_state jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.games enable row level security;

create policy "Games are viewable by participants" on public.games
  for select using (
    auth.uid() = player1_id or
    auth.uid() = player2_id or
    auth.uid() = player3_id or
    auth.uid() = player4_id or
    status = 'waiting'
  );

create policy "Players can update their games" on public.games
  for update using (
    auth.uid() = player1_id or
    auth.uid() = player2_id or
    auth.uid() = player3_id or
    auth.uid() = player4_id
  );

create policy "Authenticated users can create games" on public.games
  for insert with check (auth.uid() is not null);

-- Moves table
create table if not exists public.moves (
  id uuid primary key default gen_random_uuid(),
  game_id uuid references public.games(id) on delete cascade not null,
  player_id uuid references public.profiles(id) not null,
  move_type text not null check (move_type in ('move', 'wall')),
  move_data jsonb not null,
  move_number integer not null,
  created_at timestamptz not null default now()
);

alter table public.moves enable row level security;

create policy "Moves viewable by game participants" on public.moves
  for select using (
    exists (
      select 1 from public.games g
      where g.id = game_id and (
        auth.uid() = g.player1_id or
        auth.uid() = g.player2_id or
        auth.uid() = g.player3_id or
        auth.uid() = g.player4_id
      )
    )
  );

create policy "Players can insert moves" on public.moves
  for insert with check (auth.uid() = player_id);

-- Matchmaking queue
create table if not exists public.matchmaking_queue (
  id uuid primary key default gen_random_uuid(),
  player_id uuid references public.profiles(id) on delete cascade unique not null,
  elo integer not null default 1000,
  player_count integer not null default 2 check (player_count in (2, 4)),
  created_at timestamptz not null default now()
);

alter table public.matchmaking_queue enable row level security;

create policy "Queue viewable by authenticated users" on public.matchmaking_queue
  for select using (auth.uid() is not null);

create policy "Users can join/leave queue" on public.matchmaking_queue
  for all using (auth.uid() = player_id);

-- Updated_at trigger
create or replace function public.update_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger games_updated_at
  before update on public.games
  for each row execute function public.update_updated_at();

-- Enable Realtime
alter publication supabase_realtime add table public.games;
alter publication supabase_realtime add table public.moves;
alter publication supabase_realtime add table public.matchmaking_queue;
