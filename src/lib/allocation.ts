import Fuse from 'fuse.js';
import type { EventSettings, EventTable, FloorType, Room, Student, WaitEstimate } from '../types/event';
import { getRemainingSeconds } from './time';

export function normalizeText(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(de|da|do|dos|das|e)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function generateShortCode(existingCodes: Set<string>): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  do {
    code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
  } while (existingCodes.has(code));
  return code;
}

export function floorLabel(floor: FloorType): string {
  return floor === 'lower' ? 'Andar Inferior' : 'Andar Superior';
}

export function floorShortLabel(floor: FloorType): string {
  return floor === 'lower' ? 'Inferior (Confirmados)' : 'Superior (Cadastro no Dia)';
}

export function isUnifiedPriorityMode(settings: EventSettings): boolean {
  return settings.operation_mode === 'unified_priority';
}

/**
 * Ordena a fila de espera respeitando a política de prioridade do modo atual:
 * - Modo Pátio Único: priority_boost > pre_confirmed (confirmados primeiro) > ordem de chegada
 * - Modo 2 Andares: priority_boost > ordem de chegada
 */
export function sortWaitingQueue(waiting: Student[], settings: EventSettings): Student[] {
  const unified = isUnifiedPriorityMode(settings);
  return [...waiting].sort((a, b) => {
    const boostDiff = (b.priority_boost ? 1 : 0) - (a.priority_boost ? 1 : 0);
    if (boostDiff !== 0) return boostDiff;
    if (unified) {
      const preDiff = (b.pre_confirmed ? 1 : 0) - (a.pre_confirmed ? 1 : 0);
      if (preDiff !== 0) return preDiff;
    }
    const qDiff = (a.queue_order ?? Number.MAX_SAFE_INTEGER) - (b.queue_order ?? Number.MAX_SAFE_INTEGER);
    if (qDiff !== 0) return qDiff;
    return (a.checked_in_at || '').localeCompare(b.checked_in_at || '');
  });
}

export function getUnifiedActiveTables(rooms: Room[], tables: EventTable[]): EventTable[] {
  const lowerRoomIds = new Set(rooms.filter((r) => r.floor === 'lower' && r.active).map((r) => r.id));
  return tables
    .filter((t) => t.active && lowerRoomIds.has(t.room_id))
    .sort((a, b) => a.display_order - b.display_order);
}

export function getUnifiedWaitingQueue(students: Student[], settings: EventSettings): Student[] {
  return sortWaitingQueue(
    students.filter((s) => s.status === 'waiting'),
    settings
  );
}

export interface StudentSearchMatch {
  student: Student;
  score: number;
  exactMatch: boolean;
}

/**
 * Busca inteligente tolerante a erros de digitação, acentos e sobrenomes parciais.
 */
export function searchStudentsFuzzy(students: Student[], rawQuery: string, limit = 8): StudentSearchMatch[] {
  const query = normalizeText(rawQuery);
  if (query.length < 2) return [];

  const indexed = students.map((s) => ({
    student: s,
    normName: normalizeText(s.name),
    normClass: normalizeText(s.class_name || ''),
    normGuardian: normalizeText(s.guardian_name || ''),
    code: s.code.toLowerCase(),
  }));

  // 1. Checa correspondência exata ou por código / substring forte primeiro
  const directMatches: StudentSearchMatch[] = [];
  const seen = new Set<string>();

  for (const item of indexed) {
    if (item.code === query || item.normName === query) {
      directMatches.push({ student: item.student, score: 0, exactMatch: true });
      seen.add(item.student.id);
    } else if (item.normName.startsWith(query) || item.normName.includes(query)) {
      directMatches.push({ student: item.student, score: 0.05, exactMatch: false });
      seen.add(item.student.id);
    }
  }

  // 2. Busca fuzzy via Fuse.js (pega erros de digitação: "Gabrriel", "Enrique", letras trocadas)
  const fuse = new Fuse(indexed, {
    keys: [
      { name: 'normName', weight: 0.8 },
      { name: 'normGuardian', weight: 0.12 },
      { name: 'normClass', weight: 0.08 },
    ],
    threshold: 0.42,
    distance: 120,
    ignoreLocation: true,
    includeScore: true,
    minMatchCharLength: 2,
  });

  const fuzzyHits = fuse.search(query);
  const combined = [...directMatches];

  for (const hit of fuzzyHits) {
    if (!seen.has(hit.item.student.id)) {
      seen.add(hit.item.student.id);
      combined.push({
        student: hit.item.student,
        score: hit.score ?? 0.4,
        exactMatch: false,
      });
    }
  }

  return combined
    .sort((a, b) => a.score - b.score || a.student.name.localeCompare(b.student.name, 'pt-BR'))
    .slice(0, limit);
}

/**
 * Retorna os tempos estimados de liberação (em segundos) para cada cadeira de uma mesa.
 */
function buildTableSeatTimers(
  table: EventTable,
  students: Student[],
  settings: EventSettings,
  nowMs: number
): number[] {
  const sessionSecs = settings.session_duration_minutes * 60;
  const bonusSecs = settings.initial_bonus_minutes * 60;
  const slots = new Array<number>(Math.max(1, table.seat_count)).fill(0);

  const seatedOnTable = students.filter(
    (s) => s.table_id === table.id && (s.status === 'pre_seated' || s.status === 'called' || s.status === 'seated')
  );

  for (const st of seatedOnTable) {
    const idx = Math.max(0, Math.min(slots.length - 1, (st.seat_number ?? 1) - 1));
    if (st.status === 'pre_seated') {
      slots[idx] = sessionSecs + bonusSecs;
    } else if (st.status === 'called') {
      slots[idx] = st.duration_seconds || sessionSecs;
    } else if (st.status === 'seated') {
      const rem = getRemainingSeconds(st.ends_at, nowMs);
      slots[idx] = Math.max(120, rem); // margem mínima de 2 min caso já estourado
    }
  }

  return slots;
}

/**
 * Simulação exata (Min-Heap) do tempo de espera para um NOVO aluno na mesa,
 * levando em conta cadeiras com quantidades diferentes e a fila atual daquela mesa.
 */
export function estimateNewArrivalWaitSeconds(
  table: EventTable,
  students: Student[],
  settings: EventSettings,
  nowMs: number
): number {
  const sessionSecs = settings.session_duration_minutes * 60;
  const slots = buildTableSeatTimers(table, students, settings, nowMs);

  const waitingQueue = students
    .filter((s) => s.table_id === table.id && s.status === 'waiting')
    .sort((a, b) => (a.queue_order ?? 0) - (b.queue_order ?? 0));

  for (let i = 0; i < waitingQueue.length; i++) {
    let minIdx = 0;
    for (let j = 1; j < slots.length; j++) {
      if (slots[j] < slots[minIdx]) minIdx = j;
    }
    slots[minIdx] += sessionSecs;
  }

  return Math.min(...slots);
}

/**
 * Simulação exata (Min-Heap) do tempo de espera para um NOVO aluno no Pátio Único,
 * considerando todas as cadeiras ativas do Pátio em paralelo e a prioridade do novo aluno.
 */
export function estimateUnifiedNewArrivalWaitSeconds(
  rooms: Room[],
  tables: EventTable[],
  students: Student[],
  settings: EventSettings,
  nowMs: number,
  isPreConfirmed: boolean
): number {
  const poolTables = getUnifiedActiveTables(rooms, tables);
  if (poolTables.length === 0) return 0;

  const sessionSecs = settings.session_duration_minutes * 60;
  const slots = poolTables.flatMap((t) => buildTableSeatTimers(t, students, settings, nowMs));
  if (slots.length === 0) return 0;

  const queue = getUnifiedWaitingQueue(students, settings);
  // Se o novo aluno é confirmado, só espera quem já tem priority_boost ou já é confirmado na fila!
  const aheadCount = isPreConfirmed
    ? queue.filter((s) => s.priority_boost || s.pre_confirmed).length
    : queue.length;

  for (let i = 0; i < aheadCount; i++) {
    let minIdx = 0;
    for (let j = 1; j < slots.length; j++) {
      if (slots[j] < slots[minIdx]) minIdx = j;
    }
    slots[minIdx] += sessionSecs;
  }

  return Math.min(...slots);
}

/**
 * Calcula a estimativa exata de espera e posição na fila para um aluno específico.
 */
export function estimateStudentWait(
  student: Student,
  tables: EventTable[],
  students: Student[],
  settings: EventSettings,
  nowMs: number,
  rooms?: Room[]
): WaitEstimate {
  const beforeEventStart = settings.event_status === 'pre_start';

  if (student.status === 'seated' || student.status === 'called' || student.status === 'pre_seated') {
    return {
      waitSeconds: 0,
      queuePosition: null,
      beforeEventStart: beforeEventStart && student.status === 'pre_seated',
    };
  }

  if (student.status !== 'waiting') {
    return { waitSeconds: 0, queuePosition: null, beforeEventStart };
  }

  const sessionSecs = settings.session_duration_minutes * 60;

  // Modo Pátio Único com Prioridade (ou aluno na fila geral sem mesa fixa)
  if (isUnifiedPriorityMode(settings) || !student.table_id) {
    const poolTables = rooms
      ? getUnifiedActiveTables(rooms, tables)
      : tables.filter((t) => t.active);

    if (poolTables.length === 0) {
      return { waitSeconds: 0, queuePosition: 1, beforeEventStart, isUnifiedQueue: true };
    }

    const slots = poolTables.flatMap((t) => buildTableSeatTimers(t, students, settings, nowMs));
    const queue = getUnifiedWaitingQueue(students, settings);
    const posIndex = queue.findIndex((s) => s.id === student.id);
    const effectivePos = posIndex >= 0 ? posIndex : queue.length;
    const aheadList = queue.slice(0, effectivePos);
    const priorityAheadCount = aheadList.filter((s) => s.pre_confirmed || s.priority_boost).length;

    for (let i = 0; i < effectivePos; i++) {
      let minIdx = 0;
      for (let j = 1; j < slots.length; j++) {
        if (slots[j] < slots[minIdx]) minIdx = j;
      }
      slots[minIdx] += sessionSecs;
    }

    const waitSeconds = slots.length > 0 ? Math.min(...slots) : 0;
    return {
      waitSeconds,
      queuePosition: effectivePos + 1,
      beforeEventStart,
      priorityAheadCount,
      isUnifiedQueue: true,
    };
  }

  const table = tables.find((t) => t.id === student.table_id);
  if (!table) {
    return { waitSeconds: 0, queuePosition: 1, beforeEventStart };
  }

  const slots = buildTableSeatTimers(table, students, settings, nowMs);

  const queue = sortWaitingQueue(
    students.filter((s) => s.table_id === table.id && s.status === 'waiting'),
    settings
  );

  const posIndex = queue.findIndex((s) => s.id === student.id);
  const effectivePos = posIndex >= 0 ? posIndex : queue.length;

  for (let i = 0; i < effectivePos; i++) {
    let minIdx = 0;
    for (let j = 1; j < slots.length; j++) {
      if (slots[j] < slots[minIdx]) minIdx = j;
    }
    slots[minIdx] += sessionSecs;
  }

  const waitSeconds = Math.min(...slots);
  return {
    waitSeconds,
    queuePosition: effectivePos + 1,
    beforeEventStart,
  };
}

/**
 * Encontra a melhor mesa e cadeira (ou fila de menor espera) para alocar um aluno em um andar.
 */
export function findBestAllocation(
  floor: FloorType,
  rooms: Room[],
  tables: EventTable[],
  students: Student[],
  settings: EventSettings,
  nowMs: number
): { tableId: string; seatNumber: number | null; waitSeconds: number } | null {
  const activeRooms = rooms
    .filter((r) => r.floor === floor && r.active)
    .sort((a, b) => a.display_order - b.display_order);

  const roomOrderMap = new Map(activeRooms.map((r, idx) => [r.id, idx]));

  const candidateTables = tables
    .filter((t) => t.active && roomOrderMap.has(t.room_id))
    .sort((a, b) => {
      const ra = roomOrderMap.get(a.room_id) ?? 0;
      const rb = roomOrderMap.get(b.room_id) ?? 0;
      return ra - rb || a.display_order - b.display_order;
    });

  if (candidateTables.length === 0) return null;

  // 1. Tenta achar cadeira livre
  let bestFree: { tableId: string; seatNumber: number; ratio: number } | null = null;

  for (const table of candidateTables) {
    const occupied = students.filter(
      (s) => s.table_id === table.id && (s.status === 'pre_seated' || s.status === 'called' || s.status === 'seated')
    );
    if (occupied.length < table.seat_count) {
      const usedSeats = new Set(occupied.map((s) => s.seat_number));
      let freeSeat = 1;
      for (let s = 1; s <= table.seat_count; s++) {
        if (!usedSeats.has(s)) {
          freeSeat = s;
          break;
        }
      }

      if (settings.allocation_strategy === 'sequential') {
        return { tableId: table.id, seatNumber: freeSeat, waitSeconds: 0 };
      }

      const ratio = occupied.length / table.seat_count;
      if (!bestFree || ratio < bestFree.ratio) {
        bestFree = { tableId: table.id, seatNumber: freeSeat, ratio };
      }
    }
  }

  if (bestFree) {
    return { tableId: bestFree.tableId, seatNumber: bestFree.seatNumber, waitSeconds: 0 };
  }

  // 2. Todas as cadeiras ocupadas -> mesa com menor tempo de espera no andar
  let bestWaitTable = candidateTables[0];
  let bestWaitSeconds = Number.POSITIVE_INFINITY;

  for (const table of candidateTables) {
    const w = estimateNewArrivalWaitSeconds(table, students, settings, nowMs);
    if (w < bestWaitSeconds) {
      bestWaitSeconds = w;
      bestWaitTable = table;
    }
  }

  return { tableId: bestWaitTable.id, seatNumber: null, waitSeconds: bestWaitSeconds };
}
