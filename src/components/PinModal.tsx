import React, { useState } from 'react';
import { Lock, ShieldCheck, X } from 'lucide-react';

interface PinModalProps {
  title: string;
  subtitle: string;
  expectedPins: string[];
  hint?: string;
  onSuccess: () => void;
  onCancel?: () => void;
}

export const PinModal: React.FC<PinModalProps> = ({
  title,
  subtitle,
  expectedPins,
  hint,
  onSuccess,
  onCancel,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (expectedPins.includes(pin.trim())) {
      setError(false);
      onSuccess();
    } else {
      setError(true);
      setPin('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/70 backdrop-blur-md p-4 animate-fade-in">
      <div className="relative w-full max-w-sm rounded-3xl bg-white p-7 shadow-apple-lg border border-navy-900/10">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="absolute right-4 top-4 p-2 rounded-full text-obsidian/50 hover:bg-surface hover:text-obsidian transition"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        )}

        <div className="w-12 h-12 rounded-2xl bg-navy-900 text-gold-400 flex items-center justify-center mb-5 shadow-apple">
          <Lock className="w-6 h-6" />
        </div>

        <h2 className="text-xl font-semibold text-navy-900 tracking-tight">{title}</h2>
        <p className="text-sm text-obsidian/65 mt-1">{subtitle}</p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              value={pin}
              onChange={(e) => {
                setError(false);
                setPin(e.target.value);
              }}
              placeholder="Digite o PIN"
              className={`w-full text-center text-2xl tracking-[0.4em] font-semibold px-4 py-3.5 rounded-2xl border bg-surface focus:bg-white focus:outline-none transition ${
                error
                  ? 'border-red-500 ring-2 ring-red-500/20'
                  : 'border-navy-900/15 focus:border-gold-500 focus:ring-2 focus:ring-gold-500/20'
              }`}
            />
            {error && (
              <p className="text-xs text-red-600 font-medium mt-2 text-center">
                PIN incorreto. Tente novamente.
              </p>
            )}
            {hint && <p className="text-xs text-obsidian/50 mt-2 text-center">{hint}</p>}
          </div>

          <button
            type="submit"
            className="w-full py-3.5 rounded-2xl bg-navy-900 hover:bg-navy-800 text-white font-semibold text-sm flex items-center justify-center gap-2 transition shadow-apple"
          >
            <ShieldCheck className="w-4 h-4 text-gold-400" />
            Entrar
          </button>
        </form>
      </div>
    </div>
  );
};
