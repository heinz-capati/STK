import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, LayoutGrid, Lock, LogOut } from 'lucide-react';
import type { IdleLockState } from '../hooks/useIdleLock';
import { formatShiftHMS } from '../lib/dateUtils';
import { vltUrl } from '../lib/supabase';
import type { ActiveTab, ShiftLog } from '../types/stk';
import { StkLogo } from './StkLogo';

interface TopBarProps {
  activeShift: ShiftLog | null;
  activeShiftElapsedSeconds: number;
  onToggleShift: () => void;
  desktopPane: Exclude<ActiveTab, 'FOCUS'>;
  onDesktopPaneChange: (pane: Exclude<ActiveTab, 'FOCUS'>) => void;
  idleLock: IdleLockState;
  onSignOut: () => void;
}

export function TopBar({
  activeShift,
  activeShiftElapsedSeconds,
  onToggleShift,
  desktopPane,
  onDesktopPaneChange,
  idleLock,
  onSignOut,
}: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [pinDraft, setPinDraft] = useState('');
  const [editingPin, setEditingPin] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: Event) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
        setEditingPin(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setEditingPin(false);
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const handleOpenVlt = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    setMenuOpen(false);
    setEditingPin(false);
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    const isDesktop = window.matchMedia('(min-width: 1024px)').matches;
    if (!isDesktop || isStandalone) {
      window.location.href = vltUrl;
    } else {
      window.open(vltUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleSavePin = () => {
    idleLock.setPin(pinDraft);
    setPinDraft('');
    setEditingPin(false);
  };

  return (
    <header className="sticky top-0 z-30 w-full bg-[#0A0A0A] border-b border-[#1F1F1F] pt-[calc(env(safe-area-inset-top)+0.25rem)]">
      <div className="h-12 px-3.5 flex items-center justify-between gap-2">
      {/* Left: Geometric STK logo + ecosystem app-switcher icon */}
      <div className="flex items-center gap-2 shrink-0 relative" ref={menuRef}>
        <StkLogo size={16} />
        <div className="relative group">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            title="Switch App: STK / VLT"
            aria-label="Switch App: STK / VLT"
            className="p-1.5 text-[#888888] hover:text-[#F5F5F5] border border-transparent hover:border-[#1F1F1F] transition-colors duration-150 cursor-pointer"
          >
            <LayoutGrid size={14} strokeWidth={1.5} />
          </button>
          {!menuOpen && (
            <span className="pointer-events-none hidden lg:group-hover:block absolute left-0 top-9 whitespace-nowrap bg-[#111111] border border-[#1F1F1F] px-2 py-1 font-mono text-[9px] tracking-[0.12em] text-[#F5F5F5] z-40">
              Switch App: STK / VLT
            </span>
          )}
        </div>

        {/* Desktop-only TODAY | STATS toggle inside TopBar */}
        <nav className="hidden lg:flex items-center ml-2 pl-3 border-l border-[#1F1F1F] gap-1">
          {(['TODAY', 'STATS'] as const).map((tab) => {
            const active = desktopPane === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => onDesktopPaneChange(tab)}
                className={`px-2 py-1 font-mono text-[10px] tracking-[0.16em] transition-colors duration-150 cursor-pointer ${
                  active ? 'text-[#00E5FF]' : 'text-[#888888] hover:text-[#F5F5F5]'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </nav>

        {menuOpen && (
          <div className="absolute left-0 top-10 w-[236px] bg-[#111111] border border-[#1F1F1F] shadow-2xl z-40">
            <div className="px-3 py-2 border-b border-[#1F1F1F] font-mono text-[9px] tracking-[0.18em] text-[#555555] uppercase">
              Ecosystem
            </div>
            <div className="p-1.5 border-b border-[#1F1F1F] space-y-0.5">
              <div className="flex items-center justify-between px-2.5 py-2 bg-[#0A0A0A] border border-[#1F1F1F]">
                <span className="font-mono text-[11px] tracking-[0.16em] text-[#00E5FF]">STK</span>
                <span className="font-mono text-[9px] tracking-[0.12em] text-[#555555]">
                  ACTIVE
                </span>
              </div>
              <a
                href={vltUrl}
                onClick={handleOpenVlt}
                className="flex items-center justify-between px-2.5 py-2 text-[#888888] hover:text-[#F5F5F5] hover:bg-[#161616] transition-colors duration-150"
              >
                <span className="font-mono text-[11px] tracking-[0.16em]">VLT</span>
                <ArrowUpRight size={13} strokeWidth={1.5} />
              </a>
            </div>

            <div className="px-3 py-2 border-b border-[#1F1F1F] font-mono text-[9px] tracking-[0.18em] text-[#555555] uppercase">
              Security · Supabase
            </div>
            <div className="p-1.5 space-y-0.5">
              <button
                type="button"
                onClick={() => idleLock.setEnabled(!idleLock.isEnabled)}
                className="w-full flex items-center justify-between px-2.5 py-2 text-[11px] text-[#F5F5F5] hover:bg-[#161616] transition-colors duration-150 cursor-pointer"
              >
                <span>5m Idle Lock</span>
                <span
                  className={`font-mono text-[10px] tracking-[0.12em] ${
                    idleLock.isEnabled ? 'text-[#00E5FF]' : 'text-[#555555]'
                  }`}
                >
                  {idleLock.isEnabled ? 'ON' : 'OFF'}
                </span>
              </button>

              {editingPin ? (
                <div className="px-2.5 py-2 space-y-2 bg-[#0A0A0A] border border-[#1F1F1F]">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    autoFocus
                    value={pinDraft}
                    onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="4-digit PIN (blank clears)"
                    className="w-full bg-[#111111] border border-[#1F1F1F] px-2 py-1.5 font-mono text-base lg:text-[11px] text-[#F5F5F5] placeholder:text-[#555555] focus:outline-none focus:border-[#00E5FF]"
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleSavePin}
                      className="flex-1 bg-[#00E5FF] text-[#0A0A0A] font-mono text-[10px] font-semibold py-1 uppercase cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPin(false);
                        setPinDraft('');
                      }}
                      className="flex-1 border border-[#1F1F1F] text-[#888888] font-mono text-[10px] py-1 uppercase cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditingPin(true)}
                  className="w-full flex items-center justify-between px-2.5 py-2 text-[11px] text-[#F5F5F5] hover:bg-[#161616] transition-colors duration-150 cursor-pointer"
                >
                  <span>Lock PIN</span>
                  <span className="font-mono text-[10px] text-[#888888]">
                    {idleLock.hasPin ? 'SET' : 'NONE'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  idleLock.lockNow();
                }}
                className="w-full flex items-center justify-between px-2.5 py-2 text-[11px] text-[#888888] hover:text-[#F5F5F5] hover:bg-[#161616] transition-colors duration-150 cursor-pointer"
              >
                <span>Lock Now</span>
                <Lock size={12} strokeWidth={1.5} />
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onSignOut();
                }}
                className="w-full flex items-center justify-between px-2.5 py-2 text-[11px] text-[#888888] hover:text-[#F5F5F5] hover:bg-[#161616] transition-colors duration-150 cursor-pointer"
              >
                <span>Sign Out</span>
                <LogOut size={12} strokeWidth={1.5} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Right: Enhanced "SHF" pill button toggling CAPSO shift timer */}
      <button
        type="button"
        onClick={onToggleShift}
        aria-pressed={Boolean(activeShift)}
        title={activeShift ? 'End CAPSO shift' : 'Start CAPSO shift'}
        className={`shrink-0 h-7 px-2.5 rounded-full border font-mono text-[10px] tracking-[0.14em] tabular-nums transition-all duration-150 cursor-pointer flex items-center gap-1.5 ${
          activeShift
            ? 'border-[#00E5FF] text-[#00E5FF] bg-[#00E5FF]/15 shadow-[0_0_12px_rgba(0,229,255,0.28)]'
            : 'border-[#1F1F1F] text-[#888888] bg-transparent hover:text-[#F5F5F5] hover:border-[#333333]'
        }`}
      >
        <span>SHF</span>
        {activeShift && (
          <>
            <span className="text-[#00E5FF]/60">·</span>
            <span>{formatShiftHMS(activeShiftElapsedSeconds)}</span>
          </>
        )}
      </button>
      </div>
    </header>
  );
}
