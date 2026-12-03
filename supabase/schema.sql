-- ============================================================================
-- NOITE DE AUTÓGRAFOS — SCHEMA POSTGRESQL + SUPABASE REALTIME + RPCs ATÔMICAS
-- Cole e execute este script inteiro no SQL Editor do seu projeto Supabase.
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Configurações Globais do Evento (singleton id = 1)
create table if not exists public.event_settings (
  id integer primary key default 1 check (id = 1),
  event_name text not null default 'Noite de Autógrafos',
  event_subtitle text not null default 'Estante Mágica',
  event_status text not null default 'pre_start' check (event_status in ('pre_start', 'running')),
  event_started_at timestamptz null,
  session_duration_minutes integer not null default 20 check (session_duration_minutes between 1 and 120),
  initial_bonus_minutes integer not null default 5 check (initial_bonus_minutes between 0 and 60),
  allocation_strategy text not null default 'balanced' check (allocation_strategy in ('balanced', 'sequential')),
  teacher_pin text not null default '1234',
  admin_pin text not null default '2026',
  totem_auto_reset_seconds integer not null default 45,
  updated_at timestamptz not null default now()
);

insert into public.event_settings (id) values (1) on conflict (id) do nothing;

-- 2. Salas (Andar Inferior = 'lower', Andar Superior = 'upper')
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  floor text not null check (floor in ('lower', 'upper')),
  display_order integer not null default 1,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 3. Mesas (cada mesa tem quantidade própria de cadeiras)
create table if not exists public.event_tables (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  name text not null,
  seat_count integer not null default 4 check (seat_count between 1 and 30),
  display_order integer not null default 1,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 4. Alunos e Alocação Atual
-- status:
--   'registered'  -> Na pré-lista de confirmados, ainda não chegou
--   'waiting'     -> Na fila de espera de uma mesa
--   'pre_seated'  -> Chegou antes do Start Global e já garantiu cadeira (timer parado)
--   'called'      -> Promovido ou alocado após o Start Global; aguardando professor confirmar que sentou
--   'seated'      -> Sentado na cadeira com timer rodando
--   'finished'    -> Atendimento concluído / dispensado
create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  class_name text not null default '',
  guardian_name text not null default '',
  pre_confirmed boolean not null default false,
  target_floor text not null default 'upper' check (target_floor in ('lower', 'upper')),
  status text not null default 'registered' check (status in ('registered', 'waiting', 'pre_seated', 'called', 'seated', 'finished')),
  table_id uuid null references public.event_tables(id) on delete set null,
  seat_number integer null,
  queue_order bigint null,
  checked_in_at timestamptz null,
  called_at timestamptz null,
  seated_at timestamptz null,
  ends_at timestamptz null,
  duration_seconds integer not null default 1200,
  had_initial_bonus boolean not null default false,
  finished_at timestamptz null,
  notes text not null default '',
  updated_at timestamptz not null default now()
);

create index if not exists idx_students_status on public.students(status);
create index if not exists idx_students_table on public.students(table_id);
create index if not exists idx_students_code on public.students(code);

-- 5. Log de Auditoria com Snapshot para Reversão de Erros (Undo)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  action text not null,
  summary text not null,
  actor text not null default 'Sistema',
  student_id uuid null,
  reversible boolean not null default false,
  reverted boolean not null default false,
  previous_state jsonb null,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- PERMISSÕES (RLS aberto para app de evento protegido por PIN no front/RPC)
-- ============================================================================
alter table public.event_settings enable row level security;
alter table public.rooms enable row level security;
alter table public.event_tables enable row level security;
alter table public.students enable row level security;
alter table public.audit_logs enable row level security;

drop policy if exists "allow_all_settings" on public.event_settings;
create policy "allow_all_settings" on public.event_settings for all using (true) with check (true);

drop policy if exists "allow_all_rooms" on public.rooms;
create policy "allow_all_rooms" on public.rooms for all using (true) with check (true);

drop policy if exists "allow_all_tables" on public.event_tables;
create policy "allow_all_tables" on public.event_tables for all using (true) with check (true);

drop policy if exists "allow_all_students" on public.students;
create policy "allow_all_students" on public.students for all using (true) with check (true);

drop policy if exists "allow_all_audit" on public.audit_logs;
create policy "allow_all_audit" on public.audit_logs for all using (true) with check (true);

-- ============================================================================
-- HABILITAR REALTIME NAS TABELAS
-- ============================================================================
do $$
begin
  if not exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'event_settings'
  ) then alter publication supabase_realtime add table public.event_settings; end if;

  if not exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'rooms'
  ) then alter publication supabase_realtime add table public.rooms; end if;

  if not exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'event_tables'
  ) then alter publication supabase_realtime add table public.event_tables; end if;

  if not exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'students'
  ) then alter publication supabase_realtime add table public.students; end if;

  if not exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'audit_logs'
  ) then alter publication supabase_realtime add table public.audit_logs; end if;
end $$;

-- ============================================================================
-- FUNÇÕES ATÔMICAS (RPCs) — ZERO CONFLITOS COM 100+ USUÁRIOS SIMULTÂNEOS
-- ============================================================================

-- Sincronização de relógio do servidor
create or replace function public.get_server_time()
returns timestamptz
language sql
stable
as $$
  select now();
$$;

-- Helper: gera código curto único para QR Code (ex: AM7K9P)
create or replace function public.generate_short_code()
returns text
language plpgsql
as $$
declare
  chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  result text := '';
  i integer;
begin
  loop
    result := '';
    for i in 1..6 loop
      result := result || substr(chars, floor(random() * length(chars) + 1)::int, 1);
    end loop;
    exit when not exists (select 1 from public.students where code = result);
  end loop;
  return result;
end;
$$;

-- Helper: calcula tempo estimado de espera (em segundos) para um NOVO aluno em uma mesa
create or replace function public.estimate_table_wait_seconds(p_table_id uuid)
returns integer
language plpgsql
stable
as $$
declare
  v_seat_count integer;
  v_session_secs integer;
  v_bonus_secs integer;
  v_event_status text;
  v_slots integer[];
  v_rec record;
  v_idx integer;
  v_min_idx integer;
  v_min_val integer;
  v_rem integer;
  v_queue_count integer;
begin
  select seat_count into v_seat_count from public.event_tables where id = p_table_id;
  if v_seat_count is null or v_seat_count <= 0 then
    return 999999;
  end if;

  select session_duration_minutes * 60, initial_bonus_minutes * 60, event_status
  into v_session_secs, v_bonus_secs, v_event_status
  from public.event_settings where id = 1;

  -- Inicializa array de cadeiras com 0 (livre)
  v_slots := array_fill(0, array[v_seat_count]);

  for v_rec in
    select status, seat_number, ends_at, duration_seconds
    from public.students
    where table_id = p_table_id and status in ('pre_seated', 'called', 'seated')
  loop
    v_idx := coalesce(v_rec.seat_number, 1);
    if v_idx >= 1 and v_idx <= v_seat_count then
      if v_rec.status = 'pre_seated' then
        v_rem := v_session_secs + v_bonus_secs;
      elsif v_rec.status = 'called' then
        v_rem := coalesce(v_rec.duration_seconds, v_session_secs);
      else
        v_rem := greatest(120, extract(epoch from (v_rec.ends_at - now()))::integer);
      end if;
      v_slots[v_idx] := v_rem;
    end if;
  end loop;

  -- Simula cada aluno já presente na fila entrando na cadeira que liberar primeiro
  select count(*) into v_queue_count
  from public.students
  where table_id = p_table_id and status = 'waiting';

  for i in 1..v_queue_count loop
    v_min_idx := 1;
    v_min_val := v_slots[1];
    for j in 2..v_seat_count loop
      if v_slots[j] < v_min_val then
        v_min_val := v_slots[j];
        v_min_idx := j;
      end if;
    end loop;
    v_slots[v_min_idx] := v_min_val + v_session_secs;
  end loop;

  -- Retorna o menor tempo entre as cadeiras (quando o próximo aluno entraria)
  v_min_val := v_slots[1];
  for j in 2..v_seat_count loop
    if v_slots[j] < v_min_val then
      v_min_val := v_slots[j];
    end if;
  end loop;

  return v_min_val;
end;
$$;

-- RPC 1: Check-in / Cadastro com Alocação Atômica (com lock transacional)
create or replace function public.checkin_or_register_student(
  p_student_id uuid default null,
  p_name text default null,
  p_class_name text default '',
  p_guardian_name text default '',
  p_force_floor text default null,
  p_actor text default 'Recepção'
)
returns public.students
language plpgsql
as $$
declare
  v_student public.students;
  v_settings public.event_settings;
  v_floor text;
  v_best_table_id uuid;
  v_best_seat integer;
  v_best_wait integer;
  v_table record;
  v_seat integer;
  v_occ integer;
  v_best_score numeric;
  v_score numeric;
  v_wait integer;
  v_next_queue bigint;
  v_new_status text;
  v_prev jsonb;
begin
  -- Serializa alocações concorrentes para garantir ZERO colisão de cadeiras
  perform pg_advisory_xact_lock(424242);

  select * into v_settings from public.event_settings where id = 1;

  if p_student_id is not null then
    select * into v_student from public.students where id = p_student_id;
    if not found then
      raise exception 'Aluno não encontrado.';
    end if;
    -- Se já fez check-in e não está mais como 'registered', apenas retorna sem duplicar!
    if v_student.status <> 'registered' then
      return v_student;
    end if;
    v_prev := to_jsonb(v_student);
    v_floor := coalesce(p_force_floor, case when v_student.pre_confirmed then 'lower' else 'upper' end);
  else
    if p_name is null or length(trim(p_name)) < 2 then
      raise exception 'Informe o nome completo do aluno.';
    end if;
    v_floor := coalesce(p_force_floor, 'upper');
    insert into public.students (
      code, name, class_name, guardian_name, pre_confirmed, target_floor, status, duration_seconds
    ) values (
      public.generate_short_code(),
      trim(p_name),
      coalesce(trim(p_class_name), ''),
      coalesce(trim(p_guardian_name), ''),
      false,
      v_floor,
      'registered',
      v_settings.session_duration_minutes * 60
    ) returning * into v_student;
    v_prev := null;
  end if;

  -- Procura cadeira livre em mesas ativas do andar alvo
  v_best_table_id := null;
  v_best_seat := null;
  v_best_score := 999999;

  for v_table in
    select t.id, t.seat_count, r.display_order as room_order, t.display_order as table_order
    from public.event_tables t
    join public.rooms r on r.id = t.room_id
    where r.floor = v_floor and r.active = true and t.active = true
    order by r.display_order, t.display_order
  loop
    select count(*) into v_occ
    from public.students
    where table_id = v_table.id and status in ('pre_seated', 'called', 'seated');

    if v_occ < v_table.seat_count then
      -- Acha a primeira cadeira livre nesta mesa
      v_seat := null;
      for s in 1..v_table.seat_count loop
        if not exists (
          select 1 from public.students
          where table_id = v_table.id and seat_number = s and status in ('pre_seated', 'called', 'seated')
        ) then
          v_seat := s;
          exit;
        end if;
      end loop;

      if v_seat is not null then
        if v_settings.allocation_strategy = 'sequential' then
          v_best_table_id := v_table.id;
          v_best_seat := v_seat;
          exit;
        else
          -- Estratégia equilibrada: menor taxa de ocupação primeiro
          v_score := (v_occ::numeric / v_table.seat_count::numeric);
          if v_score < v_best_score then
            v_best_score := v_score;
            v_best_table_id := v_table.id;
            v_best_seat := v_seat;
          end if;
        end if;
      end if;
    end if;
  end loop;

  if v_best_table_id is not null then
    v_new_status := case when v_settings.event_status = 'pre_start' then 'pre_seated' else 'called' end;
    update public.students set
      target_floor = v_floor,
      status = v_new_status,
      table_id = v_best_table_id,
      seat_number = v_best_seat,
      queue_order = null,
      checked_in_at = now(),
      called_at = case when v_new_status = 'called' then now() else null end,
      duration_seconds = v_settings.session_duration_minutes * 60,
      updated_at = now()
    where id = v_student.id
    returning * into v_student;
  else
    -- Todas as cadeiras ocupadas: acha a mesa com MENOR tempo de espera no andar
    v_best_wait := 99999999;
    v_best_table_id := null;
    for v_table in
      select t.id
      from public.event_tables t
      join public.rooms r on r.id = t.room_id
      where r.floor = v_floor and r.active = true and t.active = true
      order by r.display_order, t.display_order
    loop
      v_wait := public.estimate_table_wait_seconds(v_table.id);
      if v_wait < v_best_wait then
        v_best_wait := v_wait;
        v_best_table_id := v_table.id;
      end if;
    end loop;

    if v_best_table_id is null then
      raise exception 'Não há mesas ativas configuradas neste andar.';
    end if;

    select coalesce(max(queue_order), 0) + 100 into v_next_queue
    from public.students
    where table_id = v_best_table_id and status = 'waiting';

    update public.students set
      target_floor = v_floor,
      status = 'waiting',
      table_id = v_best_table_id,
      seat_number = null,
      queue_order = v_next_queue,
      checked_in_at = now(),
      duration_seconds = v_settings.session_duration_minutes * 60,
      updated_at = now()
    where id = v_student.id
    returning * into v_student;
  end if;

  insert into public.audit_logs (action, summary, actor, student_id, reversible, previous_state)
  values (
    'checkin',
    'Check-in de ' || v_student.name || ' (' || case when v_floor = 'lower' then 'Andar Inferior' else 'Andar Superior' end || ')',
    p_actor,
    v_student.id,
    true,
    jsonb_build_object('student_before', v_prev, 'was_created', v_prev is null)
  );

  return v_student;
end;
$$;

-- RPC 2: Start Global dos Autógrafos (dispara TODOS os pre_seated com +5 min simultaneamente)
create or replace function public.start_event_global(p_actor text default 'Admin')
returns integer
language plpgsql
as $$
declare
  v_settings public.event_settings;
  v_total_secs integer;
  v_now timestamptz := now();
  v_affected_ids uuid[];
  v_count integer;
begin
  perform pg_advisory_xact_lock(424242);
  select * into v_settings from public.event_settings where id = 1;

  v_total_secs := (v_settings.session_duration_minutes + v_settings.initial_bonus_minutes) * 60;

  select array_agg(id) into v_affected_ids
  from public.students
  where status = 'pre_seated';

  v_count := coalesce(array_length(v_affected_ids, 1), 0);

  update public.event_settings set
    event_status = 'running',
    event_started_at = v_now,
    updated_at = v_now
  where id = 1;

  if v_count > 0 then
    update public.students set
      status = 'seated',
      seated_at = v_now,
      ends_at = v_now + make_interval(secs => v_total_secs),
      duration_seconds = v_total_secs,
      had_initial_bonus = true,
      updated_at = v_now
    where id = any(v_affected_ids);
  end if;

  insert into public.audit_logs (action, summary, actor, reversible, previous_state)
  values (
    'start_global',
    'Início Oficial dos Autógrafos disparado para ' || v_count || ' aluno(s) (' || (v_settings.session_duration_minutes + v_settings.initial_bonus_minutes) || ' min)',
    p_actor,
    true,
    jsonb_build_object('affected_ids', coalesce(v_affected_ids, array[]::uuid[]))
  );

  return v_count;
end;
$$;

-- RPC 3: Reverter Start Global (caso clicado antes da hora por engano)
create or replace function public.revert_event_start(p_actor text default 'Admin')
returns void
language plpgsql
as $$
declare
  v_settings public.event_settings;
begin
  perform pg_advisory_xact_lock(424242);
  select * into v_settings from public.event_settings where id = 1;

  update public.event_settings set
    event_status = 'pre_start',
    event_started_at = null,
    updated_at = now()
  where id = 1;

  update public.students set
    status = 'pre_seated',
    seated_at = null,
    ends_at = null,
    duration_seconds = v_settings.session_duration_minutes * 60,
    had_initial_bonus = false,
    updated_at = now()
  where status = 'seated' and had_initial_bonus = true;

  insert into public.audit_logs (action, summary, actor, reversible)
  values ('revert_start', 'Início Oficial revertido para Pré-Abertura', p_actor, false);
end;
$$;

-- RPC 4: Professor confirma que aluno sentou (Timer começa AGORA!)
create or replace function public.confirm_student_seated(p_student_id uuid, p_actor text default 'Professor')
returns public.students
language plpgsql
as $$
declare
  v_student public.students;
  v_settings public.event_settings;
  v_prev jsonb;
  v_now timestamptz := now();
  v_secs integer;
begin
  perform pg_advisory_xact_lock(424242);
  select * into v_student from public.students where id = p_student_id;
  if not found then raise exception 'Aluno não encontrado.'; end if;

  select * into v_settings from public.event_settings where id = 1;
  v_prev := to_jsonb(v_student);
  v_secs := v_settings.session_duration_minutes * 60;

  update public.students set
    status = 'seated',
    seated_at = v_now,
    ends_at = v_now + make_interval(secs => v_secs),
    duration_seconds = v_secs,
    updated_at = v_now
  where id = p_student_id
  returning * into v_student;

  insert into public.audit_logs (action, summary, actor, student_id, reversible, previous_state)
  values (
    'confirm_seated',
    v_student.name || ' sentou na cadeira — timer iniciado (' || v_settings.session_duration_minutes || ' min)',
    p_actor,
    v_student.id,
    true,
    jsonb_build_object('student_before', v_prev)
  );

  return v_student;
end;
$$;

-- RPC 5: Encerrar/Dispensar aluno e promover próximo da fila como 'called' (timer NÃO inicia sozinho!)
create or replace function public.finish_student_session(p_student_id uuid, p_actor text default 'Professor')
returns public.students
language plpgsql
as $$
declare
  v_student public.students;
  v_next public.students;
  v_has_next boolean := false;
  v_prev_student jsonb;
  v_prev_next jsonb := null;
  v_now timestamptz := now();
begin
  perform pg_advisory_xact_lock(424242);
  select * into v_student from public.students where id = p_student_id;
  if not found then raise exception 'Aluno não encontrado.'; end if;

  v_prev_student := to_jsonb(v_student);

  update public.students set
    status = 'finished',
    finished_at = v_now,
    updated_at = v_now
  where id = p_student_id
  returning * into v_student;

  -- Se havia fila nessa mesma mesa, promove o 1º para a cadeira vaga em estado 'called'
  if v_student.table_id is not null and v_student.seat_number is not null then
    select * into v_next
    from public.students
    where table_id = v_student.table_id and status = 'waiting'
    order by queue_order asc, checked_in_at asc
    limit 1;
    v_has_next := found;

    if v_has_next then
      v_prev_next := to_jsonb(v_next);
      update public.students set
        status = 'called',
        seat_number = v_student.seat_number,
        queue_order = null,
        called_at = v_now,
        seated_at = null,
        ends_at = null,
        updated_at = v_now
      where id = v_next.id;
    end if;
  end if;

  insert into public.audit_logs (action, summary, actor, student_id, reversible, previous_state)
  values (
    'finish_session',
    v_student.name || ' dispensado(a)' || case when v_has_next then ' • Próximo chamado: ' || v_next.name else '' end,
    p_actor,
    v_student.id,
    true,
    jsonb_build_object('student_before', v_prev_student, 'promoted_before', v_prev_next)
  );

  return v_student;
end;
$$;

-- RPC 6: Pular aluno chamado que não apareceu (volta para a fila sem perder cadastro e chama o próximo)
create or replace function public.skip_called_student(p_student_id uuid, p_actor text default 'Professor')
returns void
language plpgsql
as $$
declare
  v_student public.students;
  v_next public.students;
  v_has_next boolean := false;
  v_max_q bigint;
  v_now timestamptz := now();
begin
  perform pg_advisory_xact_lock(424242);
  select * into v_student from public.students where id = p_student_id;
  if not found then return; end if;

  select * into v_next
  from public.students
  where table_id = v_student.table_id and status = 'waiting'
  order by queue_order asc, checked_in_at asc
  limit 1;
  v_has_next := found;

  select coalesce(max(queue_order), 0) + 100 into v_max_q
  from public.students
  where table_id = v_student.table_id and status = 'waiting';

  update public.students set
    status = 'waiting',
    seat_number = null,
    queue_order = v_max_q,
    called_at = null,
    updated_at = v_now
  where id = v_student.id;

  if v_has_next then
    update public.students set
      status = 'called',
      seat_number = v_student.seat_number,
      queue_order = null,
      called_at = v_now,
      updated_at = v_now
    where id = v_next.id;
  end if;

  insert into public.audit_logs (action, summary, actor, student_id, reversible)
  values ('skip_called', v_student.name || ' retornou à fila de espera', p_actor, v_student.id, false);
end;
$$;

-- ============================================================================
-- SEED INICIAL DE EXEMPLO (pode editar ou remover tudo pela tela Admin!)
-- ============================================================================
do $$
declare
  r1 uuid; r2 uuid; r3 uuid; r4 uuid;
begin
  if not exists (select 1 from public.rooms) then
    insert into public.rooms (name, floor, display_order) values ('Sala Monteiro Lobato', 'lower', 1) returning id into r1;
    insert into public.rooms (name, floor, display_order) values ('Sala Cecília Meireles', 'lower', 2) returning id into r2;
    insert into public.rooms (name, floor, display_order) values ('Sala Ruth Rocha', 'upper', 1) returning id into r3;
    insert into public.rooms (name, floor, display_order) values ('Sala Ziraldo', 'upper', 2) returning id into r4;

    insert into public.event_tables (room_id, name, seat_count, display_order) values
      (r1, 'Mesa 1', 4, 1),
      (r1, 'Mesa 2', 4, 2),
      (r2, 'Mesa 3', 6, 1),
      (r2, 'Mesa 4', 4, 2),
      (r3, 'Mesa 5', 4, 1),
      (r3, 'Mesa 6', 4, 2),
      (r4, 'Mesa 7', 6, 1),
      (r4, 'Mesa 8', 4, 2);
  end if;
end $$;
