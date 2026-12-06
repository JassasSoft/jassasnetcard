-- Keep updated_at current on rename and design updates; enforce quota only on ownership changes.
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

drop trigger if exists card_design_templates_limit_trigger on public.card_design_templates;
create trigger card_design_templates_limit_trigger
  before insert or update on public.card_design_templates
  for each row execute function public.enforce_card_design_template_limit();
