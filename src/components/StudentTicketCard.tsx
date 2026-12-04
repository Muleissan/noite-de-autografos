import React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { MapPin, Clock, Sparkles, CheckCircle2, ArrowRight, Layers, Armchair, Info, Star } from 'lucide-react';
import type { EventSettings, EventTable, Room, Student } from '../types/event';
import { estimateStudentWait, floorLabel, isUnifiedPriorityMode } from '../lib/allocation';
import { formatWaitDuration } from '../lib/time';
import { CountdownBadge } from './CountdownBadge';

interface StudentTicketCardProps {
  student: Student;
  rooms: Room[];
  tables: EventTable[];
  students: Student[];
  settings: EventSettings;
  nowMs: number;
  showQr?: boolean;
  compact?: boolean;
  onOpenLivePass?: () => void;
}

export const StudentTicketCard: React.FC<StudentTicketCardProps> = ({
  student,
  rooms,
  tables,
  students,
  settings,
  nowMs,
  showQr = true,
  compact = false,
  onOpenLivePass,
}) => {
  const unified = isUnifiedPriorityMode(settings);
  const table = tables.find((t) => t.id === student.table_id) ?? null;
  const unifiedRoom = rooms.find((r) => r.floor === 'lower' && r.active) ?? rooms[0] ?? null;
  const room = table ? rooms.find((r) => r.id === table.room_id) ?? null : unified ? unifiedRoom : null;
  const estimate = estimateStudentWait(student, tables, students, settings, nowMs, rooms);
  const hasPriority = Boolean(student.pre_confirmed || student.priority_boost);

  const liveUrl = `${window.location.origin}/a/${student.code}`;

  return (
    <div className="rounded-3xl overflow-hidden shadow-apple-lg border border-navy-900/10 bg-white animate-slide-up">
      {/* Cabeçalho Azul Marinho + Dourado */}
      <div className="navy-gradient text-white px-6 py-5 relative overflow-hidden">
        <div className="absolute -right-12 -top-12 w-40 h-40 rounded-full bg-gold-500/10 blur-2xl pointer-events-none" />
        <div className="flex items-start justify-between gap-4 relative">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.18em] text-gold-300 font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{settings.event_name}</span>
            </div>
            <h3 className="text-2xl font-bold tracking-tight mt-1 leading-tight">{student.name}</h3>
            <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs text-white/75">
              {student.class_name && (
                <span className="px-2.5 py-0.5 rounded-full bg-white/10 font-medium">{student.class_name}</span>
              )}
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-medium ${
                  hasPriority
                    ? 'bg-gold-500/20 text-gold-300 border border-gold-400/30'
                    : 'bg-white/10 text-white/85'
                }`}
              >
                {hasPriority && unified && <Star className="w-3 h-3 fill-current" />}
                <span>
                  {student.pre_confirmed
                    ? unified
                      ? 'Prioridade • Presença Confirmada'
                      : 'Presença Confirmada'
                    : student.priority_boost
                    ? 'Prioridade Especial'
                    : 'Cadastro no Dia'}
                </span>
              </span>
              <span className="font-mono text-[11px] text-white/55">#{student.code}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Corpo com Localização + Status + QR Code */}
      <div className={`p-6 ${compact ? 'space-y-4' : 'space-y-6'}`}>
        {/* Banner de Status Dinâmico */}
        {student.status === 'called' && (
          <div className="rounded-2xl p-4 gold-gradient text-navy-950 flex items-center gap-3 shadow-gold">
            <CheckCircle2 className="w-6 h-6 shrink-0" />
            <div>
              <p className="font-bold text-sm">É a sua vez! Sua mesa está disponível agora.</p>
              <p className="text-xs opacity-90">
                Dirija-se ao {room?.name ?? 'Pátio'} • <strong>{table?.name}</strong>
                {table && table.seat_count > 1 && student.seat_number ? ` (Cadeira ${student.seat_number})` : ''}. O
                tempo só começa quando o professor confirmar que o aluno sentou.
              </p>
            </div>
          </div>
        )}

        {/* Aviso Transparente de Política de Prioridade na Lista de Espera */}
        {student.status === 'waiting' && unified && (
          <div className="rounded-2xl p-4 bg-amber-50/90 border border-amber-300/70 flex items-start gap-3">
            <Info className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed text-amber-950">
              <p className="font-bold text-navy-900">
                Você está na Fila de Espera ({estimate.queuePosition}º lugar)
              </p>
              <p className="mt-1">
                <strong>Política de prioridade:</strong> alunos que confirmaram presença previamente têm prioridade na
                fila de espera. Por isso, <strong>a posição e o tempo estimado podem variar</strong> conforme a chegada
                de novos alunos confirmados.
              </p>
              <p className="mt-1 text-amber-900/80">
                Assim que qualquer mesa do {room?.name ?? 'Pátio'} liberar na sua vez, esta tela avisará automaticamente
                qual mesa dirigir-se.
              </p>
            </div>
          </div>
        )}

        {student.status === 'pre_seated' && (
          <div className="rounded-2xl p-4 bg-navy-900/5 border border-navy-900/10 flex items-start gap-3">
            <Sparkles className="w-5 h-5 text-gold-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-sm text-navy-900">Cadeira garantida para a 1ª rodada!</p>
              <p className="text-xs text-obsidian/70 mt-0.5">
                Os autógrafos ainda vão começar oficialmente. Quando a coordenação iniciar, todos os cronômetros
                começam juntos com <strong>+{settings.initial_bonus_minutes} min extras</strong> para acomodação.
              </p>
            </div>
          </div>
        )}

        {student.status === 'seated' && (
          <div className="rounded-2xl p-4 bg-navy-900 text-white">
            <p className="text-xs uppercase tracking-wider text-gold-300 font-semibold mb-2">
              Tempo restante na mesa
            </p>
            <CountdownBadge student={student} nowMs={nowMs} dark size="lg" />
          </div>
        )}

        {student.status === 'finished' && (
          <div className="rounded-2xl p-4 bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center gap-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
            <div>
              <p className="font-semibold text-sm">Sessão de autógrafos concluída!</p>
              <p className="text-xs text-emerald-800/80">
                Obrigado por celebrar esse momento especial conosco.
              </p>
            </div>
          </div>
        )}

        {/* Grid de Localização (adaptado ao modo Pátio Único ou 2 Andares) */}
        <div className="grid grid-cols-2 gap-3">
          {unified ? (
            <>
              <div className="rounded-2xl bg-surface p-3.5 border border-navy-900/5">
                <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-obsidian/55 font-semibold">
                  <MapPin className="w-3.5 h-3.5 text-gold-600" />
                  <span>Local</span>
                </div>
                <p className="text-base font-bold text-navy-900 mt-1 truncate">{room?.name ?? 'Pátio'}</p>
              </div>

              <div className="rounded-2xl bg-surface p-3.5 border border-navy-900/5">
                <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-obsidian/55 font-semibold">
                  <Star className="w-3.5 h-3.5 text-gold-600" />
                  <span>Categoria na Fila</span>
                </div>
                <p className="text-base font-bold text-navy-900 mt-1">
                  {hasPriority ? 'Prioridade' : 'Ordem de Chegada'}
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="rounded-2xl bg-surface p-3.5 border border-navy-900/5">
                <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-obsidian/55 font-semibold">
                  <Layers className="w-3.5 h-3.5 text-gold-600" />
                  <span>Andar</span>
                </div>
                <p className="text-base font-bold text-navy-900 mt-1">
                  {room ? floorLabel(room.floor) : floorLabel(student.target_floor)}
                </p>
              </div>

              <div className="rounded-2xl bg-surface p-3.5 border border-navy-900/5">
                <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-obsidian/55 font-semibold">
                  <MapPin className="w-3.5 h-3.5 text-gold-600" />
                  <span>Sala</span>
                </div>
                <p className="text-base font-bold text-navy-900 mt-1 truncate">{room?.name ?? 'A definir'}</p>
              </div>
            </>
          )}

          <div className="rounded-2xl bg-surface p-3.5 border border-navy-900/5">
            <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-obsidian/55 font-semibold">
              <Armchair className="w-3.5 h-3.5 text-gold-600" />
              <span>Mesa / Posição</span>
            </div>
            <p className="text-base font-bold text-navy-900 mt-1">
              {table ? (
                <>
                  {table.name}
                  {table.seat_count > 1 && student.seat_number && (
                    <span className="text-gold-600 font-semibold"> • Cad. {student.seat_number}</span>
                  )}
                </>
              ) : estimate.queuePosition ? (
                <span>
                  Fila Única <span className="text-gold-600 font-semibold">• {estimate.queuePosition}º</span>
                </span>
              ) : (
                'A definir'
              )}
            </p>
          </div>

          <div className="rounded-2xl bg-surface p-3.5 border border-navy-900/5">
            <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-obsidian/55 font-semibold">
              <Clock className="w-3.5 h-3.5 text-gold-600" />
              <span>Espera estimada</span>
            </div>
            <p className="text-base font-bold text-navy-900 mt-1 tabular-nums">
              {student.status === 'finished'
                ? 'Concluído'
                : student.status === 'seated'
                ? 'Na mesa'
                : student.status === 'pre_seated'
                ? '1ª rodada'
                : student.status === 'called'
                ? 'Agora mesmo'
                : estimate.beforeEventStart
                ? `${formatWaitDuration(estimate.waitSeconds)} após início`
                : formatWaitDuration(estimate.waitSeconds)}
            </p>
          </div>
        </div>

        {/* QR Code para levar no celular */}
        {showQr && (
          <div className="pt-4 border-t border-dashed border-navy-900/15 flex flex-col sm:flex-row items-center gap-5">
            <div className="p-3.5 rounded-2xl bg-white border-2 border-navy-900/10 shadow-apple shrink-0">
              <QRCodeSVG
                value={liveUrl}
                size={compact ? 128 : 156}
                bgColor="#FFFFFF"
                fgColor="#0A1628"
                level="M"
              />
            </div>

            <div className="text-center sm:text-left space-y-2 flex-1">
              <p className="text-sm font-bold text-navy-900">Escaneie o QR Code com seu celular</p>
              <p className="text-xs text-obsidian/65 leading-relaxed">
                Acompanhe o andar, sala, mesa e o tempo de espera em tempo real. Você será avisado na tela assim que
                chegar a vez do aluno.
              </p>
              {onOpenLivePass && (
                <button
                  type="button"
                  onClick={onOpenLivePass}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy-900 hover:text-gold-600 transition pt-1"
                >
                  <span>Abrir cartão ao vivo neste aparelho</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
