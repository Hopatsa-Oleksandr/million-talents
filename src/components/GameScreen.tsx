import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  HandCoins,
  ListOrdered,
  LogOut,
  Music,
  Settings,
  Shield,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  DUEL_AUTO_NEXT_MS,
  DUEL_QUESTION_TIME_SEC,
  formatTalents,
  getSafeHavenAmount,
  HOST_LINES,
  OPTION_LETTERS,
  pickRandom,
  PRIZE_LADDER,
  SUSPENSE_DURATION_MS,
} from '../game/constants';
import { soundEngine } from '../game/sound';
import {
  AudienceVotes,
  AudioSettings,
  DuelAnswerSubmission,
  GameSummary,
  HostMood,
  LifelineKey,
  LifelinesState,
  PeerPacket,
  PlayerInfo,
  Question,
  QuestionPhase,
  QuestionTier,
  ReactionEvent,
  ReactionId,
  RoomSettings,
} from '../game/types';
import { HexOption, HexOptionVisualState } from './HexOption';
import { HostAvatar } from './HostAvatar';
import { AudiencePollPanel, ConcordanceHintPanel, LifelinesBar } from './LifelinesBar';
import { PrizeLadder } from './PrizeLadder';
import { ScriptureModal } from './ScriptureModal';
import { WalkieTalkieAndReactions } from './WalkieTalkieAndReactions';

interface GameScreenProps {
  settings: RoomSettings;
  questions: Question[];
  players: PlayerInfo[];
  localPlayerId: string;
  isHost: boolean;
  audioSettings: AudioSettings;
  micAvailable: boolean;
  localAudioLevel: number;
  activeReactions: ReactionEvent[];
  incomingPacket: { seq: number; packet: PeerPacket; fromPeerId: string } | null;
  onSendPacket: (packet: PeerPacket) => void;
  onUpdateAudio: (patch: Partial<AudioSettings>) => void;
  onOpenSettings: () => void;
  onPttStart: () => void;
  onPttEnd: () => void;
  onSendReaction: (id: ReactionId) => void;
  onTierChange: (tier: QuestionTier) => void;
  onSuspenseChange: (suspense: boolean) => void;
  onCelebrate: () => void;
  onQuestionPlayed: (question: Question) => void;
  onFinishGame: (summary: GameSummary) => void;
  onQuitToLobby: () => void;
}

function computeAudienceVotes(
  question: Question,
  eliminatedIndices: number[]
): AudienceVotes {
  const active = ([0, 1, 2, 3] as const).filter((i) => !eliminatedIndices.includes(i));
  const votes: AudienceVotes = [0, 0, 0, 0];
  if (active.length === 0) return votes;

  const wrongActive = active.filter((i) => i !== question.correctIndex);

  let correctPct: number;
  if (question.tier === 1) {
    correctPct = 85 + Math.floor(Math.random() * 10); // 85..94%
  } else if (question.tier === 2) {
    correctPct = 52 + Math.floor(Math.random() * 16); // 52..67%
  } else {
    // Tier 3: tight dramatic race (36..44% or occasionally runner-up close)
    correctPct = 36 + Math.floor(Math.random() * 9);
  }

  if (active.length === 2) {
    correctPct = Math.min(95, Math.max(54, correctPct + 12));
  }

  votes[question.correctIndex] = correctPct;
  let remaining = 100 - correctPct;

  if (wrongActive.length === 1) {
    votes[wrongActive[0]] = remaining;
  } else if (wrongActive.length > 1) {
    // Weighted split so one distractor looks plausibly strong on tier 2 & 3
    const weights = wrongActive.map((_, idx) =>
      idx === 0 ? 0.55 + Math.random() * 0.15 : 0.2 + Math.random() * 0.25
    );
    const sumW = weights.reduce((a, b) => a + b, 0);
    let allocated = 0;
    wrongActive.forEach((optIdx, i) => {
      if (i === wrongActive.length - 1) {
        votes[optIdx] = Math.max(0, remaining - allocated);
      } else {
        const share = Math.max(1, Math.round((weights[i] / sumW) * remaining));
        const clamped = Math.min(remaining - allocated, share);
        votes[optIdx] = clamped;
        allocated += clamped;
      }
    });
  }

  return votes;
}

function buildUnlockedPrizes(
  settings: RoomSettings,
  completedSteps: number
): { step: number; title: string }[] {
  const list: { step: number; title: string }[] = [];
  if (completedSteps >= 5 && settings.customPrizes.step5.trim()) {
    list.push({ step: 5, title: settings.customPrizes.step5.trim() });
  }
  if (completedSteps >= 10 && settings.customPrizes.step10.trim()) {
    list.push({ step: 10, title: settings.customPrizes.step10.trim() });
  }
  if (completedSteps >= 15 && settings.customPrizes.step15.trim()) {
    list.push({ step: 15, title: settings.customPrizes.step15.trim() });
  }
  return list;
}

export const GameScreen: React.FC<GameScreenProps> = ({
  settings,
  questions,
  players: initialPlayers,
  localPlayerId,
  isHost,
  audioSettings,
  micAvailable,
  localAudioLevel,
  activeReactions,
  incomingPacket,
  onSendPacket,
  onUpdateAudio,
  onOpenSettings,
  onPttStart,
  onPttEnd,
  onSendReaction,
  onTierChange,
  onSuspenseChange,
  onCelebrate,
  onQuestionPlayed,
  onFinishGame,
  onQuitToLobby,
}) => {
  const isSolo = settings.mode === 'solo';
  const isCoop = settings.mode === 'coop';
  const isDuel = settings.mode === 'duel';

  const [questionIndex, setQuestionIndex] = useState(0);
  const [phase, setPhase] = useState<QuestionPhase>('answering');
  const [completedCount, setCompletedCount] = useState(0);

  // Solo / Co-op selection & lifelines
  const [pendingOption, setPendingOption] = useState<number | null>(null);
  const [lockedOption, setLockedOption] = useState<number | null>(null);
  const [coopProposals, setCoopProposals] = useState<Record<string, number>>({});
  const [lifelines, setLifelines] = useState<LifelinesState>({
    fiftyFifty: false,
    concordance: false,
    audience: false,
    doubleDip: false,
  });
  const [eliminatedIndices, setEliminatedIndices] = useState<number[]>([]);
  const [concordanceShown, setConcordanceShown] = useState(false);
  const [audienceVotes, setAudienceVotes] = useState<AudienceVotes | null>(null);
  const [doubleDipActive, setDoubleDipActive] = useState(false);
  const [doubleDipUsedThisTurn, setDoubleDipUsedThisTurn] = useState(false);

  // Duel state
  const [duelPlayers, setDuelPlayers] = useState<PlayerInfo[]>(initialPlayers);
  const [duelSubmittedIds, setDuelSubmittedIds] = useState<string[]>([]);
  const [duelLocalChoice, setDuelLocalChoice] = useState<number | null>(null);
  const [duelSubmissionsHost, setDuelSubmissionsHost] = useState<
    Record<string, { optionIndex: number; timeRemainingMs: number }>
  >({});
  const [duelRevealedSubmissions, setDuelRevealedSubmissions] = useState<
    Record<string, DuelAnswerSubmission>
  >({});
  const [duelAutoNextRemainingMs, setDuelAutoNextRemainingMs] = useState(DUEL_AUTO_NEXT_MS);

  // Timer state
  const effectiveTimerSec = isDuel ? DUEL_QUESTION_TIME_SEC : settings.timerSeconds;
  const [timeRemainingMs, setTimeRemainingMs] = useState(effectiveTimerSec * 1000);

  // Host & UI state
  const [hostMood, setHostMood] = useState<HostMood>('calm');
  const [hostMessage, setHostMessage] = useState<string>(() =>
    pickRandom(
      isSolo ? HOST_LINES.introSolo : isCoop ? HOST_LINES.introCoop : HOST_LINES.introDuel
    )
  );
  const [ladderDrawerOpen, setLadderDrawerOpen] = useState(false);

  const suspenseTimerRef = useRef<number | null>(null);
  const duelAutoTimerRef = useRef<number | null>(null);
  const lastSecondTickRef = useRef<number>(-1);
  const lastPacketSeqRef = useRef<number>(-1);

  const currentQuestion = questions[questionIndex];
  const currentStepObj = PRIZE_LADDER[Math.min(questionIndex, PRIZE_LADDER.length - 1)];
  const speakingPlayers = useMemo(
    () => initialPlayers.filter((p) => p.isSpeaking),
    [initialPlayers]
  );

  // Sync duelPlayers names/speaking flags without losing scores
  useEffect(() => {
    setDuelPlayers((prev) =>
      initialPlayers.map((incoming) => {
        const existing = prev.find((p) => p.id === incoming.id);
        return existing
          ? { ...incoming, score: existing.score, correctCount: existing.correctCount }
          : incoming;
      })
    );
  }, [initialPlayers]);

  // Clear timers on unmount
  useEffect(() => {
    return () => {
      if (suspenseTimerRef.current !== null) window.clearTimeout(suspenseTimerRef.current);
      if (duelAutoTimerRef.current !== null) window.clearInterval(duelAutoTimerRef.current);
      soundEngine.stopMusic();
      onSuspenseChange(false);
    };
  }, [onSuspenseChange]);

  // Trigger studio lighting, music, and host intro whenever questionIndex changes
  useEffect(() => {
    if (!currentQuestion) return;
    onQuestionPlayed(currentQuestion);
    onTierChange(currentQuestion.tier);
    onSuspenseChange(false);

    // Map question index to procedural music tension step (1..15)
    const musicStep = isDuel
      ? Math.min(15, Math.round(((questionIndex + 1) / questions.length) * 14) + 1)
      : questionIndex + 1;
    soundEngine.startMusicForStep(musicStep);

    // Reset per-question state
    setPhase('answering');
    setPendingOption(null);
    setLockedOption(null);
    setCoopProposals({});
    setEliminatedIndices([]);
    setConcordanceShown(false);
    setAudienceVotes(null);
    setDoubleDipActive(false);
    setDoubleDipUsedThisTurn(false);
    setDuelLocalChoice(null);
    setDuelSubmittedIds([]);
    setDuelSubmissionsHost({});
    setDuelRevealedSubmissions({});
    setTimeRemainingMs(effectiveTimerSec * 1000);
    lastSecondTickRef.current = -1;

    if (questionIndex > 0) {
      setHostMood(currentQuestion.tier === 3 ? 'intrigued' : 'calm');
      setHostMessage(
        pickRandom(
          currentQuestion.tier === 1
            ? HOST_LINES.tier1
            : currentQuestion.tier === 2
              ? HOST_LINES.tier2
              : HOST_LINES.tier3
        )
      );
    }
  }, [
    questionIndex,
    currentQuestion,
    effectiveTimerSec,
    isDuel,
    questions.length,
    onQuestionPlayed,
    onTierChange,
    onSuspenseChange,
  ]);

  // Core Solo/Co-op lock-in & reveal flow (1.8s suspense pause)
  const executeLockAnswer = useCallback(
    (optionIndex: number) => {
      if (!currentQuestion || phase !== 'answering') return;

      setLockedOption(optionIndex);
      setPendingOption(optionIndex);
      setPhase('suspense');
      setHostMood('suspense');
      setHostMessage(pickRandom(HOST_LINES.suspense));
      onSuspenseChange(true);
      soundEngine.duckMusicForSuspense(true);
      soundEngine.playFinalAnswer();

      if (suspenseTimerRef.current !== null) {
        window.clearTimeout(suspenseTimerRef.current);
      }

      suspenseTimerRef.current = window.setTimeout(() => {
        onSuspenseChange(false);
        const isCorrect = optionIndex === currentQuestion.correctIndex;

        // Handle Double Dip second attempt if first attempt was wrong
        if (!isCorrect && doubleDipActive) {
          soundEngine.playWrong();
          soundEngine.duckMusicForSuspense(false);
          setDoubleDipActive(false);
          setEliminatedIndices((prev) =>
            prev.includes(optionIndex) ? prev : [...prev, optionIndex]
          );
          setLockedOption(null);
          setPendingOption(null);
          setCoopProposals({});
          setPhase('answering');
          setHostMood('intrigued');
          setHostMessage(pickRandom(HOST_LINES.doubleDipRetry));
          return;
        }

        setPhase('revealed');

        if (isCorrect) {
          const nextCompleted = questionIndex + 1;
          setCompletedCount(nextCompleted);
          const isMillion = nextCompleted === PRIZE_LADDER.length;
          const isSafeMilestone = nextCompleted === 5 || nextCompleted === 10;

          soundEngine.playCorrect(currentQuestion.tier, isSafeMilestone, isMillion);
          onCelebrate();
          setHostMood('celebrate');
          if (isMillion) {
            setHostMessage(pickRandom(HOST_LINES.millionWin));
          } else if (nextCompleted === 10) {
            setHostMessage(pickRandom(HOST_LINES.safeHaven10));
          } else if (nextCompleted === 5) {
            setHostMessage(pickRandom(HOST_LINES.safeHaven5));
          } else {
            setHostMessage(pickRandom(HOST_LINES.correct));
          }
        } else {
          soundEngine.playWrong();
          soundEngine.stopMusic();
          setHostMood('empathy');
          setHostMessage(pickRandom(HOST_LINES.wrong));
        }
      }, SUSPENSE_DURATION_MS);
    },
    [
      currentQuestion,
      phase,
      doubleDipActive,
      questionIndex,
      onSuspenseChange,
      onCelebrate,
    ]
  );

  // Duel Host: finalize round when everyone answered or timer expired
  const finalizeDuelRoundAsHost = useCallback(
    (rawSubs: Record<string, { optionIndex: number; timeRemainingMs: number }>) => {
      if (!currentQuestion || !isHost || !isDuel || phase !== 'answering') return;

      const evaluated: Record<string, DuelAnswerSubmission> = {};
      const updatedPlayers = duelPlayers.map((p) => {
        const sub = rawSubs[p.id];
        const chosen = sub ? sub.optionIndex : -1;
        const remMs = sub ? sub.timeRemainingMs : 0;
        const isCorrect = chosen === currentQuestion.correctIndex;
        const basePoints = currentQuestion.tier * 400;
        const speedBonus = isCorrect
          ? Math.round((remMs / (DUEL_QUESTION_TIME_SEC * 1000)) * 600)
          : 0;
        const pointsEarned = isCorrect ? basePoints + speedBonus : 0;

        evaluated[p.id] = {
          playerId: p.id,
          optionIndex: chosen,
          timeRemainingMs: remMs,
          pointsEarned,
          isCorrect,
        };

        return {
          ...p,
          score: p.score + pointsEarned,
          correctCount: p.correctCount + (isCorrect ? 1 : 0),
        };
      });

      onSendPacket({
        type: 'DUEL_REVEAL',
        questionIndex,
        submissions: evaluated,
        players: updatedPlayers,
      });

      // Apply locally on host as well
      setDuelPlayers(updatedPlayers);
      setDuelRevealedSubmissions(evaluated);
      setPhase('revealed');
      setHostMood(evaluated[localPlayerId]?.isCorrect ? 'celebrate' : 'empathy');
      setHostMessage(pickRandom(HOST_LINES.duelReveal));

      if (evaluated[localPlayerId]?.isCorrect) {
        soundEngine.playCorrect(currentQuestion.tier, false, false);
        onCelebrate();
      } else {
        soundEngine.playWrong();
      }
    },
    [
      currentQuestion,
      isHost,
      isDuel,
      phase,
      duelPlayers,
      onSendPacket,
      questionIndex,
      localPlayerId,
      onCelebrate,
    ]
  );

  // Duel auto-advance timer (4.5s) once revealed
  useEffect(() => {
    if (!isDuel || phase !== 'revealed') return;

    const startTime = Date.now();
    setDuelAutoNextRemainingMs(DUEL_AUTO_NEXT_MS);

    duelAutoTimerRef.current = window.setInterval(() => {
      const elapsed = Date.now() - startTime;
      const rem = Math.max(0, DUEL_AUTO_NEXT_MS - elapsed);
      setDuelAutoNextRemainingMs(rem);

      if (rem <= 0) {
        if (duelAutoTimerRef.current !== null) {
          window.clearInterval(duelAutoTimerRef.current);
          duelAutoTimerRef.current = null;
        }
        if (isHost) {
          if (questionIndex + 1 >= questions.length) {
            onSendPacket({ type: 'DUEL_FINISH', players: duelPlayers });
            soundEngine.stopMusic();
            onFinishGame({
              mode: 'duel',
              wonGrandPrize: true,
              walkedAway: false,
              finalAmount: duelPlayers.find((p) => p.id === localPlayerId)?.score ?? 0,
              questionsAnswered: questions.length,
              totalQuestions: questions.length,
              unlockedPrizes: [],
              duelStandings: duelPlayers,
            });
          } else {
            const nextIdx = questionIndex + 1;
            onSendPacket({ type: 'DUEL_NEXT', nextIndex: nextIdx });
            setQuestionIndex(nextIdx);
          }
        }
      }
    }, 80);

    return () => {
      if (duelAutoTimerRef.current !== null) {
        window.clearInterval(duelAutoTimerRef.current);
        duelAutoTimerRef.current = null;
      }
    };
  }, [
    isDuel,
    phase,
    isHost,
    questionIndex,
    questions.length,
    duelPlayers,
    localPlayerId,
    onSendPacket,
    onFinishGame,
  ]);

  // Question countdown timer (active in Duel always, or Solo/Co-op when enabled)
  useEffect(() => {
    if (effectiveTimerSec <= 0 || phase !== 'answering') return;

    const deadline = Date.now() + effectiveTimerSec * 1000;
    const interval = window.setInterval(() => {
      const rem = Math.max(0, deadline - Date.now());
      setTimeRemainingMs(rem);

      const secLeft = Math.ceil(rem / 1000);
      if (secLeft <= 10 && secLeft > 0 && secLeft !== lastSecondTickRef.current) {
        lastSecondTickRef.current = secLeft;
        soundEngine.playTimerTick(secLeft <= 5);
      }

      if (rem <= 0) {
        window.clearInterval(interval);
        if (isDuel) {
          if (isHost) {
            finalizeDuelRoundAsHost(duelSubmissionsHost);
          }
        } else if (isSolo || isHost) {
          // Timeout in Solo or Co-op: lock pending if chosen, otherwise fail immediately
          if (pendingOption !== null) {
            if (isCoop) onSendPacket({ type: 'COOP_LOCK', optionIndex: pendingOption });
            executeLockAnswer(pendingOption);
          } else {
            const fallbackWrong = ([0, 1, 2, 3] as const).find(
              (i) => i !== currentQuestion?.correctIndex
            ) ?? 0;
            if (isCoop) onSendPacket({ type: 'COOP_LOCK', optionIndex: fallbackWrong });
            executeLockAnswer(fallbackWrong);
          }
        }
      }
    }, 100);

    return () => window.clearInterval(interval);
  }, [
    effectiveTimerSec,
    phase,
    isDuel,
    isHost,
    isSolo,
    isCoop,
    pendingOption,
    currentQuestion,
    duelSubmissionsHost,
    finalizeDuelRoundAsHost,
    executeLockAnswer,
    onSendPacket,
  ]);

  // Handle incoming PeerJS packets
  useEffect(() => {
    if (!incomingPacket || incomingPacket.seq === lastPacketSeqRef.current) return;
    lastPacketSeqRef.current = incomingPacket.seq;

    const { packet } = incomingPacket;

    if (packet.type === 'COOP_PROPOSE' && isCoop && phase === 'answering') {
      soundEngine.playSelectPending();
      setCoopProposals((prev) => {
        const next = { ...prev, [packet.playerId]: packet.optionIndex };
        const values = Object.values(next);
        if (values.length >= 2) {
          if (values[0] === values[1]) {
            setHostMood('intrigued');
            setHostMessage(pickRandom(HOST_LINES.coopMatch));
            // Host automatically triggers unanimous lock
            if (isHost) {
              window.setTimeout(() => {
                onSendPacket({ type: 'COOP_LOCK', optionIndex: packet.optionIndex });
                executeLockAnswer(packet.optionIndex);
              }, 350);
            }
          } else {
            setHostMood('calm');
            setHostMessage(pickRandom(HOST_LINES.coopDiff));
          }
        }
        return next;
      });
    } else if (packet.type === 'COOP_LOCK' && isCoop) {
      executeLockAnswer(packet.optionIndex);
    } else if (packet.type === 'COOP_LIFELINE' && isCoop) {
      applyLifelineLocally(packet.lifeline, packet.eliminatedIndices, packet.audienceVotes);
    } else if (packet.type === 'COOP_NEXT' && isCoop) {
      setQuestionIndex(packet.nextIndex);
    } else if (packet.type === 'COOP_WALK_AWAY' && isCoop) {
      finishWalkAwayLocally();
    } else if (packet.type === 'DUEL_SUBMIT' && isDuel && isHost) {
      if (packet.questionIndex !== questionIndex || phase !== 'answering') return;
      setDuelSubmittedIds((prev) =>
        prev.includes(packet.playerId) ? prev : [...prev, packet.playerId]
      );
      setDuelSubmissionsHost((prev) => {
        const next = {
          ...prev,
          [packet.playerId]: {
            optionIndex: packet.optionIndex,
            timeRemainingMs: packet.timeRemainingMs,
          },
        };
        if (Object.keys(next).length >= duelPlayers.length) {
          window.setTimeout(() => finalizeDuelRoundAsHost(next), 180);
        }
        return next;
      });
    } else if (packet.type === 'DUEL_REVEAL' && isDuel && !isHost) {
      setDuelPlayers(packet.players);
      setDuelRevealedSubmissions(packet.submissions);
      setPhase('revealed');
      const mySub = packet.submissions[localPlayerId];
      setHostMood(mySub?.isCorrect ? 'celebrate' : 'empathy');
      setHostMessage(pickRandom(HOST_LINES.duelReveal));
      if (mySub?.isCorrect) {
        soundEngine.playCorrect(currentQuestion?.tier ?? 1, false, false);
        onCelebrate();
      } else {
        soundEngine.playWrong();
      }
    } else if (packet.type === 'DUEL_NEXT' && isDuel && !isHost) {
      setQuestionIndex(packet.nextIndex);
    } else if (packet.type === 'DUEL_FINISH' && isDuel && !isHost) {
      soundEngine.stopMusic();
      onFinishGame({
        mode: 'duel',
        wonGrandPrize: true,
        walkedAway: false,
        finalAmount: packet.players.find((p) => p.id === localPlayerId)?.score ?? 0,
        questionsAnswered: questions.length,
        totalQuestions: questions.length,
        unlockedPrizes: [],
        duelStandings: packet.players,
      });
    }
  }, [
    incomingPacket,
    isCoop,
    isDuel,
    isHost,
    phase,
    questionIndex,
    duelPlayers.length,
    localPlayerId,
    currentQuestion,
    questions.length,
    executeLockAnswer,
    finalizeDuelRoundAsHost,
    onSendPacket,
    onCelebrate,
    onFinishGame,
  ]);

  const applyLifelineLocally = (
    key: LifelineKey,
    forcedEliminated?: number[],
    forcedVotes?: AudienceVotes
  ) => {
    if (!currentQuestion) return;
    setLifelines((prev) => ({ ...prev, [key]: true }));

    if (key === 'fiftyFifty') {
      soundEngine.playLifeline5050();
      const toRemove =
        forcedEliminated ??
        ([0, 1, 2, 3] as const)
          .filter((i) => i !== currentQuestion.correctIndex && !eliminatedIndices.includes(i))
          .sort(() => Math.random() - 0.5)
          .slice(0, 2);

      setEliminatedIndices((prev) => Array.from(new Set([...prev, ...toRemove])));
      if (pendingOption !== null && toRemove.includes(pendingOption)) {
        setPendingOption(null);
      }
      setHostMood('intrigued');
      setHostMessage(pickRandom(HOST_LINES.lifeline5050));
    } else if (key === 'concordance') {
      soundEngine.playLifelineConcordance();
      setConcordanceShown(true);
      setHostMood('calm');
      setHostMessage(pickRandom(HOST_LINES.lifelineConcordance));
    } else if (key === 'audience') {
      soundEngine.playLifelineAudience();
      const votes = forcedVotes ?? computeAudienceVotes(currentQuestion, eliminatedIndices);
      setAudienceVotes(votes);
      setHostMood('intrigued');
      setHostMessage(pickRandom(HOST_LINES.lifelineAudience));
    } else if (key === 'doubleDip') {
      soundEngine.playLifelineDoubleDip();
      setDoubleDipActive(true);
      setDoubleDipUsedThisTurn(true);
      setHostMood('intrigued');
      setHostMessage(pickRandom(HOST_LINES.lifelineDoubleDip));
    }
  };

  const handleUseLifeline = (key: LifelineKey) => {
    if (!currentQuestion || phase !== 'answering' || lifelines[key]) return;
    soundEngine.unlock();

    if (isSolo) {
      applyLifelineLocally(key);
      return;
    }

    if (isCoop) {
      let eliminated: number[] | undefined;
      let votes: AudienceVotes | undefined;
      if (key === 'fiftyFifty') {
        eliminated = ([0, 1, 2, 3] as const)
          .filter((i) => i !== currentQuestion.correctIndex && !eliminatedIndices.includes(i))
          .sort(() => Math.random() - 0.5)
          .slice(0, 2);
      } else if (key === 'audience') {
        votes = computeAudienceVotes(currentQuestion, eliminatedIndices);
      }
      applyLifelineLocally(key, eliminated, votes);
      onSendPacket({
        type: 'COOP_LIFELINE',
        lifeline: key,
        eliminatedIndices: eliminated,
        audienceVotes: votes,
      });
    }
  };

  const handleSelectOption = (optionIndex: 0 | 1 | 2 | 3) => {
    if (!currentQuestion || phase !== 'answering') return;
    if (eliminatedIndices.includes(optionIndex)) return;
    soundEngine.unlock();

    if (isDuel) {
      if (duelLocalChoice !== null) return;
      soundEngine.playSelectPending();
      setDuelLocalChoice(optionIndex);
      setDuelSubmittedIds((prev) =>
        prev.includes(localPlayerId) ? prev : [...prev, localPlayerId]
      );

      if (isHost) {
        setDuelSubmissionsHost((prev) => {
          const next = {
            ...prev,
            [localPlayerId]: { optionIndex, timeRemainingMs },
          };
          if (Object.keys(next).length >= duelPlayers.length) {
            window.setTimeout(() => finalizeDuelRoundAsHost(next), 180);
          }
          return next;
        });
      } else {
        onSendPacket({
          type: 'DUEL_SUBMIT',
          playerId: localPlayerId,
          questionIndex,
          optionIndex,
          timeRemainingMs,
        });
      }
      return;
    }

    if (isSolo) {
      // Two-tap protection against accidental tap
      if (pendingOption === optionIndex) {
        executeLockAnswer(optionIndex);
      } else {
        soundEngine.playSelectPending();
        setPendingOption(optionIndex);
        setHostMood('intrigued');
        setHostMessage(pickRandom(HOST_LINES.confirmPrompt));
      }
      return;
    }

    if (isCoop) {
      soundEngine.playSelectPending();
      const myName =
        initialPlayers.find((p) => p.id === localPlayerId)?.name || 'Игрок';
      setPendingOption(optionIndex);
      const nextProposals = { ...coopProposals, [localPlayerId]: optionIndex };
      setCoopProposals(nextProposals);

      onSendPacket({
        type: 'COOP_PROPOSE',
        playerId: localPlayerId,
        playerName: myName,
        optionIndex,
      });

      const vals = Object.values(nextProposals);
      if (vals.length >= 2 && vals[0] === vals[1]) {
        setHostMood('intrigued');
        setHostMessage(pickRandom(HOST_LINES.coopMatch));
        if (isHost) {
          window.setTimeout(() => {
            onSendPacket({ type: 'COOP_LOCK', optionIndex });
            executeLockAnswer(optionIndex);
          }, 350);
        }
      } else if (vals.length >= 2) {
        setHostMood('calm');
        setHostMessage(pickRandom(HOST_LINES.coopDiff));
      } else {
        setHostMood('intrigued');
        setHostMessage(
          `Вы предложили вариант ${OPTION_LETTERS[optionIndex]}. Ожидаем мнение партнёра или решение хоста.`
        );
      }
    }
  };

  const handleHostConfirmCoop = () => {
    if (!isCoop || !isHost || phase !== 'answering') return;
    const chosen = coopProposals[localPlayerId] ?? pendingOption;
    if (chosen === null || chosen === undefined) return;
    onSendPacket({ type: 'COOP_LOCK', optionIndex: chosen });
    executeLockAnswer(chosen);
  };

  const finishWalkAwayLocally = () => {
    soundEngine.stopMusic();
    soundEngine.playWalkAway();
    const earned = completedCount > 0 ? PRIZE_LADDER[completedCount - 1].amount : 0;
    onFinishGame({
      mode: settings.mode,
      wonGrandPrize: false,
      walkedAway: true,
      finalAmount: earned,
      questionsAnswered: completedCount,
      totalQuestions: PRIZE_LADDER.length,
      unlockedPrizes: buildUnlockedPrizes(settings, completedCount),
      lastQuestion: currentQuestion,
    });
  };

  const handleWalkAway = () => {
    if (phase !== 'answering' || completedCount === 0 || doubleDipUsedThisTurn) return;
    if (isCoop) {
      if (!isHost) return;
      onSendPacket({ type: 'COOP_WALK_AWAY' });
    }
    finishWalkAwayLocally();
  };

  const handleProceedAfterReveal = () => {
    if (!currentQuestion || phase !== 'revealed') return;
    const answeredCorrectly = lockedOption === currentQuestion.correctIndex;

    if (!answeredCorrectly) {
      const safeAmount = getSafeHavenAmount(completedCount);
      onFinishGame({
        mode: settings.mode,
        wonGrandPrize: false,
        walkedAway: false,
        finalAmount: safeAmount,
        questionsAnswered: completedCount,
        totalQuestions: PRIZE_LADDER.length,
        unlockedPrizes: buildUnlockedPrizes(settings, completedCount),
        lastQuestion: currentQuestion,
      });
      return;
    }

    if (questionIndex + 1 >= PRIZE_LADDER.length) {
      soundEngine.stopMusic();
      onFinishGame({
        mode: settings.mode,
        wonGrandPrize: true,
        walkedAway: false,
        finalAmount: 1000000,
        questionsAnswered: PRIZE_LADDER.length,
        totalQuestions: PRIZE_LADDER.length,
        unlockedPrizes: buildUnlockedPrizes(settings, PRIZE_LADDER.length),
        lastQuestion: currentQuestion,
      });
      return;
    }

    const nextIdx = questionIndex + 1;
    if (isCoop) {
      if (!isHost) return;
      onSendPacket({ type: 'COOP_NEXT', nextIndex: nextIdx });
    }
    setQuestionIndex(nextIdx);
  };

  if (!currentQuestion) return null;

  const isAnswerCorrect = isDuel
    ? Boolean(duelRevealedSubmissions[localPlayerId]?.isCorrect)
    : lockedOption === currentQuestion.correctIndex;

  const sortedDuelBoard = [...duelPlayers].sort((a, b) => b.score - a.score);
  const canWalkAway =
    !isDuel &&
    phase === 'answering' &&
    completedCount > 0 &&
    !doubleDipUsedThisTurn &&
    (isSolo || isHost);

  const getOptionState = (idx: number): HexOptionVisualState => {
    if (eliminatedIndices.includes(idx)) return 'eliminated';

    if (isDuel) {
      if (phase === 'answering') {
        return duelLocalChoice === idx ? 'duelLocked' : 'idle';
      }
      if (idx === currentQuestion.correctIndex) return 'correct';
      if (duelLocalChoice === idx) return 'wrong';
      return 'idle';
    }

    if (phase === 'suspense') {
      return lockedOption === idx ? 'suspense' : 'idle';
    }

    if (phase === 'revealed') {
      if (idx === currentQuestion.correctIndex) return 'correct';
      if (lockedOption === idx) return 'wrong';
      return 'idle';
    }

    // Answering phase
    if (isSolo && pendingOption === idx) return 'pending';
    if (isCoop && Object.values(coopProposals).includes(idx)) return 'pending';
    return 'idle';
  };

  const getOptionPlayerTags = (idx: number): Array<{ name: string; isSelf: boolean }> => {
    if (isCoop && phase !== 'revealed') {
      return Object.entries(coopProposals)
        .filter(([, opt]) => opt === idx)
        .map(([pid]) => {
          const pl = initialPlayers.find((p) => p.id === pid);
          return {
            name: pl ? pl.name : 'Игрок',
            isSelf: pid === localPlayerId,
          };
        });
    }

    if (isDuel && phase === 'revealed') {
      return Object.values(duelRevealedSubmissions)
        .filter((s) => s.optionIndex === idx)
        .map((s) => {
          const pl = duelPlayers.find((p) => p.id === s.playerId);
          return {
            name: pl ? pl.name : 'Игрок',
            isSelf: s.playerId === localPlayerId,
          };
        });
    }

    return [];
  };

  const proceedLabel = !isAnswerCorrect
    ? 'К итогам игры'
    : questionIndex + 1 >= PRIZE_LADDER.length
      ? 'Забрать 1 000 000 Талантов!'
      : 'Следующий вопрос';

  const secondsDisplay = Math.ceil(timeRemainingMs / 1000);
  const timerUrgent = effectiveTimerSec > 0 && secondsDisplay <= 8 && phase === 'answering';

  return (
    <div className="h-[100dvh] w-full flex overflow-hidden">
      {/* Main Studio Stage Column */}
      <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
        {/* Compact Studio Top HUD */}
        <header className="flex items-center justify-between gap-2 px-3 sm:px-5 py-2 border-b border-slate-300/10 bg-[#050c24]/75 backdrop-blur-md shrink-0">
          {/* Left: Ladder Trigger (Solo/Coop) OR Round indicator (Duel) */}
          <div className="flex items-center gap-2 min-w-0">
            {!isDuel ? (
              <button
                type="button"
                onClick={() => setLadderDrawerOpen(true)}
                className="lg:cursor-default inline-flex items-center gap-2 px-3 py-1.5 min-h-[38px] rounded-xl bg-[#0e1f4d]/90 border border-amber-300/35 text-xs sm:text-sm font-bold text-slate-100 whitespace-nowrap cursor-pointer"
              >
                <ListOrdered className="w-4 h-4 text-amber-300 lg:hidden shrink-0" />
                <span className="tabular-nums">
                  Вопрос {questionIndex + 1} / {PRIZE_LADDER.length}
                </span>
                <span aria-hidden="true" className="text-slate-500">·</span>
                <span className="font-mono-tabular text-amber-300">
                  {currentStepObj.label} Талантов
                </span>
              </button>
            ) : (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 min-h-[38px] rounded-xl bg-[#0e1f4d]/90 border border-amber-300/35 text-xs sm:text-sm font-bold text-slate-100 whitespace-nowrap">
                <Trophy className="w-4 h-4 text-amber-300 shrink-0" />
                <span className="tabular-nums">
                  Раунд {questionIndex + 1} / {questions.length}
                </span>
              </div>
            )}

            {/* Timer Badge when active */}
            {effectiveTimerSec > 0 && (
              <div
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[38px] rounded-xl border font-mono-tabular text-xs sm:text-sm font-extrabold transition-colors ${
                  timerUrgent
                    ? 'bg-rose-600/30 border-rose-400 text-rose-200 animate-pulse'
                    : 'bg-[#0b183d]/85 border-slate-400/25 text-amber-200'
                }`}
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>{secondsDisplay} с</span>
              </div>
            )}
          </div>

          {/* Right: Walk Away + Audio quick toggles + Exit */}
          <div className="flex items-center gap-1.5 shrink-0">
            {canWalkAway && (
              <button
                type="button"
                onClick={handleWalkAway}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 h-9 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-400/50 text-emerald-200 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer"
                title="Забрать заработанные Таланты"
              >
                <HandCoins className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Забрать</span>
                <span className="font-mono-tabular">
                  {formatTalents(PRIZE_LADDER[completedCount - 1].amount)}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onUpdateAudio({ musicEnabled: !audioSettings.musicEnabled })}
              aria-label="Переключить музыку"
              title={audioSettings.musicEnabled ? 'Выключить музыку' : 'Включить музыку'}
              className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                audioSettings.musicEnabled
                  ? 'bg-[#0e1f4d]/85 border-amber-300/35 text-amber-300'
                  : 'bg-slate-900/70 border-slate-700 text-slate-500'
              }`}
            >
              <Music className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => onUpdateAudio({ sfxEnabled: !audioSettings.sfxEnabled })}
              aria-label="Переключить звуковые эффекты"
              title={audioSettings.sfxEnabled ? 'Выключить эффекты' : 'Включить эффекты'}
              className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                audioSettings.sfxEnabled
                  ? 'bg-[#0e1f4d]/85 border-amber-300/35 text-amber-300'
                  : 'bg-slate-900/70 border-slate-700 text-slate-500'
              }`}
            >
              {audioSettings.sfxEnabled ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <VolumeX className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Настройки"
              className="hidden sm:flex w-9 h-9 rounded-xl bg-[#0e1f4d]/85 border border-slate-400/25 hover:border-amber-300/50 items-center justify-center text-slate-200 transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onQuitToLobby}
              aria-label="Выйти в лобби"
              title="Выйти в студию"
              className="w-9 h-9 rounded-xl bg-slate-900/75 hover:bg-rose-950/75 border border-slate-700/70 hover:border-rose-400/50 flex items-center justify-center text-slate-300 hover:text-rose-200 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Compact Live Duel Leaderboard Strip */}
        {isDuel && (
          <div className="px-3 sm:px-5 py-1.5 bg-[#060f2b]/85 border-b border-slate-300/10 flex items-center gap-2 overflow-x-auto shrink-0">
            {sortedDuelBoard.map((p, idx) => {
              const hasSubmitted = duelSubmittedIds.includes(p.id);
              const subResult = duelRevealedSubmissions[p.id];
              return (
                <div
                  key={p.id}
                  className={`flex items-center gap-2 px-2.5 py-1 rounded-lg border text-xs shrink-0 ${
                    p.id === localPlayerId
                      ? 'bg-amber-400/15 border-amber-300/45 text-amber-100'
                      : 'bg-slate-900/60 border-slate-700/60 text-slate-200'
                  }`}
                >
                  <span className="font-mono-tabular font-bold text-amber-300">#{idx + 1}</span>
                  <span className="font-semibold max-w-[90px] truncate">{p.name}</span>
                  <span className="font-mono-tabular font-extrabold text-amber-200">
                    {formatTalents(p.score)}
                  </span>
                  {phase === 'answering' && hasSubmitted && (
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  )}
                  {phase === 'revealed' && subResult && subResult.pointsEarned > 0 && (
                    <span className="font-mono-tabular text-[11px] font-bold text-emerald-300">
                      +{subResult.pointsEarned}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Center Studio Arena (Responsive 100dvh, zero wasted space) */}
        <main className="flex-1 min-h-0 flex flex-col justify-between gap-2 sm:gap-3 px-2.5 sm:px-6 py-2.5 sm:py-4 overflow-y-auto studio-scroll">
          {/* Top Stage: Host Avatar & Dialogue */}
          <div className="shrink-0">
            <HostAvatar mood={hostMood} message={hostMessage} compact />
          </div>

          {/* Middle Stage: Question Hexagonal Lozenge + Optional Hint / Audience Poll */}
          <div className="w-full max-w-4xl mx-auto flex flex-col items-center gap-2.5 my-auto">
            {/* Clean Unboxed Question Metadata */}
            <div className="flex items-center justify-center gap-2 text-[11px] sm:text-xs font-medium text-slate-300">
              <span className="text-amber-300">{currentQuestion.category}</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span>
                {currentQuestion.tier === 1
                  ? 'Уверенная база'
                  : currentQuestion.tier === 2
                    ? 'Глубокое чтение'
                    : 'Уровень знатоков'}
              </span>
              {doubleDipActive && (
                <>
                  <span aria-hidden="true" className="text-slate-500">·</span>
                  <span className="inline-flex items-center gap-1 text-amber-300 font-bold">
                    <Shield className="w-3.5 h-3.5" />
                    Право на ошибку активно
                  </span>
                </>
              )}
            </div>

            {/* Signature Question Hexagonal Lozenge */}
            <div className="w-full flex items-center">
              <div aria-hidden="true" className="hidden sm:block h-[1.5px] flex-1 max-w-[28px] bg-gradient-to-r from-transparent to-amber-300/65" />
              <div className="flex-1 hex-question-outer p-[1.5px] bg-gradient-to-r from-slate-400/75 via-amber-300/80 to-slate-400/75 shadow-[0_12px_36px_rgba(0,0,0,0.55)]">
                <div className="hex-question-inner bg-gradient-to-b from-[#11245b] via-[#0a163d] to-[#060f2b] px-6 sm:px-10 py-3.5 sm:py-5 text-center">
                  <h2
                    className="text-sm sm:text-lg lg:text-[19px] font-bold text-white leading-snug tracking-[0.01em]"
                    style={{ textWrap: 'balance' }}
                  >
                    {currentQuestion.question}
                  </h2>
                </div>
              </div>
              <div aria-hidden="true" className="hidden sm:block h-[1.5px] flex-1 max-w-[28px] bg-gradient-to-l from-transparent to-amber-300/65" />
            </div>

            {/* Active Tactical Aids (Concordance or Audience Poll) */}
            {concordanceShown && phase !== 'revealed' && (
              <ConcordanceHintPanel hintText={currentQuestion.hintText} />
            )}
            {audienceVotes && phase !== 'revealed' && (
              <AudiencePollPanel votes={audienceVotes} eliminatedIndices={eliminatedIndices} />
            )}

            {/* 4 Hexagonal Answer Lozenges */}
            <div className="w-full grid grid-cols-1 md:grid-cols-2 gap-2 sm:gap-3 pt-0.5">
              {currentQuestion.options.map((optText, idx) => {
                const optionIdx = idx as 0 | 1 | 2 | 3;
                const optState = getOptionState(optionIdx);
                const highlightCorrect =
                  phase === 'revealed' &&
                  !isAnswerCorrect &&
                  optionIdx === currentQuestion.correctIndex;

                return (
                  <HexOption
                    key={`${currentQuestion.id}-${idx}`}
                    index={optionIdx}
                    text={optText}
                    state={optState}
                    disabled={phase !== 'answering' || (isDuel && duelLocalChoice !== null)}
                    onSelect={handleSelectOption}
                    playerTags={getOptionPlayerTags(optionIdx)}
                    highlightAsCorrect={highlightCorrect}
                  />
                );
              })}
            </div>

            {/* Explicit Final Answer Confirm Bar for Solo (after 1st tap) or Co-op Host */}
            {phase === 'answering' &&
              ((isSolo && pendingOption !== null) ||
                (isCoop && isHost && (coopProposals[localPlayerId] !== undefined || pendingOption !== null))) && (
                <div className="flex items-center justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (isSolo && pendingOption !== null) {
                        executeLockAnswer(pendingOption);
                      } else if (isCoop) {
                        handleHostConfirmCoop();
                      }
                    }}
                    className="px-6 py-2.5 min-h-[42px] rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-400 hover:from-amber-300 hover:to-yellow-300 text-slate-950 font-extrabold text-xs sm:text-sm shadow-[0_0_24px_rgba(245,158,11,0.5)] transition-all active:scale-95 cursor-pointer"
                  >
                    Окончательный ответ! (
                    {OPTION_LETTERS[
                      (isSolo ? pendingOption : coopProposals[localPlayerId] ?? pendingOption) ?? 0
                    ]}
                    )
                  </button>
                </div>
              )}

            {/* Duel waiting banner after local player locked answer */}
            {isDuel && phase === 'answering' && duelLocalChoice !== null && (
              <div className="text-xs text-amber-200/90 font-semibold">
                Ваш ответ ({OPTION_LETTERS[duelLocalChoice]}) принят! Ожидаем остальных участников…
              </div>
            )}

            {/* Scripture Reference & Explanation Card after reveal */}
            {phase === 'revealed' && (
              <div className="w-full pt-1">
                <ScriptureModal
                  question={currentQuestion}
                  isCorrect={isAnswerCorrect}
                  isDuel={isDuel}
                  duelCountdownMs={duelAutoNextRemainingMs}
                  duelTotalMs={DUEL_AUTO_NEXT_MS}
                  canProceed={isSolo || isHost}
                  proceedLabel={proceedLabel}
                  onProceed={handleProceedAfterReveal}
                  waitingForHost={isCoop && !isHost}
                />
              </div>
            )}
          </div>

          {/* Bottom Dock: Lifelines (Solo/Co-op) + Walkie-Talkie & Reactions (Co-op/Duel) */}
          <div className="shrink-0 w-full max-w-4xl mx-auto flex flex-col gap-2 pt-1">
            {!isDuel && phase !== 'revealed' && (
              <LifelinesBar
                lifelines={lifelines}
                disabled={phase !== 'answering'}
                doubleDipActive={doubleDipActive}
                onUseLifeline={handleUseLifeline}
              />
            )}

            {!isSolo && (
              <WalkieTalkieAndReactions
                micAvailable={micAvailable}
                speakingPlayers={speakingPlayers}
                localAudioLevel={localAudioLevel}
                activeReactions={activeReactions}
                onPttStart={onPttStart}
                onPttEnd={onPttEnd}
                onSendReaction={onSendReaction}
              />
            )}
          </div>
        </main>
      </div>

      {/* Desktop Always-Visible Prize Ladder (Solo & Co-op) */}
      {!isDuel && (
        <PrizeLadder
          currentStepIndex={questionIndex}
          completedCount={completedCount}
          customPrizes={settings.customPrizes}
        />
      )}

      {/* Mobile Slide-Over Prize Ladder Drawer */}
      {!isDuel && ladderDrawerOpen && (
        <PrizeLadder
          currentStepIndex={questionIndex}
          completedCount={completedCount}
          customPrizes={settings.customPrizes}
          isDrawer
          onCloseDrawer={() => setLadderDrawerOpen(false)}
        />
      )}
    </div>
  );
};
