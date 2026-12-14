-- KPRICHITO: ejecutar completo en Supabase > SQL Editor.
-- 1) Crea tablas. 2) Crea el usuario propietario en Authentication. 3) Añade su UUID al final.
create table if not exists public.store_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.productos (
  id text primary key,
  categoria text not null check (categoria in ('juguetes','regalos','cumpleanos','escuela')),
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create table if not exists public.ofertas (
  id text primary key,
  grupo_id text not null,
  tipo text not null check (tipo in ('cara','barata')),
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.store_admins enable row level security;
alter table public.productos enable row level security;
alter table public.ofertas enable row level security;

-- Permisos SQL además de las políticas RLS.
grant usage on schema public to anon, authenticated;
grant select on public.productos, public.ofertas to anon, authenticated;
grant select on public.store_admins to authenticated;
grant insert, update, delete on public.productos, public.ofertas to authenticated;

-- Limpia las políticas con estos nombres al volver a ejecutar el script.
drop policy if exists "admins can read own membership" on public.store_admins;
drop policy if exists "public can read products" on public.productos;
drop policy if exists "admins manage products" on public.productos;
drop policy if exists "public can read offers" on public.ofertas;
drop policy if exists "admins manage offers" on public.ofertas;

create policy "admins can read own membership" on public.store_admins
for select to authenticated using (user_id = (select auth.uid()));
create policy "public can read products" on public.productos
for select to anon, authenticated using (true);
create policy "admins manage products" on public.productos
for all to authenticated
using (exists (select 1 from public.store_admins a where a.user_id = (select auth.uid())))
with check (exists (select 1 from public.store_admins a where a.user_id = (select auth.uid())));
create policy "public can read offers" on public.ofertas
for select to anon, authenticated using (true);
create policy "admins manage offers" on public.ofertas
for all to authenticated
using (exists (select 1 from public.store_admins a where a.user_id = (select auth.uid())))
with check (exists (select 1 from public.store_admins a where a.user_id = (select auth.uid())));

-- Habilita Realtime para que las demás tiendas reciban cambios sin recargar.
do $$ begin
  alter publication supabase_realtime add table public.productos;
exception when duplicate_object then null;
when others then
  if sqlstate <> '42710' then raise; end if;
end $$;
do $$ begin
  alter publication supabase_realtime add table public.ofertas;
exception when duplicate_object then null;
when others then
  if sqlstate <> '42710' then raise; end if;
end $$;

-- IMPORTANTE: después de crear el usuario propietario en Authentication > Users,
-- copia su UUID y ejecuta esta línea sustituyendo EL-UUID-DEL-PROPIETARIO:
-- insert into public.store_admins (user_id) values ('EL-UUID-DEL-PROPIETARIO');
