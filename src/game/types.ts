export type QuestionTier = 1 | 2 | 3;

export type QuestionCategory =
  | 'Люди'
  | 'География'
  | 'Послания'
  | 'Ветхий Завет'
  | 'Быт и образы'
  | 'Притчи';

export interface Question {
  id: string;
  tier: QuestionTier;
  category: string;
  question: string;
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  scriptureRef: string;
  hintText: string;
  explanation: string;
}

export type GameMode = 'solo' | 'coop' | 'duel';

export type TimerOption = 0 | 30 | 45;

export type HostMood = 'calm' | 'intrigued' | 'suspense' | 'celebrate' | 'empathy';

export interface CustomPrizes {
  step5: string;
  step10: string;
  step15: string;
}

export interface PrizeStep {
  step: number; // 1..15
  amount: number;
  label: string;
  safe: boolean;
  tier: QuestionTier;
}

export interface LifelinesState {
  fiftyFifty: boolean;
  concordance: boolean;
  audience: boolean;
  doubleDip: boolean;
}

export type LifelineKey = keyof LifelinesState;

export type AudienceVotes = [number, number, number, number];

export type ReactionId =
  | 'amen'
  | 'exact'
  | 'think'
  | 'risk'
  | 'oops'
  | 'wow'
  | 'bravo'
  | 'laugh';

export interface ReactionDef {
  id: ReactionId;
  emoji: string;
  label: string;
}

export interface ReactionEvent {
  uid: string;
  reactionId: ReactionId;
  senderId: string;
  senderName: string;
  timestamp: number;
}

export interface PlayerInfo {
  id: string;
  name: string;
  isHost: boolean;
  score: number;
  correctCount: number;
  isSpeaking?: boolean;
}

export type ScreenView = 'lobby' | 'game' | 'gameover';

export type QuestionPhase =
  | 'answering'
  | 'suspense'
  | 'revealed';

export interface DuelAnswerSubmission {
  playerId: string;
  optionIndex: number; // -1 if timed out
  timeRemainingMs: number;
  pointsEarned: number;
  isCorrect: boolean;
}

export interface RoomSettings {
  mode: GameMode;
  timerSeconds: TimerOption;
  customPrizes: CustomPrizes;
}

export interface GameSummary {
  mode: GameMode;
  wonGrandPrize: boolean;
  walkedAway: boolean;
  finalAmount: number;
  questionsAnswered: number;
  totalQuestions: number;
  unlockedPrizes: { step: number; title: string }[];
  duelStandings?: PlayerInfo[];
  lastQuestion?: Question;
}

export interface AudioSettings {
  musicEnabled: boolean;
  sfxEnabled: boolean;
  volume: number; // 0..1
}

// PeerJS Host-Authoritative Wire Protocol
export type PeerPacket =
  | {
      type: 'JOIN_REQUEST';
      playerId: string;
      playerName: string;
    }
  | {
      type: 'JOIN_REJECTED';
      reason: string;
    }
  | {
      type: 'LOBBY_SYNC';
      roomCode: string;
      settings: RoomSettings;
      players: PlayerInfo[];
    }
  | {
      type: 'GAME_START';
      settings: RoomSettings;
      players: PlayerInfo[];
      questions: Question[];
    }
  | {
      type: 'COOP_PROPOSE';
      playerId: string;
      playerName: string;
      optionIndex: number;
    }
  | {
      type: 'COOP_LOCK';
      optionIndex: number;
    }
  | {
      type: 'COOP_LIFELINE';
      lifeline: LifelineKey;
      eliminatedIndices?: number[];
      audienceVotes?: AudienceVotes;
    }
  | {
      type: 'COOP_NEXT';
      nextIndex: number;
    }
  | {
      type: 'COOP_WALK_AWAY';
    }
  | {
      type: 'DUEL_SUBMIT';
      playerId: string;
      questionIndex: number;
      optionIndex: number;
      timeRemainingMs: number;
    }
  | {
      type: 'DUEL_REVEAL';
      questionIndex: number;
      submissions: Record<string, DuelAnswerSubmission>;
      players: PlayerInfo[];
    }
  | {
      type: 'DUEL_NEXT';
      nextIndex: number;
    }
  | {
      type: 'DUEL_FINISH';
      players: PlayerInfo[];
    }
  | {
      type: 'REACTION';
      event: ReactionEvent;
    }
  | {
      type: 'PTT_STATUS';
      playerId: string;
      isSpeaking: boolean;
    }
  | {
      type: 'RETURN_TO_LOBBY';
    }
    | {
      type: 'PING';
      t: number;
    }
  | {
      type: 'PONG';
      t: number;
    };
