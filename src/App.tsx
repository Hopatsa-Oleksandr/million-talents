import { useCallback, useEffect, useRef, useState } from 'react';
import { GameOverScreen } from './components/GameOverScreen';
import { GameScreen } from './components/GameScreen';
import { Lobby } from './components/Lobby';
import { SettingsModal } from './components/SettingsModal';
import { StudioBackgroundCanvas } from './components/StudioBackgroundCanvas';
import {
  getQuestionPoolStats,
  markQuestionsPlayed,
  selectQuestionsForGame,
} from './game/aiGenerator';
import { keepAliveManager } from './game/keepAlive';
import { ConnectionStatus, networkManager } from './game/network';
import { soundEngine } from './game/sound';
import {
  AudioSettings,
  GameSummary,
  PeerPacket,
  PlayerInfo,
  Question,
  QuestionTier,
  ReactionEvent,
  ReactionId,
  RoomSettings,
  ScreenView,
} from './game/types';

const PLAYER_NAME_KEY = 'mt_player_name_v1';

const DEFAULT_SETTINGS: RoomSettings = {
  mode: 'solo',
  timerSeconds: 0,
  customPrizes: {
    step5: '',
    step10: '',
    step15: '',
  },
};

export default function App() {
  const [screen, setScreen] = useState<ScreenView>('lobby');
  const [playerName, setPlayerName] = useState<string>(() => {
    try {
      return localStorage.getItem(PLAYER_NAME_KEY) || 'Игрок';
    } catch {
      return 'Игрок';
    }
  });

  const [settings, setSettings] = useState<RoomSettings>(DEFAULT_SETTINGS);
  const [roomCode, setRoomCode] = useState('');
  const [localPlayerId, setLocalPlayerId] = useState('solo-local');
  const [isHost, setIsHost] = useState(true);
  const [isConnectedToRoom, setIsConnectedToRoom] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('idle');
  const [connectionMessage, setConnectionMessage] = useState('');
  const [players, setPlayers] = useState<PlayerInfo[]>([]);

  const [matchQuestions, setMatchQuestions] = useState<Question[]>([]);
  const [gameSummary, setGameSummary] = useState<GameSummary | null>(null);
  const [incomingPacket, setIncomingPacket] = useState<{
    seq: number;
    packet: PeerPacket;
    fromPeerId: string;
  } | null>(null);

  const [activeTier, setActiveTier] = useState<QuestionTier>(1);
  const [isSuspense, setIsSuspense] = useState(false);
  const [celebrationTrigger, setCelebrationTrigger] = useState(0);
  const [micAvailable, setMicAvailable] = useState(false);
  const [localAudioLevel, setLocalAudioLevel] = useState(0);
  const [activeReactions, setActiveReactions] = useState<ReactionEvent[]>([]);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(() =>
    soundEngine.getSettings()
  );
  const [poolStats, setPoolStats] = useState(() => getQuestionPoolStats());

  const packetSeqRef = useRef(0);
  const settingsRef = useRef(settings);
  const playersRef = useRef(players);
  const screenRef = useRef(screen);
  const playerNameRef = useRef(playerName);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    playersRef.current = players;
  }, [players]);

  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);

  useEffect(() => {
    playerNameRef.current = playerName;
  }, [playerName]);

  useEffect(() => {
    const unlockOnce = () => {
      soundEngine.unlock();
      window.removeEventListener('pointerdown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    return () => window.removeEventListener('pointerdown', unlockOnce);
  }, []);

  useEffect(() => {
    if (screen === 'game') {
      keepAliveManager.start();
    } else {
      keepAliveManager.stop();
    }
    return () => {
      keepAliveManager.stop();
    };
  }, [screen]);

  const handlePlayerNameChange = (name: string) => {
    setPlayerName(name);
    try {
      localStorage.setItem(PLAYER_NAME_KEY, name);
    } catch {
      // ignore
    }
  };

  const pushReactionToast = useCallback((event: ReactionEvent) => {
    soundEngine.playReaction();
    setActiveReactions((prev) => [...prev.slice(-3), event]);
    window.setTimeout(() => {
      setActiveReactions((prev) => prev.filter((r) => r.uid !== event.uid));
    }, 2500);
  }, []);

  const handleJoinRoom = useCallback(async (code: string) => {
    soundEngine.unlock();
    try {
      const displayName = playerNameRef.current.trim() || 'Игрок';
      const { roomCode: cleanCode, playerId } = await networkManager.joinRoom(
        code,
        displayName
      );
      setRoomCode(cleanCode);
      setLocalPlayerId(playerId);
      setIsHost(false);
      setIsConnectedToRoom(true);
    } catch (err) {
      setConnectionStatus('error');
      setConnectionMessage(
        err instanceof Error ? err.message : 'Не удалось войти в комнату.'
      );
    }
  }, []);

  // Auto-join via ?room=XXXX invite link
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const inviteCode = params.get('room')?.replace(/\D/g, '').slice(0, 4);
    if (inviteCode && inviteCode.length === 4) {
      window.history.replaceState({}, '', window.location.pathname);
      setSettings((prev) => ({
        ...prev,
        mode: prev.mode === 'solo' ? 'coop' : prev.mode,
      }));
      void handleJoinRoom(inviteCode);
    }
  }, [handleJoinRoom]);

  useEffect(() => {
    networkManager.setCallbacks({
      onConnectionStatus: (status, message) => {
        setConnectionStatus(status);
        setConnectionMessage(message ?? '');
      },
      onMicStateChange: (available) => {
        setMicAvailable(available);
      },
      onAudioLevel: (lvl) => {
        setLocalAudioLevel(lvl);
      },
      onPeerDisconnect: (peerId) => {
        if (networkManager.getRole() === 'host') {
          // В бою игрока не удаляем — даём ему переподключиться
          if (screenRef.current === 'lobby') {
            const updated = playersRef.current.filter((p) => p.id !== peerId);
            setPlayers(updated);
            networkManager.syncLobbyFromHost(settingsRef.current, updated);
          }
        } else if (screenRef.current === 'lobby') {
          setConnectionStatus('error');
          setConnectionMessage('Соединение с хостом разорвано.');
          setIsConnectedToRoom(false);
        }
      },
      onPacket: (packet, fromPeerId) => {
        if (packet.type === 'JOIN_REQUEST' && networkManager.getRole() === 'host') {
          const cleanName = packet.playerName.trim() || `Игрок ${playersRef.current.length + 1}`;

          // Если игра уже идёт — пускаем обратно переподключившегося игрока
          if (screenRef.current !== 'lobby') {
            const reconnecting = playersRef.current.find(
              (p) => !p.isHost && (p.id === packet.playerId || p.name === cleanName)
            );
            if (reconnecting) {
              const updatedPlayers = playersRef.current.map((p) =>
                p === reconnecting ? { ...p, id: packet.playerId } : p
              );
              setPlayers(updatedPlayers);
              networkManager.syncLobbyFromHost(settingsRef.current, updatedPlayers);
              networkManager.callPeerWithStream(packet.playerId);
              return;
            }
            networkManager.sendToPeer(fromPeerId, {
              type: 'JOIN_REJECTED',
              reason: 'Игра в этой комнате уже началась.',
            });
            return;
          }

          const maxAllowed = settingsRef.current.mode === 'coop' ? 2 : 4;
          const exists = playersRef.current.some((p) => p.id === packet.playerId);
          if (!exists && playersRef.current.length >= maxAllowed) {
            networkManager.sendToPeer(fromPeerId, {
              type: 'JOIN_REJECTED',
              reason: `В комнате уже максимум игроков (${maxAllowed}).`,
            });
            return;
          }

          const nextPlayers: PlayerInfo[] = exists
            ? playersRef.current
            : [
                ...playersRef.current,
                {
                  id: packet.playerId,
                  name: cleanName,
                  isHost: false,
                  score: 0,
                  correctCount: 0,
                  isSpeaking: false,
                },
              ];

          setPlayers(nextPlayers);
          networkManager.syncLobbyFromHost(settingsRef.current, nextPlayers);
          networkManager.callPeerWithStream(packet.playerId);
          return;
        }

        if (packet.type === 'JOIN_REJECTED') {
          networkManager.disconnect();
          setIsConnectedToRoom(false);
          setConnectionStatus('error');
          setConnectionMessage(packet.reason);
          return;
        }

        if (packet.type === 'LOBBY_SYNC') {
          setRoomCode(packet.roomCode);
          setSettings(packet.settings);
          setPlayers(packet.players);
          setIsConnectedToRoom(true);
          return;
        }

        if (packet.type === 'GAME_START') {
          setSettings(packet.settings);
          setPlayers(packet.players);
          setMatchQuestions(packet.questions);
          setGameSummary(null);
          setActiveTier(1);
          soundEngine.playStartGame();
          setScreen('game');
          return;
        }

        if (packet.type === 'RETURN_TO_LOBBY') {
          soundEngine.stopMusic();
          setActiveTier(1);
          setIsSuspense(false);
          setScreen('lobby');
          return;
        }

        if (packet.type === 'REACTION') {
          pushReactionToast(packet.event);
          return;
        }

        if (packet.type === 'PTT_STATUS') {
          setPlayers((prev) =>
            prev.map((p) =>
              p.id === packet.playerId ? { ...p, isSpeaking: packet.isSpeaking } : p
            )
          );
          return;
        }

        packetSeqRef.current += 1;
        setIncomingPacket({
          seq: packetSeqRef.current,
          packet,
          fromPeerId,
        });
      },
    });

    return () => {
      networkManager.setCallbacks(null);
    };
  }, [pushReactionToast]);

  const handleUpdateSettings = (next: RoomSettings) => {
    setSettings(next);
    if (isConnectedToRoom && isHost) {
      networkManager.syncLobbyFromHost(next, players);
    }
  };

  const handleHostRoom = async () => {
    soundEngine.unlock();
    try {
      const displayName = playerName.trim() || 'Хост';
      const { roomCode: code, playerId } = await networkManager.hostRoom(displayName);
      setRoomCode(code);
      setLocalPlayerId(playerId);
      setIsHost(true);
      setIsConnectedToRoom(true);
      setPlayers([
        {
          id: playerId,
          name: displayName,
          isHost: true,
          score: 0,
          correctCount: 0,
          isSpeaking: false,
        },
      ]);
    } catch (err) {
      setConnectionStatus('error');
      setConnectionMessage(
        err instanceof Error ? err.message : 'Не удалось создать комнату.'
      );
    }
  };

  const handleLeaveRoom = () => {
    networkManager.disconnect();
    setIsConnectedToRoom(false);
    setRoomCode('');
    setPlayers([]);
    setIsHost(true);
    setLocalPlayerId('solo-local');
    setConnectionStatus('idle');
    setConnectionMessage('');
  };

  const handleStartGame = () => {
    soundEngine.unlock();
    const picked = selectQuestionsForGame(settings.mode);
    setMatchQuestions(picked);
    setGameSummary(null);
    setActiveTier(1);
    setIsSuspense(false);
    soundEngine.playStartGame();

    if (settings.mode === 'solo') {
      const soloPlayer: PlayerInfo = {
        id: 'solo-local',
        name: playerName.trim() || 'Игрок',
        isHost: true,
        score: 0,
        correctCount: 0,
      };
      setLocalPlayerId('solo-local');
      setIsHost(true);
      setPlayers([soloPlayer]);
      setScreen('game');
      return;
    }

    const resetPlayers = players.map((p) => ({
      ...p,
      score: 0,
      correctCount: 0,
    }));
    setPlayers(resetPlayers);
    networkManager.broadcastFromHost({
      type: 'GAME_START',
      settings,
      players: resetPlayers,
      questions: picked,
    });
    setScreen('game');
  };

  const handleUpdateAudio = (patch: Partial<AudioSettings>) => {
    soundEngine.unlock();
    setAudioSettings(soundEngine.updateSettings(patch));
  };

  const handleToggleAudioQuick = () => {
    soundEngine.unlock();
    const currentlyOn = audioSettings.musicEnabled || audioSettings.sfxEnabled;
    setAudioSettings(
      soundEngine.updateSettings({
        musicEnabled: !currentlyOn,
        sfxEnabled: !currentlyOn,
      })
    );
  };

  const handlePttStart = () => {
    soundEngine.playPttOpen();
    networkManager.setPttActive(true);
    setPlayers((prev) =>
      prev.map((p) => (p.id === localPlayerId ? { ...p, isSpeaking: true } : p))
    );
  };

  const handlePttEnd = () => {
    soundEngine.playPttClose();
    networkManager.setPttActive(false);
    setPlayers((prev) =>
      prev.map((p) => (p.id === localPlayerId ? { ...p, isSpeaking: false } : p))
    );
  };

  const handleSendReaction = (reactionId: ReactionId) => {
    const senderName =
      players.find((p) => p.id === localPlayerId)?.name || playerName.trim() || 'Игрок';
    const ev: ReactionEvent = {
      uid: `${localPlayerId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      reactionId,
      senderId: localPlayerId,
      senderName,
      timestamp: Date.now(),
    };
    pushReactionToast(ev);
    networkManager.send({ type: 'REACTION', event: ev });
  };

  const handleQuestionPlayed = useCallback((q: Question) => {
    markQuestionsPlayed([q]);
    setPoolStats(getQuestionPoolStats());
  }, []);

  const handleFinishGame = useCallback((summary: GameSummary) => {
    soundEngine.stopMusic();
    setIsSuspense(false);
    setGameSummary(summary);
    setScreen('gameover');
  }, []);

  const handleReturnToLobby = () => {
    soundEngine.stopMusic();
    setActiveTier(1);
    setIsSuspense(false);
    if (isConnectedToRoom && isHost) {
      networkManager.broadcastFromHost({ type: 'RETURN_TO_LOBBY' });
    } else if (isConnectedToRoom && !isHost) {
      handleLeaveRoom();
    }
    setScreen('lobby');
  };

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden text-slate-100 select-none">
      <StudioBackgroundCanvas
        tier={activeTier}
        suspense={isSuspense}
        celebrationTrigger={celebrationTrigger}
      />

      {screen === 'lobby' && (
        <Lobby
          playerName={playerName}
          onPlayerNameChange={handlePlayerNameChange}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          roomCode={roomCode}
          isHost={isHost}
          isConnectedToRoom={isConnectedToRoom}
          connectionStatus={connectionStatus}
          connectionMessage={connectionMessage}
          players={players}
          poolStats={poolStats}
          audioSettings={audioSettings}
          onToggleAudioQuick={handleToggleAudioQuick}
          onOpenSettings={() => setSettingsOpen(true)}
          onHostRoom={handleHostRoom}
          onJoinRoom={(code) => void handleJoinRoom(code)}
          onLeaveRoom={handleLeaveRoom}
          onStartGame={handleStartGame}
        />
      )}

      {screen === 'game' && (
        <GameScreen
          settings={settings}
          questions={matchQuestions}
          players={players}
          localPlayerId={localPlayerId}
          isHost={isHost}
          audioSettings={audioSettings}
          micAvailable={micAvailable}
          localAudioLevel={localAudioLevel}
          activeReactions={activeReactions}
          incomingPacket={incomingPacket}
          onSendPacket={(packet) => networkManager.send(packet)}
          onUpdateAudio={handleUpdateAudio}
          onOpenSettings={() => setSettingsOpen(true)}
          onPttStart={handlePttStart}
          onPttEnd={handlePttEnd}
          onSendReaction={handleSendReaction}
          onTierChange={setActiveTier}
          onSuspenseChange={setIsSuspense}
          onCelebrate={() => setCelebrationTrigger((c) => c + 1)}
          onQuestionPlayed={handleQuestionPlayed}
          onFinishGame={handleFinishGame}
          onQuitToLobby={handleReturnToLobby}
        />
      )}

      {screen === 'gameover' && gameSummary && (
        <GameOverScreen
          summary={gameSummary}
          isHostOrSolo={settings.mode === 'solo' || isHost}
          onPlayAgain={handleStartGame}
          onReturnToLobby={handleReturnToLobby}
        />
      )}

      {connectionStatus === 'reconnecting' && screen !== 'lobby' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-amber-400/40 bg-[#081332] p-5 text-center shadow-2xl">
            <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-amber-400 border-t-transparent" />
            <h3 className="font-display text-xl font-bold text-white">Восстановление связи</h3>
            <p className="mt-1.5 text-xs sm:text-sm text-slate-300">
              {connectionMessage || 'Переподключаемся к комнате…'}
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => networkManager.forceReconnect()}
                className="h-11 w-full rounded-xl bg-amber-400 px-4 text-sm font-bold text-slate-950 hover:bg-amber-300 cursor-pointer"
              >
                Переподключиться сейчас
              </button>
              <button
                type="button"
                onClick={handleReturnToLobby}
                className="h-10 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-4 text-xs font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Выйти в лобби
              </button>
            </div>
          </div>
        </div>
      )}

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        audioSettings={audioSettings}
        onUpdateAudio={handleUpdateAudio}
        onPoolChanged={() => setPoolStats(getQuestionPoolStats())}
      />
    </div>
  );
}