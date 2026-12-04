import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { BookOpen, Monitor, Shield, Presentation, Wifi, Sparkles } from 'lucide-react';
import { useEvent } from '../store/EventContext';

export const Navbar: React.FC = () => {
  const location = useLocation();
  const { snapshot, connectionMode, totemMode } = useEvent();

  // Oculta navbar nas TVs de sala e no cartão individual do QR code para manter tela 100% limpa
  if (location.pathname.startsWith('/sala/') && !location.pathname.endsWith('/controle')) {
    return null;
  }
  if (location.pathname.startsWith('/a/')) {
    return null;
  }

  const isParentOnlyRoute = location.pathname.startsWith('/checkin');
  const hideStaffNav = totemMode || isParentOnlyRoute;

  const navItems = [
    { to: '/', label: 'Pais / Check-in', icon: BookOpen },
    { to: '/salas', label: 'Salas & TVs', icon: Monitor },
    { to: '/admin', label: 'Administração', icon: Shield },
    { to: '/apresentacao', label: 'Tutorial Equipe', icon: Presentation },
  ];

  return (
    <header className="sticky top-0 z-40 glass-light border-b border-navy-900/8 no-print">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <Link to={isParentOnlyRoute ? '/checkin' : '/'} className="flex items-center gap-3 group shrink-0">
          <div className="w-9 h-9 rounded-xl bg-navy-900 text-gold-400 flex items-center justify-center shadow-apple group-hover:scale-105 transition">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className={`leading-tight ${hideStaffNav ? 'block' : 'hidden sm:block'}`}>
            <p className="text-sm font-bold text-navy-900 tracking-tight">{snapshot.settings.event_name}</p>
            <p className="text-[11px] text-obsidian/55 font-medium">{snapshot.settings.event_subtitle}</p>
          </div>
        </Link>

        {/* No Modo Totem ou na rota /checkin (QR Code dos pais), remove totalmente as abas da equipe */}
        {!hideStaffNav && (
          <nav className="flex items-center gap-1 overflow-x-auto py-1">
            {navItems.map(({ to, label, icon: Icon }) => {
              const active =
                to === '/' ? location.pathname === '/' : location.pathname.startsWith(to);
              return (
                <Link
                  key={to}
                  to={to}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium whitespace-nowrap transition ${
                    active
                      ? 'bg-navy-900 text-white shadow-apple'
                      : 'text-obsidian/70 hover:text-navy-900 hover:bg-navy-900/5'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? 'text-gold-400' : ''}`} />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>
        )}

        <div className="hidden md:flex items-center gap-2 shrink-0">
          <span
            title={
              connectionMode === 'supabase_live'
                ? 'Conectado em tempo real ao Supabase'
                : connectionMode === 'supabase_polling'
                ? 'Sincronização automática ativa (HTTP)'
                : 'Modo Local (sincroniza entre abas deste navegador)'
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
              connectionMode === 'supabase_live'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : connectionMode === 'supabase_polling'
                ? 'bg-amber-50 text-amber-700 border-amber-200'
                : 'bg-navy-900/5 text-navy-800 border-navy-900/10'
            }`}
          >
            <Wifi className="w-3 h-3" />
            <span>
              {connectionMode === 'supabase_live'
                ? 'Ao Vivo'
                : connectionMode === 'supabase_polling'
                ? 'Sincronizando'
                : 'Modo Local'}
            </span>
          </span>
        </div>
      </div>
    </header>
  );
};
