import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Monitor,
  CheckCircle2,
  LogOut,
  RotateCcw,
  Plus,
  SkipForward,
  Sparkles,
  BellRing,
  Clock,
  Star,
} from 'lucide-react';
import { useEvent } from '../store/EventContext';
import { floorLabel, getUnifiedWaitingQueue, isUnifiedPriorityMode } from '../lib/allocation';
import { getRemainingSeconds } from '../lib/time';
import { CountdownBadge } from '../components/CountdownBadge';
import { PinModal } from '../components/PinModal';
import { useToast } from '../components/ToastProvider';

const TEACHER_AUTH_KEY = 'noite_autografos_teacher_auth';

export const TeacherControlPage: React.FC = () => {
  const { roomId } = useParams<{ roomId: string }>();
  const { snapshot, nowMs, confirmSeated, finishSession, resetOrAdjustTimer, skipCalled } = useEvent();
  const { showToast } = useToast();

  const [authed, setAuthed] = useState(() => sessionStorage.getItem(TEACHER_AUTH_KEY) === '1');
  const [busyId, setBusyId] = useState<string | null>(null);

  const room = snapshot.rooms.find((r) => r.id === roomId) ?? null;
  const unified = isUnifiedPriorityMode(snapshot.settings);
  const useUnifiedQueue = Boolean(unified && room?.floor === 'lower');
  const unifiedQueue = useMemo(
    () => (useUnifiedQueue ? getUnifiedWaitingQueue(snapshot.students, snapshot.settings) : []),
    [useUnifiedQueue, snapshot.students, snapshot.settings]
  );

  const roomTables = useMemo(
    () =>
      snapshot.tables
        .filter((t) => t.room_id === roomId && t.active)
        .sort((a, b) => a.display_order - b.display_order),
    [snapshot.tables, roomId]
  );

  const tableIds = useMemo(() => new Set(roomTables.map((t) => t.id)), [roomTables]);
  const roomStudents = useMemo(
    () => snapshot.students.filter((s) => s.table_id && tableIds.has(s.table_id)),
    [snapshot.students, tableIds]
  );

  const urgentCalled = roomStudents.filter((s) => s.status === 'called');
  const urgentExpired = roomStudents.filter(
    (s) => s.status === 'seated' && getRemainingSeconds(s.ends_at, nowMs) <= 0
  );

  const runAction = async (id: string, fn: () => Promise<void>, successMsg: string) => {
    setBusyId(id);
    try {
      await fn();
      showToast(successMsg);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao executar ação.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  if (!authed) {
    return (
      <PinModal
        title="Controle do Professor"
        subtitle="Acesse o painel da sala para confirmar alunos sentados e controlar os timers."
        expectedPins={[snapshot.settings.teacher_pin, snapshot.settings.admin_pin]}
        onSuccess={() => {
          sessionStorage.setItem(TEACHER_AUTH_KEY, '1');
          setAuthed(true);
        }}
      />
    );
  }

  if (!room) {
    return (
      <div className="max-w-lg mx-auto px-4 py-12 text-center space-y-4">
        <h1 className="text-xl font-bold text-navy-900">Sala não encontrada</h1>
        <Link to="/salas" className="inline-block px-5 py-3 rounded-2xl bg-navy-900 text-white text-sm font-semibold">
          Voltar às Salas
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 pb-16 space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to="/salas"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-obsidian/60 hover:text-navy-900 mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Todas as salas</span>
          </Link>
          <h1 className="text-2xl font-bold text-navy-900 tracking-tight">{room.name}</h1>
          <p className="text-xs text-obsidian/60">
            Controle do Professor • {floorLabel(room.floor)}
          </p>
        </div>

        <Link
          to={`/sala/${room.id}`}
          className="px-4 py-2.5 rounded-2xl bg-navy-900 text-white text-xs font-semibold flex items-center gap-2 shadow-apple"
        >
          <Monitor className="w-4 h-4 text-gold-400" />
          <span>Abrir TV</span>
        </Link>
      </div>

      {/* Aviso de Pré-Abertura */}
      {snapshot.settings.event_status === 'pre_start' && (
        <div className="rounded-2xl bg-navy-900 text-white p-4 flex items-start gap-3 shadow-apple">
          <Sparkles className="w-5 h-5 text-gold-400 shrink-0 mt-0.5" />
          <div className="text-xs leading-relaxed">
            <p className="font-bold text-gold-300">Evento em Pré-Abertura</p>
            <p className="text-white/80 mt-0.5">
              Os primeiros cronômetros serão disparados juntos pelo Administrador (com +
              {snapshot.settings.initial_bonus_minutes} min extras para acomodação). Depois disso, você controla o
              início e encerramento de cada aluno por aqui.
            </p>
          </div>
        </div>
      )}

      {/* Alertas Rápidos (Chamados ou Tempo Esgotado) */}
      {(urgentCalled.length > 0 || urgentExpired.length > 0) && (
        <div className="space-y-2.5">
          {urgentCalled.map((st) => {
            const tbl = roomTables.find((t) => t.id === st.table_id);
            return (
              <div
                key={st.id}
                className="rounded-2xl p-4 gold-gradient text-navy-950 shadow-gold flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-2.5">
                  <BellRing className="w-5 h-5 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-sm">{st.name} está aguardando sentar!</p>
                    <p className="text-xs opacity-90">
                      {tbl?.name} • Cadeira {st.seat_number} — O timer só começa quando você confirmar.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyId === st.id}
                  onClick={() =>
                    void runAction(
                      st.id,
                      () => confirmSeated(st.id, `Professor (${room.name})`),
                      `Timer iniciado para ${st.name}!`
                    )
                  }
                  className="px-4 py-2.5 rounded-xl bg-navy-950 text-white text-xs font-bold shrink-0 hover:bg-navy-800 transition"
                >
                  Confirmar que Sentou
                </button>
              </div>
            );
          })}

          {urgentExpired.map((st) => {
            const tbl = roomTables.find((t) => t.id === st.table_id);
            return (
              <div
                key={st.id}
                className="rounded-2xl p-4 bg-red-50 border border-red-200 text-red-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-2.5">
                  <Clock className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-sm">Tempo encerrado: {st.name}</p>
                    <p className="text-xs text-red-800">
                      {tbl?.name} • Cadeira {st.seat_number}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyId === st.id}
                  onClick={() =>
                    void runAction(
                      st.id,
                      () => finishSession(st.id, `Professor (${room.name})`),
                      `${st.name} dispensado(a) e próximo chamado!`
                    )
                  }
                  className="px-4 py-2.5 rounded-xl bg-red-600 text-white text-xs font-bold shrink-0 hover:bg-red-700 transition"
                >
                  Dispensar & Chamar Próximo
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Fila Única do Pátio (no modo unificado) */}
      {useUnifiedQueue && (
        <section className="bg-white rounded-3xl p-5 shadow-apple border border-navy-900/10 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-navy-900">Fila Única do {room.name}</h2>
              <p className="text-xs text-obsidian/60">
                Ao dispensar qualquer mesa, o 1º aluno abaixo é chamado automaticamente (confirmados têm prioridade).
              </p>
            </div>
            <span className="px-3 py-1 rounded-full bg-surface text-xs font-bold text-navy-900 tabular-nums">
              {unifiedQueue.length} aguardando
            </span>
          </div>

          {unifiedQueue.length === 0 ? (
            <p className="text-xs text-obsidian/50">Nenhum aluno na fila de espera neste momento.</p>
          ) : (
            <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
              {unifiedQueue.map((q, idx) => (
                <div
                  key={q.id}
                  className={`flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl text-xs border ${
                    idx === 0
                      ? 'bg-gold-500/15 border-gold-500/40 font-semibold text-navy-900'
                      : 'bg-surface border-transparent text-obsidian/80'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-bold text-gold-600 tabular-nums">{idx + 1}º</span>
                    <span className="truncate font-semibold text-navy-900">{q.name}</span>
                  </div>
                  {(q.pre_confirmed || q.priority_boost) ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gold-500/20 text-navy-900 text-[10px] font-bold shrink-0">
                      <Star className="w-2.5 h-2.5 text-gold-600 fill-current" />
                      <span>Prioridade</span>
                    </span>
                  ) : (
                    <span className="text-[11px] text-obsidian/55 shrink-0">Chegada</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Controle detalhado por Mesa */}
      {roomTables.map((table) => {
        const seated = roomStudents.filter(
          (s) =>
            s.table_id === table.id &&
            (s.status === 'pre_seated' || s.status === 'called' || s.status === 'seated')
        );
        const queue = roomStudents
          .filter((s) => s.table_id === table.id && s.status === 'waiting')
          .sort((a, b) => (a.queue_order ?? 0) - (b.queue_order ?? 0));

        const seats = Array.from({ length: table.seat_count }, (_, i) => i + 1);

        return (
          <section key={table.id} className="bg-white rounded-3xl p-5 shadow-apple border border-navy-900/8 space-y-4">
            <div className="flex items-center justify-between border-b border-navy-900/8 pb-3">
              <div>
                <h2 className="text-lg font-bold text-navy-900">{table.name}</h2>
                <p className="text-xs text-obsidian/55">
                  {seated.length}/{table.seat_count} ocupadas • {queue.length} na fila
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {seats.map((seatNum) => {
                const st = seated.find((x) => x.seat_number === seatNum) ?? null;
                if (!st) {
                  return (
                    <div
                      key={seatNum}
                      className="rounded-2xl px-4 py-3 border border-dashed border-navy-900/15 bg-surface/60 flex items-center justify-between text-xs text-obsidian/45"
                    >
                      <span className="font-semibold">Cadeira {seatNum}</span>
                      <span>Disponível</span>
                    </div>
                  );
                }

                return (
                  <div
                    key={seatNum}
                    className={`rounded-2xl p-4 border space-y-3 ${
                      st.status === 'called'
                        ? 'bg-gold-500/10 border-gold-500/50'
                        : 'bg-surface border-navy-900/8'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="text-[11px] uppercase tracking-wider font-bold text-gold-600">
                          Cadeira {seatNum}
                        </span>
                        <h3 className="text-base font-bold text-navy-900">{st.name}</h3>
                        {st.class_name && <p className="text-xs text-obsidian/60">{st.class_name}</p>}
                      </div>
                    </div>

                    <CountdownBadge student={st} nowMs={nowMs} size="sm" />

                    <div className="flex flex-wrap gap-2 pt-1">
                      {(st.status === 'called' || st.status === 'pre_seated') && (
                        <button
                          type="button"
                          disabled={busyId === st.id}
                          onClick={() =>
                            void runAction(
                              st.id,
                              () => confirmSeated(st.id, `Professor (${room.name})`),
                              `Timer de ${snapshot.settings.session_duration_minutes}m iniciado para ${st.name}!`
                            )
                          }
                          className="flex-1 py-2.5 px-4 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
                        >
                          <CheckCircle2 className="w-4 h-4 text-gold-400" />
                          <span>Confirmar que Sentou (Iniciar Timer)</span>
                        </button>
                      )}

                      {st.status === 'called' && (
                        <button
                          type="button"
                          disabled={busyId === st.id}
                          onClick={() =>
                            void runAction(
                              st.id,
                              () => skipCalled(st.id, `Professor (${room.name})`),
                              `${st.name} voltou para a fila.`
                            )
                          }
                          className="py-2.5 px-3.5 rounded-xl bg-white border border-navy-900/15 hover:bg-navy-900/5 text-navy-900 text-xs font-semibold flex items-center gap-1.5 transition"
                        >
                          <SkipForward className="w-4 h-4" />
                          <span>Não apareceu</span>
                        </button>
                      )}

                      {st.status === 'seated' && (
                        <>
                          <button
                            type="button"
                            disabled={busyId === st.id}
                            onClick={() =>
                              void runAction(
                                st.id,
                                () => finishSession(st.id, `Professor (${room.name})`),
                                `${st.name} dispensado(a)!`
                              )
                            }
                            className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
                          >
                            <LogOut className="w-4 h-4" />
                            <span>Encerrar / Dispensar</span>
                          </button>

                          <button
                            type="button"
                            disabled={busyId === st.id}
                            onClick={() =>
                              void runAction(
                                st.id,
                                () => resetOrAdjustTimer(st.id, 'reset', undefined, `Professor (${room.name})`),
                                `Tempo de ${st.name} resetado para ${snapshot.settings.session_duration_minutes} min.`
                              )
                            }
                            className="py-2.5 px-3 rounded-xl bg-white border border-navy-900/15 hover:bg-navy-900/5 text-navy-900 text-xs font-semibold flex items-center gap-1 transition"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Resetar</span>
                          </button>

                          <button
                            type="button"
                            disabled={busyId === st.id}
                            onClick={() =>
                              void runAction(
                                st.id,
                                () => resetOrAdjustTimer(st.id, 'add_minutes', 5, `Professor (${room.name})`),
                                `+5 min adicionados para ${st.name}.`
                              )
                            }
                            className="py-2.5 px-3 rounded-xl bg-white border border-navy-900/15 hover:bg-navy-900/5 text-navy-900 text-xs font-semibold flex items-center gap-0.5 transition"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>5 min</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {queue.length > 0 && (
              <div className="pt-2 border-t border-navy-900/8">
                <p className="text-xs font-bold uppercase tracking-wider text-obsidian/55 mb-2">
                  Fila de espera desta mesa ({queue.length})
                </p>
                <div className="space-y-1.5">
                  {queue.map((q, i) => (
                    <div
                      key={q.id}
                      className="flex items-center justify-between px-3 py-2 rounded-xl bg-surface text-xs"
                    >
                      <span className="font-semibold text-navy-900">
                        {i + 1}º — {q.name}
                      </span>
                      <span className="text-obsidian/55">{q.class_name || 'Aguardando'}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
};
