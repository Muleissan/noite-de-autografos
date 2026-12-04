export type FloorType = 'lower' | 'upper';

export type OperationMode = 'two_floors' | 'unified_priority';

export type EventStatus = 'pre_start' | 'running';

export type AllocationStrategy = 'balanced' | 'sequential';

export type StudentStatus =
  | 'registered' // Na pré-lista, ainda não chegou
  | 'waiting' // Na fila de espera de uma mesa
  | 'pre_seated' // Chegou antes do Start Global e garantiu cadeira (timer aguardando Start Global)
  | 'called' // Alocado/promovido após Start Global; timer só começa quando professor confirmar que sentou
  | 'seated' // Sentado na cadeira com cronômetro em andamento
  | 'finished'; // Dispensado / sessão concluída

export interface EventSettings {
  id: number;
  event_name: string;
  event_subtitle: string;
  event_status: EventStatus;
  event_started_at: string | null;
  session_duration_minutes: number;
  initial_bonus_minutes: number;
  allocation_strategy: AllocationStrategy;
  operation_mode: OperationMode;
  teacher_pin: string;
  admin_pin: string;
  totem_auto_reset_seconds: number;
  updated_at: string;
}

export interface Room {
  id: string;
  name: string;
  floor: FloorType;
  display_order: number;
  active: boolean;
}

export interface EventTable {
  id: string;
  room_id: string;
  name: string;
  seat_count: number;
  display_order: number;
  active: boolean;
}

export interface Student {
  id: string;
  code: string;
  name: string;
  class_name: string;
  guardian_name: string;
  pre_confirmed: boolean;
  priority_boost?: boolean;
  target_floor: FloorType;
  status: StudentStatus;
  table_id: string | null;
  seat_number: number | null;
  queue_order: number | null;
  checked_in_at: string | null;
  called_at: string | null;
  seated_at: string | null;
  ends_at: string | null;
  duration_seconds: number;
  had_initial_bonus: boolean;
  finished_at: string | null;
  notes: string;
  updated_at: string;
}

export interface AuditLog {
  id: string;
  action: string;
  summary: string;
  actor: string;
  student_id?: string | null;
  reversible: boolean;
  reverted: boolean;
  previous_state?: Record<string, unknown> | null;
  created_at: string;
}

export interface EventSnapshot {
  settings: EventSettings;
  rooms: Room[];
  tables: EventTable[];
  students: Student[];
  auditLogs: AuditLog[];
}

export interface WaitEstimate {
  waitSeconds: number;
  queuePosition: number | null; // 1-based se waiting
  beforeEventStart: boolean;
  priorityAheadCount?: number;
  isUnifiedQueue?: boolean;
}
