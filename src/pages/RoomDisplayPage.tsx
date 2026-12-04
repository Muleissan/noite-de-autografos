import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  SlidersHorizontal,
  ArrowLeft,
  Sparkles,
  Users,
  Clock,
  CheckCircle2,
  RotateCcw,
  Plus,
  LogOut,
  SkipForward,
  Lock,
  Star,
  Info,
} from 'lucide-react';
import { useEvent } from '../store/EventContext';
import {
  estimateStudentWait,
  floorLabel,
  getUnifiedWaitingQueue,
  isUnifiedPriorityMode,
  sortWaitingQueue,
} from '../lib/allocation';
import { formatWaitDuration, getRemainingSeconds, playGentleChime } from '../lib/time';
import { CountdownBadge } from '../components/CountdownBadge';
import { PinModal } from '../components/PinModal';
import { useToast } from '../components/ToastProvider';

const TEACHER_AUTH_KEY = 'noite_autografos_teacher_auth';

/**
 * Calcula a grade ideal (colunas x linhas) para exibir TODAS as mesas na TV sem scroll.
 */
function getTvGridStyle(tableCount: number, hasSideQueue: boolean): { cols: number; rows: number } {
  if (tableCount <= 1) return { cols: 1, rows: 1 };
  if (tableCount === 2) return { cols: 2, rows: 1 };
  if (tableCount === 3) return { cols: 3, rows: 1 };
  if (tableCount === 4) return { cols: 2, rows: 2 };
  if (tableCount <= 6) return { cols: 3, rows: 2 };
  if (tableCount <= 8) return { cols: 4, rows: 2 };
  if (tableCount <= 10) return hasSideQueue ? { cols: 2, rows: 5 } : { cols: 5, rows: 2 };
  if (tableCount <= 12) return { cols: 4, rows: 3 };
  const cols = Math.ceil(Math.sqrt(tableCount * (hasSideQueue ? 1.0 : 1.4)));
  const rows = Math.ceil(tableCount / cols);
  return { cols, rows };
}

function getSeatGridCols(seatCount: number, dense: boolean): number {
  if (seatCount <= 1) return 1;
  if (seatCount <= 2) return dense ? 1 : 2;
  if (seatCount <= 4) return 2;
  if (seatCount <= 6) return dense ? 2 : 3;
  return 3;
}

export const RoomDisplayPage: React.FC = () => {
  const { roomId } = useParams<{ roomId: string }>();
  const {
    snapshot,
    nowMs,
    confirmSeated,
    finishSession,
    resetOrAdjustTimer,
    skipCalled,
  } = useEvent();
  const { showToast } = useToast();

  const [soundEnabled, setSoundEnabled] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsUnlocked, setControlsUnlocked] = useState(
    () => sessionStorage.getItem(TEACHER_AUTH_KEY) === '1'
  );
  const [showControlBar, setShowControlBar] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);

  const room = snapshot.rooms.find((r) => r.id === roomId) ?? null;
  const unified = isUnifiedPriorityMode(snapshot.settings);
  const useUnifiedSideQueue = Boolean(unified && room?.floor === 'lower');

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

  const unifiedQueue = useMemo(
    () => (useUnifiedSideQueue ? getUnifiedWaitingQueue(snapshot.students, snapshot.settings) : []),
    [useUnifiedSideQueue, snapshot.students, snapshot.settings]
  );

  const unifiedPriorityCount = useMemo(
    () => unifiedQueue.filter((s) => s.pre_confirmed || s.priority_boost).length,
    [unifiedQueue]
  );

  // Chime suave opcional quando um aluno entra em 'called' ou quando um timer zera
  const prevCalledRef = useRef<Set<string>>(new Set());
  const prevExpiredRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const currentCalled = new Set(roomStudents.filter((s) => s.status === 'called').map((s) => s.id));
    if (soundEnabled) {
      for (const id of currentCalled) {
        if (!prevCalledRef.current.has(id)) {
          playGentleChime('call');
          break;
        }
      }
    }
    prevCalledRef.current = currentCalled;
  }, [roomStudents, soundEnabled]);

  useEffect(() => {
    const currentExpired = new Set(
      roomStudents
        .filter((s) => s.status === 'seated' && getRemainingSeconds(s.ends_at, nowMs) <= 0)
        .map((s) => s.id)
    );
    if (soundEnabled) {
      for (const id of currentExpired) {
        if (!prevExpiredRef.current.has(id)) {
          playGentleChime('done');
          break;
        }
      }
    }
    prevExpiredRef.current = currentExpired;
  }, [roomStudents, nowMs, soundEnabled]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      void document.exitFullscreen().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  const handleToggleControls = () => {
    if (showControlBar) {
      setShowControlBar(false);
      return;
    }
    if (controlsUnlocked) {
      setShowControlBar(true);
    } else {
      setShowPinModal(true);
    }
  };

  const clockString = useMemo(
    () =>
      new Date(nowMs).toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    [nowMs]
  );

  // Para 10 mesas com painel lateral de espera, 2x5 ou 5x2? Em TV 16:9, com ~70% de largura (1340px),
  // 5 colunas x 2 linhas ou 4x3 fica excelente? Vamos conferir: 1340px / 5 = 260px por card x 440px de altura (MUITO bom!),
  // ou 2 colunas x 5 linhas = 650px x 170px (horizontal, nome enorme + relógio lado a lado — INCRÍVEL para mesas de 1 cadeira!).
  // 2 colunas x 5 linhas permite ler nomes compridos inteiros sem cortar NADA e com cronômetro gigante ao lado!
  const allSingleSeat = roomTables.length > 0 && roomTables.every((t) => t.seat_count === 1);
  const gridDims = useMemo(() => {
    if (useUnifiedSideQueue && allSingleSeat && roomTables.length >= 6 && roomTables.length <= 10) {
      return { cols: 2, rows: Math.ceil(roomTables.length / 2) };
    }
    return getTvGridStyle(roomTables.length, useUnifiedSideQueue);
  }, [roomTables.length, useUnifiedSideQueue, allSingleSeat]);

  const isDense = roomTables.length >= 5;
  const isMedium = roomTables.length >= 3 && roomTables.length <= 4;

  if (!room) {
    return (
      <div className="min-h-screen navy-gradient text-white flex flex-col items-center justify-center p-6 text-center gap-4">
        <h1 className="text-2xl font-bold">Sala não encontrada</h1>
        <Link to="/salas" className="px-5 py-3 rounded-2xl bg-gold-500 text-navy-950 font-semibold text-sm">
          Voltar para a lista de salas
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen lg:h-screen lg:w-screen lg:overflow-hidden navy-gradient text-white flex flex-col">
      {/* Cabeçalho compacto para maximizar espaço da grade na TV */}
      <header className="px-4 sm:px-6 py-2.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <Link
            to="/salas"
            className="p-2 rounded-xl bg-white/5 hover:bg-white/15 text-white/70 hover:text-white transition"
            title="Voltar para Salas"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="flex items-baseline gap-3 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight leading-none">{room.name}</h1>
            <span className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.18em] text-gold-300 font-semibold">
              <Sparkles className="w-3 h-3" />
              <span>
                {useUnifiedSideQueue
                  ? `Espaço Único • ${roomTables.length} mesa(s) • Prioridade p/ Confirmados`
                  : `${floorLabel(room.floor)} • ${roomTables.length} mesa(s)`}
              </span>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div
            className={`px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-2 border ${
              snapshot.settings.event_status === 'pre_start'
                ? 'bg-gold-500/15 text-gold-300 border-gold-400/35'
                : 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                snapshot.settings.event_status === 'pre_start' ? 'bg-gold-400 animate-pulse' : 'bg-emerald-400'
              }`}
            />
            <span>
              {snapshot.settings.event_status === 'pre_start'
                ? 'Aguardando Início Oficial'
                : 'Autógrafos em Andamento'}
            </span>
          </div>

          <div className="hidden sm:block px-3 py-1 rounded-xl bg-white/5 border border-white/10 text-base font-bold tabular-nums">
            {clockString}
          </div>

          <button
            type="button"
            onClick={() => {
              setSoundEnabled((v) => !v);
              if (!soundEnabled) playGentleChime('call');
            }}
            className={`p-2 rounded-xl border transition ${
              soundEnabled
                ? 'bg-gold-500/20 border-gold-400/40 text-gold-300'
                : 'bg-white/5 border-white/10 text-white/60 hover:text-white'
            }`}
            title={soundEnabled ? 'Desativar aviso sonoro' : 'Ativar aviso sonoro suave'}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={handleToggleControls}
            className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition ${
              showControlBar
                ? 'bg-gold-500 text-navy-950 border-gold-400 shadow-gold'
                : 'bg-white/5 border-white/15 text-white/80 hover:bg-white/10'
            }`}
          >
            {showControlBar ? <SlidersHorizontal className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            <span className="hidden md:inline">{showControlBar ? 'Controles Ativos' : 'Modo Professor'}</span>
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-2 rounded-xl bg-white/5 border border-white/10 text-white/70 hover:text-white transition"
            title="Tela cheia"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Conteúdo Principal Zero-Scroll */}
      <main className="flex-1 min-h-0 p-3 sm:p-4 flex flex-col lg:flex-row gap-3 sm:gap-4">
        {/* ÁREA DE MESAS (Todas visíveis simultaneamente sem scroll) */}
        <div className="flex-1 min-w-0 min-h-0">
          {roomTables.length === 0 ? (
            <div className="h-full glass-navy rounded-3xl p-12 flex flex-col items-center justify-center text-center">
              <p className="text-lg font-semibold">Nenhuma mesa ativa cadastrada nesta sala.</p>
              <p className="text-sm text-white/60 mt-1">Configure as mesas no Painel de Administração.</p>
            </div>
          ) : (
            <div
              className="h-full grid grid-cols-1 gap-2.5 sm:gap-3 tv-tables-grid"
              style={
                {
                  '--tv-cols': gridDims.cols,
                  '--tv-rows': gridDims.rows,
                } as React.CSSProperties
              }
            >
              <style>{`
                @media (min-width: 1024px) {
                  .tv-tables-grid {
                    grid-template-columns: repeat(var(--tv-cols), minmax(0, 1fr));
                    grid-template-rows: repeat(var(--tv-rows), minmax(0, 1fr));
                  }
                }
              `}</style>

              {roomTables.map((table) => {
                const seatedStudents = roomStudents.filter(
                  (s) =>
                    s.table_id === table.id &&
                    (s.status === 'pre_seated' || s.status === 'called' || s.status === 'seated')
                );
                const queue = useUnifiedSideQueue
                  ? []
                  : sortWaitingQueue(
                      roomStudents.filter((s) => s.table_id === table.id && s.status === 'waiting'),
                      snapshot.settings
                    );

                // Layout ultra-limpo e legível para mesas de 1 cadeira no Modo Pátio Único!
                if (useUnifiedSideQueue && table.seat_count === 1) {
                  const occupant = seatedStudents[0] ?? null;
                  const isCalled = occupant?.status === 'called';
                  const isExpired =
                    occupant?.status === 'seated' && getRemainingSeconds(occupant.ends_at, nowMs) <= 0;

                  return (
                    <section
                      key={table.id}
                      className={`rounded-2xl border px-4 py-3 flex items-center justify-between gap-4 min-h-0 overflow-hidden transition shadow-apple ${
                        isCalled
                          ? 'bg-gold-500/20 border-gold-400/70 shadow-gold'
                          : isExpired
                          ? 'bg-red-500/20 border-red-400/55'
                          : occupant
                          ? 'glass-navy border-white/15'
                          : 'bg-white/[0.03] border-dashed border-white/15'
                      }`}
                    >
                      {/* Identificador da Mesa + Nome do Aluno */}
                      <div className="flex items-center gap-3.5 min-w-0 flex-1">
                        <div
                          className={`w-16 sm:w-20 py-2 rounded-xl text-center shrink-0 border ${
                            isCalled
                              ? 'bg-gold-500 text-navy-950 border-gold-300'
                              : 'bg-navy-950/70 text-gold-300 border-white/10'
                          }`}
                        >
                          <p className="text-[10px] uppercase tracking-widest opacity-80 font-bold leading-none">
                            Mesa
                          </p>
                          <p className="text-xl sm:text-2xl font-extrabold leading-tight tabular-nums">
                            {table.name.replace(/mesa\s*/i, '') || table.display_order}
                          </p>
                        </div>

                        <div className="min-w-0 flex-1">
                          {occupant ? (
                            <>
                              <div className="flex items-center gap-2 flex-wrap">
                                <p
                                  title={occupant.name}
                                  className="text-base sm:text-xl font-bold text-white leading-tight truncate"
                                >
                                  {occupant.name}
                                </p>
                                {(occupant.pre_confirmed || occupant.priority_boost) && (
                                  <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-gold-500/20 border border-gold-400/35 text-gold-300 text-[10px] font-bold shrink-0">
                                    <Star className="w-2.5 h-2.5 fill-current" />
                                    <span>Confirmado</span>
                                  </span>
                                )}
                              </div>
                              {occupant.class_name && (
                                <p className="text-xs text-white/55 truncate mt-0.5">{occupant.class_name}</p>
                              )}
                            </>
                          ) : (
                            <p className="text-base font-medium text-white/35">Mesa livre</p>
                          )}
                        </div>
                      </div>

                      {/* Cronômetro + Controles Opcionais do Professor */}
                      {occupant && (
                        <div className="flex flex-col items-end gap-1.5 shrink-0 min-w-[140px]">
                          <CountdownBadge student={occupant} nowMs={nowMs} dark size="md" />

                          {showControlBar && (
                            <div className="flex items-center gap-1 pt-0.5">
                              {(occupant.status === 'called' || occupant.status === 'pre_seated') && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await confirmSeated(occupant.id, `Professor (${room.name})`);
                                    showToast(`Timer iniciado para ${occupant.name}!`);
                                  }}
                                  className="py-1 px-2.5 rounded-lg bg-gold-500 hover:bg-gold-400 text-navy-950 text-[11px] font-bold flex items-center gap-1 transition"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>Sentou</span>
                                </button>
                              )}
                              {occupant.status === 'called' && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await skipCalled(occupant.id, `Professor (${room.name})`);
                                    showToast(`${occupant.name} voltou para a fila.`, 'info');
                                  }}
                                  className="py-1 px-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px]"
                                  title="Pular / Voltar para fila"
                                >
                                  <SkipForward className="w-3 h-3" />
                                </button>
                              )}
                              {occupant.status === 'seated' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await finishSession(occupant.id, `Professor (${room.name})`);
                                      showToast(`${occupant.name} dispensado(a).`);
                                    }}
                                    className="py-1 px-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-navy-950 text-[11px] font-bold flex items-center gap-1 transition"
                                  >
                                    <LogOut className="w-3 h-3" />
                                    <span>Dispensar</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await resetOrAdjustTimer(occupant.id, 'reset', undefined, `Professor (${room.name})`);
                                      showToast(`Tempo de ${occupant.name} resetado.`);
                                    }}
                                    className="py-1 px-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px]"
                                    title="Resetar tempo"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await resetOrAdjustTimer(occupant.id, 'add_minutes', 5, `Professor (${room.name})`);
                                      showToast(`+5 min para ${occupant.name}.`);
                                    }}
                                    className="py-1 px-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold"
                                    title="+5 min"
                                  >
                                    +5
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </section>
                  );
                }

                // Layout padrão multi-cadeira (Modo 2 Andares ou mesas com 2+ cadeiras)
                const seatNumbers = Array.from({ length: table.seat_count }, (_, i) => i + 1);
                const seatCols = getSeatGridCols(table.seat_count, isDense);
                const badgeSize = isDense || table.seat_count >= 6 ? 'xs' : isMedium ? 'sm' : 'md';

                return (
                  <section
                    key={table.id}
                    className={`glass-navy rounded-2xl sm:rounded-3xl flex flex-col min-h-0 overflow-hidden shadow-apple-lg ${
                      isDense ? 'p-3 gap-2' : 'p-4 gap-3'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2 shrink-0">
                      <div className="flex items-baseline gap-2 min-w-0">
                        <h2 className={`${isDense ? 'text-base' : 'text-lg sm:text-xl'} font-bold text-white truncate`}>
                          {table.name}
                        </h2>
                        <span className="text-[11px] text-white/55 whitespace-nowrap tabular-nums">
                          {seatedStudents.length}/{table.seat_count}
                        </span>
                      </div>
                      {!useUnifiedSideQueue && (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/8 text-[11px] font-semibold text-gold-300 border border-white/10 shrink-0">
                          <Users className="w-3 h-3" />
                          <span>{queue.length} fila</span>
                        </div>
                      )}
                    </div>

                    <div
                      className="flex-1 min-h-0 grid gap-2"
                      style={{
                        gridTemplateColumns: `repeat(${seatCols}, minmax(0, 1fr))`,
                        gridAutoRows: 'minmax(0, 1fr)',
                      }}
                    >
                      {seatNumbers.map((seatNum) => {
                        const occupant = seatedStudents.find((s) => s.seat_number === seatNum) ?? null;

                        if (!occupant) {
                          return (
                            <div
                              key={seatNum}
                              className={`rounded-xl border border-dashed border-white/12 bg-white/[0.02] flex flex-col justify-between min-h-0 overflow-hidden ${
                                isDense ? 'p-2' : 'p-3'
                              }`}
                            >
                              <span className="text-[10px] uppercase tracking-wider text-white/35 font-semibold">
                                Cad. {seatNum}
                              </span>
                              <p className="text-xs font-medium text-white/30">Livre</p>
                            </div>
                          );
                        }

                        const isCalled = occupant.status === 'called';
                        const isExpired =
                          occupant.status === 'seated' && getRemainingSeconds(occupant.ends_at, nowMs) <= 0;

                        return (
                          <div
                            key={seatNum}
                            className={`rounded-xl border transition flex flex-col justify-between min-h-0 overflow-hidden ${
                              isDense ? 'p-2 gap-1' : 'p-3 gap-1.5'
                            } ${
                              isCalled
                                ? 'bg-gold-500/18 border-gold-400/65 shadow-gold'
                                : isExpired
                                ? 'bg-red-500/18 border-red-400/55'
                                : 'bg-white/[0.06] border-white/12'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-[10px] uppercase tracking-wider text-gold-300/90 font-bold shrink-0">
                                  Cad. {seatNum}
                                </span>
                                {occupant.class_name && !isDense && (
                                  <span className="text-[10px] text-white/55 truncate">{occupant.class_name}</span>
                                )}
                              </div>
                              <p
                                title={occupant.name}
                                className={`${
                                  isDense ? 'text-xs sm:text-sm' : isMedium ? 'text-sm sm:text-base' : 'text-base sm:text-lg'
                                } font-bold text-white leading-tight truncate mt-0.5`}
                              >
                                {occupant.name}
                              </p>
                            </div>

                            <div className="shrink-0">
                              <CountdownBadge student={occupant} nowMs={nowMs} dark size={badgeSize} />
                            </div>

                            {showControlBar && (
                              <div className="pt-1 border-t border-white/10 flex flex-wrap gap-1 shrink-0">
                                {(occupant.status === 'called' || occupant.status === 'pre_seated') && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await confirmSeated(occupant.id, `Professor (${room.name})`);
                                      showToast(`Timer iniciado para ${occupant.name}!`);
                                    }}
                                    className="flex-1 py-1 px-2 rounded-lg bg-gold-500 hover:bg-gold-400 text-navy-950 text-[11px] font-bold flex items-center justify-center gap-1 transition"
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>Sentou</span>
                                  </button>
                                )}

                                {occupant.status === 'called' && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await skipCalled(occupant.id, `Professor (${room.name})`);
                                      showToast(`${occupant.name} voltou para a fila.`, 'info');
                                    }}
                                    className="py-1 px-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold transition"
                                    title="Não apareceu — voltar para fila"
                                  >
                                    <SkipForward className="w-3 h-3" />
                                  </button>
                                )}

                                {occupant.status === 'seated' && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await finishSession(occupant.id, `Professor (${room.name})`);
                                        showToast(`${occupant.name} dispensado(a).`);
                                      }}
                                      className="flex-1 py-1 px-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-navy-950 text-[11px] font-bold flex items-center justify-center gap-1 transition"
                                    >
                                      <LogOut className="w-3 h-3" />
                                      <span>Dispensar</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await resetOrAdjustTimer(occupant.id, 'reset', undefined, `Professor (${room.name})`);
                                        showToast(`Tempo de ${occupant.name} resetado.`);
                                      }}
                                      className="py-1 px-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] transition"
                                      title="Resetar tempo"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await resetOrAdjustTimer(occupant.id, 'add_minutes', 5, `Professor (${room.name})`);
                                        showToast(`+5 min para ${occupant.name}.`);
                                      }}
                                      className="py-1 px-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold flex items-center transition"
                                      title="+5 min"
                                    >
                                      <Plus className="w-2.5 h-2.5" />
                                      <span>5</span>
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {!useUnifiedSideQueue && (
                      <div className="rounded-xl bg-navy-950/65 border border-white/10 px-3 py-2 flex items-center gap-2 shrink-0 overflow-hidden">
                        <span className="text-[10px] uppercase tracking-wider text-gold-300 font-bold flex items-center gap-1 shrink-0">
                          <Clock className="w-3 h-3" />
                          <span>Próximo:</span>
                        </span>

                        {queue.length === 0 ? (
                          <span className="text-xs text-white/40 truncate">Sem fila nesta mesa</span>
                        ) : (
                          <div className="flex items-center gap-1.5 min-w-0 overflow-hidden">
                            {queue.slice(0, isDense ? 2 : 3).map((st, idx) => {
                              const est = estimateStudentWait(
                                st,
                                snapshot.tables,
                                snapshot.students,
                                snapshot.settings,
                                nowMs,
                                snapshot.rooms
                              );
                              return (
                                <span
                                  key={st.id}
                                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-xs truncate max-w-[190px] ${
                                    idx === 0
                                      ? 'bg-gold-500/20 border border-gold-400/45 text-white font-semibold'
                                      : 'bg-white/5 text-white/75'
                                  }`}
                                >
                                  <span className="text-[10px] font-bold text-gold-300 shrink-0">{idx + 1}º</span>
                                  <span className="truncate">{st.name}</span>
                                  {idx === 0 && !isDense && (
                                    <span className="text-[10px] text-white/55 tabular-nums shrink-0">
                                      ({formatWaitDuration(est.waitSeconds)})
                                    </span>
                                  )}
                                </span>
                              );
                            })}
                            {queue.length > (isDense ? 2 : 3) && (
                              <span className="text-[11px] text-white/50 font-semibold shrink-0">
                                +{queue.length - (isDense ? 2 : 3)}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </div>

        {/* PAINEL LATERAL DEDICADO DA FILA ÚNICA COM PRIORIDADE (Modo Pátio Único) */}
        {useUnifiedSideQueue && (
          <aside className="lg:w-[340px] xl:w-[400px] shrink-0 glass-navy rounded-3xl p-4 sm:p-5 flex flex-col min-h-0 overflow-hidden border border-white/12 shadow-apple-lg">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10 shrink-0">
              <div>
                <p className="text-[10px] uppercase tracking-[0.2em] text-gold-300 font-bold flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Lista de Espera</span>
                </p>
                <h2 className="text-lg font-bold text-white mt-0.5">Próximos a Sentar</h2>
              </div>
              <div className="text-right">
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-gold-500/20 border border-gold-400/35 text-gold-300 text-xs font-bold tabular-nums">
                  <Users className="w-3.5 h-3.5" />
                  <span>{unifiedQueue.length}</span>
                </span>
                {unifiedPriorityCount > 0 && (
                  <p className="text-[10px] text-white/55 mt-1">{unifiedPriorityCount} com prioridade</p>
                )}
              </div>
            </div>

            {/* Lista dos próximos alunos na fila única */}
            <div className="flex-1 min-h-0 overflow-hidden py-3 space-y-2">
              {unifiedQueue.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-4 text-white/45">
                  <Users className="w-8 h-8 mb-2 opacity-40" />
                  <p className="text-sm font-semibold">Nenhum aluno na fila</p>
                  <p className="text-xs mt-1">Quem chegar ocupa a próxima mesa livre do {room.name}.</p>
                </div>
              ) : (
                <>
                  {unifiedQueue.slice(0, 9).map((st, idx) => {
                    const est = estimateStudentWait(
                      st,
                      snapshot.tables,
                      snapshot.students,
                      snapshot.settings,
                      nowMs,
                      snapshot.rooms
                    );
                    const isPriority = Boolean(st.pre_confirmed || st.priority_boost);
                    return (
                      <div
                        key={st.id}
                        className={`rounded-2xl px-3.5 py-2.5 border flex items-center justify-between gap-2.5 ${
                          idx === 0
                            ? 'bg-gold-500/20 border-gold-400/60 shadow-gold'
                            : 'bg-white/[0.05] border-white/10'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-7 h-7 rounded-xl text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums ${
                              idx === 0 ? 'bg-gold-500 text-navy-950' : 'bg-white/10 text-white/85'
                            }`}
                          >
                            {idx + 1}º
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-white truncate leading-tight">{st.name}</p>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              {isPriority ? (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-gold-300">
                                  <Star className="w-2.5 h-2.5 fill-current" />
                                  <span>Prioridade</span>
                                </span>
                              ) : (
                                <span className="text-[10px] text-white/55">Ordem de chegada</span>
                              )}
                              {idx === 0 && (
                                <span className="text-[10px] font-bold text-emerald-300">• Próximo!</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <span className="text-xs font-bold text-gold-200 tabular-nums shrink-0">
                          {formatWaitDuration(est.waitSeconds)}
                        </span>
                      </div>
                    );
                  })}

                  {unifiedQueue.length > 9 && (
                    <p className="text-center text-xs text-white/55 pt-1 font-medium">
                      +{unifiedQueue.length - 9} aluno(s) aguardando na fila
                    </p>
                  )}
                </>
              )}
            </div>

            {/* Aviso Permanente e Transparente sobre Política de Prioridade */}
            <div className="rounded-2xl bg-gold-500/12 border border-gold-400/35 p-3 flex items-start gap-2.5 shrink-0">
              <Info className="w-4 h-4 text-gold-300 shrink-0 mt-0.5" />
              <p className="text-[11px] leading-snug text-gold-100/90">
                <strong className="text-gold-300">Política de prioridade:</strong> alunos com presença confirmada
                previamente têm prioridade na fila. A ordem e o tempo estimado podem variar conforme novas chegadas.
              </p>
            </div>
          </aside>
        )}
      </main>

      {showPinModal && (
        <PinModal
          title="Modo Professor"
          subtitle="Digite o PIN da equipe para liberar os controles nesta tela."
          expectedPins={[snapshot.settings.teacher_pin, snapshot.settings.admin_pin]}
          onSuccess={() => {
            sessionStorage.setItem(TEACHER_AUTH_KEY, '1');
            setControlsUnlocked(true);
            setShowControlBar(true);
            setShowPinModal(false);
          }}
          onCancel={() => setShowPinModal(false)}
        />
      )}
    </div>
  );
};
