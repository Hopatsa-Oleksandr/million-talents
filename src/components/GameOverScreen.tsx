import React from 'react';
import { Award, Gift, Home, RotateCcw, Trophy } from 'lucide-react';
import { formatTalents } from '../game/constants';
import { GameSummary } from '../game/types';

interface GameOverScreenProps {
  summary: GameSummary;
  isHostOrSolo: boolean;
  onPlayAgain: () => void;
  onReturnToLobby: () => void;
}

export const GameOverScreen: React.FC<GameOverScreenProps> = ({
  summary,
  isHostOrSolo,
  onPlayAgain,
  onReturnToLobby,
}) => {
  const isDuel = summary.mode === 'duel';
  const sortedDuel = [...(summary.duelStandings ?? [])].sort((a, b) => b.score - a.score);

  const headline = isDuel
    ? sortedDuel[0]
      ? `Победитель дуэли — ${sortedDuel[0].name}!`
      : 'Дуэль завершена'
    : summary.wonGrandPrize
      ? '1 000 000 Талантов!'
      : summary.walkedAway
        ? 'Таланты успешно забраны'
        : summary.finalAmount > 0
          ? 'Несгораемый рубеж защищён'
          : 'Достойная попытка';

  return (
    <div className="h-[100dvh] w-full flex items-center justify-center p-4 overflow-y-auto studio-scroll">
      <div className="w-full max-w-xl bg-[#081332]/92 backdrop-blur-xl border border-amber-300/35 rounded-3xl p-6 sm:p-8 shadow-[0_20px_60px_rgba(0,0,0,0.75)] text-center space-y-6">
        {/* Emblem */}
        <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-b from-amber-400/25 to-amber-600/10 border border-amber-300/50 flex items-center justify-center">
          {summary.wonGrandPrize || isDuel ? (
            <Trophy className="w-8 h-8 text-amber-300" />
          ) : (
            <Award className="w-8 h-8 text-amber-300" />
          )}
        </div>

        {/* Title & Amount */}
        <div className="space-y-2">
          <p className="text-xs font-medium text-amber-300/90">
            {isDuel
              ? 'Итоги библейского турнира'
              : summary.mode === 'coop'
                ? 'Результат команды «Парное кресло»'
                : 'Результат игры «Миллион Талантов»'}
          </p>
          <h1
            className="font-display text-2xl sm:text-4xl font-extrabold text-white leading-tight"
            style={{ textWrap: 'balance' }}
          >
            {headline}
          </h1>

          {!isDuel && (
            <div className="pt-2">
              <div className="font-mono-tabular text-3xl sm:text-5xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-amber-400 to-yellow-200">
                {formatTalents(summary.finalAmount)} Талантов
              </div>
              <p className="text-xs sm:text-sm text-slate-400 mt-1.5 tabular-nums">
                Верно пройдено ступеней: {summary.questionsAnswered} из {summary.totalQuestions}
              </p>
            </div>
          )}
        </div>

        {/* Duel Standings Table */}
        {isDuel && sortedDuel.length > 0 && (
          <div className="text-left space-y-2 bg-[#040b24]/80 border border-slate-300/15 rounded-2xl p-4">
            <div className="text-xs font-semibold text-slate-400 mb-2">
              Итоговая таблица лидеров
            </div>
            {sortedDuel.map((p, idx) => (
              <div
                key={p.id}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border ${
                  idx === 0
                    ? 'bg-amber-400/15 border-amber-300/50 text-amber-100'
                    : 'bg-slate-900/55 border-slate-700/50 text-slate-200'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono-tabular font-extrabold text-sm w-5 text-amber-300">
                    #{idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="font-bold text-sm truncate">{p.name}</div>
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      Верных ответов: {p.correctCount} / {summary.totalQuestions}
                    </div>
                  </div>
                </div>
                <div className="font-mono-tabular font-extrabold text-base text-amber-300 shrink-0">
                  {formatTalents(p.score)}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Unlocked Real / Family Prizes */}
        {!isDuel && summary.unlockedPrizes.length > 0 && (
          <div className="text-left bg-emerald-950/45 border border-emerald-400/35 rounded-2xl p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
              <Gift className="w-4 h-4" />
              <span>Открытые семейные призы</span>
            </div>
            <ul className="space-y-1.5">
              {summary.unlockedPrizes.map((pr) => (
                <li
                  key={pr.step}
                  className="text-sm text-emerald-100 flex items-center justify-between gap-2"
                >
                  <span className="font-semibold">{pr.title}</span>
                  <span className="text-xs text-emerald-300/80 font-mono-tabular">
                    Ступень {pr.step}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Actions */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          {isHostOrSolo ? (
            <button
              type="button"
              onClick={onPlayAgain}
              className="w-full sm:w-auto flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[48px] rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-extrabold text-sm whitespace-nowrap transition-all active:scale-[0.985] cursor-pointer shadow-lg"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Сыграть ещё раз</span>
            </button>
          ) : (
            <div className="w-full sm:flex-1 py-3 px-4 rounded-xl bg-slate-900/70 border border-slate-700 text-xs text-slate-300">
              Ожидаем решение хоста…
            </div>
          )}

          <button
            type="button"
            onClick={onReturnToLobby}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[48px] rounded-xl bg-[#0f1f4b] hover:bg-[#172e6d] border border-slate-300/25 text-slate-100 font-bold text-sm whitespace-nowrap transition-colors cursor-pointer"
          >
            <Home className="w-4 h-4 text-amber-300" />
            <span>В студию</span>
          </button>
        </div>
      </div>
    </div>
  );
};
