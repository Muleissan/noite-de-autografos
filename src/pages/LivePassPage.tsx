import React, { useEffect, useRef } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Wifi, Sparkles, RefreshCw } from 'lucide-react';
import { useEvent } from '../store/EventContext';
import { StudentTicketCard } from '../components/StudentTicketCard';
import { playGentleChime } from '../lib/time';

export const LivePassPage: React.FC = () => {
  const { code } = useParams<{ code: string }>();
  const { snapshot, nowMs, connectionMode, refreshNow } = useEvent();

  const student = snapshot.students.find((s) => s.code.toLowerCase() === (code || '').toLowerCase()) ?? null;
  const prevStatusRef = useRef<string | null>(null);

  // Alerta o celular do pai com vibração e chime suave no instante em que for chamado!
  useEffect(() => {
    if (!student) return;
    if (prevStatusRef.current && prevStatusRef.current !== 'called' && student.status === 'called') {
      playGentleChime('call');
      if ('vibrate' in navigator) {
        try {
          navigator.vibrate([200, 100, 200]);
        } catch {
          // ignore
        }
      }
    }
    prevStatusRef.current = student.status;
  }, [student]);

  return (
    <div className="min-h-screen bg-surface pb-12">
      <div className="navy-gradient text-white px-4 pt-6 pb-16">
        <div className="max-w-lg mx-auto flex items-center justify-between gap-2">
          <Link
            to="/checkin"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-white/80 hover:text-white transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Outro aluno</span>
          </Link>

          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 text-[11px] font-semibold text-gold-300">
            <Wifi className="w-3 h-3" />
            <span>{connectionMode === 'local_sync' ? 'Ao vivo (Local)' : 'Ao vivo'}</span>
          </div>
        </div>

        <div className="max-w-lg mx-auto text-center mt-5">
          <div className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.2em] text-gold-300 font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Cartão de Acompanhamento</span>
          </div>
          <h1 className="text-2xl font-bold mt-1">{snapshot.settings.event_name}</h1>
        </div>
      </div>

      <div className="max-w-lg mx-auto px-4 -mt-10 space-y-4">
        {student ? (
          <>
            <StudentTicketCard
              student={student}
              rooms={snapshot.rooms}
              tables={snapshot.tables}
              students={snapshot.students}
              settings={snapshot.settings}
              nowMs={nowMs}
              showQr={false}
            />

            <div className="flex items-center justify-between gap-3 px-2 text-xs text-obsidian/60">
              <span>Esta tela atualiza sozinha em tempo real.</span>
              <button
                type="button"
                onClick={() => void refreshNow()}
                className="inline-flex items-center gap-1 font-semibold text-navy-900 hover:text-gold-600 transition"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Atualizar</span>
              </button>
            </div>
          </>
        ) : (
          <div className="bg-white rounded-3xl p-8 text-center shadow-apple-lg border border-navy-900/10 space-y-4">
            <h2 className="text-xl font-bold text-navy-900">Cartão não encontrado</h2>
            <p className="text-sm text-obsidian/65">
              Não encontramos nenhum aluno com o código <span className="font-mono font-semibold">{code}</span>.
              Pesquise pelo nome do aluno na tela inicial para gerar o cartão novamente.
            </p>
            <Link
              to="/checkin"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-navy-900 text-white text-sm font-semibold"
            >
              <ArrowLeft className="w-4 h-4 text-gold-400" />
              <span>Ir para a busca de alunos</span>
            </Link>
          </div>
        )}
      </div>
    </div>
  );
};
