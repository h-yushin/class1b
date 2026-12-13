-- クラスチャット用 Supabase スキーマ
-- Supabase Dashboard > SQL Editor に貼って実行してください。

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  invite_token_hash text not null,
  admin_token_hash text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.members (
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  student_id text check (student_id ~ '^[0-9]{7}$'),
  display_name text not null check (char_length(display_name) between 1 and 30),
  handle text not null check (handle = lower(handle) and handle ~ '^[a-z0-9_]{2,20}$'),
  is_admin boolean not null default false,
  approved boolean not null default false,
  banned boolean not null default false,
  joined_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (room_id, user_id)
);

create unique index if not exists members_room_handle_unique
  on public.members (room_id, lower(handle));

create unique index if not exists members_room_student_unique
  on public.members (room_id, student_id)
  where student_id is not null;

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null,
  handle text not null,
  body text not null check (
    char_length(body) <= 1000
    and (deleted_at is not null or char_length(trim(body)) between 1 and 1000)
  ),
  mentions text[] not null default '{}' check (cardinality(mentions) <= 20),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists messages_room_created_idx
  on public.messages (room_id, created_at desc);
create index if not exists members_room_last_seen_idx
  on public.members (room_id, last_seen desc);

alter table public.rooms enable row level security;
alter table public.members enable row level security;
alter table public.messages enable row level security;

create or replace function public.hash_token(p_token text)
returns text
language sql
immutable
set search_path = public, extensions
as $$
  select encode(extensions.digest(p_token, 'sha256'), 'hex')
$$;

create or replace function public.is_room_member(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.members
    where room_id = p_room_id
      and user_id = auth.uid()
      and banned = false
      and approved = true
  )
$$;

create or replace function public.is_room_participant(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.members
    where room_id = p_room_id
      and user_id = auth.uid()
      and banned = false
  )
$$;

create or replace function public.current_student_id()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when email ~ '^[0-9]{7}@jhs\.edu\.iwate-u\.ac\.jp$'
      then split_part(email, '@', 1)
    else null
  end
  from auth.users
  where id = auth.uid()
$$;

create or replace function public.is_room_admin(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.members
    where room_id = p_room_id
      and user_id = auth.uid()
      and banned = false
      and approved = true
      and is_admin = true
  )
$$;

revoke all on function public.hash_token(text) from public;
revoke all on function public.is_room_member(uuid) from public;
revoke all on function public.is_room_admin(uuid) from public;
revoke all on function public.is_room_participant(uuid) from public;
revoke all on function public.current_student_id() from public;
grant execute on function public.is_room_member(uuid) to authenticated;
grant execute on function public.is_room_admin(uuid) to authenticated;
grant execute on function public.is_room_participant(uuid) to authenticated;

drop policy if exists "members can read their room" on public.rooms;
create policy "members can read their room"
  on public.rooms for select
  to authenticated
  using (public.is_room_participant(id));

drop policy if exists "members can read room members" on public.members;
create policy "members can read room members"
  on public.members for select
  to authenticated
  using (user_id = auth.uid() or public.is_room_member(room_id));

drop policy if exists "members can update own profile" on public.members;
create policy "members can update own profile"
  on public.members for update
  to authenticated
  using (user_id = auth.uid() and banned = false)
  with check (user_id = auth.uid() and banned = false);

drop policy if exists "members can read messages" on public.messages;
create policy "members can read messages"
  on public.messages for select
  to authenticated
  using (public.is_room_member(room_id));

drop policy if exists "members can send messages" on public.messages;
create policy "members can send messages"
  on public.messages for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and deleted_at is null
    and public.is_room_member(room_id)
  );

revoke all on public.rooms from anon, authenticated;
revoke all on public.members from anon, authenticated;
revoke all on public.messages from anon, authenticated;

grant select (id, name, created_at) on public.rooms to authenticated;

-- 自分で approved / is_admin / banned を書き換えられないよう、更新できる列を制限する
grant select on public.members to authenticated;
grant update (display_name, handle, last_seen) on public.members to authenticated;
grant select, insert on public.messages to authenticated;

create or replace function public.validate_profile(p_display_name text, p_handle text)
returns void
language plpgsql
immutable
as $$
begin
  if char_length(trim(p_display_name)) not between 1 and 30 then
    raise exception 'invalid display name';
  end if;
  if lower(p_handle) !~ '^[a-z0-9_]{2,20}$' then
    raise exception 'invalid handle';
  end if;
end;
$$;
revoke all on function public.validate_profile(text, text) from public;

create or replace function public.create_room(
  p_room_name text,
  p_invite_token text,
  p_admin_token text,
  p_display_name text,
  p_handle text
)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_room_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if char_length(trim(p_room_name)) not between 1 and 40 then
    raise exception 'invalid room name';
  end if;
  if char_length(p_invite_token) < 32 or char_length(p_admin_token) < 32 then
    raise exception 'token too short';
  end if;
  perform public.validate_profile(p_display_name, p_handle);

  insert into public.rooms (name, invite_token_hash, admin_token_hash)
  values (
    trim(p_room_name),
    public.hash_token(p_invite_token),
    public.hash_token(p_admin_token)
  )
  returning id into v_room_id;

  if public.current_student_id() is null then
    raise exception 'only school email';
  end if;

  insert into public.members (
    room_id, user_id, student_id, display_name, handle, is_admin, approved
  )
  values (
    v_room_id, auth.uid(), public.current_student_id(),
    trim(p_display_name), lower(p_handle), true, true
  );

  return v_room_id;
end;
$$;

create or replace function public.join_room(
  p_room_id uuid,
  p_invite_token text,
  p_display_name text,
  p_handle text
)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_room_name text;
  v_existing_banned boolean;
  v_existing_approved boolean;
  v_member_count integer;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  perform public.validate_profile(p_display_name, p_handle);

  select name into v_room_name
  from public.rooms
  where id = p_room_id
    and invite_token_hash = public.hash_token(p_invite_token);

  if v_room_name is null then
    raise exception 'invalid invite';
  end if;

  select banned, approved into v_existing_banned, v_existing_approved
  from public.members
  where room_id = p_room_id and user_id = auth.uid();

  if v_existing_banned then
    raise exception 'banned';
  end if;

  if v_existing_banned is null then
    select count(*) into v_member_count
    from public.members
    where room_id = p_room_id and banned = false;
    if v_member_count >= 100 then
      raise exception 'room is full';
    end if;
  end if;

  if public.current_student_id() is null then
    raise exception 'only school email';
  end if;

  insert into public.members (
    room_id, user_id, student_id, display_name, handle, approved
  )
  values (
    p_room_id, auth.uid(), public.current_student_id(),
    trim(p_display_name), lower(p_handle), false
  )
  on conflict (room_id, user_id) do update
    set student_id = excluded.student_id,
        display_name = excluded.display_name,
        handle = excluded.handle,
        last_seen = now()
    where public.members.banned = false
  returning approved into v_existing_approved;

  return case when v_existing_approved then 'approved' else 'pending' end;
end;
$$;

create or replace function public.rotate_invite(
  p_room_id uuid,
  p_new_invite_token text
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if not public.is_room_admin(p_room_id) then
    raise exception 'admin only';
  end if;
  if char_length(p_new_invite_token) < 32 then
    raise exception 'token too short';
  end if;
  update public.rooms
  set invite_token_hash = public.hash_token(p_new_invite_token)
  where id = p_room_id;
end;
$$;

create or replace function public.claim_admin(
  p_room_id uuid,
  p_admin_token text
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if not public.is_room_member(p_room_id) then
    raise exception 'member only';
  end if;
  if not exists (
    select 1 from public.rooms
    where id = p_room_id
      and admin_token_hash = public.hash_token(p_admin_token)
  ) then
    raise exception 'invalid admin token';
  end if;
  update public.members
  set is_admin = true
  where room_id = p_room_id and user_id = auth.uid();
end;
$$;

create or replace function public.approve_member(
  p_room_id uuid,
  p_target_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_room_admin(p_room_id) then
    raise exception 'admin only';
  end if;
  update public.members
  set approved = true, banned = false
  where room_id = p_room_id and user_id = p_target_user_id;
end;
$$;

create or replace function public.ban_member(
  p_room_id uuid,
  p_target_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_room_admin(p_room_id) then
    raise exception 'admin only';
  end if;
  if p_target_user_id = auth.uid() then
    raise exception 'cannot ban yourself';
  end if;
  update public.members
  set banned = true, approved = false, is_admin = false
  where room_id = p_room_id and user_id = p_target_user_id;
end;
$$;

create or replace function public.delete_message(p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room_id uuid;
  v_user_id uuid;
begin
  select room_id, user_id into v_room_id, v_user_id
  from public.messages
  where id = p_message_id;

  if v_room_id is null then
    raise exception 'message not found';
  end if;
  if v_user_id <> auth.uid() and not public.is_room_admin(v_room_id) then
    raise exception 'cannot delete this message';
  end if;

  update public.messages
  set body = '', mentions = '{}', deleted_at = now()
  where id = p_message_id and deleted_at is null;
end;
$$;

revoke all on function public.create_room(text, text, text, text, text) from public;
revoke all on function public.join_room(uuid, text, text, text) from public;
revoke all on function public.rotate_invite(uuid, text) from public;
revoke all on function public.claim_admin(uuid, text) from public;
revoke all on function public.approve_member(uuid, uuid) from public;
revoke all on function public.ban_member(uuid, uuid) from public;
revoke all on function public.delete_message(uuid) from public;

grant execute on function public.create_room(text, text, text, text, text) to authenticated;
grant execute on function public.join_room(uuid, text, text, text) to authenticated;
grant execute on function public.rotate_invite(uuid, text) to authenticated;
grant execute on function public.claim_admin(uuid, text) to authenticated;
grant execute on function public.approve_member(uuid, uuid) to authenticated;
grant execute on function public.ban_member(uuid, uuid) to authenticated;
grant execute on function public.delete_message(uuid) to authenticated;

create or replace function public.prepare_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_display_name text;
  v_handle text;
  v_recent_count integer;
begin
  select display_name, handle into v_display_name, v_handle
  from public.members
  where room_id = new.room_id
    and user_id = new.user_id
    and banned = false
    and approved = true;

  if v_handle is null then
    raise exception 'not a room member';
  end if;

  select count(*) into v_recent_count
  from public.messages
  where room_id = new.room_id
    and user_id = new.user_id
    and created_at > now() - interval '1 minute';

  if v_recent_count >= 20 then
    raise exception 'rate limit';
  end if;

  new.display_name := v_display_name;
  new.handle := v_handle;
  new.body := trim(new.body);
  return new;
end;
$$;

drop trigger if exists prepare_message_before_insert on public.messages;
create trigger prepare_message_before_insert
before insert on public.messages
for each row execute function public.prepare_message();

-- 学校メール形式（生徒ID7桁@jhs.edu.iwate-u.ac.jp）のアカウントだけ許可する
create or replace function public.validate_school_email()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email is null
     or new.email !~ '^[0-9]{7}@jhs\.edu\.iwate-u\.ac\.jp$' then
    raise exception 'only school email';
  end if;
  return new;
end;
$$;

drop trigger if exists validate_school_email_before_insert on auth.users;
create trigger validate_school_email_before_insert
before insert or update of email on auth.users
for each row execute function public.validate_school_email();

-- Realtimeで messages / members の変更を受け取れるようにする
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'members'
  ) then
    alter publication supabase_realtime add table public.members;
  end if;
end;
$$;
