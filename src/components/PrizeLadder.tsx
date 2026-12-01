import React from 'react';
import { Gift, ShieldCheck, X } from 'lucide-react';
import { PRIZE_LADDER } from '../game/constants';
import { CustomPrizes } from '../game/types';

interface PrizeLadderProps {
  currentStepIndex: number; // 0..14 (0-based active question)
  completedCount: number; // how many steps fully won
  customPrizes: CustomPrizes;
  isDrawer?: boolean;
  onCloseDrawer?: () => void;
}

export const PrizeLadder: React.FC<PrizeLadderProps> = ({
  currentStepIndex,
  completedCount,
  customPrizes,
  isDrawer = false,
  onCloseDrawer,
}) => {
  const reversed = [...PRIZE_LADDER].reverse();

  const getCustomPrize = (step: number): string => {
    if (step === 5) return customPrizes.step5.trim();
    if (step === 10) return customPrizes.step10.trim();
    if (step === 15) return customPrizes.step15.trim();
    return '';
  };

  const content = (
    <div className="flex flex-col h-full bg-[#07102b]/92 backdrop-blur-xl border-l border-slate-300/15 text-slate-100">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-300/10 shrink-0">
        <div>
          <h3 className="font-display text-base font-bold text-amber-300 tracking-wide">
            Лестница Талантов
          </h3>
          <p className="text-[11px] text-slate-400">
            Несгораемые: 5 и 10 ступени
          </p>
        </div>
        {isDrawer && onCloseDrawer && (
          <button
            type="button"
            onClick={onCloseDrawer}
            aria-label="Закрыть лестницу"
            className="w-9 h-9 flex items-center justify-center rounded-lg bg-slate-800/70 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto studio-scroll px-2.5 py-2 flex flex-col justify-between gap-0.5">
        {reversed.map((item) => {
          const idx = item.step - 1;
          const isCurrent = idx === currentStepIndex;
          const isCompleted = idx < completedCount;
          const prizeText = getCustomPrize(item.step);

          return (
            <div
              key={item.step}
              className={`relative rounded-lg px-2.5 py-1.5 transition-all duration-200 ${
                isCurrent
                  ? 'bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-400 text-slate-950 font-bold shadow-[0_0_16px_rgba(245,158,11,0.45)]'
                  : isCompleted
                    ? 'bg-emerald-500/12 text-emerald-200/90'
                    : item.safe
                      ? 'bg-slate-800/45 text-white font-semibold'
                      : 'text-amber-200/80'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs sm:text-[13px]">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`font-mono-tabular w-5 text-right text-[11px] ${
                      isCurrent
                        ? 'text-slate-950 font-extrabold'
                        : item.safe
                          ? 'text-amber-300 font-bold'
                          : 'text-slate-400'
                    }`}
                  >
                    {item.step}
                  </span>
                  <span
                    aria-hidden="true"
                    className={`inline-block w-1.5 h-1.5 rotate-45 shrink-0 ${
                      isCurrent
                        ? 'bg-slate-950'
                        : isCompleted
                          ? 'bg-emerald-400'
                          : item.safe
                            ? 'bg-amber-300'
                            : 'bg-slate-500/50'
                    }`}
                  />
                  <span className="font-mono-tabular tracking-tight truncate">
                    {item.label}
                  </span>
                </div>

                {item.safe && (
                  <ShieldCheck
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isCurrent ? 'text-slate-900' : 'text-amber-300'
                    }`}
                  />
                )}
              </div>

              {prizeText && (
                <div
                  className={`mt-0.5 pl-7 flex items-center gap-1 text-[10px] truncate ${
                    isCurrent ? 'text-slate-900 font-semibold' : 'text-amber-200/85'
                  }`}
                >
                  <Gift className="w-3 h-3 shrink-0" />
                  <span className="truncate">{prizeText}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  if (isDrawer) {
    return (
      <div
        className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-xs"
        onClick={onCloseDrawer}
      >
        <div
          className="w-[290px] max-w-[85vw] h-full shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          {content}
        </div>
      </div>
    );
  }

  return <aside className="hidden lg:block w-[264px] xl:w-[286px] shrink-0 h-full">{content}</aside>;
};
