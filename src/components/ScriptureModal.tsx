import React from 'react';
import { ArrowRight, BookMarked, CheckCircle2, XCircle } from 'lucide-react';
import { Question } from '../game/types';

interface ScriptureModalProps {
  question: Question;
  isCorrect: boolean;
  isDuel: boolean;
  duelCountdownMs?: number;
  duelTotalMs?: number;
  canProceed: boolean;
  proceedLabel: string;
  onProceed: () => void;
  waitingForHost?: boolean;
}

export const ScriptureModal: React.FC<ScriptureModalProps> = ({
  question,
  isCorrect,
  isDuel,
  duelCountdownMs = 0,
  duelTotalMs = 4500,
  canProceed,
  proceedLabel,
  onProceed,
  waitingForHost = false,
}) => {
  const progressPct =
    isDuel && duelTotalMs > 0
      ? Math.max(0, Math.min(100, (duelCountdownMs / duelTotalMs) * 100))
      : 0;

  return (
    <div className="w-full max-w-2xl mx-auto bg-[#081332]/95 backdrop-blur-xl border border-amber-300/35 rounded-2xl p-3.5 sm:p-4 shadow-[0_14px_40px_rgba(0,0,0,0.65)]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          {isCorrect ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          ) : (
            <XCircle className="w-5 h-5 text-rose-400 shrink-0" />
          )}
          <span
            className={`text-sm font-bold ${
              isCorrect ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {isCorrect ? 'Верный ответ' : 'Неверный ответ'}
          </span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-amber-300">
            <BookMarked className="w-3.5 h-3.5 shrink-0" />
            {question.scriptureRef}
          </span>
        </div>

        {!isDuel && (
          <div className="shrink-0">
            {waitingForHost ? (
              <span className="text-xs text-slate-400">Ожидаем переход от хоста…</span>
            ) : (
              <button
                type="button"
                disabled={!canProceed}
                onClick={onProceed}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-bold text-xs sm:text-sm whitespace-nowrap transition-all active:scale-95 cursor-pointer shadow-md"
              >
                <span>{proceedLabel}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>

      <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
        {question.explanation}
      </p>

      {isDuel && (
        <div className="mt-3">
          <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
            <span>Следующий раунд дуэли</span>
            <span className="font-mono-tabular">
              {(duelCountdownMs / 1000).toFixed(1)} с
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-100"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
