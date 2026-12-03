import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Sparkles,
  Users,
  Monitor,
  Shield,
  ChevronRight,
  ChevronLeft,
  RotateCcw,
  Search,
  CheckCircle2,
  Play,
  LogOut,
  Plus,
  ArrowRightLeft,
  Undo2,
  Layers,
  Clock,
  UserPlus,
  BookOpen,
} from 'lucide-react';
import { createTutorialSandboxSnapshot } from '../lib/sampleData';
import {
  engineCheckInOrRegister,
  engineConfirmSeated,
  engineFinishSession,
  engineMoveStudent,
  engineResetOrAdjustTimer,
  engineRevertEventStart,
  engineStartEventGlobal,
  engineUndoLog,
} from '../store/localEngine';
import { floorLabel, searchStudentsFuzzy } from '../lib/allocation';
import type { EventSnapshot } from '../types/event';
import { StudentTicketCard } from '../components/StudentTicketCard';
import { CountdownBadge } from '../components/CountdownBadge';

type StepId = 0 | 1 | 2 | 3;

const STEPS: Array<{
  id: StepId;
  badge: string;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 0,
    badge: 'Parte 1 de 4',
    title: 'Como o Evento Funciona',
    subtitle: 'Fluxo geral, separação de andares e Start Global (+5 min)',
    icon: BookOpen,
  },
  {
    id: 1,
    badge: 'Parte 2 de 4',
    title: 'Visão dos Pais',
    subtitle: 'Busca tolerante a erros, cadastro no dia e QR Code ao vivo',
    icon: Users,
  },
  {
    id: 2,
    badge: 'Parte 3 de 4',
    title: 'Visão dos Professores & TVs',
    subtitle: 'Painel da sala, controle no celular e regra de confirmação de cadeira',
    icon: Monitor,
  },
  {
    id: 3,
    badge: 'Parte 4 de 4',
    title: 'Visão dos Administradores',
    subtitle: 'Start Global, mover andares manualmente e desfazer erros (Undo)',
    icon: Shield,
  },
];

export const PresentationPage: React.FC = () => {
  const [step, setStep] = useState<StepId>(0);
  const [sim, setSim] = useState<EventSnapshot>(() => createTutorialSandboxSnapshot());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [bannerNote, setBannerNote] = useState<string>('Ambiente de simulação isolado — teste à vontade sem alterar o evento real!');

  // Estado da simulação da Parte 2 (Pais)
  const [parentQuery, setParentQuery] = useState('');
  const [parentSelectedId, setParentSelectedId] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const resetSandbox = () => {
    setSim(createTutorialSandboxSnapshot());
    setParentQuery('');
    setParentSelectedId(null);
    setBannerNote('Simulação reiniciada com dados de demonstração limpos!');
  };

  const parentMatches = useMemo(() => searchStudentsFuzzy(sim.students, parentQuery, 5), [sim.students, parentQuery]);
  const parentSelected = useMemo(
    () => (parentSelectedId ? sim.students.find((s) => s.id === parentSelectedId) ?? null : null),
    [parentSelectedId, sim.students]
  );

  // Mesa principal da simulação da Parte 3 (Sala Monteiro Lobato - Mesa 1)
  const simRoom1 = sim.rooms[0];
  const simTable1 = sim.tables[0];
  const simTable1Seated = sim.students.filter(
    (s) => s.table_id === simTable1.id && (s.status === 'pre_seated' || s.status === 'called' || s.status === 'seated')
  );
  const simTable1Queue = sim.students
    .filter((s) => s.table_id === simTable1.id && s.status === 'waiting')
    .sort((a, b) => (a.queue_order ?? 0) - (b.queue_order ?? 0));

  const handleSimCheckInExisting = (studentId: string) => {
    const res = engineCheckInOrRegister(sim, { studentId, actor: 'Simulação Pais' });
    setSim(res.snapshot);
    setParentSelectedId(res.student.id);
    setBannerNote(
      res.alreadyCheckedIn
        ? `Reconsulta: ${res.student.name} já estava registrado — QR Code reexibido sem duplicar!`
        : `Check-in confirmado! ${res.student.name} alocado automaticamente no ${floorLabel(res.student.target_floor)}.`
    );
  };

  const handleSimRegisterNew = (name: string) => {
    const res = engineCheckInOrRegister(sim, { name, className: '3º Ano (Avulso)', actor: 'Simulação Pais' });
    setSim(res.snapshot);
    setParentSelectedId(res.student.id);
    setBannerNote(`Cadastro na hora! ${res.student.name} foi automaticamente para o Andar Superior.`);
  };

  const handleSimStartGlobal = () => {
    const res = engineStartEventGlobal(sim, 'Coordenação (Simulação)');
    setSim(res.snapshot);
    setBannerNote(
      `Start Global disparado! ${res.count} aluno(s) começaram juntos com 25:00 (20 min + 5 min de acomodação).`
    );
  };

  const handleSimRevertStart = () => {
    setSim(engineRevertEventStart(sim, 'Coordenação (Simulação)'));
    setBannerNote('Start Global revertido! Todos os timers da 1ª rodada voltaram ao estado de Pré-Abertura.');
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] pb-16">
      {/* Cabeçalho Apple Keynote */}
      <div className="navy-gradient text-white px-4 sm:px-6 pt-7 pb-10">
        <div className="max-w-6xl mx-auto space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-gold-500/20 border border-gold-400/35 text-gold-300 text-xs font-semibold">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Apresentação & Treinamento Interativo da Equipe</span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-bold tracking-tight mt-2">
                Guia Prático — Noite de Autógrafos
              </h1>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={resetSandbox}
                className="px-4 py-2.5 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold flex items-center gap-1.5 transition"
              >
                <RotateCcw className="w-3.5 h-3.5 text-gold-300" />
                <span>Reiniciar Simulação</span>
              </button>
              <Link
                to="/admin"
                className="px-4 py-2.5 rounded-2xl gold-gradient text-navy-950 text-xs font-bold shadow-gold transition"
              >
                Ir para o Sistema Real
              </Link>
            </div>
          </div>

          {/* Navegação dos 4 Capítulos */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {STEPS.map((s) => {
              const Icon = s.icon;
              const active = step === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStep(s.id)}
                  className={`text-left p-4 rounded-2xl border transition ${
                    active
                      ? 'bg-white text-navy-900 border-white shadow-apple-lg'
                      : 'bg-white/5 text-white/80 border-white/10 hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[10px] font-bold uppercase tracking-widest ${
                        active ? 'text-gold-600' : 'text-gold-300/80'
                      }`}
                    >
                      {s.badge}
                    </span>
                    <Icon className={`w-4 h-4 ${active ? 'text-navy-900' : 'text-white/50'}`} />
                  </div>
                  <p className="font-bold text-sm mt-1">{s.title}</p>
                  <p className={`text-[11px] mt-0.5 line-clamp-2 ${active ? 'text-obsidian/65' : 'text-white/55'}`}>
                    {s.subtitle}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Barra de Feedback da Simulação */}
          <div className="rounded-2xl bg-white/8 border border-white/12 px-4 py-2.5 flex items-center gap-2.5 text-xs text-gold-200">
            <span className="w-2 h-2 rounded-full bg-gold-400 shrink-0 animate-pulse" />
            <span>{bannerNote}</span>
          </div>
        </div>
      </div>

      {/* Conteúdo do Capítulo Ativo */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 mt-8 space-y-6">
        {/* =============================================================== */}
        {/* PARTE 1: VISÃO GERAL & REGRAS DO EVENTO                         */}
        {/* =============================================================== */}
        {step === 0 && (
          <div className="space-y-6 animate-fade-in">
            <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white rounded-3xl p-6 shadow-apple border border-navy-900/8 space-y-3">
                <div className="w-11 h-11 rounded-2xl bg-navy-900 text-gold-400 flex items-center justify-center">
                  <Layers className="w-5 h-5" />
                </div>
                <h3 className="font-bold text-navy-900">1. Divisão por Andares</h3>
                <p className="text-xs text-obsidian/70 leading-relaxed">
                  <strong>Andar Inferior:</strong> alunos com presença confirmada previamente.
                  <br />
                  <strong>Andar Superior:</strong> alunos cadastrados na hora.
                  <br />
                  <em>Exceções podem ser movidas pelo Admin a qualquer momento.</em>
                </p>
              </div>

              <div className="bg-white rounded-3xl p-6 shadow-apple border border-navy-900/8 space-y-3">
                <div className="w-11 h-11 rounded-2xl gold-gradient text-navy-950 flex items-center justify-center">
                  <Play className="w-5 h-5 fill-current" />
                </div>
                <h3 className="font-bold text-navy-900">2. Pré-Abertura & Start Global</h3>
                <p className="text-xs text-obsidian/70 leading-relaxed">
                  Na chegada, os alunos já garantem cadeira ou fila, mas <strong>nenhum timer roda ainda</strong>.
                  Quando a coordenação clicar em <strong>Iniciar Autógrafos</strong>, todos da 1ª rodada começam juntos
                  com <strong>25 min (20m + 5m extras)</strong>.
                </p>
              </div>

              <div className="bg-white rounded-3xl p-6 shadow-apple border border-navy-900/8 space-y-3">
                <div className="w-11 h-11 rounded-2xl bg-navy-900 text-gold-400 flex items-center justify-center">
                  <Clock className="w-5 h-5" />
                </div>
                <h3 className="font-bold text-navy-900">3. Fila Inteligente & QR Code</h3>
                <p className="text-xs text-obsidian/70 leading-relaxed">
                  Quando todas as cadeiras do andar lotam, o sistema calcula a <strong>mesa com menor espera</strong>{' '}
                  (mesmo com mesas de tamanhos diferentes) e dá um <strong>QR Code ao vivo</strong> para os pais
                  acompanharem.
                </p>
              </div>

              <div className="bg-white rounded-3xl p-6 shadow-apple border border-navy-900/8 space-y-3">
                <div className="w-11 h-11 rounded-2xl bg-navy-900 text-gold-400 flex items-center justify-center">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <h3 className="font-bold text-navy-900">4. Troca Justa na Cadeira</h3>
                <p className="text-xs text-obsidian/70 leading-relaxed">
                  Ao encerrar um aluno (no tempo ou antes), o próximo da fila é chamado, mas o timer de{' '}
                  <strong>20 min só começa</strong> quando o professor confirmar que o novo aluno realmente sentou!
                </p>
              </div>
            </div>

            <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-apple border border-navy-900/8 flex flex-col md:flex-row items-center justify-between gap-6">
              <div className="space-y-2 max-w-2xl">
                <h3 className="text-xl font-bold text-navy-900">Pronto para ver funcionando na prática?</h3>
                <p className="text-sm text-obsidian/70">
                  Nas próximas 3 etapas você poderá clicar e testar ao vivo exatamente o que os <strong>Pais</strong>,
                  os <strong>Professores</strong> e os <strong>Administradores</strong> verão amanhã — tudo em tempo
                  real.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-6 py-4 rounded-2xl bg-navy-900 hover:bg-navy-800 text-white font-bold text-sm flex items-center gap-2 shrink-0 shadow-apple transition"
              >
                <span>Começar Simulação dos Pais</span>
                <ChevronRight className="w-4 h-4 text-gold-400" />
              </button>
            </div>
          </div>
        )}

        {/* =============================================================== */}
        {/* PARTE 2: SIMULAÇÃO AO VIVO — VISÃO DOS PAIS                     */}
        {/* =============================================================== */}
        {step === 1 && (
          <div className="grid lg:grid-cols-12 gap-6 animate-fade-in">
            <div className="lg:col-span-5 space-y-4">
              <div className="bg-white rounded-3xl p-6 shadow-apple border border-navy-900/8 space-y-4">
                <span className="text-xs font-bold uppercase tracking-wider text-gold-600">
                  Roteiro para mostrar à equipe
                </span>
                <h2 className="text-xl font-bold text-navy-900">Como os Pais usam na chegada</h2>
                <ul className="space-y-2.5 text-xs text-obsidian/75 leading-relaxed">
                  <li>
                    <strong>1. Busca à prova de erros:</strong> mesmo se o pai digitar errado (ex: <em>"Gabrriel"</em>{' '}
                    ou <em>"Enrique"</em>), o sistema sugere o aluno correto da lista.
                  </li>
                  <li>
                    <strong>2. Alocação automática:</strong> confirmados vão para o <strong>Andar Inferior</strong>;
                    novos cadastros vão para o <strong>Andar Superior</strong>.
                  </li>
                  <li>
                    <strong>3. QR Code no bolso:</strong> após confirmar, o pai escaneia o QR Code para acompanhar a
                    sala, mesa e espera ao vivo. Se perder a tela, basta pesquisar o nome novamente!
                  </li>
                </ul>

                <div className="pt-2 border-t border-navy-900/8 space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-obsidian/50">
                    Testes rápidos em 1 clique:
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setParentSelectedId(null);
                      setParentQuery('Gabrriel');
                      setBannerNote('Veja! Mesmo digitando "Gabrriel" com dois R, o sistema encontrou "Gabriel Oliveira Santos".');
                    }}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-surface hover:bg-navy-900/8 text-xs font-semibold text-navy-900 transition"
                  >
                    1. Simular erro de digitação: "Gabrriel"
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSimRegisterNew('Lucas Avulso Mendes')}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-surface hover:bg-navy-900/8 text-xs font-semibold text-navy-900 transition"
                  >
                    2. Simular cadastro na hora (→ Andar Superior)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setParentSelectedId(null);
                      setParentQuery('Sofia');
                      setBannerNote('Sofia já fez check-in! Clicar nela reexibe o QR Code sem duplicar o cadastro.');
                    }}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-surface hover:bg-navy-900/8 text-xs font-semibold text-navy-900 transition"
                  >
                    3. Simular reconsulta de QR Code ("Sofia")
                  </button>
                </div>
              </div>
            </div>

            {/* Simulador Real da Tela dos Pais */}
            <div className="lg:col-span-7">
              {parentSelected ? (
                <div className="space-y-3">
                  <StudentTicketCard
                    student={parentSelected}
                    rooms={sim.rooms}
                    tables={sim.tables}
                    students={sim.students}
                    settings={sim.settings}
                    nowMs={nowMs}
                    showQr
                    compact
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setParentSelectedId(null);
                      setParentQuery('');
                    }}
                    className="px-5 py-3 rounded-2xl bg-navy-900 text-white text-xs font-bold"
                  >
                    Voltar para a busca do simulador
                  </button>
                </div>
              ) : (
                <div className="bg-white rounded-3xl p-6 shadow-apple-lg border border-navy-900/10 space-y-4">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-bold text-navy-900">Simulador: Tela dos Pais</p>
                    <span className="text-[11px] px-2.5 py-1 rounded-full bg-surface text-obsidian/60 font-semibold">
                      Interativo
                    </span>
                  </div>

                  <div className="relative">
                    <Search className="w-4 h-4 text-obsidian/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={parentQuery}
                      onChange={(e) => setParentQuery(e.target.value)}
                      placeholder='Experimente digitar "Gabrriel", "Enrique" ou "Sofia"...'
                      className="w-full pl-10 pr-4 py-3.5 rounded-2xl bg-surface border border-navy-900/15 focus:bg-white focus:border-navy-900 focus:outline-none text-sm font-medium"
                    />
                  </div>

                  {parentQuery.trim().length >= 2 ? (
                    <div className="space-y-2">
                      {parentMatches.map(({ student }) => (
                        <button
                          key={student.id}
                          type="button"
                          onClick={() => handleSimCheckInExisting(student.id)}
                          className="w-full text-left p-3.5 rounded-2xl border border-navy-900/10 hover:border-gold-500 flex items-center justify-between gap-3 transition"
                        >
                          <div>
                            <p className="font-bold text-sm text-navy-900">{student.name}</p>
                            <p className="text-xs text-obsidian/60">
                              {student.class_name} • {student.pre_confirmed ? 'Confirmado (Inferior)' : 'Avulso (Superior)'}
                            </p>
                          </div>
                          <span className="px-3 py-1.5 rounded-xl bg-navy-900 text-white text-xs font-semibold">
                            {student.status === 'registered' ? 'Confirmar Chegada' : 'Ver QR Code'}
                          </span>
                        </button>
                      ))}

                      <button
                        type="button"
                        onClick={() => handleSimRegisterNew(parentQuery.trim())}
                        className="w-full py-3 px-4 rounded-2xl border-2 border-dashed border-navy-900/20 hover:border-gold-500 text-xs font-bold text-navy-900 flex items-center justify-center gap-1.5 transition"
                      >
                        <UserPlus className="w-4 h-4 text-gold-600" />
                        <span>Cadastrar "{parentQuery.trim()}" na hora (Andar Superior)</span>
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-obsidian/55 text-center py-6">
                      Digite um nome acima ou clique em um dos testes rápidos à esquerda para demonstrar!
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* =============================================================== */}
        {/* PARTE 3: SIMULAÇÃO AO VIVO — TV DA SALA + CONTROLE PROFESSOR    */}
        {/* =============================================================== */}
        {step === 2 && (
          <div className="space-y-5 animate-fade-in">
            {sim.settings.event_status === 'pre_start' && (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-amber-950 font-medium">
                  <strong>Dica para demonstração:</strong> A simulação ainda está em <strong>Pré-Abertura</strong>.
                  Clique no botão ao lado para simular o <strong>Start Global (+5 min)</strong> e ver os cronômetros
                  começarem juntos na TV!
                </p>
                <button
                  type="button"
                  onClick={handleSimStartGlobal}
                  className="px-4 py-2.5 rounded-xl bg-navy-900 text-white text-xs font-bold flex items-center gap-1.5 shrink-0"
                >
                  <Play className="w-3.5 h-3.5 text-gold-400 fill-current" />
                  <span>Disparar Start Global (+5m)</span>
                </button>
              </div>
            )}

            <div className="grid lg:grid-cols-12 gap-6">
              {/* Mini TV da Sala (Modo Escuro Keynote) */}
              <div className="lg:col-span-7 navy-gradient text-white rounded-3xl p-6 shadow-apple-lg space-y-5">
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.2em] text-gold-300 font-semibold">
                      O que aparece na TV da Sala
                    </p>
                    <h3 className="text-xl font-bold mt-0.5">
                      {simRoom1.name} • {simTable1.name}
                    </h3>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-white/10 text-xs font-semibold text-gold-300">
                    {simTable1Queue.length} na fila
                  </span>
                </div>

                <div className="grid sm:grid-cols-3 gap-3">
                  {[1, 2, 3].map((seat) => {
                    const occ = simTable1Seated.find((s) => s.seat_number === seat);
                    return (
                      <div
                        key={seat}
                        className={`rounded-2xl p-4 border space-y-2.5 ${
                          occ?.status === 'called'
                            ? 'bg-gold-500/20 border-gold-400/60'
                            : 'bg-white/5 border-white/12'
                        }`}
                      >
                        <p className="text-[10px] uppercase tracking-widest text-gold-300 font-bold">
                          Cadeira {seat}
                        </p>
                        {occ ? (
                          <>
                            <p className="font-bold text-sm leading-snug">{occ.name}</p>
                            <CountdownBadge student={occ} nowMs={nowMs} dark size="sm" />
                          </>
                        ) : (
                          <p className="text-xs text-white/40 py-3">Livre</p>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="rounded-2xl bg-navy-950/60 border border-white/10 p-3.5">
                  <p className="text-[11px] uppercase tracking-wider text-gold-300 font-bold mb-2">
                    Próximos na Lista de Espera
                  </p>
                  {simTable1Queue.length === 0 ? (
                    <p className="text-xs text-white/45">Nenhum aluno aguardando nesta mesa.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {simTable1Queue.map((q, idx) => (
                        <span
                          key={q.id}
                          className="px-3 py-1.5 rounded-xl bg-gold-500/20 border border-gold-400/40 text-xs font-semibold"
                        >
                          {idx + 1}º {q.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Celular do Professor (Lado a Lado) */}
              <div className="lg:col-span-5 bg-white rounded-3xl p-6 shadow-apple border border-navy-900/10 space-y-4">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-gold-600">
                    Controle do Professor (Celular)
                  </span>
                  <h3 className="text-lg font-bold text-navy-900 mt-0.5">Teste os botões ao vivo</h3>
                  <p className="text-xs text-obsidian/65 mt-1">
                    Clique em <strong>Dispensar</strong> em uma aluna e observe na TV ao lado que a próxima da fila (
                    <em>Laura Beatriz</em>) assume a cadeira como <strong>Aguardando Sentar</strong> — sem iniciar o
                    relógio até você tocar em <strong>Confirmar que Sentou</strong>!
                  </p>
                </div>

                <div className="space-y-3">
                  {simTable1Seated.map((st) => (
                    <div key={st.id} className="rounded-2xl bg-surface p-3.5 border border-navy-900/8 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <p className="font-bold text-sm text-navy-900">
                          Cad. {st.seat_number} — {st.name}
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {(st.status === 'called' || st.status === 'pre_seated') && (
                          <button
                            type="button"
                            onClick={() => {
                              setSim(engineConfirmSeated(sim, st.id, 'Professor (Simulação)'));
                              setBannerNote(`Professor confirmou que ${st.name} sentou — timer de 20:00 iniciado na TV!`);
                            }}
                            className="flex-1 py-2 px-3 rounded-xl bg-navy-900 text-white text-xs font-bold flex items-center justify-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-gold-400" />
                            <span>Confirmar que Sentou</span>
                          </button>
                        )}

                        {st.status === 'seated' && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setSim(engineFinishSession(sim, st.id, 'Professor (Simulação)'));
                                setBannerNote(
                                  `${st.name} dispensada! Próxima da fila chamada em modo "Aguardando Sentar" (timer pausado).`
                                );
                              }}
                              className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-1"
                            >
                              <LogOut className="w-3.5 h-3.5" />
                              <span>Dispensar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSim(engineResetOrAdjustTimer(sim, st.id, 'reset', 20, 'Professor (Simulação)'));
                                setBannerNote(`Tempo de ${st.name} resetado para 20:00!`);
                              }}
                              className="py-2 px-2.5 rounded-xl bg-white border border-navy-900/15 text-xs font-semibold"
                            >
                              Resetar
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSim(engineResetOrAdjustTimer(sim, st.id, 'add_minutes', 5, 'Professor (Simulação)'));
                                setBannerNote(`+5 minutos adicionados para ${st.name}!`);
                              }}
                              className="py-2 px-2.5 rounded-xl bg-white border border-navy-900/15 text-xs font-semibold flex items-center gap-0.5"
                            >
                              <Plus className="w-3 h-3" />
                              <span>5m</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* =============================================================== */}
        {/* PARTE 4: SIMULAÇÃO AO VIVO — ADMINISTRAÇÃO & UNDO               */}
        {/* =============================================================== */}
        {step === 3 && (
          <div className="grid lg:grid-cols-2 gap-6 animate-fade-in">
            <div className="bg-white rounded-3xl p-6 shadow-apple border border-navy-900/8 space-y-5">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-gold-600">
                  Superpoderes da Coordenação
                </span>
                <h2 className="text-xl font-bold text-navy-900 mt-0.5">Controle Total & À Prova de Erros</h2>
                <p className="text-xs text-obsidian/65 mt-1">
                  Demonstre para a equipe como o painel administrativo resolve qualquer imprevisto no dia do evento:
                </p>
              </div>

              <div className="space-y-3">
                <div className="p-4 rounded-2xl bg-surface border border-navy-900/8 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-navy-900">1. Start Global (+5 min)</p>
                    <p className="text-xs text-obsidian/65">
                      Inicia todos os primeiros timers juntos — e pode ser revertido se clicado antes da hora.
                    </p>
                  </div>
                  {sim.settings.event_status === 'pre_start' ? (
                    <button
                      type="button"
                      onClick={handleSimStartGlobal}
                      className="px-4 py-2.5 rounded-xl gold-gradient text-navy-950 text-xs font-bold shrink-0"
                    >
                      Testar Start
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleSimRevertStart}
                      className="px-4 py-2.5 rounded-xl bg-navy-900 text-white text-xs font-bold shrink-0"
                    >
                      Reverter Start
                    </button>
                  )}
                </div>

                <div className="p-4 rounded-2xl bg-surface border border-navy-900/8 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-navy-900">2. Exceção de Andar Manual</p>
                    <p className="text-xs text-obsidian/65">
                      Mover <strong>Arthur Mendes</strong> (Avulso no Andar Superior) manualmente para o{' '}
                      <strong>Andar Inferior</strong>.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSim(engineMoveStudent(sim, 'sim-s5', { targetFloor: 'lower' }, 'Admin (Simulação)'));
                      setBannerNote('Arthur Mendes foi movido manualmente para o Andar Inferior! Veja o Undo ao lado.');
                    }}
                    className="px-4 py-2.5 rounded-xl bg-navy-900 text-white text-xs font-bold flex items-center gap-1.5 shrink-0"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5 text-gold-400" />
                    <span>Mover</span>
                  </button>
                </div>

                <div className="p-4 rounded-2xl bg-navy-900 text-white space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-gold-300">
                    Resumo dos Acessos para a Equipe
                  </p>
                  <div className="grid sm:grid-cols-2 gap-2 text-xs text-white/85 pt-1">
                    <div>
                      <strong>Pais / Recepção:</strong> Página Inicial (<code>/</code>)
                    </div>
                    <div>
                      <strong>TVs & Professores:</strong> Menu Salas (<code>/salas</code>)
                    </div>
                    <div>
                      <strong>PIN Professor padrão:</strong> <code className="text-gold-300">1234</code>
                    </div>
                    <div>
                      <strong>PIN Admin padrão:</strong> <code className="text-gold-300">2026</code>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Histórico Vivo com Undo */}
            <div className="bg-white rounded-3xl p-6 shadow-apple border border-navy-900/8 space-y-4">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-gold-600">
                  Rede de Segurança em Tempo Real
                </span>
                <h3 className="text-lg font-bold text-navy-900 mt-0.5">Histórico com Botão "Desfazer"</h3>
                <p className="text-xs text-obsidian/65 mt-0.5">
                  Cada ação feita durante esta apresentação aparece abaixo. Clique em <strong>Desfazer</strong> para
                  mostrar à equipe como erros são revertidos em 1 segundo!
                </p>
              </div>

              <div className="divide-y divide-navy-900/8 max-h-80 overflow-y-auto">
                {sim.auditLogs.length === 0 ? (
                  <p className="py-10 text-center text-xs text-obsidian/55">
                    Clique nos botões ao lado (Start Global ou Mover) para gerar ações reversíveis aqui!
                  </p>
                ) : (
                  sim.auditLogs.map((log) => (
                    <div key={log.id} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className={`text-xs font-semibold ${log.reverted ? 'line-through text-obsidian/40' : 'text-navy-900'}`}>
                          {log.summary}
                        </p>
                        <p className="text-[11px] text-obsidian/50">{log.actor}</p>
                      </div>
                      {log.reversible && !log.reverted && (
                        <button
                          type="button"
                          onClick={() => {
                            setSim(engineUndoLog(sim, log.id, 'Admin (Simulação)'));
                            setBannerNote(`Ação desfeita com sucesso! O estado anterior foi restaurado.`);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold inline-flex items-center gap-1 shrink-0"
                        >
                          <Undo2 className="w-3.5 h-3.5" />
                          <span>Desfazer</span>
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* Rodapé de Navegação entre Capítulos */}
        <div className="flex items-center justify-between pt-4 border-t border-navy-900/8">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1) as StepId)}
            className="px-4 py-2.5 rounded-2xl bg-white border border-navy-900/10 disabled:opacity-40 text-xs sm:text-sm font-semibold text-navy-900 flex items-center gap-1.5 transition"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Capítulo Anterior</span>
          </button>

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(3, s + 1) as StepId)}
              className="px-5 py-2.5 rounded-2xl bg-navy-900 hover:bg-navy-800 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-apple transition"
            >
              <span>Próximo Capítulo</span>
              <ChevronRight className="w-4 h-4 text-gold-400" />
            </button>
          ) : (
            <Link
              to="/admin"
              className="px-5 py-2.5 rounded-2xl gold-gradient text-navy-950 text-xs sm:text-sm font-bold shadow-gold transition"
            >
              Concluir Tutorial & Abrir Admin
            </Link>
          )}
        </div>
      </div>
    </div>
  );
};
