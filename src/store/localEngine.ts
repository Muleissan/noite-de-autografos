import {
  findBestAllocation,
  floorLabel,
  generateShortCode,
  getUnifiedWaitingQueue,
  isUnifiedPriorityMode,
  sortWaitingQueue,
} from '../lib/allocation';
import type {
  AuditLog,
  EventSettings,
  EventSnapshot,
  EventTable,
  FloorType,
  Room,
  Student,
} from '../types/event';

function uid(prefix: string): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function appendLog(
  logs: AuditLog[],
  entry: Omit<AuditLog, 'id' | 'created_at' | 'reverted'>
): AuditLog[] {
  const next: AuditLog = {
    ...entry,
    id: uid('log'),
    reverted: false,
    created_at: new Date().toISOString(),
  };
  return [next, ...logs].slice(0, 120);
}

export function engineCheckInOrRegister(
  snap: EventSnapshot,
  input: {
    studentId?: string;
    name?: string;
    className?: string;
    guardianName?: string;
    forceFloor?: FloorType;
    actor?: string;
  }
): { snapshot: EventSnapshot; student: Student; alreadyCheckedIn: boolean } {
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const actor = input.actor || 'Recepção';
  let students = [...snap.students];
  let target: Student;
  let prevStudent: Student | null = null;
  let wasCreated = false;

  if (input.studentId) {
    const found = students.find((s) => s.id === input.studentId);
    if (!found) throw new Error('Aluno não encontrado.');
    if (found.status !== 'registered') {
      return { snapshot: snap, student: found, alreadyCheckedIn: true };
    }
    prevStudent = { ...found };
    target = { ...found };
  } else {
    const cleanName = (input.name || '').trim();
    if (cleanName.length < 2) throw new Error('Informe o nome completo do aluno.');
    const existingCodes = new Set(students.map((s) => s.code));
    const floor: FloorType = input.forceFloor ?? 'upper';
    wasCreated = true;
    target = {
      id: uid('st'),
      code: generateShortCode(existingCodes),
      name: cleanName,
      class_name: (input.className || '').trim(),
      guardian_name: (input.guardianName || '').trim(),
      pre_confirmed: false,
      target_floor: floor,
      status: 'registered',
      table_id: null,
      seat_number: null,
      queue_order: null,
      checked_in_at: null,
      called_at: null,
      seated_at: null,
      ends_at: null,
      duration_seconds: snap.settings.session_duration_minutes * 60,
      had_initial_bonus: false,
      finished_at: null,
      notes: '',
      updated_at: now,
    };
    students.push(target);
  }

  const unified = isUnifiedPriorityMode(snap.settings);
  const floor: FloorType = input.forceFloor ?? (unified ? 'lower' : target.pre_confirmed ? 'lower' : 'upper');
  const alloc = findBestAllocation(floor, snap.rooms, snap.tables, students, snap.settings, nowMs);
  if (!alloc) {
    throw new Error(
      unified ? 'Não há mesas ativas configuradas no Pátio.' : `Não há mesas ativas configuradas no ${floorLabel(floor)}.`
    );
  }

  if (alloc.seatNumber !== null) {
    const nextStatus = snap.settings.event_status === 'pre_start' ? 'pre_seated' : 'called';
    target = {
      ...target,
      target_floor: floor,
      status: nextStatus,
      table_id: alloc.tableId,
      seat_number: alloc.seatNumber,
      queue_order: null,
      checked_in_at: now,
      called_at: nextStatus === 'called' ? now : null,
      seated_at: null,
      ends_at: null,
      duration_seconds: snap.settings.session_duration_minutes * 60,
      updated_at: now,
    };
  } else if (unified) {
    const maxQueue = students
      .filter((s) => s.status === 'waiting')
      .reduce((max, s) => Math.max(max, s.queue_order ?? 0), 0);

    target = {
      ...target,
      target_floor: floor,
      status: 'waiting',
      table_id: null,
      seat_number: null,
      queue_order: maxQueue + 100,
      checked_in_at: now,
      called_at: null,
      seated_at: null,
      ends_at: null,
      duration_seconds: snap.settings.session_duration_minutes * 60,
      updated_at: now,
    };
  } else {
    const maxQueue = students
      .filter((s) => s.table_id === alloc.tableId && s.status === 'waiting')
      .reduce((max, s) => Math.max(max, s.queue_order ?? 0), 0);

    target = {
      ...target,
      target_floor: floor,
      status: 'waiting',
      table_id: alloc.tableId,
      seat_number: null,
      queue_order: maxQueue + 100,
      checked_in_at: now,
      called_at: null,
      seated_at: null,
      ends_at: null,
      duration_seconds: snap.settings.session_duration_minutes * 60,
      updated_at: now,
    };
  }

  students = students.map((s) => (s.id === target.id ? target : s));
  const auditLogs = appendLog(snap.auditLogs, {
    action: 'checkin',
    summary: unified
      ? `Check-in de ${target.name} (Pátio${target.pre_confirmed ? ' • Prioridade' : ''})`
      : `Check-in de ${target.name} (${floorLabel(floor)})`,
    actor,
    student_id: target.id,
    reversible: true,
    previous_state: { student_before: prevStudent, was_created: wasCreated },
  });

  return {
    snapshot: { ...snap, students, auditLogs },
    student: target,
    alreadyCheckedIn: false,
  };
}

export function engineStartEventGlobal(snap: EventSnapshot, actor = 'Admin'): { snapshot: EventSnapshot; count: number } {
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const totalMinutes = snap.settings.session_duration_minutes + snap.settings.initial_bonus_minutes;
  const totalSecs = totalMinutes * 60;
  const endsAt = new Date(nowMs + totalSecs * 1000).toISOString();

  const affectedIds: string[] = [];
  const students = snap.students.map((s) => {
    if (s.status === 'pre_seated') {
      affectedIds.push(s.id);
      return {
        ...s,
        status: 'seated' as const,
        seated_at: now,
        ends_at: endsAt,
        duration_seconds: totalSecs,
        had_initial_bonus: true,
        updated_at: now,
      };
    }
    return s;
  });

  const settings: EventSettings = {
    ...snap.settings,
    event_status: 'running',
    event_started_at: now,
    updated_at: now,
  };

  const auditLogs = appendLog(snap.auditLogs, {
    action: 'start_global',
    summary: `Start Global disparado para ${affectedIds.length} aluno(s) com ${totalMinutes} min (${snap.settings.session_duration_minutes}m + ${snap.settings.initial_bonus_minutes}m)`,
    actor,
    reversible: true,
    previous_state: { affected_ids: affectedIds },
  });

  return {
    snapshot: { ...snap, settings, students, auditLogs },
    count: affectedIds.length,
  };
}

export function engineRevertEventStart(snap: EventSnapshot, actor = 'Admin'): EventSnapshot {
  const now = new Date().toISOString();
  const defaultSecs = snap.settings.session_duration_minutes * 60;
  const students = snap.students.map((s) => {
    if (s.status === 'seated' && s.had_initial_bonus) {
      return {
        ...s,
        status: 'pre_seated' as const,
        seated_at: null,
        ends_at: null,
        duration_seconds: defaultSecs,
        had_initial_bonus: false,
        updated_at: now,
      };
    }
    return s;
  });

  const settings: EventSettings = {
    ...snap.settings,
    event_status: 'pre_start',
    event_started_at: null,
    updated_at: now,
  };

  const auditLogs = appendLog(snap.auditLogs, {
    action: 'revert_start',
    summary: 'Início Oficial revertido para Pré-Abertura (timers iniciais pausados)',
    actor,
    reversible: false,
  });

  return { ...snap, settings, students, auditLogs };
}

export function engineConfirmSeated(snap: EventSnapshot, studentId: string, actor = 'Professor'): EventSnapshot {
  const target = snap.students.find((s) => s.id === studentId);
  if (!target) return snap;
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const secs = snap.settings.session_duration_minutes * 60;
  const endsAt = new Date(nowMs + secs * 1000).toISOString();

  const updated: Student = {
    ...target,
    status: 'seated',
    seated_at: now,
    ends_at: endsAt,
    duration_seconds: secs,
    had_initial_bonus: false,
    updated_at: now,
  };

  const students = snap.students.map((s) => (s.id === studentId ? updated : s));
  const auditLogs = appendLog(snap.auditLogs, {
    action: 'confirm_seated',
    summary: `${target.name} sentou na cadeira — timer de ${snap.settings.session_duration_minutes} min iniciado`,
    actor,
    student_id: target.id,
    reversible: true,
    previous_state: { student_before: target },
  });

  return { ...snap, students, auditLogs };
}

export function engineFinishSession(snap: EventSnapshot, studentId: string, actor = 'Professor'): EventSnapshot {
  const target = snap.students.find((s) => s.id === studentId);
  if (!target) return snap;
  const now = new Date().toISOString();

  const unified = isUnifiedPriorityMode(snap.settings);
  const nextWaiting =
    target.table_id && target.seat_number
      ? unified
        ? getUnifiedWaitingQueue(
            snap.students.filter((s) => s.status === 'waiting' && (s.table_id === null || s.table_id === target.table_id)),
            snap.settings
          )[0] ?? null
        : sortWaitingQueue(
            snap.students.filter((s) => s.table_id === target.table_id && s.status === 'waiting'),
            snap.settings
          )[0] ?? null
      : null;

  const students = snap.students.map((s) => {
    if (s.id === target.id) {
      return {
        ...s,
        status: 'finished' as const,
        finished_at: now,
        updated_at: now,
      };
    }
    if (nextWaiting && s.id === nextWaiting.id) {
      return {
        ...s,
        status: 'called' as const,
        table_id: target.table_id,
        seat_number: target.seat_number,
        queue_order: null,
        called_at: now,
        seated_at: null,
        ends_at: null,
        updated_at: now,
      };
    }
    return s;
  });

  const auditLogs = appendLog(snap.auditLogs, {
    action: 'finish_session',
    summary:
      `${target.name} dispensado(a)` +
      (nextWaiting ? ` • Próximo chamado: ${nextWaiting.name} (aguardando sentar)` : ''),
    actor,
    student_id: target.id,
    reversible: true,
    previous_state: { student_before: target, promoted_before: nextWaiting },
  });

  return { ...snap, students, auditLogs };
}

export function engineResetOrAdjustTimer(
  snap: EventSnapshot,
  studentId: string,
  mode: 'reset' | 'add_minutes',
  minutes?: number,
  actor = 'Professor'
): EventSnapshot {
  const target = snap.students.find((s) => s.id === studentId);
  if (!target) return snap;
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();

  let newEndsMs: number;
  let newDurationSecs: number;
  let summary: string;

  if (mode === 'reset') {
    const mins = minutes ?? snap.settings.session_duration_minutes;
    newDurationSecs = mins * 60;
    newEndsMs = nowMs + newDurationSecs * 1000;
    summary = `Timer de ${target.name} resetado para ${mins} min`;
  } else {
    const delta = (minutes ?? 5) * 60;
    const baseMs = target.ends_at ? Math.max(nowMs, new Date(target.ends_at).getTime()) : nowMs;
    newEndsMs = Math.max(nowMs + 10_000, baseMs + delta * 1000);
    newDurationSecs = Math.max(60, (target.duration_seconds || 1200) + delta);
    summary = `Tempo de ${target.name} ajustado (${(minutes ?? 5) > 0 ? '+' : ''}${minutes ?? 5} min)`;
  }

  const updated: Student = {
    ...target,
    status: 'seated',
    seated_at: target.seated_at ?? now,
    ends_at: new Date(newEndsMs).toISOString(),
    duration_seconds: newDurationSecs,
    updated_at: now,
  };

  const students = snap.students.map((s) => (s.id === studentId ? updated : s));
  const auditLogs = appendLog(snap.auditLogs, {
    action: mode === 'reset' ? 'reset_timer' : 'adjust_timer',
    summary,
    actor,
    student_id: target.id,
    reversible: true,
    previous_state: { student_before: target },
  });

  return { ...snap, students, auditLogs };
}

export function engineSkipCalled(snap: EventSnapshot, studentId: string, actor = 'Professor'): EventSnapshot {
  const target = snap.students.find((s) => s.id === studentId);
  if (!target || !target.table_id) return snap;
  const now = new Date().toISOString();

  const unified = isUnifiedPriorityMode(snap.settings);
  const poolWaiting = unified
    ? getUnifiedWaitingQueue(
        snap.students.filter((s) => s.status === 'waiting' && s.id !== target.id),
        snap.settings
      )
    : sortWaitingQueue(
        snap.students.filter((s) => s.table_id === target.table_id && s.status === 'waiting'),
        snap.settings
      );

  const nextWaiting = poolWaiting[0] ?? null;
  const maxQueue = poolWaiting.reduce((m, s) => Math.max(m, s.queue_order ?? 0), 0);

  const students = snap.students.map((s) => {
    if (s.id === target.id) {
      return {
        ...s,
        status: 'waiting' as const,
        table_id: unified ? null : s.table_id,
        seat_number: null,
        queue_order: maxQueue + 100,
        called_at: null,
        updated_at: now,
      };
    }
    if (nextWaiting && s.id === nextWaiting.id) {
      return {
        ...s,
        status: 'called' as const,
        table_id: target.table_id,
        seat_number: target.seat_number,
        queue_order: null,
        called_at: now,
        updated_at: now,
      };
    }
    return s;
  });

  const auditLogs = appendLog(snap.auditLogs, {
    action: 'skip_called',
    summary: `${target.name} voltou para a fila de espera`,
    actor,
    student_id: target.id,
    reversible: true,
    previous_state: { student_before: target, promoted_before: nextWaiting },
  });

  return { ...snap, students, auditLogs };
}

export function engineMoveStudent(
  snap: EventSnapshot,
  studentId: string,
  options: {
    targetFloor?: FloorType;
    tableId?: string;
    seatNumber?: number | null;
    prioritizeQueue?: boolean;
    reopen?: boolean;
  },
  actor = 'Admin'
): EventSnapshot {
  const target = snap.students.find((s) => s.id === studentId);
  if (!target) return snap;
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();

  // Caso 1: mover para mesa específica
  let destTableId = options.tableId ?? null;
  let destSeat = options.seatNumber ?? null;
  let destFloor = options.targetFloor ?? target.target_floor;

  if (destTableId) {
    const tbl = snap.tables.find((t) => t.id === destTableId);
    const rm = tbl ? snap.rooms.find((r) => r.id === tbl.room_id) : null;
    if (rm) destFloor = rm.floor;

    if (destSeat === null && tbl) {
      // Tenta achar cadeira livre nessa mesa específica
      const used = new Set(
        snap.students
          .filter(
            (s) =>
              s.id !== target.id &&
              s.table_id === tbl.id &&
              (s.status === 'pre_seated' || s.status === 'called' || s.status === 'seated')
          )
          .map((s) => s.seat_number)
      );
      for (let i = 1; i <= tbl.seat_count; i++) {
        if (!used.has(i)) {
          destSeat = i;
          break;
        }
      }
    }
  } else if (options.targetFloor) {
    // Recalcula melhor mesa automática no andar escolhido
    const withoutSelf = snap.students.filter((s) => s.id !== target.id);
    const alloc = findBestAllocation(options.targetFloor, snap.rooms, snap.tables, withoutSelf, snap.settings, nowMs);
    if (!alloc) throw new Error(`Não há mesas ativas no ${floorLabel(options.targetFloor)}.`);
    destTableId = alloc.tableId;
    destSeat = alloc.seatNumber;
  }

  if (!destTableId) return snap;

  // Se o aluno deixou uma cadeira ocupada para trás e havia fila na mesa antiga, promove próximo?
  // Não promovemos automaticamente ao mover pelo admin para evitar cascata indesejada — admin controla com clareza.
  let updated: Student;
  if (destSeat !== null) {
    const seatStatus = snap.settings.event_status === 'pre_start' ? 'pre_seated' : 'called';
    updated = {
      ...target,
      target_floor: destFloor,
      status: seatStatus,
      table_id: destTableId,
      seat_number: destSeat,
      queue_order: null,
      checked_in_at: target.checked_in_at ?? now,
      called_at: seatStatus === 'called' ? now : null,
      seated_at: null,
      ends_at: null,
      finished_at: null,
      updated_at: now,
    };
  } else {
    const unified = isUnifiedPriorityMode(snap.settings);
    const usePoolQueue = unified && !options.tableId;
    const queueOnDest = snap.students.filter((s) =>
      usePoolQueue
        ? s.id !== target.id && s.status === 'waiting'
        : s.id !== target.id && s.table_id === destTableId && s.status === 'waiting'
    );
    const minQ = queueOnDest.reduce((m, s) => Math.min(m, s.queue_order ?? 100), 100);
    const maxQ = queueOnDest.reduce((m, s) => Math.max(m, s.queue_order ?? 0), 0);

    updated = {
      ...target,
      target_floor: destFloor,
      priority_boost: options.prioritizeQueue ? true : target.priority_boost ?? false,
      status: 'waiting',
      table_id: usePoolQueue ? null : destTableId,
      seat_number: null,
      queue_order: options.prioritizeQueue ? minQ - 50 : maxQ + 100,
      checked_in_at: target.checked_in_at ?? now,
      called_at: null,
      seated_at: null,
      ends_at: null,
      finished_at: null,
      updated_at: now,
    };
  }

  const destTable = snap.tables.find((t) => t.id === destTableId);
  const destRoom = destTable ? snap.rooms.find((r) => r.id === destTable.room_id) : null;
  const students = snap.students.map((s) => (s.id === target.id ? updated : s));
  const auditLogs = appendLog(snap.auditLogs, {
    action: 'move_student',
    summary: `${target.name} movido para ${destRoom?.name ?? ''} • ${destTable?.name ?? ''}${destSeat ? ` (Cadeira ${destSeat})` : ' (Fila)'}`,
    actor,
    student_id: target.id,
    reversible: true,
    previous_state: { student_before: target },
  });

  return { ...snap, students, auditLogs };
}

export function engineUndoLog(snap: EventSnapshot, logId: string, actor = 'Admin'): EventSnapshot {
  const log = snap.auditLogs.find((l) => l.id === logId);
  if (!log || !log.reversible || log.reverted) return snap;

  if (log.action === 'start_global') {
    const reverted = engineRevertEventStart(snap, actor);
    return {
      ...reverted,
      auditLogs: reverted.auditLogs.map((l) => (l.id === logId ? { ...l, reverted: true } : l)),
    };
  }

  const prev = log.previous_state as {
    student_before?: Student | null;
    promoted_before?: Student | null;
    was_created?: boolean;
  } | null;

  if (!prev) return snap;

  let students = [...snap.students];

  if (prev.was_created && log.student_id) {
    students = students.filter((s) => s.id !== log.student_id);
  } else if (prev.student_before) {
    const restored = prev.student_before;
    const exists = students.some((s) => s.id === restored.id);
    students = exists
      ? students.map((s) => (s.id === restored.id ? { ...restored, updated_at: new Date().toISOString() } : s))
      : [...students, restored];
  }

  if (prev.promoted_before) {
    const restoredNext = prev.promoted_before;
    students = students.map((s) =>
      s.id === restoredNext.id ? { ...restoredNext, updated_at: new Date().toISOString() } : s
    );
  }

  const markedLogs = snap.auditLogs.map((l) => (l.id === logId ? { ...l, reverted: true } : l));
  const auditLogs = appendLog(markedLogs, {
    action: 'undo',
    summary: `Desfeito: ${log.summary}`,
    actor,
    student_id: log.student_id,
    reversible: false,
  });

  return { ...snap, students, auditLogs };
}

export function engineUpdateStudentDetails(
  snap: EventSnapshot,
  studentId: string,
  patch: Partial<Pick<Student, 'name' | 'class_name' | 'guardian_name' | 'pre_confirmed' | 'notes'>>,
  actor = 'Admin'
): EventSnapshot {
  const target = snap.students.find((s) => s.id === studentId);
  if (!target) return snap;
  const updated: Student = {
    ...target,
    ...patch,
    updated_at: new Date().toISOString(),
  };
  const students = snap.students.map((s) => (s.id === studentId ? updated : s));
  const auditLogs = appendLog(snap.auditLogs, {
    action: 'edit_student',
    summary: `Dados atualizados de ${updated.name}`,
    actor,
    student_id: target.id,
    reversible: true,
    previous_state: { student_before: target },
  });
  return { ...snap, students, auditLogs };
}

export function engineBulkImportStudents(
  snap: EventSnapshot,
  rows: Array<{ name: string; class_name?: string; guardian_name?: string; pre_confirmed?: boolean }>,
  actor = 'Admin'
): { snapshot: EventSnapshot; importedCount: number } {
  const now = new Date().toISOString();
  const existingCodes = new Set(snap.students.map((s) => s.code));
  const newStudents: Student[] = [];

  for (const row of rows) {
    const clean = row.name.trim();
    if (clean.length < 2) continue;
    const code = generateShortCode(existingCodes);
    existingCodes.add(code);
    const isPre = row.pre_confirmed ?? true;
    newStudents.push({
      id: uid('st'),
      code,
      name: clean,
      class_name: (row.class_name || '').trim(),
      guardian_name: (row.guardian_name || '').trim(),
      pre_confirmed: isPre,
      target_floor: isPre ? 'lower' : 'upper',
      status: 'registered',
      table_id: null,
      seat_number: null,
      queue_order: null,
      checked_in_at: null,
      called_at: null,
      seated_at: null,
      ends_at: null,
      duration_seconds: snap.settings.session_duration_minutes * 60,
      had_initial_bonus: false,
      finished_at: null,
      notes: '',
      updated_at: now,
    });
  }

  const students = [...snap.students, ...newStudents];
  const auditLogs = appendLog(snap.auditLogs, {
    action: 'import_students',
    summary: `Importação em massa: ${newStudents.length} aluno(s) adicionado(s)`,
    actor,
    reversible: false,
  });

  return {
    snapshot: { ...snap, students, auditLogs },
    importedCount: newStudents.length,
  };
}

export function engineUpdateSettings(snap: EventSnapshot, patch: Partial<EventSettings>, actor = 'Admin'): EventSnapshot {
  const settings: EventSettings = {
    ...snap.settings,
    ...patch,
    updated_at: new Date().toISOString(),
  };
  const auditLogs = appendLog(snap.auditLogs, {
    action: 'update_settings',
    summary: 'Configurações do evento atualizadas',
    actor,
    reversible: false,
  });
  return { ...snap, settings, auditLogs };
}

export function engineUpsertRoom(
  snap: EventSnapshot,
  room: Partial<Room> & { name: string; floor: FloorType }
): EventSnapshot {
  if (room.id) {
    return {
      ...snap,
      rooms: snap.rooms.map((r) => (r.id === room.id ? { ...r, ...room } : r)),
    };
  }
  const nextOrder =
    snap.rooms.filter((r) => r.floor === room.floor).reduce((m, r) => Math.max(m, r.display_order), 0) + 1;
  const created: Room = {
    id: uid('room'),
    name: room.name.trim(),
    floor: room.floor,
    display_order: room.display_order ?? nextOrder,
    active: room.active ?? true,
  };
  return { ...snap, rooms: [...snap.rooms, created] };
}

export function engineDeleteRoom(snap: EventSnapshot, roomId: string): EventSnapshot {
  const tableIds = new Set(snap.tables.filter((t) => t.room_id === roomId).map((t) => t.id));
  return {
    ...snap,
    rooms: snap.rooms.filter((r) => r.id !== roomId),
    tables: snap.tables.filter((t) => t.room_id !== roomId),
    students: snap.students.map((s) =>
      s.table_id && tableIds.has(s.table_id) ? { ...s, table_id: null, seat_number: null } : s
    ),
  };
}

export function engineUpsertTable(
  snap: EventSnapshot,
  table: Partial<EventTable> & { room_id: string; name: string; seat_count: number }
): EventSnapshot {
  if (table.id) {
    return {
      ...snap,
      tables: snap.tables.map((t) => (t.id === table.id ? { ...t, ...table } : t)),
    };
  }
  const nextOrder =
    snap.tables.filter((t) => t.room_id === table.room_id).reduce((m, t) => Math.max(m, t.display_order), 0) + 1;
  const created: EventTable = {
    id: uid('tbl'),
    room_id: table.room_id,
    name: table.name.trim(),
    seat_count: Math.max(1, Math.min(30, table.seat_count)),
    display_order: table.display_order ?? nextOrder,
    active: table.active ?? true,
  };
  return { ...snap, tables: [...snap.tables, created] };
}

export function engineDeleteTable(snap: EventSnapshot, tableId: string): EventSnapshot {
  return {
    ...snap,
    tables: snap.tables.filter((t) => t.id !== tableId),
    students: snap.students.map((s) =>
      s.table_id === tableId ? { ...s, table_id: null, seat_number: null } : s
    ),
  };
}

export function engineDeleteStudent(snap: EventSnapshot, studentId: string, actor = 'Admin'): EventSnapshot {
  const target = snap.students.find((s) => s.id === studentId);
  if (!target) return snap;
  const students = snap.students.filter((s) => s.id !== studentId);
  const auditLogs = appendLog(snap.auditLogs, {
    action: 'delete_student',
    summary: `Cadastro de ${target.name} removido`,
    actor,
    student_id: target.id,
    reversible: true,
    previous_state: { student_before: target },
  });
  return { ...snap, students, auditLogs };
}
