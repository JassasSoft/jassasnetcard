alter table public.mikrotik_devices
  add column if not exists password_secret_id uuid;

create or replace function public.store_mikrotik_device_secret(
  p_user_id uuid,
  p_device_id uuid,
  p_secret text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, vault
as $$
declare
  v_secret_id uuid;
begin
  if p_user_id is null or p_device_id is null or p_secret is null or length(p_secret) = 0 then
    raise exception 'Invalid device secret request';
  end if;

  select d.password_secret_id
    into v_secret_id
  from public.mikrotik_devices d
  where d.id = p_device_id
    and d.user_id = p_user_id
  for update;

  if not found then
    raise exception 'Device ownership check failed';
  end if;

  if v_secret_id is null then
    v_secret_id := vault.create_secret(
      p_secret,
      'mikrotik-device-' || p_device_id::text,
      'Encrypted RouterOS API credential for an owned MikroTik device'
    );
  else
    perform vault.update_secret(v_secret_id, p_secret, null, null, null);
  end if;

  update public.mikrotik_devices
  set password_secret_id = v_secret_id
  where id = p_device_id
    and user_id = p_user_id;

  return v_secret_id;
end;
$$;

create or replace function public.read_mikrotik_device_secret(
  p_user_id uuid,
  p_device_id uuid
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, vault
as $$
declare
  v_secret text;
begin
  if p_user_id is null or p_device_id is null then
    raise exception 'Invalid device secret request';
  end if;

  select ds.decrypted_secret
    into v_secret
  from public.mikrotik_devices d
  join vault.decrypted_secrets ds on ds.id = d.password_secret_id
  where d.id = p_device_id
    and d.user_id = p_user_id;

  if not found then
    raise exception 'Device secret not found';
  end if;

  return v_secret;
end;
$$;

revoke all on function public.store_mikrotik_device_secret(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.read_mikrotik_device_secret(uuid, uuid) from public, anon, authenticated;
grant execute on function public.store_mikrotik_device_secret(uuid, uuid, text) to service_role;
grant execute on function public.read_mikrotik_device_secret(uuid, uuid) to service_role;
