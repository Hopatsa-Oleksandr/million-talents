import React, { useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Crown,
  Gift,
  Link2,
  Loader2,
  LogOut,
  Play,
  Send,
  Settings,
  Swords,
  User,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { QuestionPoolStats } from '../game/aiGenerator';
import { ConnectionStatus } from '../game/network';
import {
  AudioSettings,
  CustomPrizes,
  GameMode,
  PlayerInfo,
  RoomSettings,
  TimerOption,
} from '../game/types';

interface LobbyProps {
  playerName: string;
  onPlayerNameChange: (name: string) => void;
  settings: RoomSettings;
  onUpdateSettings: (next: RoomSettings) => void;
  roomCode: string;
  isHost: boolean;
  isConnectedToRoom: boolean;
  connectionStatus: ConnectionStatus;
  connectionMessage: string;
  players: PlayerInfo[];
  poolStats: QuestionPoolStats;
  audioSettings: AudioSettings;
  onToggleAudioQuick: () => void;
  onOpenSettings: () => void;
  onHostRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onStartGame: () => void;
}

const copyTextWithFallback = async (text: string): Promise<boolean> => {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback for restricted iframes
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
};

export const Lobby: React.FC<LobbyProps> = ({
  playerName,
  onPlayerNameChange,
  settings,
  onUpdateSettings,
  roomCode,
  isHost,
  isConnectedToRoom,
  connectionStatus,
  connectionMessage,
  players,
  poolStats,
  audioSettings,
  onToggleAudioQuick,
  onOpenSettings,
  onHostRoom,
  onJoinRoom,
  onLeaveRoom,
  onStartGame,
}) => {
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [prizesExpanded, setPrizesExpanded] = useState(false);

  const isOnlineMode = settings.mode !== 'solo';
  const canEditSettings = !isConnectedToRoom || isHost;

  const inviteUrl = roomCode
    ? `${window.location.origin}${window.location.pathname}?room=${roomCode}`
    : '';

  const setMode = (mode: GameMode) => {
    if (!canEditSettings) return;
    if (isConnectedToRoom && mode === 'solo') {
      onLeaveRoom();
    }
    onUpdateSettings({
      ...settings,
      mode,
      timerSeconds: mode === 'duel' ? 30 : settings.timerSeconds,
    });
  };

  const setTimer = (timerSeconds: TimerOption) => {
    if (!canEditSettings || settings.mode === 'duel') return;
    onUpdateSettings({ ...settings, timerSeconds });
  };

  const updatePrize = (key: keyof CustomPrizes, val: string) => {
    if (!canEditSettings) return;
    onUpdateSettings({
      ...settings,
      customPrizes: {
        ...settings.customPrizes,
        [key]: val,
      },
    });
  };

  const handleCopyCode = async () => {
    if (!roomCode) return;
    if (await copyTextWithFallback(roomCode)) {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!inviteUrl) return;
    if (await copyTextWithFallback(inviteUrl)) {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const handleShareTelegram = () => {
    if (!inviteUrl) return;
    const text = `✨ Заходи в «Миллион Талантов»! Комната ${roomCode} — нажми на ссылку, войдёшь автоматически:`;
    const tgUrl = `https://t.me/share/url?url=${encodeURIComponent(inviteUrl)}&text=${encodeURIComponent(text)}`;
    window.open(tgUrl, '_blank', 'noopener,noreferrer');
  };

  const maxPlayers = settings.mode === 'coop' ? 2 : 4;
  const canStart =
    settings.mode === 'solo' ||
    (isConnectedToRoom && isHost && players.length >= 2);

  const audioOn = audioSettings.musicEnabled || audioSettings.sfxEnabled;

  return (
    <div className="h-[100dvh] w-full flex flex-col overflow-hidden">
      <header className="flex items-center justify-between gap-4 px-4 sm:px-8 py-3 border-b border-slate-300/10 bg-[#050c24]/70 backdrop-blur-md shrink-0">
        <div className="font-display text-base sm:text-xl font-bold tracking-wide text-amber-300 whitespace-nowrap shrink-0">
          Миллион Талантов
        </div>

        <div className="hidden md:flex items-center gap-2 text-xs text-slate-400">
          <span>66 канонических книг</span>
          <span aria-hidden="true">·</span>
          <span>Синодальный перевод</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">В базе: {poolStats.total} (новых: {poolStats.unplayed})</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleAudioQuick}
            aria-label={audioOn ? 'Выключить звук' : 'Включить звук'}
            className="w-10 h-10 rounded-xl bg-[#0d1c45]/80 hover:bg-[#162c69] border border-slate-300/20 flex items-center justify-center text-slate-200 transition-colors cursor-pointer"
          >
            {audioOn ? (
              <Volume2 className="w-4 h-4 text-amber-300" />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-400" />
            )}
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 px-3.5 h-10 rounded-xl bg-[#0d1c45]/80 hover:bg-[#162c69] border border-slate-300/20 text-xs sm:text-sm font-semibold text-slate-100 whitespace-nowrap transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4 text-amber-300" />
            <span>Настройки и ИИ</span>
          </button>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto studio-scroll px-4 sm:px-8 py-4 sm:py-6 flex flex-col justify-start lg:justify-center">
        <div className="w-full max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-7 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-between gap-4">
            <div className="text-center lg:text-left space-y-2">
              <div className="text-xs font-medium text-amber-300/90 tracking-wide">
                Библейская телеигра-викторина · 15 ступеней Писания
              </div>
              <h1
                className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-transparent bg-clip-text bg-gradient-to-b from-amber-100 via-amber-300 to-amber-500 leading-tight"
                style={{ textWrap: 'balance' }}
              >
                Миллион Талантов
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 max-w-xl mx-auto lg:mx-0 leading-relaxed">
                Проверьте глубину знания Писания в атмосфере большой телестудии: играйте в одиночку,
                вдвоём в одном кресле по голосовой рации или в синхронной дуэли до 4 игроков.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(
                [
                  {
                    id: 'solo' as const,
                    title: 'Соло',
                    subtitle: '15 ступеней · Классика',
                    icon: <User className="w-4 h-4" />,
                  },
                  {
                    id: 'coop' as const,
                    title: 'Парное кресло',
                    subtitle: '2 игрока · Вместе',
                    icon: <Users className="w-4 h-4" />,
                  },
                  {
                    id: 'duel' as const,
                    title: 'Дуэль / Турнир',
                    subtitle: '2–4 игрока · 12 раундов',
                    icon: <Swords className="w-4 h-4" />,
                  },
                ] as const
              ).map((m) => {
                const active = settings.mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={!canEditSettings && !active}
                    onClick={() => setMode(m.id)}
                    className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                      active
                        ? 'bg-gradient-to-b from-[#1a337a]/95 to-[#0c1a47]/95 border-amber-300 shadow-[0_0_24px_rgba(245,158,11,0.25)]'
                        : 'bg-[#081332]/75 border-slate-300/15 hover:border-slate-300/35 text-slate-300'
                    }`}
                  >
                    <div
                      className={`inline-flex items-center gap-1.5 text-sm font-bold mb-1 ${
                        active ? 'text-amber-300' : 'text-slate-200'
                      }`}
                    >
                      {m.icon}
                      <span>{m.title}</span>
                    </div>
                    <div className="text-[11px] text-slate-400">{m.subtitle}</div>
                  </button>
                );
              })}
            </div>

            <div className="bg-[#081332]/82 backdrop-blur-md border border-slate-300/15 rounded-2xl p-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-slate-300">Ваше имя в студии</span>
                  <input
                    type="text"
                    maxLength={18}
                    value={playerName}
                    disabled={isConnectedToRoom}
                    onChange={(e) => onPlayerNameChange(e.target.value)}
                    placeholder="Например, Андрей"
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl bg-[#040a1f] border border-slate-600/70 focus:border-amber-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500 disabled:opacity-65"
                  />
                </label>

                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-amber-300" />
                    <span>Таймер на вопрос</span>
                  </span>
                  {settings.mode === 'duel' ? (
                    <div className="min-h-[44px] px-3.5 rounded-xl bg-[#040a1f] border border-amber-300/30 flex items-center text-xs font-semibold text-amber-200">
                      В Дуэли фиксирован: 30 сек на вопрос
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#040a1f] border border-slate-700/70 min-h-[44px]">
                      {([0, 30, 45] as TimerOption[]).map((sec) => {
                        const active = settings.timerSeconds === sec;
                        return (
                          <button
                            key={sec}
                            type="button"
                            disabled={!canEditSettings}
                            onClick={() => setTimer(sec)}
                            className={`rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                              active
                                ? 'bg-amber-400 text-slate-950 font-bold'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            {sec === 0 ? 'Выкл' : `${sec} сек`}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {settings.mode !== 'duel' && (
                <div className="pt-1 border-t border-slate-300/10">
                  <button
                    type="button"
                    onClick={() => setPrizesExpanded((v) => !v)}
                    className="w-full flex items-center justify-between text-xs font-semibold text-amber-200/90 hover:text-amber-200 py-1 cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <Gift className="w-3.5 h-3.5 text-amber-300" />
                      <span>Семейные / реальные призы на 5, 10 и 15 ступенях (необязательно)</span>
                    </span>
                    <span className="text-slate-400">{prizesExpanded ? 'Свернуть' : 'Настроить'}</span>
                  </button>

                  {prizesExpanded && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-2.5">
                      <input
                        type="text"
                        maxLength={32}
                        disabled={!canEditSettings}
                        value={settings.customPrizes.step5}
                        onChange={(e) => updatePrize('step5', e.target.value)}
                        placeholder="5-я: Чай с десертом"
                        className="px-3 py-2 rounded-xl bg-[#040a1f] border border-slate-700 focus:border-amber-400 focus:outline-none text-xs text-slate-100 placeholder:text-slate-500"
                      />
                      <input
                        type="text"
                        maxLength={32}
                        disabled={!canEditSettings}
                        value={settings.customPrizes.step10}
                        onChange={(e) => updatePrize('step10', e.target.value)}
                        placeholder="10-я: Выбор фильма"
                        className="px-3 py-2 rounded-xl bg-[#040a1f] border border-slate-700 focus:border-amber-400 focus:outline-none text-xs text-slate-100 placeholder:text-slate-500"
                      />
                      <input
                        type="text"
                        maxLength={32}
                        disabled={!canEditSettings}
                        value={settings.customPrizes.step15}
                        onChange={(e) => updatePrize('step15', e.target.value)}
                        placeholder="15-я: Ужин в кафе"
                        className="px-3 py-2 rounded-xl bg-[#040a1f] border border-slate-700 focus:border-amber-400 focus:outline-none text-xs text-slate-100 placeholder:text-slate-500"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 flex flex-col justify-between bg-[#081332]/86 backdrop-blur-xl border border-amber-300/25 rounded-2xl p-5 shadow-2xl gap-4">
            {!isOnlineMode ? (
              <div className="space-y-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-amber-300">
                    Классическая игра
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-300 mt-1 leading-relaxed">
                    Пятнадцать вопросов от 100 до 1 000 000 Талантов. Несгораемые рубежи на 5-й и 10-й
                    ступенях, четыре тактические подсказки и право забрать Таланты в любой момент.
                  </p>
                </div>

                <div className="space-y-2 text-xs text-slate-300 border-t border-slate-300/10 pt-3">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Уровень 1 (1–5):</span>
                    <span className="font-medium text-slate-100">Уверенная база</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Уровень 2 (6–10):</span>
                    <span className="font-medium text-slate-100">Глубокое чтение</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Уровень 3 (11–15):</span>
                    <span className="font-medium text-slate-100">Знатоки Писания</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Подсказки:</span>
                    <span className="font-medium text-amber-200">50:50 · Слово · Зал · ×2</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-amber-300">
                    {settings.mode === 'coop' ? 'Комната «Парное кресло»' : 'Турнирная комната'}
                  </h2>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                    {settings.mode === 'coop'
                      ? 'Играйте вдвоём на одной лестнице Талантов. Предлагайте варианты, общайтесь по рации и принимайте общее решение.'
                      : 'До 4 игроков отвечают одновременно вслепую за 30 секунд. Очки начисляются за точность и скорость реакции.'}
                  </p>
                </div>

                {!isConnectedToRoom ? (
                  <div className="space-y-3">
                    <button
                      type="button"
                      disabled={connectionStatus === 'connecting'}
                      onClick={onHostRoom}
                      className="w-full py-3 min-h-[46px] rounded-xl bg-gradient-to-r from-[#1c3988] to-[#122661] hover:from-[#2448ab] hover:to-[#18337d] border border-amber-300/50 text-amber-200 font-bold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
                    >
                      {connectionStatus === 'connecting' ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Crown className="w-4 h-4 text-amber-300" />
                      )}
                      <span>Создать комнату (получить код)</span>
                    </button>

                    <div className="flex items-center gap-2 text-[11px] text-slate-500">
                      <span className="h-px flex-1 bg-slate-700/70" />
                      <span>или войти по коду</span>
                      <span className="h-px flex-1 bg-slate-700/70" />
                    </div>

                    <div className="flex gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        value={joinCodeInput}
                        onChange={(e) => setJoinCodeInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="Код 4 цифры"
                        className="flex-1 min-w-0 px-3.5 py-2.5 min-h-[44px] rounded-xl bg-[#040a1f] border border-slate-600/70 focus:border-amber-400 focus:outline-none text-center font-mono-tabular text-base tracking-[0.25em] text-amber-200 placeholder:tracking-normal placeholder:text-xs placeholder:text-slate-500"
                      />
                      <button
                        type="button"
                        disabled={joinCodeInput.length !== 4 || connectionStatus === 'connecting'}
                        onClick={() => onJoinRoom(joinCodeInput)}
                        className="px-4 min-h-[44px] rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-45 text-slate-950 font-bold text-sm whitespace-nowrap transition-colors cursor-pointer"
                      >
                        Войти
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="rounded-xl bg-[#040b24] border border-amber-300/40 p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-[11px] text-slate-400">Код комнаты</div>
                          <div className="font-mono-tabular text-2xl font-extrabold tracking-[0.22em] text-amber-300">
                            {roomCode}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleCopyCode}
                            className="px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
                          >
                            {copiedCode ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                                <span>Скопировано</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Код</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={onLeaveRoom}
                            aria-label="Выйти из комнаты"
                            className="p-2 rounded-lg bg-rose-950/70 hover:bg-rose-900/80 text-rose-300 cursor-pointer"
                          >
                            <LogOut className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {roomCode && (
                        <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-800/80">
                          <button
                            type="button"
                            onClick={handleCopyInviteLink}
                            className="flex-1 min-w-[130px] h-9 rounded-lg border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
                            <span>{copiedLink ? 'Скопировано!' : 'Ссылка'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleShareTelegram}
                            className="flex-1 min-w-[130px] h-9 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>В Telegram</span>
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span>Участники в студии</span>
                        <span className="font-mono-tabular">
                          {players.length} / {maxPlayers}
                        </span>
                      </div>
                      <div className="space-y-1.5 max-h-[120px] overflow-y-auto studio-scroll">
                        {players.map((p) => (
                          <div
                            key={p.id}
                            className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900/65 border border-slate-700/50 text-xs sm:text-sm"
                          >
                            <span className="font-semibold text-slate-100 truncate">
                              {p.name}
                            </span>
                            <span className="text-[11px] text-amber-300 shrink-0">
                              {p.isHost ? 'Хост' : 'Игрок'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {connectionMessage && (
                  <p
                    className={`text-xs ${
                      connectionStatus === 'error' ? 'text-rose-300' : 'text-slate-400'
                    }`}
                  >
                    {connectionMessage}
                  </p>
                )}
              </div>
            )}

            <div className="pt-2 border-t border-slate-300/10">
              {isOnlineMode && isConnectedToRoom && !isHost ? (
                <div className="w-full py-3.5 px-4 rounded-xl bg-slate-900/70 border border-slate-700 text-center text-xs sm:text-sm text-slate-300">
                  Ожидаем запуск игры от хоста комнаты…
                </div>
              ) : (
                <button
                  type="button"
                  disabled={!canStart}
                  onClick={onStartGame}
                  className="w-full py-3.5 px-5 min-h-[50px] rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-400 hover:from-amber-300 hover:to-yellow-300 disabled:opacity-45 disabled:cursor-not-allowed text-slate-950 font-extrabold text-sm sm:text-base flex items-center justify-center gap-2 shadow-[0_6px_28px_rgba(245,158,11,0.35)] transition-all active:scale-[0.985] cursor-pointer"
                >
                  <Play className="w-5 h-5 fill-slate-950" />
                  <span>
                    {settings.mode === 'solo'
                      ? 'Начать игру'
                      : players.length < 2
                        ? 'Ожидаем второго игрока…'
                        : 'Начать эфир!'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};