import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { generateShortCode } from '../lib/allocation';
import { createInitialDemoSnapshot } from '../lib/sampleData';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  AuditLog,
  EventSettings,
  EventSnapshot,
  EventTable,
  FloorType,
  Room,
  Student,
} from '../types/event';
import {
  engineBulkImportStudents,
  engineCheckInOrRegister,
  engineConfirmSeated,
  engineDeleteRoom,
  engineDeleteStudent,
  engineDeleteTable,
  engineFinishSession,
  engineMoveStudent,
  engineResetOrAdjustTimer,
  engineRevertEventStart,
  engineSkipCalled,
  engineStartEventGlobal,
  engineUndoLog,
  engineUpdateSettings,
  engineUpdateStudentDetails,
  engineUpsertRoom,
  engineUpsertTable,
} from './localEngine';

const STORAGE_KEY = 'noite_autografos_snapshot_v1';
const CHANNEL_NAME = 'noite_autografos_realtime_local';
const TOTEM_STORAGE_KEY = 'noite_autografos_totem_mode';

export type ConnectionMode = 'supabase_live' | 'supabase_polling' | 'local_sync';

interface EventContextValue {
  snapshot: EventSnapshot;
  loading: boolean;
  nowMs: number;
  connectionMode: ConnectionMode;
  isSupabase: boolean;
  totemMode: boolean;
  setTotemMode: (enabled: boolean) => void;
  refreshNow: () => Promise<void>;
  checkInOrRegister: (input: {
    studentId?: string;
    name?: string;
    className?: string;
    guardianName?: string;
    forceFloor?: FloorType;
    actor?: string;
  }) => Promise<{ student: Student; alreadyCheckedIn: boolean }>;
  startEventGlobal: (actor?: string) => Promise<number>;
  revertEventStart: (actor?: string) => Promise<void>;
  confirmSeated: (studentId: string, actor?: string) => Promise<void>;
  finishSession: (studentId: string, actor?: string) => Promise<void>;
  resetOrAdjustTimer: (
    studentId: string,
    mode: 'reset' | 'add_minutes',
    minutes?: number,
    actor?: string
  ) => Promise<void>;
  skipCalled: (studentId: string, actor?: string) => Promise<void>;
  moveStudent: (
    studentId: string,
    options: {
      targetFloor?: FloorType;
      tableId?: string;
      seatNumber?: number | null;
      prioritizeQueue?: boolean;
      reopen?: boolean;
    },
    actor?: string
  ) => Promise<void>;
  undoLog: (logId: string, actor?: string) => Promise<void>;
  updateStudentDetails: (
    studentId: string,
    patch: Partial<Pick<Student, 'name' | 'class_name' | 'guardian_name' | 'pre_confirmed' | 'notes'>>,
    actor?: string
  ) => Promise<void>;
  deleteStudent: (studentId: string, actor?: string) => Promise<void>;
  bulkImportStudents: (
    rows: Array<{ name: string; class_name?: string; guardian_name?: string; pre_confirmed?: boolean }>,
    actor?: string
  ) => Promise<number>;
  updateSettings: (patch: Partial<EventSettings>, actor?: string) => Promise<void>;
  upsertRoom: (room: Partial<Room> & { name: string; floor: FloorType }) => Promise<void>;
  deleteRoom: (roomId: string) => Promise<void>;
  upsertTable: (table: Partial<EventTable> & { room_id: string; name: string; seat_count: number }) => Promise<void>;
  deleteTable: (tableId: string) => Promise<void>;
  resetLocalDemo: () => void;
}

const EventContext = createContext<EventContextValue | null>(null);

function loadLocalSnapshot(): EventSnapshot {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as EventSnapshot;
      if (parsed?.settings && Array.isArray(parsed.rooms) && Array.isArray(parsed.tables)) {
        return parsed;
      }
    }
  } catch {
    // Fallback para dados iniciais
  }
  const initial = createInitialDemoSnapshot();
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
  } catch {
    // Ignora quota
  }
  return initial;
}

export const EventProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [snapshot, setSnapshot] = useState<EventSnapshot>(() =>
    isSupabaseConfigured ? createInitialDemoSnapshot() : loadLocalSnapshot()
  );
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [connectionMode, setConnectionMode] = useState<ConnectionMode>(
    isSupabaseConfigured ? 'supabase_polling' : 'local_sync'
  );
  const [totemMode, setTotemModeState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(TOTEM_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const setTotemMode = useCallback((enabled: boolean) => {
    setTotemModeState(enabled);
    try {
      if (enabled) {
        localStorage.setItem(TOTEM_STORAGE_KEY, '1');
      } else {
        localStorage.removeItem(TOTEM_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  }, []);

  const bcRef = useRef<BroadcastChannel | null>(null);
  const snapshotRef = useRef<EventSnapshot>(snapshot);
  snapshotRef.current = snapshot;

  // Tick de 1 segundo com compensação de relógio do servidor
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now() + clockOffsetMs);
    }, 1000);
    return () => window.clearInterval(id);
  }, [clockOffsetMs]);

  const persistLocal = useCallback((next: EventSnapshot) => {
    setSnapshot(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignora erro de quota
    }
    bcRef.current?.postMessage({ type: 'SYNC', snapshot: next });
  }, []);

  const fetchSupabaseSnapshot = useCallback(async () => {
    if (!supabase) return;
    const [settingsRes, roomsRes, tablesRes, studentsRes, logsRes] = await Promise.all([
      supabase.from('event_settings').select('*').eq('id', 1).single(),
      supabase.from('rooms').select('*').order('display_order', { ascending: true }),
      supabase.from('event_tables').select('*').order('display_order', { ascending: true }),
      supabase.from('students').select('*').order('name', { ascending: true }),
      supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(80),
    ]);

    if (settingsRes.error) {
      console.error('Erro ao carregar event_settings:', settingsRes.error);
      return;
    }

    setSnapshot({
      settings: settingsRes.data as EventSettings,
      rooms: (roomsRes.data ?? []) as Room[],
      tables: (tablesRes.data ?? []) as EventTable[],
      students: (studentsRes.data ?? []) as Student[],
      auditLogs: (logsRes.data ?? []) as AuditLog[],
    });
    setLoading(false);
  }, []);

  // Sincronização em tempo real (Supabase Realtime + Fallback HTTP OU BroadcastChannel Local)
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setConnectionMode('local_sync');
      setLoading(false);

      if (typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel(CHANNEL_NAME);
        bcRef.current = bc;
        bc.onmessage = (ev) => {
          if (ev.data?.type === 'SYNC' && ev.data.snapshot) {
            setSnapshot(ev.data.snapshot);
          }
        };
      }

      const onStorage = (e: StorageEvent) => {
        if (e.key === STORAGE_KEY && e.newValue) {
          try {
            setSnapshot(JSON.parse(e.newValue));
          } catch {
            // ignore
          }
        }
      };
      window.addEventListener('storage', onStorage);
      return () => {
        window.removeEventListener('storage', onStorage);
        bcRef.current?.close();
      };
    }

    // Modo Supabase Produção
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let fetchDebounce: number | null = null;

    const scheduleFetch = () => {
      if (fetchDebounce) window.clearTimeout(fetchDebounce);
      fetchDebounce = window.setTimeout(() => {
        if (active) void fetchSupabaseSnapshot();
      }, 160);
    };

    // Sincroniza relógio com o servidor PostgreSQL
    void (async () => {
      try {
        const t0 = Date.now();
        const { data } = await supabase.rpc('get_server_time');
        const t1 = Date.now();
        if (data) {
          const serverMs = new Date(data as string).getTime();
          const estimatedNow = (t0 + t1) / 2;
          setClockOffsetMs(serverMs - estimatedNow);
        }
      } catch {
        // segue com relógio local se RPC ainda não existir
      }
    })();

    void fetchSupabaseSnapshot();

    const subscribeRealtime = () => {
      if (!supabase || channel) return;
      channel = supabase
        .channel('event_live_channel')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'event_settings' }, scheduleFetch)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms' }, scheduleFetch)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'event_tables' }, scheduleFetch)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'students' }, scheduleFetch)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'audit_logs' }, scheduleFetch)
        .subscribe((status) => {
          if (!active) return;
          if (status === 'SUBSCRIBED') {
            setConnectionMode('supabase_live');
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            setConnectionMode('supabase_polling');
          }
        });
    };

    const unsubscribeRealtime = () => {
      if (channel && supabase) {
        void supabase.removeChannel(channel);
        channel = null;
      }
    };

    subscribeRealtime();

    // Economiza conexões simultâneas no plano gratuito desconectando celulares em background
    const onVisibilityChange = () => {
      if (document.hidden) {
        unsubscribeRealtime();
      } else {
        void fetchSupabaseSnapshot();
        subscribeRealtime();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    // Fallback leve de resiliência (garante sync mesmo se Wi-Fi escolar bloquear WebSocket)
    const fallbackTimer = window.setInterval(() => {
      if (!document.hidden) {
        void fetchSupabaseSnapshot();
      }
    }, 10000);

    return () => {
      active = false;
      if (fetchDebounce) window.clearTimeout(fetchDebounce);
      window.clearInterval(fallbackTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      unsubscribeRealtime();
    };
  }, [fetchSupabaseSnapshot]);

  // =========================================================================
  // AÇÕES DO SISTEMA (transparente entre Supabase e Modo Local)
  // =========================================================================

  const checkInOrRegister: EventContextValue['checkInOrRegister'] = useCallback(
    async (input) => {
      if (isSupabaseConfigured && supabase) {
        const existingBefore = input.studentId
          ? snapshotRef.current.students.find((s) => s.id === input.studentId)
          : null;
        const wasAlready = Boolean(existingBefore && existingBefore.status !== 'registered');

        const { data, error } = await supabase.rpc('checkin_or_register_student', {
          p_student_id: input.studentId ?? null,
          p_name: input.name ?? null,
          p_class_name: input.className ?? '',
          p_guardian_name: input.guardianName ?? '',
          p_force_floor: input.forceFloor ?? null,
          p_actor: input.actor ?? 'Recepção',
        });
        if (error) throw new Error(error.message);
        await fetchSupabaseSnapshot();
        return { student: data as Student, alreadyCheckedIn: wasAlready };
      }

      const res = engineCheckInOrRegister(snapshotRef.current, input);
      persistLocal(res.snapshot);
      return { student: res.student, alreadyCheckedIn: res.alreadyCheckedIn };
    },
    [fetchSupabaseSnapshot, persistLocal]
  );

  const startEventGlobal: EventContextValue['startEventGlobal'] = useCallback(
    async (actor = 'Admin') => {
      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase.rpc('start_event_global', { p_actor: actor });
        if (error) throw new Error(error.message);
        await fetchSupabaseSnapshot();
        return Number(data ?? 0);
      }
      const res = engineStartEventGlobal(snapshotRef.current, actor);
      persistLocal(res.snapshot);
      return res.count;
    },
    [fetchSupabaseSnapshot, persistLocal]
  );

  const revertEventStart: EventContextValue['revertEventStart'] = useCallback(
    async (actor = 'Admin') => {
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase.rpc('revert_event_start', { p_actor: actor });
        if (error) throw new Error(error.message);
        await fetchSupabaseSnapshot();
        return;
      }
      persistLocal(engineRevertEventStart(snapshotRef.current, actor));
    },
    [fetchSupabaseSnapshot, persistLocal]
  );

  const confirmSeated: EventContextValue['confirmSeated'] = useCallback(
    async (studentId, actor = 'Professor') => {
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase.rpc('confirm_student_seated', {
          p_student_id: studentId,
          p_actor: actor,
        });
        if (error) throw new Error(error.message);
        await fetchSupabaseSnapshot();
        return;
      }
      persistLocal(engineConfirmSeated(snapshotRef.current, studentId, actor));
    },
    [fetchSupabaseSnapshot, persistLocal]
  );

  const finishSession: EventContextValue['finishSession'] = useCallback(
    async (studentId, actor = 'Professor') => {
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase.rpc('finish_student_session', {
          p_student_id: studentId,
          p_actor: actor,
        });
        if (error) throw new Error(error.message);
        await fetchSupabaseSnapshot();
        return;
      }
      persistLocal(engineFinishSession(snapshotRef.current, studentId, actor));
    },
    [fetchSupabaseSnapshot, persistLocal]
  );

  const resetOrAdjustTimer: EventContextValue['resetOrAdjustTimer'] = useCallback(
    async (studentId, mode, minutes, actor = 'Professor') => {
      if (isSupabaseConfigured && supabase) {
        const current = snapshotRef.current.students.find((s) => s.id === studentId);
        if (!current) return;
        const nextSnap = engineResetOrAdjustTimer(snapshotRef.current, studentId, mode, minutes, actor);
        const updated = nextSnap.students.find((s) => s.id === studentId);
        if (!updated) return;

        const { error } = await supabase
          .from('students')
          .update({
            status: updated.status,
            seated_at: updated.seated_at,
            ends_at: updated.ends_at,
            duration_seconds: updated.duration_seconds,
            updated_at: updated.updated_at,
          })
          .eq('id', studentId);
        if (error) throw new Error(error.message);

        const latestLog = nextSnap.auditLogs[0];
        if (latestLog) {
          await supabase.from('audit_logs').insert({
            action: latestLog.action,
            summary: latestLog.summary,
            actor,
            student_id: studentId,
            reversible: true,
            previous_state: latestLog.previous_state,
          });
        }
        await fetchSupabaseSnapshot();
        return;
      }
      persistLocal(engineResetOrAdjustTimer(snapshotRef.current, studentId, mode, minutes, actor));
    },
    [fetchSupabaseSnapshot, persistLocal]
  );

  const skipCalled: EventContextValue['skipCalled'] = useCallback(
    async (studentId, actor = 'Professor') => {
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase.rpc('skip_called_student', {
          p_student_id: studentId,
          p_actor: actor,
        });
        if (error) throw new Error(error.message);
        await fetchSupabaseSnapshot();
        return;
      }
      persistLocal(engineSkipCalled(snapshotRef.current, studentId, actor));
    },
    [fetchSupabaseSnapshot, persistLocal]
  );

  const moveStudent: EventContextValue['moveStudent'] = useCallback(
    async (studentId, options, actor = 'Admin') => {
      if (isSupabaseConfigured && supabase) {
        const nextSnap = engineMoveStudent(snapshotRef.current, studentId, options, actor);
        const updated = nextSnap.students.find((s) => s.id === studentId);
        if (!updated) return;

        const { error } = await supabase
          .from('students')
          .update({
            target_floor: updated.target_floor,
            priority_boost: updated.priority_boost ?? false,
            status: updated.status,
            table_id: updated.table_id,
            seat_number: updated.seat_number,
            queue_order: updated.queue_order,
            checked_in_at: updated.checked_in_at,
            called_at: updated.called_at,
            seated_at: updated.seated_at,
            ends_at: updated.ends_at,
            finished_at: updated.finished_at,
            updated_at: updated.updated_at,
          })
          .eq('id', studentId);
        if (error) throw new Error(error.message);

        const latestLog = nextSnap.auditLogs[0];
        if (latestLog) {
          await supabase.from('audit_logs').insert({
            action: latestLog.action,
            summary: latestLog.summary,
            actor,
            student_id: studentId,
            reversible: true,
            previous_state: latestLog.previous_state,
          });
        }
        await fetchSupabaseSnapshot();
        return;
      }
      persistLocal(engineMoveStudent(snapshotRef.current, studentId, options, actor));
    },
    [fetchSupabaseSnapshot, persistLocal]
  );

  const undoLog: EventContextValue['undoLog'] = useCallback(
    async (logId, actor = 'Admin') => {
      if (isSupabaseConfigured && supabase) {
        const log = snapshotRef.current.auditLogs.find((l) => l.id === logId);
        if (!log || !log.reversible || log.reverted) return;

        if (log.action === 'start_global') {
          await revertEventStart(actor);
          await supabase.from('audit_logs').update({ reverted: true }).eq('id', logId);
          await fetchSupabaseSnapshot();
          return;
        }

        const prev = log.previous_state as {
          student_before?: Student | null;
          promoted_before?: Student | null;
          was_created?: boolean;
        } | null;

        if (prev?.was_created && log.student_id) {
          await supabase.from('students').delete().eq('id', log.student_id);
        } else if (prev?.student_before) {
          await supabase.from('students').upsert(prev.student_before);
        }
        if (prev?.promoted_before) {
          await supabase.from('students').upsert(prev.promoted_before);
        }

        await supabase.from('audit_logs').update({ reverted: true }).eq('id', logId);
        await supabase.from('audit_logs').insert({
          action: 'undo',
          summary: `Desfeito: ${log.summary}`,
          actor,
          student_id: log.student_id ?? null,
          reversible: false,
        });
        await fetchSupabaseSnapshot();
        return;
      }
      persistLocal(engineUndoLog(snapshotRef.current, logId, actor));
    },
    [fetchSupabaseSnapshot, persistLocal, revertEventStart]
  );

  const updateStudentDetails: EventContextValue['updateStudentDetails'] = useCallback(
    async (studentId, patch, actor = 'Admin') => {
      if (isSupabaseConfigured && supabase) {
        const prev = snapshotRef.current.students.find((s) => s.id === studentId);
        const { error } = await supabase
          .from('students')
          .update({ ...patch, updated_at: new Date().toISOString() })
          .eq('id', studentId);
        if (error) throw new Error(error.message);
        if (prev) {
          await supabase.from('audit_logs').insert({
            action: 'edit_student',
            summary: `Dados atualizados de ${patch.name ?? prev.name}`,
            actor,
            student_id: studentId,
            reversible: true,
            previous_state: { student_before: prev },
          });
        }
        await fetchSupabaseSnapshot();
        return;
      }
      persistLocal(engineUpdateStudentDetails(snapshotRef.current, studentId, patch, actor));
    },
    [fetchSupabaseSnapshot, persistLocal]
  );

  const deleteStudent: EventContextValue['deleteStudent'] = useCallback(
    async (studentId, actor = 'Admin') => {
      if (isSupabaseConfigured && supabase) {
        const prev = snapshotRef.current.students.find((s) => s.id === studentId);
        const { error } = await supabase.from('students').delete().eq('id', studentId);
        if (error) throw new Error(error.message);
        if (prev) {
          await supabase.from('audit_logs').insert({
            action: 'delete_student',
            summary: `Cadastro de ${prev.name} removido`,
            actor,
            student_id: studentId,
            reversible: true,
            previous_state: { student_before: prev },
          });
        }
        await fetchSupabaseSnapshot();
        return;
      }
      persistLocal(engineDeleteStudent(snapshotRef.current, studentId, actor));
    },
    [fetchSupabaseSnapshot, persistLocal]
  );

  const bulkImportStudents: EventContextValue['bulkImportStudents'] = useCallback(
    async (rows, actor = 'Admin') => {
      if (isSupabaseConfigured && supabase) {
        const existingCodes = new Set(snapshotRef.current.students.map((s) => s.code));
        const defaultSecs = snapshotRef.current.settings.session_duration_minutes * 60;
        const payload = rows
          .filter((r) => r.name.trim().length >= 2)
          .map((r) => {
            const code = generateShortCode(existingCodes);
            existingCodes.add(code);
            const pre = r.pre_confirmed ?? true;
            return {
              code,
              name: r.name.trim(),
              class_name: (r.class_name || '').trim(),
              guardian_name: (r.guardian_name || '').trim(),
              pre_confirmed: pre,
              target_floor: pre ? 'lower' : 'upper',
              status: 'registered',
              duration_seconds: defaultSecs,
            };
          });
        if (payload.length === 0) return 0;
        const { error } = await supabase.from('students').insert(payload);
        if (error) throw new Error(error.message);
        await supabase.from('audit_logs').insert({
          action: 'import_students',
          summary: `Importação em massa: ${payload.length} aluno(s) adicionado(s)`,
          actor,
          reversible: false,
        });
        await fetchSupabaseSnapshot();
        return payload.length;
      }
      const res = engineBulkImportStudents(snapshotRef.current, rows, actor);
      persistLocal(res.snapshot);
      return res.importedCount;
    },
    [fetchSupabaseSnapshot, persistLocal]
  );

  const updateSettings: EventContextValue['updateSettings'] = useCallback(
    async (patch, actor = 'Admin') => {
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase
          .from('event_settings')
          .update({ ...patch, updated_at: new Date().toISOString() })
          .eq('id', 1);
        if (error) throw new Error(error.message);
        await fetchSupabaseSnapshot();
        return;
      }
      persistLocal(engineUpdateSettings(snapshotRef.current, patch, actor));
    },
    [fetchSupabaseSnapshot, persistLocal]
  );

  const upsertRoom: EventContextValue['upsertRoom'] = useCallback(
    async (room) => {
      if (isSupabaseConfigured && supabase) {
        if (room.id) {
          const { error } = await supabase.from('rooms').update(room).eq('id', room.id);
          if (error) throw new Error(error.message);
        } else {
          const nextOrder =
            snapshotRef.current.rooms
              .filter((r) => r.floor === room.floor)
              .reduce((m, r) => Math.max(m, r.display_order), 0) + 1;
          const { error } = await supabase.from('rooms').insert({
            name: room.name.trim(),
            floor: room.floor,
            display_order: room.display_order ?? nextOrder,
            active: room.active ?? true,
          });
          if (error) throw new Error(error.message);
        }
        await fetchSupabaseSnapshot();
        return;
      }
      persistLocal(engineUpsertRoom(snapshotRef.current, room));
    },
    [fetchSupabaseSnapshot, persistLocal]
  );

  const deleteRoom: EventContextValue['deleteRoom'] = useCallback(
    async (roomId) => {
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase.from('rooms').delete().eq('id', roomId);
        if (error) throw new Error(error.message);
        await fetchSupabaseSnapshot();
        return;
      }
      persistLocal(engineDeleteRoom(snapshotRef.current, roomId));
    },
    [fetchSupabaseSnapshot, persistLocal]
  );

  const upsertTable: EventContextValue['upsertTable'] = useCallback(
    async (table) => {
      if (isSupabaseConfigured && supabase) {
        if (table.id) {
          const { error } = await supabase.from('event_tables').update(table).eq('id', table.id);
          if (error) throw new Error(error.message);
        } else {
          const nextOrder =
            snapshotRef.current.tables
              .filter((t) => t.room_id === table.room_id)
              .reduce((m, t) => Math.max(m, t.display_order), 0) + 1;
          const { error } = await supabase.from('event_tables').insert({
            room_id: table.room_id,
            name: table.name.trim(),
            seat_count: Math.max(1, Math.min(30, table.seat_count)),
            display_order: table.display_order ?? nextOrder,
            active: table.active ?? true,
          });
          if (error) throw new Error(error.message);
        }
        await fetchSupabaseSnapshot();
        return;
      }
      persistLocal(engineUpsertTable(snapshotRef.current, table));
    },
    [fetchSupabaseSnapshot, persistLocal]
  );

  const deleteTable: EventContextValue['deleteTable'] = useCallback(
    async (tableId) => {
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase.from('event_tables').delete().eq('id', tableId);
        if (error) throw new Error(error.message);
        await fetchSupabaseSnapshot();
        return;
      }
      persistLocal(engineDeleteTable(snapshotRef.current, tableId));
    },
    [fetchSupabaseSnapshot, persistLocal]
  );

  const resetLocalDemo = useCallback(() => {
    const fresh = createInitialDemoSnapshot();
    persistLocal(fresh);
  }, [persistLocal]);

  const value = useMemo<EventContextValue>(
    () => ({
      snapshot,
      loading,
      nowMs,
      connectionMode,
      isSupabase: isSupabaseConfigured,
      totemMode,
      setTotemMode,
      refreshNow: fetchSupabaseSnapshot,
      checkInOrRegister,
      startEventGlobal,
      revertEventStart,
      confirmSeated,
      finishSession,
      resetOrAdjustTimer,
      skipCalled,
      moveStudent,
      undoLog,
      updateStudentDetails,
      deleteStudent,
      bulkImportStudents,
      updateSettings,
      upsertRoom,
      deleteRoom,
      upsertTable,
      deleteTable,
      resetLocalDemo,
    }),
    [
      snapshot,
      loading,
      nowMs,
      connectionMode,
      totemMode,
      setTotemMode,
      fetchSupabaseSnapshot,
      checkInOrRegister,
      startEventGlobal,
      revertEventStart,
      confirmSeated,
      finishSession,
      resetOrAdjustTimer,
      skipCalled,
      moveStudent,
      undoLog,
      updateStudentDetails,
      deleteStudent,
      bulkImportStudents,
      updateSettings,
      upsertRoom,
      deleteRoom,
      upsertTable,
      deleteTable,
      resetLocalDemo,
    ]
  );

  return <EventContext.Provider value={value}>{children}</EventContext.Provider>;
};

export function useEvent(): EventContextValue {
  const ctx = useContext(EventContext);
  if (!ctx) throw new Error('useEvent deve ser usado dentro de EventProvider');
  return ctx;
}
