import React from 'react';
import { OPTION_LETTERS } from '../game/constants';

export type HexOptionVisualState =
  | 'idle'
  | 'pending'
  | 'suspense'
  | 'correct'
  | 'wrong'
  | 'eliminated'
  | 'duelLocked';

interface HexOptionProps {
  index: 0 | 1 | 2 | 3;
  text: string;
  state: HexOptionVisualState;
  disabled: boolean;
  onSelect: (index: 0 | 1 | 2 | 3) => void;
  /** Co-op proposals or Duel revealed player picks shown neatly on the option */
  playerTags?: Array<{ name: string; isSelf: boolean }>;
  /** Blink emerald when player got it wrong and this was the right option */
  highlightAsCorrect?: boolean;
}

export const HexOption: React.FC<HexOptionProps> = ({
  index,
  text,
  state,
  disabled,
  onSelect,
  playerTags = [],
  highlightAsCorrect = false,
}) => {
  const letter = OPTION_LETTERS[index];
  const isEliminated = state === 'eliminated';

  const outerBorderClasses = (() => {
    if (isEliminated) return 'bg-slate-700/35';
    if (state === 'correct' || highlightAsCorrect) {
      return 'bg-gradient-to-r from-emerald-200 via-emerald-400 to-amber-200';
    }
    if (state === 'wrong') {
      return 'bg-gradient-to-r from-rose-300 via-red-500 to-rose-300';
    }
    if (state === 'pending' || state === 'suspense' || state === 'duelLocked') {
      return 'bg-gradient-to-r from-amber-200 via-amber-400 to-yellow-200';
    }
    return 'bg-gradient-to-r from-slate-400/75 via-amber-200/60 to-slate-400/75 group-hover:from-amber-200 group-hover:via-amber-400 group-hover:to-amber-200';
  })();

  const innerFillClasses = (() => {
    if (isEliminated) {
      return 'bg-[#070e23]/40 text-slate-600';
    }
    if (state === 'correct' || highlightAsCorrect) {
      return 'bg-gradient-to-b from-emerald-500 via-emerald-600 to-emerald-800 text-white';
    }
    if (state === 'wrong') {
      return 'bg-gradient-to-b from-red-600 via-red-700 to-rose-900 text-white';
    }
    if (state === 'pending' || state === 'suspense' || state === 'duelLocked') {
      return 'bg-gradient-to-b from-amber-400 via-amber-500 to-orange-600 text-slate-950';
    }
    return 'bg-gradient-to-b from-[#132761] via-[#0b1945] to-[#07102f] text-slate-100 group-hover:from-[#1b357d] group-hover:via-[#11245d] group-hover:to-[#0a1640]';
  })();

  const animationClass = (() => {
    if (highlightAsCorrect || state === 'correct') return 'animate-correct-blink';
    if (state === 'suspense') return 'animate-suspense-glow';
    if (state === 'pending') return 'animate-pending-pulse';
    return '';
  })();

  const isDarkText = state === 'pending' || state === 'suspense' || state === 'duelLocked';

  return (
    <div className="relative flex items-center w-full">
      {/* Subtle studio side connector line */}
      <div
        aria-hidden="true"
        className={`hidden sm:block h-[1.5px] w-3 shrink-0 transition-colors ${
          state === 'pending' || state === 'suspense'
            ? 'bg-amber-300'
            : state === 'correct' || highlightAsCorrect
              ? 'bg-emerald-300'
              : 'bg-slate-400/45'
        }`}
      />

      <button
        type="button"
        disabled={disabled || isEliminated}
        onClick={() => onSelect(index)}
        aria-pressed={state === 'pending' || state === 'suspense' || state === 'duelLocked'}
        className={`group relative w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 transition-transform duration-150 ${
          !disabled && !isEliminated ? 'active:scale-[0.985] cursor-pointer' : 'cursor-default'
        } ${animationClass}`}
      >
        <div className={`hex-lozenge-outer p-[1.5px] transition-colors duration-200 ${outerBorderClasses}`}>
          <div
            className={`hex-lozenge-inner min-h-[50px] sm:min-h-[58px] px-5 sm:px-6 py-2 flex items-center justify-between gap-2 transition-colors duration-200 ${innerFillClasses}`}
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              {/* Iconic Diamond + Letter Marker */}
              <span className="flex items-center gap-1.5 shrink-0">
                <span
                  aria-hidden="true"
                  className={`inline-block w-2 h-2 rotate-45 ${
                    isEliminated
                      ? 'bg-slate-700'
                      : isDarkText
                        ? 'bg-slate-950'
                        : state === 'correct' || highlightAsCorrect
                          ? 'bg-amber-200'
                          : 'bg-amber-400'
                  }`}
                />
                <span
                  className={`font-mono-tabular font-bold text-sm sm:text-base ${
                    isEliminated
                      ? 'text-slate-600'
                      : isDarkText
                        ? 'text-slate-950'
                        : 'text-amber-300'
                  }`}
                >
                  {letter}:
                </span>
              </span>

              {/* Answer Text */}
              <span
                className={`text-[13px] sm:text-[15px] font-semibold leading-tight break-words ${
                  isEliminated ? 'opacity-0 select-none' : ''
                }`}
              >
                {text}
              </span>
            </div>

            {/* Co-op Proposal or Duel Reveal Tags */}
            {playerTags.length > 0 && !isEliminated && (
              <div className="flex items-center gap-1 shrink-0 max-w-[40%] overflow-hidden">
                {playerTags.map((tag, i) => (
                  <span
                    key={`${tag.name}-${i}`}
                    className={`text-[10px] sm:text-[11px] font-bold px-1.5 py-0.5 rounded truncate max-w-[82px] ${
                      isDarkText
                        ? 'bg-slate-950/20 text-slate-950'
                        : tag.isSelf
                          ? 'bg-amber-400/25 text-amber-200 border border-amber-300/40'
                          : 'bg-sky-400/25 text-sky-100 border border-sky-300/40'
                    }`}
                  >
                    {tag.name}
                  </span>
                ))}
              </div>
            )}

            {/* Two-tap confirmation hint when pending */}
            {state === 'pending' && playerTags.length === 0 && (
              <span className="hidden sm:inline-block shrink-0 text-[11px] font-bold text-slate-900/80 whitespace-nowrap">
                Подтвердить?
              </span>
            )}
          </div>
        </div>
      </button>

      <div
        aria-hidden="true"
        className={`hidden sm:block h-[1.5px] w-3 shrink-0 transition-colors ${
          state === 'pending' || state === 'suspense'
            ? 'bg-amber-300'
            : state === 'correct' || highlightAsCorrect
              ? 'bg-emerald-300'
              : 'bg-slate-400/45'
        }`}
      />
    </div>
  );
};
