import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Sparkles,
  UserPlus,
  QrCode,
  CheckCircle2,
  ArrowLeft,
  MonitorSmartphone,
  Layers,
  X,
  AlertCircle,
  Lock,
} from 'lucide-react';
import { useEvent } from '../store/EventContext';
import { isUnifiedPriorityMode, searchStudentsFuzzy } from '../lib/allocation';
import type { Student } from '../types/event';
import { StudentTicketCard } from '../components/StudentTicketCard';
import { PinModal } from '../components/PinModal';
import { useToast } from '../components/ToastProvider';

interface CheckInPageProps {
  mobileSelfCheckIn?: boolean;
}

export const CheckInPage: React.FC<CheckInPageProps> = ({ mobileSelfCheckIn = false }) => {
  const { snapshot, nowMs, checkInOrRegister, totemMode, setTotemMode } = useEvent();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const unified = isUnifiedPriorityMode(snapshot.settings);
  const unifiedRoomName =
    snapshot.rooms.find((r) => r.floor === 'lower' && r.active)?.name ?? 'Pátio';

  const [query, setQuery] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [confirmCandidate, setConfirmCandidate] = useState<Student | null>(null);
  const [showRegisterForm, setShowRegisterForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newClass, setNewClass] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showExitTotemPin, setShowExitTotemPin] = useState(false);
  const [autoResetCountdown, setAutoResetCountdown] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedStudent = useMemo(
    () => (selectedStudentId ? snapshot.students.find((s) => s.id === selectedStudentId) ?? null : null),
    [selectedStudentId, snapshot.students]
  );

  const matches = useMemo(() => searchStudentsFuzzy(snapshot.students, query, 8), [snapshot.students, query]);

  // Reset automático no Modo Totem após exibir o QR Code
  useEffect(() => {
    if (!totemMode || !selectedStudent) {
      setAutoResetCountdown(null);
      return;
    }
    const total = Math.max(15, snapshot.settings.totem_auto_reset_seconds || 45);
    setAutoResetCountdown(total);

    const interval = window.setInterval(() => {
      setAutoResetCountdown((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          setSelectedStudentId(null);
          setQuery('');
          setShowRegisterForm(false);
          setConfirmCandidate(null);
          window.setTimeout(() => inputRef.current?.focus(), 80);
          return null;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [totemMode, selectedStudent, snapshot.settings.totem_auto_reset_seconds]);

  const handleResetToSearch = () => {
    setSelectedStudentId(null);
    setConfirmCandidate(null);
    setShowRegisterForm(false);
    setQuery('');
    setNewName('');
    setNewClass('');
    window.setTimeout(() => inputRef.current?.focus(), 60);
  };

  const handleSelectMatch = (student: Student) => {
    // Se já está registrado (check-in feito):
    // - No celular do pai (/checkin), vai direto para a tela ao vivo da fila/espera!
    // - No totem/recepção, abre o cartão + QR Code sem duplicar.
    if (student.status !== 'registered') {
      if (mobileSelfCheckIn) {
        navigate(`/a/${student.code}`);
        return;
      }
      setSelectedStudentId(student.id);
      setConfirmCandidate(null);
      setShowRegisterForm(false);
      return;
    }
    // Se ainda não fez check-in, pede 1 confirmação visual rápida (à prova de erro!)
    setConfirmCandidate(student);
    setShowRegisterForm(false);
  };

  const handleConfirmExistingCheckIn = async () => {
    if (!confirmCandidate || submitting) return;
    setSubmitting(true);
    try {
      const res = await checkInOrRegister({
        studentId: confirmCandidate.id,
        actor: mobileSelfCheckIn ? 'QR Celular Pais' : totemMode ? 'Totem Recepção' : 'Auto-checkin Pais',
      });
      setConfirmCandidate(null);
      showToast(
        res.alreadyCheckedIn
          ? `${res.student.name} já estava registrado — abrindo acompanhamento.`
          : `Chegada confirmada! Mesa alocada para ${res.student.name}.`
      );
      if (mobileSelfCheckIn) {
        navigate(`/a/${res.student.code}`);
        return;
      }
      setSelectedStudentId(res.student.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao confirmar chegada.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenRegisterForm = () => {
    setNewName(query.trim());
    setNewClass('');
    setConfirmCandidate(null);
    setShowRegisterForm(true);
  };

  const handleRegisterNewStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (clean.length < 3 || submitting) return;

    setSubmitting(true);
    try {
      const res = await checkInOrRegister({
        name: clean,
        className: newClass.trim(),
        actor: mobileSelfCheckIn ? 'QR Celular Pais' : totemMode ? 'Totem Recepção' : 'Cadastro Pais',
      });
      setShowRegisterForm(false);
      setNewName('');
      setNewClass('');
      showToast(
        unified
          ? `Aluno cadastrado e alocado no ${unifiedRoomName}!`
          : `Aluno cadastrado e alocado no Andar Superior!`
      );
      if (mobileSelfCheckIn) {
        navigate(`/a/${res.student.code}`);
        return;
      }
      setSelectedStudentId(res.student.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao cadastrar aluno.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] pb-16">
      {/* Banner elegante superior */}
      <div className="navy-gradient text-white pt-8 pb-20 px-4 relative overflow-hidden">
        <div className="absolute inset-0 opacity-20 pointer-events-none bg-[radial-gradient(circle_at_top_right,#D7B76E,transparent_45%)]" />
        <div className="max-w-2xl mx-auto text-center relative">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 border border-white/15 text-gold-300 text-xs font-semibold tracking-wide mb-4">
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {snapshot.settings.event_status === 'pre_start'
                ? 'Recepção Aberta • Autógrafos começam em breve'
                : 'Noite de Autógrafos em Andamento'}
            </span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight">
            Bem-vindos à {snapshot.settings.event_name}
          </h1>
          <p className="text-sm sm:text-base text-white/75 mt-2.5 max-w-lg mx-auto">
            Digite o nome do aluno para confirmar a chegada, cadastrar na hora ou consultar novamente o QR Code da
            mesa.
          </p>

          {/* Botão de ativação do Modo Totem (nunca aparece na tela mobile dos pais /checkin) */}
          {!totemMode && !mobileSelfCheckIn && (
            <div className="mt-5 flex justify-center">
              <button
                type="button"
                onClick={() => {
                  setTotemMode(true);
                  showToast('Modo Totem ativado! Abas da equipe ocultadas.');
                }}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-medium transition border bg-white/5 text-white/75 border-white/15 hover:bg-white/10"
              >
                <MonitorSmartphone className="w-3.5 h-3.5 text-gold-400" />
                <span>Ativar Modo Totem (Recepção)</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Área Principal */}
      <div className="max-w-2xl mx-auto px-4 -mt-12 relative z-10 space-y-5">
        {/* Caso esteja exibindo o Cartão + QR Code do Aluno */}
        {selectedStudent ? (
          <div className="space-y-4">
            <StudentTicketCard
              student={selectedStudent}
              rooms={snapshot.rooms}
              tables={snapshot.tables}
              students={snapshot.students}
              settings={snapshot.settings}
              nowMs={nowMs}
              showQr
              onOpenLivePass={() => navigate(`/a/${selectedStudent.code}`)}
            />

            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={handleResetToSearch}
                className="w-full sm:w-auto px-6 py-3.5 rounded-2xl bg-navy-900 hover:bg-navy-800 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-apple transition"
              >
                <ArrowLeft className="w-4 h-4 text-gold-400" />
                <span>{totemMode ? 'Concluir • Próxima Família' : 'Pesquisar outro aluno'}</span>
              </button>

              {autoResetCountdown !== null && (
                <p className="text-xs text-obsidian/60 font-medium tabular-nums">
                  Voltando para a tela inicial em <strong>{autoResetCountdown}s</strong>
                </p>
              )}
            </div>
          </div>
        ) : confirmCandidate ? (
          /* Etapa de confirmação à prova de falhas antes de alocar */
          <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-apple-lg border border-navy-900/10 animate-slide-up space-y-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-gold-600">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Confirmar Chegada</span>
                </span>
                <h2 className="text-2xl font-bold text-navy-900 mt-1">{confirmCandidate.name}</h2>
                <div className="flex flex-wrap gap-2 mt-2 text-xs">
                  {confirmCandidate.class_name && (
                    <span className="px-2.5 py-1 rounded-full bg-surface text-obsidian/80 font-medium">
                      Turma: {confirmCandidate.class_name}
                    </span>
                  )}
                  {confirmCandidate.guardian_name && (
                    <span className="px-2.5 py-1 rounded-full bg-surface text-obsidian/80 font-medium">
                      Responsável: {confirmCandidate.guardian_name}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmCandidate(null)}
                className="p-2 rounded-full hover:bg-surface text-obsidian/50 hover:text-obsidian transition"
                aria-label="Voltar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-2xl bg-surface p-4 border border-navy-900/8 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-navy-900 text-gold-400 flex items-center justify-center shrink-0">
                <Layers className="w-5 h-5" />
              </div>
              <div className="text-sm">
                <p className="font-semibold text-navy-900">
                  {unified
                    ? confirmCandidate.pre_confirmed
                      ? `Presença confirmada previamente → ${unifiedRoomName} (com prioridade na fila)`
                      : `Cadastro no dia → ${unifiedRoomName} (ordem de chegada)`
                    : confirmCandidate.pre_confirmed
                    ? 'Presença confirmada previamente → Andar Inferior'
                    : 'Cadastro no dia → Andar Superior'}
                </p>
                <p className="text-xs text-obsidian/65 mt-0.5">
                  {unified
                    ? `Ao confirmar, o aluno ocupa a próxima mesa livre do ${unifiedRoomName} ou entra na fila de espera com prioridade.`
                    : 'Ao confirmar, o sistema reserva automaticamente a melhor mesa disponível ou a fila de menor espera.'}
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={handleConfirmExistingCheckIn}
                disabled={submitting}
                className="flex-1 py-4 px-6 rounded-2xl bg-navy-900 hover:bg-navy-800 disabled:opacity-60 text-white font-semibold text-base flex items-center justify-center gap-2 shadow-apple transition"
              >
                <CheckCircle2 className="w-5 h-5 text-gold-400" />
                <span>{submitting ? 'Alocando mesa...' : 'Sim, é meu filho! Confirmar chegada'}</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmCandidate(null)}
                className="py-4 px-5 rounded-2xl bg-surface hover:bg-navy-900/10 text-obsidian font-semibold text-sm transition"
              >
                Voltar
              </button>
            </div>
          </div>
        ) : showRegisterForm ? (
          /* Cadastro rápido na hora -> Andar Superior */
          <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-apple-lg border border-navy-900/10 animate-slide-up">
            <div className="flex items-start justify-between gap-3 mb-5">
              <div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-gold-600">
                  <UserPlus className="w-4 h-4" />
                  <span>Cadastro no Dia</span>
                </span>
                <h2 className="text-2xl font-bold text-navy-900 mt-1">Registrar aluno na hora</h2>
                <p className="text-xs text-obsidian/65 mt-1">
                  {unified ? (
                    <>
                      Todos os alunos serão atendidos no <strong>{unifiedRoomName}</strong> por ordem de chegada. Caso
                      haja fila, alunos com presença confirmada previamente têm prioridade.
                    </>
                  ) : (
                    <>
                      Alunos cadastrados no dia são alocados automaticamente nas mesas do <strong>Andar Superior</strong>.
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRegisterForm(false)}
                className="p-2 rounded-full hover:bg-surface text-obsidian/50 hover:text-obsidian transition"
                aria-label="Voltar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleRegisterNewStudent} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian/65 mb-1.5">
                  Nome completo do aluno *
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  autoFocus
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ex: Maria Clara Oliveira"
                  className="w-full px-4 py-3.5 rounded-2xl border border-navy-900/15 bg-surface focus:bg-white focus:border-gold-500 focus:ring-2 focus:ring-gold-500/20 focus:outline-none text-base font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-obsidian/65 mb-1.5">
                  Turma / Série (opcional)
                </label>
                <input
                  type="text"
                  value={newClass}
                  onChange={(e) => setNewClass(e.target.value)}
                  placeholder="Ex: 3º Ano A"
                  className="w-full px-4 py-3.5 rounded-2xl border border-navy-900/15 bg-surface focus:bg-white focus:border-gold-500 focus:ring-2 focus:ring-gold-500/20 focus:outline-none text-base"
                />
              </div>

              {/* Aviso anti-duplicidade caso o nome digitado pareça alguém já na lista */}
              {searchStudentsFuzzy(snapshot.students, newName, 2).length > 0 && (
                <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Encontramos nome(s) parecido(s) na lista! Verifique antes de criar novo cadastro:</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {searchStudentsFuzzy(snapshot.students, newName, 2).map(({ student }) => (
                      <button
                        key={student.id}
                        type="button"
                        onClick={() => handleSelectMatch(student)}
                        className="px-3 py-1.5 rounded-xl bg-white border border-amber-300 text-xs font-semibold text-navy-900 hover:bg-amber-100 transition"
                      >
                        {student.name} {student.class_name ? `(${student.class_name})` : ''}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  type="submit"
                  disabled={submitting || newName.trim().length < 3}
                  className="flex-1 py-4 px-6 rounded-2xl bg-navy-900 hover:bg-navy-800 disabled:opacity-50 text-white font-semibold text-base flex items-center justify-center gap-2 shadow-apple transition"
                >
                  <QrCode className="w-5 h-5 text-gold-400" />
                  <span>{submitting ? 'Alocando mesa...' : 'Cadastrar e receber minha mesa'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowRegisterForm(false)}
                  className="py-4 px-5 rounded-2xl bg-surface hover:bg-navy-900/10 text-obsidian font-semibold text-sm transition"
                >
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        ) : (
          /* Tela de Busca Inteligente */
          <div className="bg-white rounded-3xl p-5 sm:p-7 shadow-apple-lg border border-navy-900/10 space-y-5">
            <div className="relative">
              <Search className="w-5 h-5 text-obsidian/45 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Digite o nome do aluno ou código (ex: Gabriel)..."
                className="w-full pl-12 pr-12 py-4 rounded-2xl border-2 border-navy-900/12 bg-surface focus:bg-white focus:border-navy-900 focus:ring-4 focus:ring-navy-900/8 focus:outline-none text-base sm:text-lg font-medium transition placeholder:text-obsidian/40"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    inputRef.current?.focus();
                  }}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full hover:bg-navy-900/10 text-obsidian/50 transition"
                  aria-label="Limpar busca"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Resultados Fuzzy Search */}
            {query.trim().length >= 2 ? (
              <div className="space-y-3">
                {matches.length > 0 ? (
                  <>
                    <p className="text-xs font-semibold uppercase tracking-wider text-obsidian/50 px-1">
                      Correspondências encontradas ({matches.length})
                    </p>
                    <div className="space-y-2">
                      {matches.map(({ student }) => {
                        const alreadyIn = student.status !== 'registered';
                        return (
                          <button
                            key={student.id}
                            type="button"
                            onClick={() => handleSelectMatch(student)}
                            className="w-full text-left p-4 rounded-2xl border border-navy-900/10 hover:border-gold-500 hover:bg-navy-900/[0.02] transition flex items-center justify-between gap-3 group"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-navy-900 text-base truncate group-hover:text-navy-700">
                                {student.name}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-obsidian/60">
                                {student.class_name && <span>{student.class_name}</span>}
                                {student.pre_confirmed ? (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-gold-500/15 text-navy-900 font-semibold">
                                    {unified ? `Confirmado • ★ Prioridade (${unifiedRoomName})` : 'Lista Confirmada • Andar Inferior'}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-surface text-obsidian/70 font-medium">
                                    {unified ? `Cadastro no Dia • ${unifiedRoomName}` : 'Cadastro no Dia • Andar Superior'}
                                  </span>
                                )}
                              </div>
                            </div>

                            {alreadyIn ? (
                              <span className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gold-500/15 text-navy-900 border border-gold-500/40 text-xs font-semibold">
                                <QrCode className="w-4 h-4 text-gold-600" />
                                <span>Ver QR Code</span>
                              </span>
                            ) : (
                              <span className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-navy-900 text-white text-xs font-semibold group-hover:bg-navy-800 transition">
                                <CheckCircle2 className="w-4 h-4 text-gold-400" />
                                <span>Confirmar</span>
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <div className="text-center py-6 px-4 rounded-2xl bg-surface border border-navy-900/6">
                    <p className="text-sm font-semibold text-navy-900">
                      Nenhum nome parecido encontrado para "{query.trim()}"
                    </p>
                    <p className="text-xs text-obsidian/60 mt-1">
                      Se não houve confirmação prévia, cadastre o aluno em segundos logo abaixo.
                    </p>
                  </div>
                )}

                {/* Botão sempre visível para cadastrar aluno na hora */}
                <div className="pt-2 border-t border-navy-900/8">
                  <button
                    type="button"
                    onClick={handleOpenRegisterForm}
                    className="w-full py-3.5 px-5 rounded-2xl border-2 border-dashed border-navy-900/20 hover:border-gold-500 hover:bg-gold-500/5 text-navy-900 font-semibold text-sm flex items-center justify-center gap-2 transition"
                  >
                    <UserPlus className="w-4 h-4 text-gold-600" />
                    <span>Não está na lista? Cadastrar "{query.trim()}" agora</span>
                  </button>
                </div>
              </div>
            ) : (
              /* Dica amigável antes de digitar */
              <div className="grid sm:grid-cols-2 gap-3 pt-1">
                <div className="rounded-2xl bg-surface p-4 border border-navy-900/5">
                  <p className="text-xs font-bold uppercase tracking-wider text-navy-900 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-gold-500" />
                    Presença Confirmada
                  </p>
                  <p className="text-xs text-obsidian/65 mt-1.5 leading-relaxed">
                    {unified ? (
                      <>
                        Busque o nome do seu filho — mesmo com pequenos erros de digitação, nós encontramos e garantimos{' '}
                        <strong>prioridade na fila do {unifiedRoomName}</strong>.
                      </>
                    ) : (
                      <>
                        Busque o nome do seu filho — mesmo com pequenos erros de digitação, nós encontramos para você e
                        alocamos no <strong>Andar Inferior</strong>.
                      </>
                    )}
                  </p>
                </div>
                <div className="rounded-2xl bg-surface p-4 border border-navy-900/5">
                  <p className="text-xs font-bold uppercase tracking-wider text-navy-900 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-navy-900" />
                    Chegou sem reserva ou perdeu o cartão?
                  </p>
                  <p className="text-xs text-obsidian/65 mt-1.5 leading-relaxed">
                    {unified ? (
                      <>
                        Cadastre na hora para o <strong>{unifiedRoomName}</strong> por ordem de chegada, ou digite um
                        nome já registrado para ver o status e a fila novamente.
                      </>
                    ) : (
                      <>
                        Cadastre na hora para o <strong>Andar Superior</strong>, ou digite o nome já registrado para
                        abrir o QR Code novamente.
                      </>
                    )}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Saída discreta do Modo Totem protegida por PIN da equipe (apenas em totens, nunca no /checkin) */}
        {totemMode && !mobileSelfCheckIn && (
          <div className="pt-6 flex justify-center">
            <button
              type="button"
              onClick={() => setShowExitTotemPin(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium text-obsidian/35 hover:text-obsidian/70 hover:bg-navy-900/5 transition"
            >
              <Lock className="w-3 h-3" />
              <span>Sair do Modo Totem</span>
            </button>
          </div>
        )}
      </div>

      {showExitTotemPin && (
        <PinModal
          title="Sair do Modo Totem"
          subtitle="Digite o PIN da equipe para desbloquear o menu de navegação."
          expectedPins={[snapshot.settings.teacher_pin, snapshot.settings.admin_pin]}
          onSuccess={() => {
            setTotemMode(false);
            setShowExitTotemPin(false);
            showToast('Modo Totem desativado.', 'info');
          }}
          onCancel={() => setShowExitTotemPin(false)}
        />
      )}
    </div>
  );
};
