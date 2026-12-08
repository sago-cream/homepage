create table public.user_keybinds (
    user_id uuid primary key references auth.users (id) on delete cascade,
    keybinds jsonb not null check (jsonb_typeof(keybinds) = 'array' and jsonb_array_length(keybinds) <= 200),
    updated_at timestamptz not null default now()
);

alter table public.user_keybinds enable row level security;
revoke all on public.user_keybinds from anon;
grant select, insert, update on public.user_keybinds to authenticated;

create policy "Users read their keybinds"
on public.user_keybinds for select to authenticated
using ((select auth.uid()) = user_id);

create policy "Users create their keybinds"
on public.user_keybinds for insert to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users update their keybinds"
on public.user_keybinds for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);
