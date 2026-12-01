import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  KeyRound,
  Loader2,
  Music,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  generateQuestionsBatch,
  getQuestionPoolStats,
  getStoredGeminiApiKey,
  QuestionPoolStats,
  resetPlayedHistory,
  saveGeminiApiKey,
} from '../game/aiGenerator';
import { AudioSettings } from '../game/types';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  audioSettings: AudioSettings;
  onUpdateAudio: (patch: Partial<AudioSettings>) => void;
  onPoolChanged?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  audioSettings,
  onUpdateAudio,
  onPoolChanged,
}) => {
  const [apiKey, setApiKey] = useState('');
  const [stats, setStats] = useState<QuestionPoolStats>(() => getQuestionPoolStats());
  const [generating, setGenerating] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (open) {
      setApiKey(getStoredGeminiApiKey());
      setStats(getQuestionPoolStats());
      setStatusMessage(null);
    }
  }, [open]);

  if (!open) return null;

  const handleSaveKey = (value: string) => {
    setApiKey(value);
    saveGeminiApiKey(value);
  };

  const handleGenerate = async () => {
    setGenerating(true);
    setStatusMessage(null);
    try {
      saveGeminiApiKey(apiKey);
      const res = await generateQuestionsBatch(apiKey);
      const updated = getQuestionPoolStats();
      setStats(updated);
      onPoolChanged?.();
      setStatusMessage({
        type: 'success',
        text: `Добавлено новых вопросов: ${res.addedCount}. Всего в базе: ${res.totalPool}.`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Ошибка генерации вопросов.',
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleResetHistory = () => {
    resetPlayedHistory();
    setStats(getQuestionPoolStats());
    onPoolChanged?.();
    setStatusMessage({
      type: 'success',
      text: 'История пройденных вопросов очищена. Вся база снова доступна без повторов.',
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Настройки студии"
        className="w-full max-w-lg max-h-[90dvh] flex flex-col bg-[#081332] border border-slate-300/20 rounded-2xl shadow-2xl overflow-hidden text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-300/10 shrink-0">
          <h2 className="font-display text-lg font-bold text-amber-300">
            Настройки студии
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть настройки"
            className="w-9 h-9 rounded-lg bg-slate-800/70 hover:bg-slate-700 flex items-center justify-center text-slate-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto studio-scroll p-5 space-y-6">
          {/* Audio Section */}
          <section className="space-y-3">
            <h3 className="text-sm font-bold text-slate-200">Звук и музыка</h3>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onUpdateAudio({ musicEnabled: !audioSettings.musicEnabled })}
                className={`flex items-center justify-center gap-2 px-3 py-2.5 min-h-[44px] rounded-xl border text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  audioSettings.musicEnabled
                    ? 'bg-amber-500/20 border-amber-300/60 text-amber-200'
                    : 'bg-slate-900/60 border-slate-700 text-slate-400'
                }`}
              >
                <Music className="w-4 h-4" />
                <span>Музыка: {audioSettings.musicEnabled ? 'Вкл' : 'Выкл'}</span>
              </button>

              <button
                type="button"
                onClick={() => onUpdateAudio({ sfxEnabled: !audioSettings.sfxEnabled })}
                className={`flex items-center justify-center gap-2 px-3 py-2.5 min-h-[44px] rounded-xl border text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  audioSettings.sfxEnabled
                    ? 'bg-amber-500/20 border-amber-300/60 text-amber-200'
                    : 'bg-slate-900/60 border-slate-700 text-slate-400'
                }`}
              >
                {audioSettings.sfxEnabled ? (
                  <Volume2 className="w-4 h-4" />
                ) : (
                  <VolumeX className="w-4 h-4" />
                )}
                <span>Эффекты: {audioSettings.sfxEnabled ? 'Вкл' : 'Выкл'}</span>
              </button>
            </div>

            <label className="block">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
                <span>Общая громкость</span>
                <span className="font-mono-tabular text-slate-200">
                  {Math.round(audioSettings.volume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(audioSettings.volume * 100)}
                onChange={(e) => onUpdateAudio({ volume: Number(e.target.value) / 100 })}
                className="w-full accent-amber-400 cursor-pointer"
              />
            </label>
          </section>

          <hr className="border-slate-300/10" />

          {/* Question Bank Section */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-200 flex items-center gap-2">
                <Database className="w-4 h-4 text-amber-300" />
                <span>База библейских вопросов</span>
              </h3>
              <span className="text-xs text-slate-400 font-mono-tabular">
                66 книг · Синодальный
              </span>
            </div>

            <div className="rounded-xl bg-[#0d1c45]/75 border border-slate-300/15 p-3.5 space-y-2">
              <p className="text-sm font-semibold text-slate-100 tabular-nums">
                В базе: <span className="text-amber-300">{stats.total}</span> вопросов (не сыграно:{' '}
                <span className="text-emerald-300">{stats.unplayed}</span>)
              </p>
              <div className="flex items-center gap-3 text-xs text-slate-400 tabular-nums">
                <span>Уровень 1: {stats.byTier[1].unplayed}/{stats.byTier[1].total}</span>
                <span aria-hidden="true">·</span>
                <span>Уровень 2: {stats.byTier[2].unplayed}/{stats.byTier[2].total}</span>
                <span aria-hidden="true">·</span>
                <span>Уровень 3: {stats.byTier[3].unplayed}/{stats.byTier[3].total}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleResetHistory}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-slate-800/75 hover:bg-slate-700/80 border border-slate-600/60 text-xs sm:text-sm font-semibold text-slate-200 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 text-amber-300" />
              <span>Сбросить историю пройденных вопросов</span>
            </button>
          </section>

          <hr className="border-slate-300/10" />

          {/* Gemini AI Infinite Generator Section */}
          <section className="space-y-3">
            <h3 className="text-sm font-bold text-amber-200 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-300" />
              <span>ИИ-генератор новых вопросов (Бесконечная база)</span>
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Создаёт 15 новых вопросов (по 5 каждого уровня) через Gemini 2.5 Flash строго по 66 каноническим книгам в Синодальном переводе без повторения пройденных тем.
            </p>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-amber-300" />
                <span>Gemini API-ключ (сохраняется локально в браузере)</span>
              </span>
              <input
                type="password"
                value={apiKey}
                onChange={(e) => handleSaveKey(e.target.value)}
                placeholder="AIza..."
                autoComplete="off"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#050d24] border border-slate-600/70 focus:border-amber-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500 font-mono-tabular"
              />
            </label>

            <button
              type="button"
              disabled={generating}
              onClick={handleGenerate}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 min-h-[46px] rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 hover:from-amber-300 hover:to-yellow-400 disabled:opacity-60 text-slate-950 font-bold text-sm transition-all active:scale-[0.99] cursor-pointer shadow-lg"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Генерация пакета (+15 вопросов)…</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Сгенерировать новый пакет (+15 вопросов)</span>
                </>
              )}
            </button>

            {statusMessage && (
              <div
                className={`rounded-xl px-3.5 py-2.5 text-xs leading-relaxed flex items-start gap-2 border ${
                  statusMessage.type === 'success'
                    ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-200'
                    : 'bg-rose-950/70 border-rose-500/40 text-rose-200'
                }`}
              >
                {statusMessage.type === 'success' && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                )}
                <span>{statusMessage.text}</span>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
