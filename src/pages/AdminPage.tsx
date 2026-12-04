import React, { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { QRCodeCanvas, QRCodeSVG } from 'qrcode.react';
import {
  Play,
  RotateCcw,
  Users,
  Clock,
  CheckCircle2,
  Layers,
  Upload,
  Settings,
  History,
  Search,
  ArrowRightLeft,
  Pencil,
  Trash2,
  Plus,
  Download,
  Printer,
  Undo2,
  Sparkles,
  LogOut,
  QrCode,
  AlertTriangle,
  X,
  Building2,
  Copy,
} from 'lucide-react';
import { useEvent } from '../store/EventContext';
import {
  estimateNewArrivalWaitSeconds,
  estimateUnifiedNewArrivalWaitSeconds,
  floorLabel,
  getUnifiedWaitingQueue,
  isUnifiedPriorityMode,
  normalizeText,
} from '../lib/allocation';
import { formatTimeShort, formatWaitDuration } from '../lib/time';
import type { FloorType, OperationMode, Student } from '../types/event';
import { PinModal } from '../components/PinModal';
import { CountdownBadge } from '../components/CountdownBadge';
import { StudentTicketCard } from '../components/StudentTicketCard';
import { useToast } from '../components/ToastProvider';

const ADMIN_AUTH_KEY = 'noite_autografos_admin_auth';

type AdminTab = 'students' | 'structure' | 'import' | 'audit' | 'settings';

export const AdminPage: React.FC = () => {
  const {
    snapshot,
    nowMs,
    isSupabase,
    startEventGlobal,
    revertEventStart,
    checkInOrRegister,
    confirmSeated,
    finishSession,
    resetOrAdjustTimer,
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
  } = useEvent();
  const { showToast } = useToast();

  const [authed, setAuthed] = useState(() => sessionStorage.getItem(ADMIN_AUTH_KEY) === '1');
  const [tab, setTab] = useState<AdminTab>('students');
  const [confirmStartModal, setConfirmStartModal] = useState(false);

  // Filtros da aba Alunos
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Modais de gerenciamento de aluno
  const [movingStudent, setMovingStudent] = useState<Student | null>(null);
  const [moveFloor, setMoveFloor] = useState<FloorType>('lower');
  const [moveTableId, setMoveTableId] = useState<string>('');
  const [movePrioritize, setMovePrioritize] = useState(false);

  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [editName, setEditName] = useState('');
  const [editClass, setEditClass] = useState('');
  const [editGuardian, setEditGuardian] = useState('');
  const [editPreConfirmed, setEditPreConfirmed] = useState(true);

  const [qrStudent, setQrStudent] = useState<Student | null>(null);

  // Estado da aba Estrutura (Salas & Mesas)
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomFloor, setNewRoomFloor] = useState<FloorType>('lower');
  const [newTableRoomId, setNewTableRoomId] = useState('');
  const [newTableName, setNewTableName] = useState('');
  const [newTableSeats, setNewTableSeats] = useState(4);

  // Estado da aba Importação
  const [importText, setImportText] = useState('');
  const [importAsConfirmed, setImportAsConfirmed] = useState(true);

  // Estado da aba Configurações
  const [cfgEventName, setCfgEventName] = useState(snapshot.settings.event_name);
  const [cfgSubtitle, setCfgSubtitle] = useState(snapshot.settings.event_subtitle);
  const [cfgDuration, setCfgDuration] = useState(snapshot.settings.session_duration_minutes);
  const [cfgBonus, setCfgBonus] = useState(snapshot.settings.initial_bonus_minutes);
  const [cfgStrategy, setCfgStrategy] = useState(snapshot.settings.allocation_strategy);
  const [cfgOperationMode, setCfgOperationMode] = useState<OperationMode>(
    snapshot.settings.operation_mode || 'unified_priority'
  );
  const [cfgTeacherPin, setCfgTeacherPin] = useState(snapshot.settings.teacher_pin);
  const [cfgAdminPin, setCfgAdminPin] = useState(snapshot.settings.admin_pin);
  const [cfgTotemReset, setCfgTotemReset] = useState(snapshot.settings.totem_auto_reset_seconds);

  const unified = isUnifiedPriorityMode(snapshot.settings);
  const unifiedQueue = useMemo(
    () => (unified ? getUnifiedWaitingQueue(snapshot.students, snapshot.settings) : []),
    [unified, snapshot.students, snapshot.settings]
  );

  // KPIs ao vivo
  const stats = useMemo(() => {
    const preConfirmed = snapshot.students.filter((s) => s.pre_confirmed);
    const preArrived = preConfirmed.filter((s) => s.status !== 'registered');
    const walkIns = snapshot.students.filter((s) => !s.pre_confirmed);
    const preSeated = snapshot.students.filter((s) => s.status === 'pre_seated');
    const activeSeated = snapshot.students.filter((s) => s.status === 'seated' || s.status === 'called');
    const waiting = snapshot.students.filter((s) => s.status === 'waiting');
    const finished = snapshot.students.filter((s) => s.status === 'finished');

    const minWaitByFloor = (floor: FloorType) => {
      const floorRoomIds = new Set(snapshot.rooms.filter((r) => r.floor === floor && r.active).map((r) => r.id));
      const floorTables = snapshot.tables.filter((t) => t.active && floorRoomIds.has(t.room_id));
      if (floorTables.length === 0) return 0;
      return Math.min(
        ...floorTables.map((t) => estimateNewArrivalWaitSeconds(t, snapshot.students, snapshot.settings, nowMs))
      );
    };

    const unifiedPriorityWait = unified
      ? estimateUnifiedNewArrivalWaitSeconds(snapshot.rooms, snapshot.tables, snapshot.students, snapshot.settings, nowMs, true)
      : 0;
    const unifiedGeneralWait = unified
      ? estimateUnifiedNewArrivalWaitSeconds(snapshot.rooms, snapshot.tables, snapshot.students, snapshot.settings, nowMs, false)
      : 0;

    return {
      preTotal: preConfirmed.length,
      preArrived: preArrived.length,
      walkIns: walkIns.length,
      preSeatedCount: preSeated.length,
      activeSeatedCount: activeSeated.length + preSeated.length,
      waitingCount: waiting.length,
      finishedCount: finished.length,
      lowerWait: minWaitByFloor('lower'),
      upperWait: minWaitByFloor('upper'),
      unifiedPriorityWait,
      unifiedGeneralWait,
    };
  }, [snapshot, nowMs, unified]);

  const filteredStudents = useMemo(() => {
    const q = normalizeText(search);
    return snapshot.students
      .filter((s) => {
        if (statusFilter !== 'all' && s.status !== statusFilter) return false;
        if (!q) return true;
        return (
          normalizeText(s.name).includes(q) ||
          normalizeText(s.class_name).includes(q) ||
          s.code.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const order: Record<string, number> = {
          called: 0,
          seated: 1,
          pre_seated: 2,
          waiting: 3,
          registered: 4,
          finished: 5,
        };
        return (order[a.status] ?? 9) - (order[b.status] ?? 9) || a.name.localeCompare(b.name, 'pt-BR');
      });
  }, [snapshot.students, search, statusFilter]);

  const parsedImportRows = useMemo(() => {
    return importText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const parts = line.split(/[;\t,]/).map((p) => p.trim());
        return {
          name: parts[0] || '',
          class_name: parts[1] || '',
          guardian_name: parts[2] || '',
          pre_confirmed: importAsConfirmed,
        };
      })
      .filter((r) => r.name.length >= 2);
  }, [importText, importAsConfirmed]);

  const handleCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      setImportText(content);
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleExportCsv = () => {
    const header = ['Codigo', 'Nome', 'Turma', 'Responsavel', 'Confirmado_Previamente', 'Andar', 'Sala', 'Mesa', 'Cadeira', 'Status', 'CheckIn'];
    const rows = snapshot.students.map((s) => {
      const tbl = snapshot.tables.find((t) => t.id === s.table_id);
      const rm = tbl ? snapshot.rooms.find((r) => r.id === tbl.room_id) : null;
      return [
        s.code,
        `"${s.name.replace(/"/g, '""')}"`,
        `"${(s.class_name || '').replace(/"/g, '""')}"`,
        `"${(s.guardian_name || '').replace(/"/g, '""')}"`,
        s.pre_confirmed ? 'Sim' : 'Nao',
        floorLabel(rm?.floor ?? s.target_floor),
        `"${rm?.name ?? ''}"`,
        `"${tbl?.name ?? ''}"`,
        s.seat_number ?? '',
        s.status,
        s.checked_in_at ?? '',
      ].join(';');
    });
    const csv = '\uFEFF' + [header.join(';'), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `noite-de-autografos-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Relatório CSV exportado com sucesso!');
  };

  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const parentCheckInUrl = `${window.location.origin}/checkin`;

  const handleDownloadQrOnly = () => {
    const canvas = qrCanvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = 'qrcode-checkin-pais.png';
    a.click();
    showToast('QR Code (PNG) baixado com sucesso!');
  };

  const handleDownloadQrPoster = () => {
    const qrCanvas = qrCanvasRef.current;
    if (!qrCanvas) return;

    const width = 1080;
    const height = 1400;
    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    const ctx = out.getContext('2d');
    if (!ctx) return;

    // Fundo claro elegante
    ctx.fillStyle = '#F5F5F7';
    ctx.fillRect(0, 0, width, height);

    // Cabeçalho Azul Marinho
    const grad = ctx.createLinearGradient(0, 0, width, 360);
    grad.addColorStop(0, '#163056');
    grad.addColorStop(0.6, '#0A1628');
    grad.addColorStop(1, '#060E1B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, 340);

    // Filete dourado
    ctx.fillStyle = '#C6A15B';
    ctx.fillRect(0, 336, width, 8);

    // Textos do cabeçalho
    ctx.textAlign = 'center';
    ctx.fillStyle = '#E8D5A7';
    ctx.font = '600 28px -apple-system, BlinkMacSystemFont, Inter, sans-serif';
    ctx.fillText(snapshot.settings.event_subtitle.toUpperCase(), width / 2, 118);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 62px -apple-system, BlinkMacSystemFont, Inter, sans-serif';
    ctx.fillText(snapshot.settings.event_name, width / 2, 198);

    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.font = '400 30px -apple-system, BlinkMacSystemFont, Inter, sans-serif';
    ctx.fillText('Aponte a câmera do celular para confirmar presença ou cadastrar o aluno', width / 2, 268);

    // Cartão branco do QR Code
    const cardX = 140;
    const cardY = 415;
    const cardW = width - 280;
    const cardH = 790;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 40);
    ctx.fill();
    ctx.strokeStyle = 'rgba(10, 22, 40, 0.1)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Desenha QR Code centralizado em alta nitidez
    const qrSize = 620;
    ctx.drawImage(qrCanvas, (width - qrSize) / 2, cardY + 55, qrSize, qrSize);

    // Instrução abaixo do QR
    ctx.fillStyle = '#0A1628';
    ctx.font = '700 32px -apple-system, BlinkMacSystemFont, Inter, sans-serif';
    ctx.fillText('Acompanhe sua mesa e fila ao vivo no celular', width / 2, cardY + 735);

    // Rodapé com URL
    ctx.fillStyle = '#555B66';
    ctx.font = '500 26px -apple-system, BlinkMacSystemFont, Inter, sans-serif';
    ctx.fillText(parentCheckInUrl.replace(/^https?:\/\//, ''), width / 2, 1305);

    const a = document.createElement('a');
    a.href = out.toDataURL('image/png');
    a.download = 'cartaz-qrcode-checkin-pais.png';
    a.click();
    showToast('Cartaz com QR Code (PNG HD) baixado!');
  };

  const openMoveModal = (student: Student) => {
    setMovingStudent(student);
    setMoveFloor(student.target_floor);
    setMoveTableId(student.table_id || '');
    setMovePrioritize(false);
  };

  const openEditModal = (student: Student) => {
    setEditingStudent(student);
    setEditName(student.name);
    setEditClass(student.class_name);
    setEditGuardian(student.guardian_name);
    setEditPreConfirmed(student.pre_confirmed);
  };

  if (!authed) {
    return (
      <PinModal
        title="Administração do Evento"
        subtitle="Digite o PIN administrativo para acessar configurações, Start Global e reversão de erros."
        expectedPins={[snapshot.settings.admin_pin]}
        onSuccess={() => {
          sessionStorage.setItem(ADMIN_AUTH_KEY, '1');
          setAuthed(true);
        }}
      />
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-7 pb-20 space-y-6">
      {/* Banner Start Global dos Autógrafos */}
      <div className="navy-gradient text-white rounded-3xl p-6 sm:p-7 shadow-apple-lg relative overflow-hidden">
        <div className="absolute -right-20 -top-20 w-72 h-72 rounded-full bg-gold-500/12 blur-3xl pointer-events-none" />
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-gold-300">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Centro de Comando • {isSupabase ? 'Tempo Real (Supabase)' : 'Modo Local'}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight mt-1">{snapshot.settings.event_name}</h1>
            <p className="text-sm text-white/75 mt-1 max-w-2xl">
              {snapshot.settings.event_status === 'pre_start'
                ? `Recepção aberta (timers pausados). Há ${stats.preSeatedCount} aluno(s) já alocado(s) nas cadeiras aguardando o disparo simultâneo com ${
                    snapshot.settings.session_duration_minutes + snapshot.settings.initial_bonus_minutes
                  } min (${snapshot.settings.session_duration_minutes}m + ${
                    snapshot.settings.initial_bonus_minutes
                  }m de acomodação).`
                : `Autógrafos em andamento desde ${formatTimeShort(
                    snapshot.settings.event_started_at
                  )}. Próximas rodadas seguem ${snapshot.settings.session_duration_minutes} min iniciados pelos professores.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {snapshot.settings.event_status === 'pre_start' ? (
              <button
                type="button"
                onClick={() => setConfirmStartModal(true)}
                className="px-6 py-4 rounded-2xl gold-gradient text-navy-950 font-bold text-sm sm:text-base flex items-center gap-2.5 shadow-gold hover:brightness-105 transition"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>
                  Iniciar Autógrafos (+{snapshot.settings.initial_bonus_minutes} min)
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  if (
                    window.confirm(
                      'Deseja reverter o Início Oficial e voltar para Pré-Abertura? Os timers da 1ª rodada serão pausados.'
                    )
                  ) {
                    await revertEventStart('Admin');
                    showToast('Início Oficial revertido para Pré-Abertura.', 'info');
                  }
                }}
                className="px-5 py-3.5 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-semibold text-sm flex items-center gap-2 transition"
              >
                <RotateCcw className="w-4 h-4 text-gold-300" />
                <span>Reverter Start Global</span>
              </button>
            )}

            <Link
              to="/apresentacao"
              className="px-4 py-3.5 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs sm:text-sm font-semibold transition"
            >
              Tutorial da Equipe
            </Link>
          </div>
        </div>
      </div>

      {/* KPIs em Tempo Real */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white rounded-2xl p-4 shadow-apple border border-navy-900/8">
          <p className="text-[11px] uppercase tracking-wider text-obsidian/55 font-semibold">Confirmados</p>
          <p className="text-2xl font-bold text-navy-900 mt-1 tabular-nums">
            {stats.preArrived}
            <span className="text-sm font-medium text-obsidian/45">/{stats.preTotal}</span>
          </p>
          <p className="text-[11px] text-obsidian/55 mt-0.5">
            {unified ? '★ Prioridade no Pátio' : 'Andar Inferior'}
          </p>
        </div>

        <div className="bg-white rounded-2xl p-4 shadow-apple border border-navy-900/8">
          <p className="text-[11px] uppercase tracking-wider text-obsidian/55 font-semibold">No Dia (Avulsos)</p>
          <p className="text-2xl font-bold text-navy-900 mt-1 tabular-nums">{stats.walkIns}</p>
          <p className="text-[11px] text-obsidian/55 mt-0.5">
            {unified ? 'Pátio • Ordem chegada' : 'Andar Superior'}
          </p>
        </div>

        <div className="bg-white rounded-2xl p-4 shadow-apple border border-navy-900/8">
          <p className="text-[11px] uppercase tracking-wider text-obsidian/55 font-semibold">Nas Cadeiras</p>
          <p className="text-2xl font-bold text-gold-600 mt-1 tabular-nums">{stats.activeSeatedCount}</p>
          <p className="text-[11px] text-obsidian/55 mt-0.5">Sentados / Chamados</p>
        </div>

        <div className="bg-white rounded-2xl p-4 shadow-apple border border-navy-900/8">
          <p className="text-[11px] uppercase tracking-wider text-obsidian/55 font-semibold">Na Fila</p>
          <p className="text-2xl font-bold text-navy-900 mt-1 tabular-nums">{stats.waitingCount}</p>
          <p className="text-[11px] text-obsidian/55 mt-0.5">Aguardando vaga</p>
        </div>

        <div className="bg-white rounded-2xl p-4 shadow-apple border border-navy-900/8">
          <p className="text-[11px] uppercase tracking-wider text-obsidian/55 font-semibold">Dispensados</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">{stats.finishedCount}</p>
          <p className="text-[11px] text-obsidian/55 mt-0.5">Concluídos</p>
        </div>

        <div className="bg-white rounded-2xl p-4 shadow-apple border border-navy-900/8">
          <p className="text-[11px] uppercase tracking-wider text-obsidian/55 font-semibold">Menor Espera</p>
          {unified ? (
            <>
              <p className="text-sm font-bold text-navy-900 mt-1.5 tabular-nums">
                Prior: {formatWaitDuration(stats.unifiedPriorityWait)}
              </p>
              <p className="text-xs font-semibold text-obsidian/65 tabular-nums">
                Geral: {formatWaitDuration(stats.unifiedGeneralWait)}
              </p>
            </>
          ) : (
            <>
              <p className="text-sm font-bold text-navy-900 mt-1.5 tabular-nums">
                Inf: {formatWaitDuration(stats.lowerWait)}
              </p>
              <p className="text-xs font-semibold text-obsidian/65 tabular-nums">
                Sup: {formatWaitDuration(stats.upperWait)}
              </p>
            </>
          )}
        </div>
      </div>

      {/* Navegação por Abas */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {(
          [
            { id: 'students', label: 'Alunos & Correções', icon: Users },
            { id: 'structure', label: 'Salas & Mesas', icon: Building2 },
            { id: 'import', label: 'Importar Lista & QR', icon: Upload },
            { id: 'audit', label: `Reverter Erros (${snapshot.auditLogs.length})`, icon: History },
            { id: 'settings', label: 'Configurações', icon: Settings },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap transition ${
              tab === id
                ? 'bg-navy-900 text-white shadow-apple'
                : 'bg-white text-obsidian/70 hover:text-navy-900 border border-navy-900/8'
            }`}
          >
            <Icon className={`w-4 h-4 ${tab === id ? 'text-gold-400' : ''}`} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* ================================================================= */}
      {/* ABA 1: ALUNOS & CORREÇÕES                                         */}
      {/* ================================================================= */}
      {tab === 'students' && (
        <section className="bg-white rounded-3xl p-5 sm:p-6 shadow-apple border border-navy-900/8 space-y-5">
          <div className="flex flex-col md:flex-row gap-3 justify-between">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-obsidian/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar aluno por nome, turma ou código..."
                className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-surface border border-navy-900/10 focus:bg-white focus:border-navy-900 focus:outline-none text-sm"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                { key: 'all', label: 'Todos' },
                { key: 'seated', label: 'Sentados' },
                { key: 'called', label: 'Chamados' },
                { key: 'pre_seated', label: 'Pré-Início' },
                { key: 'waiting', label: 'Fila' },
                { key: 'registered', label: 'Pré-Lista' },
                { key: 'finished', label: 'Dispensados' },
              ].map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setStatusFilter(f.key)}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold transition ${
                    statusFilter === f.key
                      ? 'bg-navy-900 text-white'
                      : 'bg-surface text-obsidian/70 hover:bg-navy-900/10'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-navy-900/8">
            {filteredStudents.length === 0 ? (
              <p className="py-10 text-center text-sm text-obsidian/55">Nenhum aluno encontrado com este filtro.</p>
            ) : (
              filteredStudents.map((st) => {
                const tbl = snapshot.tables.find((t) => t.id === st.table_id);
                const rm = tbl ? snapshot.rooms.find((r) => r.id === tbl.room_id) : null;

                return (
                  <div
                    key={st.id}
                    className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-navy-900 text-base">{st.name}</span>
                        {st.class_name && (
                          <span className="px-2 py-0.5 rounded-full bg-surface text-[11px] font-medium text-obsidian/70">
                            {st.class_name}
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            st.pre_confirmed
                              ? 'bg-navy-900/10 text-navy-900'
                              : 'bg-gold-500/15 text-gold-600'
                          }`}
                        >
                          {st.pre_confirmed ? 'Confirmado' : 'Avulso'}
                        </span>
                        <span className="font-mono text-[11px] text-obsidian/45">#{st.code}</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs text-obsidian/65">
                        {rm && tbl ? (
                          <span>
                            <strong>{unified ? rm.name : floorLabel(rm.floor)}</strong>
                            {!unified && ` • ${rm.name}`} • {tbl.name}
                            {st.seat_number
                              ? tbl.seat_count > 1
                                ? ` • Cadeira ${st.seat_number}`
                                : ''
                              : ' • Na fila'}
                          </span>
                        ) : st.status === 'waiting' ? (
                          <span>
                            <strong>Pátio</strong> • Fila Única (
                            {Math.max(1, unifiedQueue.findIndex((u) => u.id === st.id) + 1)}º lugar
                            {st.pre_confirmed || st.priority_boost ? ' • ★ Prioridade' : ''})
                          </span>
                        ) : (
                          <span>Ainda não realizou check-in</span>
                        )}
                      </div>

                      {(st.status === 'seated' || st.status === 'called' || st.status === 'pre_seated') && (
                        <div className="pt-1 max-w-xs">
                          <CountdownBadge student={st} nowMs={nowMs} size="sm" />
                        </div>
                      )}
                    </div>

                    {/* Ações Administrativas */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {st.status === 'registered' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await checkInOrRegister({ studentId: st.id, actor: 'Admin' });
                            showToast(`Check-in manual realizado para ${st.name}!`);
                          }}
                          className="px-3 py-2 rounded-xl bg-navy-900 text-white text-xs font-semibold flex items-center gap-1 hover:bg-navy-800 transition"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-gold-400" />
                          <span>Check-in</span>
                        </button>
                      )}

                      {(st.status === 'called' || st.status === 'pre_seated') && (
                        <button
                          type="button"
                          onClick={async () => {
                            await confirmSeated(st.id, 'Admin');
                            showToast(`Timer iniciado para ${st.name}!`);
                          }}
                          className="px-3 py-2 rounded-xl bg-gold-500 text-navy-950 text-xs font-bold flex items-center gap-1 hover:bg-gold-400 transition"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>Iniciar Timer</span>
                        </button>
                      )}

                      {st.status === 'seated' && (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              await finishSession(st.id, 'Admin');
                              showToast(`${st.name} dispensado(a).`);
                            }}
                            className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1 hover:bg-emerald-700 transition"
                          >
                            <LogOut className="w-3.5 h-3.5" />
                            <span>Dispensar</span>
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await resetOrAdjustTimer(st.id, 'reset', undefined, 'Admin');
                              showToast(`Timer de ${st.name} resetado.`);
                            }}
                            className="p-2 rounded-xl bg-surface hover:bg-navy-900/10 text-navy-900 transition"
                            title="Resetar timer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await resetOrAdjustTimer(st.id, 'add_minutes', 5, 'Admin');
                              showToast(`+5 min para ${st.name}.`);
                            }}
                            className="px-2.5 py-2 rounded-xl bg-surface hover:bg-navy-900/10 text-navy-900 text-xs font-semibold transition"
                            title="Adicionar 5 min"
                          >
                            +5m
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => openMoveModal(st)}
                        className="px-3 py-2 rounded-xl bg-surface hover:bg-navy-900/10 text-navy-900 text-xs font-semibold flex items-center gap-1 transition"
                        title="Mover de andar, sala ou mesa"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5 text-gold-600" />
                        <span>Mover</span>
                      </button>

                      {st.status !== 'registered' && (
                        <button
                          type="button"
                          onClick={() => setQrStudent(st)}
                          className="p-2 rounded-xl bg-surface hover:bg-navy-900/10 text-navy-900 transition"
                          title="Exibir QR Code"
                        >
                          <QrCode className="w-4 h-4" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => openEditModal(st)}
                        className="p-2 rounded-xl bg-surface hover:bg-navy-900/10 text-navy-900 transition"
                        title="Editar dados"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          if (window.confirm(`Remover cadastro de ${st.name}? (Pode ser desfeito no histórico)`)) {
                            await deleteStudent(st.id, 'Admin');
                            showToast(`Cadastro de ${st.name} removido.`, 'info');
                          }
                        }}
                        className="p-2 rounded-xl bg-surface hover:bg-red-50 text-obsidian/60 hover:text-red-600 transition"
                        title="Remover aluno"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* ================================================================= */}
      {/* ABA 2: SALAS & MESAS                                              */}
      {/* ================================================================= */}
      {tab === 'structure' && (
        <div className="grid lg:grid-cols-3 gap-6">
          {/* Formulários de criação */}
          <div className="space-y-5">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newRoomName.trim()) return;
                await upsertRoom({ name: newRoomName.trim(), floor: newRoomFloor });
                setNewRoomName('');
                showToast('Sala criada com sucesso!');
              }}
              className="bg-white rounded-3xl p-5 shadow-apple border border-navy-900/8 space-y-4"
            >
              <h3 className="font-bold text-navy-900 flex items-center gap-2">
                <Plus className="w-4 h-4 text-gold-600" />
                <span>Nova Sala</span>
              </h3>
              <input
                type="text"
                required
                value={newRoomName}
                onChange={(e) => setNewRoomName(e.target.value)}
                placeholder="Ex: Sala Clarice Lispector"
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-navy-900/10 text-sm"
              />
              <select
                value={newRoomFloor}
                onChange={(e) => setNewRoomFloor(e.target.value as FloorType)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-navy-900/10 text-sm"
              >
                <option value="lower">Andar Inferior (Confirmados)</option>
                <option value="upper">Andar Superior (Cadastro no Dia)</option>
              </select>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold transition"
              >
                Adicionar Sala
              </button>
            </form>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const roomIdTarget = newTableRoomId || snapshot.rooms[0]?.id;
                if (!roomIdTarget || !newTableName.trim()) return;
                await upsertTable({
                  room_id: roomIdTarget,
                  name: newTableName.trim(),
                  seat_count: newTableSeats,
                });
                setNewTableName('');
                showToast('Mesa criada com sucesso!');
              }}
              className="bg-white rounded-3xl p-5 shadow-apple border border-navy-900/8 space-y-4"
            >
              <h3 className="font-bold text-navy-900 flex items-center gap-2">
                <Plus className="w-4 h-4 text-gold-600" />
                <span>Nova Mesa</span>
              </h3>
              <select
                value={newTableRoomId || snapshot.rooms[0]?.id || ''}
                onChange={(e) => setNewTableRoomId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-navy-900/10 text-sm"
              >
                {snapshot.rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.floor === 'lower' ? 'Inferior' : 'Superior'})
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={newTableName}
                onChange={(e) => setNewTableName(e.target.value)}
                placeholder="Ex: Mesa 9"
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-navy-900/10 text-sm"
              />
              <div>
                <label className="text-xs font-semibold text-obsidian/65 block mb-1">
                  Quantidade de cadeiras nesta mesa
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={newTableSeats}
                  onChange={(e) => setNewTableSeats(Number(e.target.value) || 1)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-navy-900/10 text-sm font-semibold"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold transition"
              >
                Adicionar Mesa
              </button>
            </form>
          </div>

          {/* Lista de Salas e Mesas */}
          <div className="lg:col-span-2 space-y-4">
            {(['lower', 'upper'] as FloorType[]).map((floor) => {
              const rooms = snapshot.rooms.filter((r) => r.floor === floor);
              return (
                <div key={floor} className="bg-white rounded-3xl p-5 shadow-apple border border-navy-900/8 space-y-4">
                  <div className="flex items-center gap-2 border-b border-navy-900/8 pb-3">
                    <Layers className="w-4 h-4 text-gold-600" />
                    <h3 className="font-bold text-navy-900">{floorLabel(floor)}</h3>
                  </div>

                  {rooms.length === 0 ? (
                    <p className="text-xs text-obsidian/55">Nenhuma sala cadastrada neste andar.</p>
                  ) : (
                    <div className="space-y-4">
                      {rooms.map((room) => {
                        const rTables = snapshot.tables.filter((t) => t.room_id === room.id);
                        return (
                          <div key={room.id} className="rounded-2xl bg-surface p-4 border border-navy-900/8 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <p className="font-bold text-navy-900">{room.name}</p>
                                <p className="text-xs text-obsidian/55">{rTables.length} mesa(s)</p>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => void upsertRoom({ ...room, active: !room.active })}
                                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                                    room.active
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-obsidian/10 text-obsidian/60'
                                  }`}
                                >
                                  {room.active ? 'Ativa' : 'Pausada'}
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (window.confirm(`Excluir sala "${room.name}" e todas as suas mesas?`)) {
                                      await deleteRoom(room.id);
                                      showToast('Sala removida.', 'info');
                                    }
                                  }}
                                  className="p-1.5 rounded-lg text-obsidian/45 hover:text-red-600 hover:bg-red-50 transition"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            <div className="grid sm:grid-cols-2 gap-2.5">
                              {rTables.map((tbl) => (
                                <div
                                  key={tbl.id}
                                  className="bg-white rounded-xl p-3 border border-navy-900/8 flex items-center justify-between gap-2"
                                >
                                  <div>
                                    <p className="text-sm font-bold text-navy-900">{tbl.name}</p>
                                    <div className="flex items-center gap-1.5 mt-1">
                                      <span className="text-xs text-obsidian/60">Cadeiras:</span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void upsertTable({
                                            ...tbl,
                                            seat_count: Math.max(1, tbl.seat_count - 1),
                                          })
                                        }
                                        className="w-6 h-6 rounded-md bg-surface hover:bg-navy-900/10 text-xs font-bold"
                                      >
                                        -
                                      </button>
                                      <span className="text-xs font-bold tabular-nums w-5 text-center">
                                        {tbl.seat_count}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void upsertTable({
                                            ...tbl,
                                            seat_count: Math.min(20, tbl.seat_count + 1),
                                          })
                                        }
                                        className="w-6 h-6 rounded-md bg-surface hover:bg-navy-900/10 text-xs font-bold"
                                      >
                                        +
                                      </button>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => void upsertTable({ ...tbl, active: !tbl.active })}
                                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold ${
                                        tbl.active
                                          ? 'bg-emerald-50 text-emerald-700'
                                          : 'bg-obsidian/10 text-obsidian/55'
                                      }`}
                                    >
                                      {tbl.active ? 'Ativa' : 'Pausada'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void deleteTable(tbl.id)}
                                      className="p-1.5 rounded-lg text-obsidian/40 hover:text-red-600 transition"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* ABA 3: IMPORTAÇÃO EM MASSA & QR CODE DA ENTRADA                   */}
      {/* ================================================================= */}
      {tab === 'import' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-3xl p-6 shadow-apple border border-navy-900/8 space-y-4">
            <div>
              <h3 className="text-lg font-bold text-navy-900">Importar Lista de Alunos (Excel / CSV)</h3>
              <p className="text-xs text-obsidian/65 mt-1">
                Cole uma lista direto do Excel ou Google Sheets (1 aluno por linha). Formatos aceitos:{' '}
                <code>Nome</code> ou <code>Nome; Turma; Responsável</code>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="px-4 py-2 rounded-xl bg-surface hover:bg-navy-900/10 text-xs font-semibold text-navy-900 cursor-pointer transition inline-flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5 text-gold-600" />
                <span>Carregar arquivo .CSV</span>
                <input type="file" accept=".csv,.txt" onChange={handleCsvFile} className="hidden" />
              </label>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-obsidian/80 cursor-pointer">
                <input
                  type="checkbox"
                  checked={importAsConfirmed}
                  onChange={(e) => setImportAsConfirmed(e.target.checked)}
                  className="rounded border-navy-900/30"
                />
                <span>Marcar como Presença Confirmada (Andar Inferior)</span>
              </label>
            </div>

            <textarea
              rows={8}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder={`Exemplo:\nAna Clara Souza; 3º Ano A; Marcos Souza\nPedro Henrique Lima; 2º Ano B\nBeatriz Costa`}
              className="w-full p-4 rounded-2xl bg-surface border border-navy-900/10 focus:bg-white focus:border-navy-900 focus:outline-none text-xs font-mono"
            />

            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-obsidian/60">
                <strong>{parsedImportRows.length}</strong> aluno(s) pronto(s) para importar
              </span>
              <button
                type="button"
                disabled={parsedImportRows.length === 0}
                onClick={async () => {
                  const count = await bulkImportStudents(parsedImportRows, 'Admin');
                  setImportText('');
                  showToast(`${count} aluno(s) importado(s) com sucesso!`);
                }}
                className="px-5 py-3 rounded-2xl bg-navy-900 hover:bg-navy-800 disabled:opacity-40 text-white text-xs font-bold transition"
              >
                Importar Alunos Agora
              </button>
            </div>
          </div>

          <div className="space-y-5">
            {/* QR Code exclusivo dos Pais (/checkin) com download em PNG */}
            <div className="bg-white rounded-3xl p-6 shadow-apple border border-navy-900/8 space-y-5">
              <div className="flex flex-col sm:flex-row items-center gap-6">
                <div className="p-4 rounded-2xl border-2 border-navy-900/10 bg-white shrink-0">
                  <QRCodeSVG value={parentCheckInUrl} size={168} fgColor="#0A1628" level="M" />
                  {/* Canvas oculto em alta resolução (1024x1024) para download PNG sem perda */}
                  <div className="hidden" aria-hidden="true">
                    <QRCodeCanvas
                      ref={qrCanvasRef}
                      value={parentCheckInUrl}
                      size={1024}
                      bgColor="#FFFFFF"
                      fgColor="#0A1628"
                      level="M"
                      marginSize={4}
                    />
                  </div>
                </div>

                <div className="space-y-2.5 text-center sm:text-left flex-1">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-gold-500/15 text-gold-600 text-[11px] font-bold uppercase tracking-wider">
                    Acesso Exclusivo dos Pais
                  </span>
                  <h3 className="text-lg font-bold text-navy-900">QR Code de Check-in pelo Celular</h3>
                  <p className="text-xs text-obsidian/65 leading-relaxed">
                    Os pais escaneiam para confirmar presença ou cadastrar o filho sem ver as abas da equipe e são
                    levados automaticamente para a tela de acompanhamento da mesa e fila de espera.
                  </p>
                  <p className="text-[11px] font-mono text-navy-900/70 bg-surface px-3 py-1.5 rounded-xl break-all">
                    {parentCheckInUrl}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1 border-t border-navy-900/8">
                <button
                  type="button"
                  onClick={handleDownloadQrPoster}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-navy-900 text-white text-xs font-bold hover:bg-navy-800 transition shadow-apple"
                >
                  <Download className="w-4 h-4 text-gold-400" />
                  <span>Baixar Cartaz QR (PNG)</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadQrOnly}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface hover:bg-navy-900/10 text-navy-900 text-xs font-bold transition"
                >
                  <QrCode className="w-4 h-4 text-gold-600" />
                  <span>Baixar só o QR (PNG)</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(parentCheckInUrl);
                      showToast('Link /checkin copiado!');
                    } catch {
                      showToast(parentCheckInUrl, 'info');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-surface hover:bg-navy-900/10 text-navy-900 text-xs font-semibold transition"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copiar link</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-surface hover:bg-navy-900/10 text-navy-900 text-xs font-semibold transition"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Imprimir</span>
                </button>
              </div>
            </div>

            {/* Exportar Relatório CSV */}
            <div className="bg-white rounded-3xl p-6 shadow-apple border border-navy-900/8 flex items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-navy-900">Backup & Relatório de Presença</h3>
                <p className="text-xs text-obsidian/65 mt-0.5">
                  Baixe a planilha completa (CSV/Excel) com todos os alunos, horários e mesas alocadas.
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportCsv}
                className="px-4 py-3 rounded-2xl bg-surface hover:bg-navy-900/10 text-navy-900 text-xs font-bold inline-flex items-center gap-2 shrink-0 transition"
              >
                <Download className="w-4 h-4 text-gold-600" />
                <span>Exportar CSV</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* ABA 4: HISTÓRICO & REVERTER ERROS (UNDO)                          */}
      {/* ================================================================= */}
      {tab === 'audit' && (
        <section className="bg-white rounded-3xl p-6 shadow-apple border border-navy-900/8 space-y-4">
          <div>
            <h3 className="text-lg font-bold text-navy-900">Histórico em Tempo Real & Reversão de Erros</h3>
            <p className="text-xs text-obsidian/65 mt-0.5">
              Se algum professor dispensou o aluno errado, iniciou um timer antes da hora ou algum pai fez check-in
              equivocado, clique em <strong>Desfazer</strong> para restaurar o estado anterior instantaneamente.
            </p>
          </div>

          <div className="divide-y divide-navy-900/8">
            {snapshot.auditLogs.length === 0 ? (
              <p className="py-10 text-center text-sm text-obsidian/55">
                Nenhuma ação registrada ainda. As operações do evento aparecerão aqui em tempo real.
              </p>
            ) : (
              snapshot.auditLogs.map((log) => (
                <div key={log.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className={`text-sm font-semibold ${log.reverted ? 'line-through text-obsidian/40' : 'text-navy-900'}`}>
                      {log.summary}
                    </p>
                    <p className="text-xs text-obsidian/55 mt-0.5">
                      {log.actor} • {formatTimeShort(log.created_at)}
                      {log.reverted ? ' • Já desfeito' : ''}
                    </p>
                  </div>

                  {log.reversible && !log.reverted && (
                    <button
                      type="button"
                      onClick={async () => {
                        await undoLog(log.id, 'Admin');
                        showToast('Ação revertida com sucesso!');
                      }}
                      className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5 self-start sm:self-auto transition"
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                      <span>Desfazer</span>
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* ================================================================= */}
      {/* ABA 5: CONFIGURAÇÕES                                              */}
      {/* ================================================================= */}
      {tab === 'settings' && (
        <section className="bg-white rounded-3xl p-6 shadow-apple border border-navy-900/8 max-w-2xl space-y-5">
          <h3 className="text-lg font-bold text-navy-900">Configurações do Evento</h3>

          {/* Seletor Reversível de Modo de Operação */}
          <div className="rounded-2xl bg-surface p-4 border border-navy-900/10 space-y-2.5">
            <label className="block text-xs font-bold uppercase tracking-wider text-navy-900">
              Modo de Operação do Evento (Reversível a qualquer momento)
            </label>
            <select
              value={cfgOperationMode}
              onChange={(e) => setCfgOperationMode(e.target.value as OperationMode)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-navy-900/15 text-sm font-semibold text-navy-900"
            >
              <option value="unified_priority">
                Pátio Único com Prioridade (Todos no Pátio • Confirmados têm prioridade na fila)
              </option>
              <option value="two_floors">
                Dois Andares (Confirmados → Andar Inferior • Cadastro no Dia → Andar Superior)
              </option>
            </select>
            <p className="text-[11px] text-obsidian/65 leading-relaxed">
              Alternar entre os modos <strong>não apaga</strong> nenhuma sala, mesa ou aluno cadastrado. No modo{' '}
              <strong>Pátio Único</strong>, todos os alunos vão para o Pátio por ordem de chegada e confirmados
              previamente passam na frente na fila de espera.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-obsidian/65 mb-1">Nome do Evento</label>
              <input
                type="text"
                value={cfgEventName}
                onChange={(e) => setCfgEventName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-navy-900/10 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-obsidian/65 mb-1">Subtítulo / Escola</label>
              <input
                type="text"
                value={cfgSubtitle}
                onChange={(e) => setCfgSubtitle(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-navy-900/10 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-obsidian/65 mb-1">
                Tempo padrão na mesa (minutos)
              </label>
              <input
                type="number"
                min={1}
                max={120}
                value={cfgDuration}
                onChange={(e) => setCfgDuration(Number(e.target.value) || 20)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-navy-900/10 text-sm font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-obsidian/65 mb-1">
                Acréscimo inicial no Start Global (minutos)
              </label>
              <input
                type="number"
                min={0}
                max={60}
                value={cfgBonus}
                onChange={(e) => setCfgBonus(Number(e.target.value) || 0)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-navy-900/10 text-sm font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-obsidian/65 mb-1">
                Distribuição em cadeiras livres
              </label>
              <select
                value={cfgStrategy}
                onChange={(e) => setCfgStrategy(e.target.value as 'balanced' | 'sequential')}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-navy-900/10 text-sm"
              >
                <option value="balanced">Equilibrada (espalha entre salas/mesas)</option>
                <option value="sequential">Sequencial (enche Mesa 1, depois Mesa 2...)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-obsidian/65 mb-1">
                Auto-limpar tela no Modo Totem (segundos)
              </label>
              <input
                type="number"
                min={15}
                max={300}
                value={cfgTotemReset}
                onChange={(e) => setCfgTotemReset(Number(e.target.value) || 45)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-navy-900/10 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-obsidian/65 mb-1">PIN Professores</label>
              <input
                type="text"
                value={cfgTeacherPin}
                onChange={(e) => setCfgTeacherPin(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-navy-900/10 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-obsidian/65 mb-1">PIN Administração</label>
              <input
                type="text"
                value={cfgAdminPin}
                onChange={(e) => setCfgAdminPin(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-navy-900/10 text-sm font-mono"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={async () => {
                await updateSettings({
                  event_name: cfgEventName,
                  event_subtitle: cfgSubtitle,
                  session_duration_minutes: cfgDuration,
                  initial_bonus_minutes: cfgBonus,
                  allocation_strategy: cfgStrategy,
                  operation_mode: cfgOperationMode,
                  teacher_pin: cfgTeacherPin,
                  admin_pin: cfgAdminPin,
                  totem_auto_reset_seconds: cfgTotemReset,
                });
                showToast('Configurações salvas!');
              }}
              className="px-6 py-3 rounded-2xl bg-navy-900 hover:bg-navy-800 text-white text-sm font-bold transition shadow-apple"
            >
              Salvar Configurações
            </button>

            {!isSupabase && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('Restaurar dados iniciais de demonstração local?')) {
                    resetLocalDemo();
                    showToast('Dados locais restaurados.', 'info');
                  }
                }}
                className="px-4 py-2.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold transition"
              >
                Resetar Dados Locais
              </button>
            )}
          </div>
        </section>
      )}

      {/* ================================================================= */}
      {/* MODAL DE CONFIRMAÇÃO DO START GLOBAL (+5 MIN)                     */}
      {/* ================================================================= */}
      {confirmStartModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/70 backdrop-blur-md p-4">
          <div className="bg-white rounded-3xl p-7 max-w-md w-full shadow-apple-lg space-y-5 animate-slide-up">
            <div className="w-12 h-12 rounded-2xl gold-gradient text-navy-950 flex items-center justify-center shadow-gold">
              <Play className="w-6 h-6 fill-current" />
            </div>
            <div>
              <h3 className="text-xl font-bold text-navy-900">Iniciar Autógrafos Agora?</h3>
              <p className="text-sm text-obsidian/70 mt-1.5 leading-relaxed">
                Todos os <strong>{stats.preSeatedCount} aluno(s)</strong> já posicionados nas cadeiras começarão a
                contagem simultaneamente com{' '}
                <strong>
                  {snapshot.settings.session_duration_minutes + snapshot.settings.initial_bonus_minutes} minutos
                </strong>{' '}
                ({snapshot.settings.session_duration_minutes}m + {snapshot.settings.initial_bonus_minutes}m para
                acomodação).
              </p>
            </div>
            <div className="rounded-2xl bg-surface p-3.5 text-xs text-obsidian/65 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-gold-600 shrink-0 mt-0.5" />
              <span>Caso clique antes da hora por engano, você poderá reverter a ação imediatamente no Admin.</span>
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={async () => {
                  const count = await startEventGlobal('Admin');
                  setConfirmStartModal(false);
                  showToast(`Autógrafos iniciados para ${count} aluno(s) simultaneamente!`);
                }}
                className="flex-1 py-3.5 rounded-2xl bg-navy-900 hover:bg-navy-800 text-white font-bold text-sm transition"
              >
                Confirmar e Disparar Timers
              </button>
              <button
                type="button"
                onClick={() => setConfirmStartModal(false)}
                className="px-5 py-3.5 rounded-2xl bg-surface text-obsidian font-semibold text-sm"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL MOVER ALUNO MANUALMENTE (ANDAR / SALA / MESA)               */}
      {/* ================================================================= */}
      {movingStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/70 backdrop-blur-md p-4">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-apple-lg space-y-5 animate-slide-up">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-navy-900">Mover Aluno Manualmente</h3>
                <p className="text-xs text-obsidian/65 mt-0.5">{movingStudent.name}</p>
              </div>
              <button type="button" onClick={() => setMovingStudent(null)} className="p-1.5 rounded-full hover:bg-surface">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-obsidian/65 mb-1">Andar de destino</label>
                <select
                  value={moveFloor}
                  onChange={(e) => {
                    setMoveFloor(e.target.value as FloorType);
                    setMoveTableId('');
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-navy-900/10 text-sm"
                >
                  <option value="lower">Andar Inferior (Confirmados)</option>
                  <option value="upper">Andar Superior (Cadastro no Dia)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-obsidian/65 mb-1">
                  Mesa específica (ou deixe automático)
                </label>
                <select
                  value={moveTableId}
                  onChange={(e) => setMoveTableId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-navy-900/10 text-sm"
                >
                  <option value="">Automático (melhor vaga/menor fila deste andar)</option>
                  {snapshot.rooms
                    .filter((r) => r.floor === moveFloor)
                    .map((r) =>
                      snapshot.tables
                        .filter((t) => t.room_id === r.id)
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            {r.name} • {t.name} ({t.seat_count} lugares)
                          </option>
                        ))
                    )}
                </select>
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-obsidian/80 cursor-pointer">
                <input
                  type="checkbox"
                  checked={movePrioritize}
                  onChange={(e) => setMovePrioritize(e.target.checked)}
                />
                <span>Se for para fila de espera, colocar no topo (Prioridade)</span>
              </label>
            </div>

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await moveStudent(
                      movingStudent.id,
                      {
                        targetFloor: moveFloor,
                        tableId: moveTableId || undefined,
                        prioritizeQueue: movePrioritize,
                      },
                      'Admin'
                    );
                    showToast(`${movingStudent.name} movido(a) com sucesso!`);
                    setMovingStudent(null);
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Erro ao mover aluno.', 'error');
                  }
                }}
                className="flex-1 py-3 rounded-2xl bg-navy-900 text-white text-sm font-bold"
              >
                Confirmar Movimentação
              </button>
              <button
                type="button"
                onClick={() => setMovingStudent(null)}
                className="px-4 py-3 rounded-2xl bg-surface text-sm font-semibold"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL EDITAR DADOS DO ALUNO                                       */}
      {/* ================================================================= */}
      {editingStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/70 backdrop-blur-md p-4">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-apple-lg space-y-4 animate-slide-up">
            <div className="flex items-start justify-between">
              <h3 className="text-lg font-bold text-navy-900">Corrigir Dados do Aluno</h3>
              <button type="button" onClick={() => setEditingStudent(null)} className="p-1.5 rounded-full hover:bg-surface">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-obsidian/65 mb-1">Nome completo</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-navy-900/10 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-obsidian/65 mb-1">Turma / Série</label>
                <input
                  type="text"
                  value={editClass}
                  onChange={(e) => setEditClass(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-navy-900/10 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-obsidian/65 mb-1">Responsável</label>
                <input
                  type="text"
                  value={editGuardian}
                  onChange={(e) => setEditGuardian(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-navy-900/10 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-obsidian/80 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={editPreConfirmed}
                  onChange={(e) => setEditPreConfirmed(e.target.checked)}
                />
                <span>Constava na lista de presença confirmada</span>
              </label>
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={async () => {
                  await updateStudentDetails(
                    editingStudent.id,
                    {
                      name: editName.trim(),
                      class_name: editClass.trim(),
                      guardian_name: editGuardian.trim(),
                      pre_confirmed: editPreConfirmed,
                    },
                    'Admin'
                  );
                  showToast('Cadastro atualizado!');
                  setEditingStudent(null);
                }}
                className="flex-1 py-3 rounded-2xl bg-navy-900 text-white text-sm font-bold"
              >
                Salvar Alterações
              </button>
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="px-4 py-3 rounded-2xl bg-surface text-sm font-semibold"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL QR CODE DO ALUNO                                            */}
      {/* ================================================================= */}
      {qrStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/75 backdrop-blur-md p-4">
          <div className="max-w-lg w-full relative">
            <button
              type="button"
              onClick={() => setQrStudent(null)}
              className="absolute -top-3 -right-3 z-10 w-9 h-9 rounded-full bg-white text-navy-900 shadow-apple-lg flex items-center justify-center hover:bg-surface"
            >
              <X className="w-5 h-5" />
            </button>
            <StudentTicketCard
              student={qrStudent}
              rooms={snapshot.rooms}
              tables={snapshot.tables}
              students={snapshot.students}
              settings={snapshot.settings}
              nowMs={nowMs}
              showQr
              compact
            />
          </div>
        </div>
      )}
    </div>
  );
};
