import React from 'react';
import { Clock, Sparkles, Hourglass, CheckCircle2, AlertCircle } from 'lucide-react';
import type { Student } from '../types/event';
import { formatCountdown, getRemainingSeconds } from '../lib/time';

interface CountdownBadgeProps {
  student: Student;
  nowMs: number;
  dark?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}

export const CountdownBadge: React.FC<CountdownBadgeProps> = ({
  student,
  nowMs,
  dark = false,
  size = 'md',
}) => {
  if (student.status === 'pre_seated') {
    return (
      <div
        className={`inline-flex items-center gap-1 rounded-full font-medium whitespace-nowrap ${
          size === 'lg'
            ? 'px-4 py-2 text-sm'
            : size === 'xs'
            ? 'px-2 py-0.5 text-[10px]'
            : 'px-2.5 py-1 text-xs'
        } ${
          dark
            ? 'bg-gold-500/15 text-gold-300 border border-gold-400/30'
            : 'bg-navy-900/5 text-navy-800 border border-navy-900/10'
        }`}
      >
        <Sparkles className={`${size === 'xs' ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-gold-500 shrink-0`} />
        <span>{size === 'xs' ? 'Aguard. início' : 'Aguardando início oficial'}</span>
      </div>
    );
  }

  if (student.status === 'called') {
    return (
      <div
        className={`inline-flex items-center gap-1 rounded-full font-semibold animate-pulse-soft whitespace-nowrap ${
          size === 'lg'
            ? 'px-4 py-2 text-sm'
            : size === 'xs'
            ? 'px-2 py-0.5 text-[10px]'
            : 'px-2.5 py-1 text-xs'
        } bg-gold-500 text-navy-950 shadow-gold`}
      >
        <Hourglass className={`${size === 'xs' ? 'w-3 h-3' : 'w-3.5 h-3.5'} shrink-0`} />
        <span>{size === 'xs' ? 'Chamado' : 'Aguardando sentar'}</span>
      </div>
    );
  }

  if (student.status === 'finished') {
    return (
      <div
        className={`inline-flex items-center gap-1.5 rounded-full font-medium px-3 py-1 text-xs ${
          dark ? 'bg-white/10 text-white/70' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
        }`}
      >
        <CheckCircle2 className="w-3.5 h-3.5" />
        <span>Dispensado</span>
      </div>
    );
  }

  if (student.status !== 'seated') {
    return null;
  }

  const remaining = getRemainingSeconds(student.ends_at, nowMs);
  const total = Math.max(60, student.duration_seconds || 1200);
  const progress = Math.max(0, Math.min(100, (remaining / total) * 100));
  const isExpired = remaining <= 0;
  const isWarning = remaining > 0 && remaining <= 180; // últimos 3 min

  if (size === 'xs') {
    return (
      <div className="space-y-1 w-full">
        <div className="flex items-center justify-between gap-1.5">
          <div
            className={`inline-flex items-center gap-1 tabular-nums font-bold tracking-tight text-sm leading-none ${
              isExpired ? 'text-red-400' : isWarning ? 'text-gold-400' : dark ? 'text-white' : 'text-navy-900'
            }`}
          >
            {isExpired ? <AlertCircle className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5 opacity-75" />}
            <span>{isExpired ? '00:00' : formatCountdown(remaining)}</span>
          </div>
          {isExpired && (
            <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-red-500/25 text-red-200">
              Fim
            </span>
          )}
        </div>
        <div className={`w-full h-1 rounded-full overflow-hidden ${dark ? 'bg-white/10' : 'bg-navy-900/10'}`}>
          <div
            className={`h-full rounded-full transition-all duration-1000 ${
              isExpired ? 'bg-red-400' : isWarning ? 'bg-gold-400' : dark ? 'bg-gold-400/90' : 'bg-navy-900'
            }`}
            style={{ width: `${isExpired ? 100 : progress}%` }}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-1.5 w-full">
      <div className="flex items-center justify-between gap-2">
        <div
          className={`inline-flex items-center gap-1.5 tabular-nums font-bold tracking-tight ${
            size === 'lg' ? 'text-3xl' : size === 'sm' ? 'text-base' : 'text-xl'
          } ${
            isExpired
              ? 'text-red-400'
              : isWarning
              ? 'text-gold-400'
              : dark
              ? 'text-white'
              : 'text-navy-900'
          }`}
        >
          {isExpired ? (
            <AlertCircle className={size === 'lg' ? 'w-6 h-6' : 'w-4 h-4'} />
          ) : (
            <Clock className={`${size === 'lg' ? 'w-6 h-6' : 'w-4 h-4'} opacity-75`} />
          )}
          <span>{isExpired ? '00:00' : formatCountdown(remaining)}</span>
        </div>

        {isExpired ? (
          <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-red-500/20 text-red-300 border border-red-400/30">
            Tempo esgotado
          </span>
        ) : isWarning ? (
          <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-gold-500/20 text-gold-300 border border-gold-400/30">
            Reta final
          </span>
        ) : student.had_initial_bonus ? (
          <span
            className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
              dark ? 'bg-white/10 text-white/70' : 'bg-navy-900/5 text-navy-700'
            }`}
          >
            1ª rodada (+5m)
          </span>
        ) : null}
      </div>

      <div className={`w-full h-1.5 rounded-full overflow-hidden ${dark ? 'bg-white/10' : 'bg-navy-900/10'}`}>
        <div
          className={`h-full rounded-full transition-all duration-1000 ${
            isExpired ? 'bg-red-400' : isWarning ? 'bg-gold-400' : dark ? 'bg-gold-400/90' : 'bg-navy-900'
          }`}
          style={{ width: `${isExpired ? 100 : progress}%` }}
        />
      </div>
    </div>
  );
};
