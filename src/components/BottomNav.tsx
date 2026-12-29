import { BarChart2, CalendarDays, Timer } from 'lucide-react';
import { formatTimerMMSS } from '../lib/dateUtils';
import type { ActiveTab } from '../types/stk';

interface BottomNavProps {
  activeTab: ActiveTab;
  onSelect: (tab: ActiveTab) => void;
  focusRunning: boolean;
  focusRemainingSeconds: number;
}

export function BottomNav({
  activeTab,
  onSelect,
  focusRunning,
  focusRemainingSeconds,
}: BottomNavProps) {
  const tabs: { id: ActiveTab; label: string; icon: typeof CalendarDays }[] = [
    { id: 'TODAY', label: 'TODAY', icon: CalendarDays },
    { id: 'FOCUS', label: 'FOCUS', icon: Timer },
    { id: 'STATS', label: 'STATS', icon: BarChart2 },
  ];

  return (
    <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 max-w-[430px] mx-auto bg-[#0A0A0A] border-t border-[#1F1F1F] pb-[env(safe-area-inset-bottom)]">
      <div className="grid grid-cols-3 h-14">
        {tabs.map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              className={`relative flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                isActive ? 'text-[#00E5FF]' : 'text-[#888888] hover:text-[#F5F5F5]'
              }`}
            >
              {isActive && (
                <span className="absolute top-0 left-1/2 -translate-x-1/2 w-10 h-[2px] bg-[#00E5FF]" />
              )}
              <Icon size={16} strokeWidth={1.5} />
              <span className="font-mono text-[9px] tracking-[0.18em] tabular-nums">
                {id === 'FOCUS' && focusRunning
                  ? formatTimerMMSS(focusRemainingSeconds)
                  : label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
