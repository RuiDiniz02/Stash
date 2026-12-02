create schema if not exists stash_private;
revoke all on schema stash_private from public, anon, authenticated;

create table stash_private.shortcut_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 60),
  token_hash bytea not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '180 days',
  last_used_at timestamptz,
  rate_window timestamptz not null default now(),
  rate_count integer not null default 0
);
alter table stash_private.shortcut_connections enable row level security;
create index shortcut_connections_user_idx on stash_private.shortcut_connections(user_id);

create table stash_private.shortcut_receipts (
  connection_id uuid not null references stash_private.shortcut_connections(id) on delete cascade,
  request_id uuid not null,
  response jsonb not null,
  primary key (connection_id, request_id)
);
alter table stash_private.shortcut_receipts enable row level security;

create function public.create_shortcut_connection(label text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  secret text := encode(extensions.gen_random_bytes(32), 'hex');
  new_connection stash_private.shortcut_connections;
begin
  if owner_id is null then raise insufficient_privilege using message = 'Sign in first'; end if;
  if label is null or char_length(trim(label)) not between 1 and 60 then raise invalid_parameter_value using message = 'Enter a device name'; end if;
  perform pg_advisory_xact_lock(hashtextextended(owner_id::text, 0));
  if (select count(*) from stash_private.shortcut_connections c where c.user_id = owner_id and c.expires_at > now()) >= 8 then
    raise invalid_parameter_value using message = 'Remove an old connection before adding another';
  end if;
  insert into stash_private.shortcut_connections(user_id, label, token_hash)
    values(owner_id, trim(label), extensions.digest(secret, 'sha256')) returning * into new_connection;
  return jsonb_build_object('id', new_connection.id, 'token', secret, 'label', new_connection.label, 'expires_at', new_connection.expires_at);
end;
$$;

create function public.list_shortcut_connections()
returns table (id uuid, label text, created_at timestamptz, expires_at timestamptz, last_used_at timestamptz)
language sql security definer stable set search_path = '' as $$
  select c.id, c.label, c.created_at, c.expires_at, c.last_used_at
  from stash_private.shortcut_connections c
  where c.user_id = (select auth.uid()) order by c.created_at desc;
$$;

create function public.revoke_shortcut_connection(connection_id uuid)
returns void language sql security definer set search_path = '' as $$
  delete from stash_private.shortcut_connections c where c.id = connection_id and c.user_id = (select auth.uid());
$$;

-- Bearer secrets grant only capture and summary access for their owner. They never grant arbitrary row mutations.
create function public.shortcut_request(secret_token text, action text, payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  connection stash_private.shortcut_connections;
  entry_id uuid;
  reminder_id uuid;
  capture_request_id uuid;
  saved jsonb;
  note_text text;
  note_title text;
  due timestamptz;
  notes jsonb;
  reminders jsonb;
begin
  if secret_token is null or secret_token !~ '^[a-f0-9]{64}$' then raise insufficient_privilege using message = 'Invalid shortcut connection'; end if;
  select * into connection from stash_private.shortcut_connections c
    where c.token_hash = extensions.digest(secret_token, 'sha256') and c.expires_at > now() for update;
  if not found then raise insufficient_privilege using message = 'Shortcut connection expired or revoked'; end if;
  if connection.rate_window < now() - interval '1 minute' then connection.rate_window := now(); connection.rate_count := 0; end if;
  if connection.rate_count >= 20 then raise sqlstate 'P0001' using message = 'Too many shortcut requests. Try again in a minute.'; end if;
  update stash_private.shortcut_connections c set last_used_at = now(), rate_window = connection.rate_window, rate_count = connection.rate_count + 1 where c.id = connection.id;

  if action = 'snapshot' then
    select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'title',e.title,'body',left(e.body,1800),'url',e.url,'is_pinned',e.is_pinned,'is_favorite',e.is_favorite,'updated_at',e.updated_at) order by e.updated_at desc), '[]'::jsonb)
      into notes from public.entries e where e.user_id = connection.user_id and not e.is_archived;
    select coalesce(jsonb_agg(to_jsonb(r) order by r.due_at), '[]'::jsonb)
      into reminders from public.reminders r where r.user_id = connection.user_id and r.completed_at is null;
    return jsonb_build_object('notes',notes,'reminders',reminders);
  elsif action = 'capture' then
    capture_request_id := (payload->>'request_id')::uuid;
    if capture_request_id is null then raise invalid_parameter_value using message = 'Missing request ID'; end if;
    select r.response into saved from stash_private.shortcut_receipts r where r.connection_id = connection.id and r.request_id = capture_request_id;
    if found then return saved; end if;
    note_text := trim(payload->>'text');
    note_title := nullif(trim(payload->>'title'), '');
    if note_text is null or char_length(note_text) not between 1 and 50000 or char_length(coalesce(note_title,'')) > 300 then
      raise invalid_parameter_value using message = 'The note must contain 1 to 50000 characters';
    end if;
    if payload->>'due_at' is not null then
      due := (payload->>'due_at')::timestamptz;
      if due < now() - interval '5 minutes' or due > now() + interval '10 years' then raise invalid_parameter_value using message = 'Choose a future reminder time'; end if;
    end if;
    insert into public.entries(user_id, title, body, kind) values(connection.user_id, note_title, note_text, 'note') returning id into entry_id;
    if due is not null then
      insert into public.reminders(user_id, entry_id, title, notes, due_at, all_day, repeat)
        values(connection.user_id, entry_id, coalesce(note_title,left(note_text,150)), note_text, due, false, 'none') returning id into reminder_id;
    end if;
    saved := jsonb_build_object('entry_id',entry_id,'reminder_id',reminder_id,'due_at',due);
    insert into stash_private.shortcut_receipts values(connection.id, capture_request_id, saved);
    return saved;
  end if;
  raise invalid_parameter_value using message = 'Unknown shortcut action';
end;
$$;

revoke all on function public.create_shortcut_connection(text), public.list_shortcut_connections(), public.revoke_shortcut_connection(uuid), public.shortcut_request(text,text,jsonb) from public, anon, authenticated;
grant execute on function public.create_shortcut_connection(text), public.list_shortcut_connections(), public.revoke_shortcut_connection(uuid) to authenticated;
grant execute on function public.shortcut_request(text,text,jsonb) to anon, authenticated;
