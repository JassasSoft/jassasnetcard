-- JASSAS CARD STUDIO PRO: user-owned reusable design templates.
create table if not exists public.card_design_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 48),
  category text not null check (category in ('plain-simple','plain-luxury','color-simple','color-luxury')),
  design jsonb not null check (jsonb_typeof(design) = 'object' and pg_column_size(design) <= 65536),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists card_design_templates_user_updated_idx
  on public.card_design_templates (user_id, updated_at desc);

alter table public.card_design_templates enable row level security;
revoke all on public.card_design_templates from anon;
grant select, insert, update, delete on public.card_design_templates to authenticated;

create policy "Users can read their own card design templates"
  on public.card_design_templates for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users can create their own card design templates"
  on public.card_design_templates for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Users can update their own card design templates"
  on public.card_design_templates for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Users can delete their own card design templates"
  on public.card_design_templates for delete to authenticated
  using ((select auth.uid()) = user_id);

create or replace function public.enforce_card_design_template_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  template_count integer;
begin
  if tg_op = 'INSERT' or new.user_id is distinct from old.user_id then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text, 72419031));
    select count(*) into template_count
    from public.card_design_templates
    where user_id = new.user_id
      and (tg_op = 'INSERT' or id <> new.id);
    if template_count >= 12 then
      raise exception 'CARD_TEMPLATE_LIMIT_REACHED' using errcode = '23514';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger card_design_templates_limit_trigger
  before insert or update on public.card_design_templates
  for each row execute function public.enforce_card_design_template_limit();
