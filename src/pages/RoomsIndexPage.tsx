import React from 'react';
import { Link } from 'react-router-dom';
import { Monitor, Smartphone, Users, Clock, Layers, Star } from 'lucide-react';
import { useEvent } from '../store/EventContext';
import { getUnifiedWaitingQueue, isUnifiedPriorityMode } from '../lib/allocation';
import type { FloorType } from '../types/event';

export const RoomsIndexPage: React.FC = () => {
  const { snapshot } = useEvent();
  const unified = isUnifiedPriorityMode(snapshot.settings);
  const unifiedQueue = unified ? getUnifiedWaitingQueue(snapshot.students, snapshot.settings) : [];

  const renderFloor = (floor: FloorType, title: string, subtitle: string, muted = false) => {
    const rooms = snapshot.rooms
      .filter((r) => r.floor === floor && r.active)
      .sort((a, b) => a.display_order - b.display_order);

    return (
      <section className={`space-y-4 ${muted ? 'opacity-65' : ''}`}>
        <div className="flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-2xl flex items-center justify-center ${
              floor === 'lower' ? 'bg-navy-900 text-gold-400' : 'bg-gold-500/15 text-gold-600'
            }`}
          >
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-navy-900 tracking-tight">{title}</h2>
            <p className="text-xs text-obsidian/60">{subtitle}</p>
          </div>
        </div>

        <div className="grid md:grid-cols-2 gap-4">
          {rooms.map((room) => {
            const roomTables = snapshot.tables.filter((t) => t.room_id === room.id && t.active);
            const tableIds = new Set(roomTables.map((t) => t.id));
            const totalSeats = roomTables.reduce((acc, t) => acc + t.seat_count, 0);
            const seated = snapshot.students.filter(
              (s) =>
                s.table_id &&
                tableIds.has(s.table_id) &&
                (s.status === 'seated' || s.status === 'called' || s.status === 'pre_seated')
            ).length;
            const waiting =
              unified && floor === 'lower'
                ? unifiedQueue.length
                : snapshot.students.filter(
                    (s) => s.table_id && tableIds.has(s.table_id) && s.status === 'waiting'
                  ).length;

            return (
              <div
                key={room.id}
                className="bg-white rounded-3xl p-6 shadow-apple border border-navy-900/8 flex flex-col justify-between gap-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-bold text-navy-900">{room.name}</h3>
                      <p className="text-xs text-obsidian/55 mt-0.5">
                        {roomTables.length} mesa(s) • {totalSeats} cadeira(s)
                      </p>
                    </div>
                    <span className="px-3 py-1 rounded-full bg-surface text-xs font-semibold text-navy-900 tabular-nums">
                      {seated}/{totalSeats} ocupadas
                    </span>
                  </div>

                  <div className="flex items-center gap-4 mt-4 text-xs text-obsidian/70">
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-gold-600" />
                      <strong>{seated}</strong> nas mesas
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-navy-700" />
                      <strong>{waiting}</strong> na fila de espera
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <Link
                    to={`/sala/${room.id}`}
                    className="py-3 px-4 rounded-2xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold flex items-center justify-center gap-2 transition shadow-apple"
                  >
                    <Monitor className="w-4 h-4 text-gold-400" />
                    <span>Tela da Sala (TV)</span>
                  </Link>
                  <Link
                    to={`/sala/${room.id}/controle`}
                    className="py-3 px-4 rounded-2xl bg-surface hover:bg-navy-900/10 text-navy-900 text-xs font-semibold flex items-center justify-center gap-2 transition"
                  >
                    <Smartphone className="w-4 h-4 text-gold-600" />
                    <span>Controle Professor</span>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-10">
      <div>
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl sm:text-3xl font-bold text-navy-900 tracking-tight">Salas & Telas de Exibição</h1>
          {unified && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gold-500/15 text-navy-900 border border-gold-500/40 text-xs font-bold">
              <Star className="w-3.5 h-3.5 text-gold-600 fill-current" />
              <span>Modo Pátio Único com Prioridade</span>
            </span>
          )}
        </div>
        <p className="text-sm text-obsidian/65 mt-1">
          Abra a <strong>Tela da Sala (TV)</strong> no projetor/televisão para mostrar todas as mesas simultaneamente
          sem scroll, e use o <strong>Controle Professor</strong> no celular ou tablet para gerenciar as cadeiras.
        </p>
      </div>

      {unified ? (
        <>
          {renderFloor(
            'lower',
            'Espaço Ativo — Pátio (Todos os Alunos)',
            'Todos os alunos são alocados aqui por ordem de chegada; confirmados têm prioridade na fila de espera.'
          )}
          {renderFloor(
            'upper',
            'Andar Superior (Pausado no Modo Pátio Único)',
            'Salas preservadas — você pode reativar a divisão de 2 andares a qualquer momento em Administração → Configurações.',
            true
          )}
        </>
      ) : (
        <>
          {renderFloor('lower', 'Andar Inferior', 'Destinado aos alunos com presença confirmada previamente')}
          {renderFloor('upper', 'Andar Superior', 'Destinado aos alunos cadastrados no dia do evento')}
        </>
      )}
    </div>
  );
};
