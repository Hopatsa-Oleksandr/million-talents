import React from 'react';
import { BookOpen, Shield, Split, Users } from 'lucide-react';
import { OPTION_LETTERS } from '../game/constants';
import { AudienceVotes, LifelineKey, LifelinesState } from '../game/types';

interface LifelinesBarProps {
  lifelines: LifelinesState;
  disabled: boolean;
  doubleDipActive: boolean;
  onUseLifeline: (key: LifelineKey) => void;
}

export const LifelinesBar: React.FC<LifelinesBarProps> = ({
  lifelines,
  disabled,
  doubleDipActive,
  onUseLifeline,
}) => {
  const items: Array<{
    key: LifelineKey;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
    used: boolean;
    activeGlow?: boolean;
  }> = [
    {
      key: 'fiftyFifty',
      label: '50 : 50',
      shortLabel: '50:50',
      icon: <Split className="w-4 h-4" />,
      used: lifelines.fiftyFifty,
    },
    {
      key: 'concordance',
      label: 'Конкорданция',
      shortLabel: 'Слово',
      icon: <BookOpen className="w-4 h-4" />,
      used: lifelines.concordance,
    },
    {
      key: 'audience',
      label: 'Мнение зала',
      shortLabel: 'Зал',
      icon: <Users className="w-4 h-4" />,
      used: lifelines.audience,
    },
    {
      key: 'doubleDip',
      label: 'Право ×2',
      shortLabel: '×2',
      icon: <Shield className="w-4 h-4" />,
      used: lifelines.doubleDip,
      activeGlow: doubleDipActive,
    },
  ];

  return (
    <div className="flex items-center justify-center gap-2 sm:gap-3 flex-wrap">
      {items.map((item) => {
        const isDisabled = disabled || item.used;
        return (
          <button
            key={item.key}
            type="button"
            disabled={isDisabled}
            onClick={() => onUseLifeline(item.key)}
            title={item.label}
            className={`relative flex items-center gap-1.5 px-3 sm:px-3.5 py-2 min-h-[40px] rounded-xl border text-xs sm:text-[13px] font-semibold whitespace-nowrap shrink-0 transition-all duration-150 ${
              item.activeGlow
                ? 'bg-amber-500/25 border-amber-300 text-amber-200 shadow-[0_0_16px_rgba(245,158,11,0.45)]'
                : item.used
                  ? 'bg-slate-900/50 border-slate-700/60 text-slate-500 line-through cursor-not-allowed'
                  : disabled
                    ? 'bg-[#0c1a42]/70 border-slate-500/30 text-slate-400 cursor-not-allowed'
                    : 'bg-gradient-to-b from-[#172f73] to-[#0b1840] border-amber-300/45 text-slate-100 hover:border-amber-300 hover:from-[#214198] hover:to-[#11245b] active:scale-95 cursor-pointer shadow-md'
            }`}
          >
            <span className={item.used ? 'opacity-40' : 'text-amber-300'}>{item.icon}</span>
            <span className="hidden xs:inline sm:inline">{item.label}</span>
            <span className="inline xs:hidden sm:hidden">{item.shortLabel}</span>
          </button>
        );
      })}
    </div>
  );
};

interface AudiencePollPanelProps {
  votes: AudienceVotes;
  eliminatedIndices: number[];
}

export const AudiencePollPanel: React.FC<AudiencePollPanelProps> = ({
  votes,
  eliminatedIndices,
}) => {
  return (
    <div className="w-full max-w-md mx-auto bg-[#091538]/92 backdrop-blur-md border border-amber-300/35 rounded-xl px-4 py-3 shadow-xl">
      <div className="flex items-center justify-between text-xs text-amber-200 font-semibold mb-2">
        <span>Голосование зрителей в студии</span>
        <span className="text-slate-400 font-mono-tabular">100%</span>
      </div>
      <div className="grid grid-cols-4 gap-3 items-end h-20 pt-2">
        {votes.map((pct, idx) => {
          const isElim = eliminatedIndices.includes(idx);
          return (
            <div key={OPTION_LETTERS[idx]} className="flex flex-col items-center h-full justify-end">
              <span className="text-[11px] font-mono-tabular font-bold text-slate-200 mb-1">
                {isElim ? '—' : `${pct}%`}
              </span>
              <div className="w-full bg-slate-800/80 rounded-t-md h-12 flex items-end overflow-hidden">
                <div
                  className="w-full bg-gradient-to-t from-amber-600 via-amber-400 to-yellow-200 rounded-t-md transition-all duration-700 ease-out"
                  style={{ height: isElim ? '0%' : `${Math.max(6, pct)}%` }}
                />
              </div>
              <span className="mt-1 text-xs font-mono-tabular font-bold text-amber-300">
                {OPTION_LETTERS[idx]}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface ConcordanceHintPanelProps {
  hintText: string;
}

export const ConcordanceHintPanel: React.FC<ConcordanceHintPanelProps> = ({ hintText }) => {
  return (
    <div className="w-full max-w-2xl mx-auto bg-[#0e1b44]/92 backdrop-blur-md border border-amber-300/45 rounded-xl px-4 py-2.5 shadow-xl flex items-start gap-2.5">
      <BookOpen className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
      <div className="min-w-0">
        <div className="text-[11px] font-semibold text-amber-300 mb-0.5">
          Конкорданция — наводка по Писанию
        </div>
        <p className="text-xs sm:text-sm text-slate-100 leading-snug">{hintText}</p>
      </div>
    </div>
  );
};
