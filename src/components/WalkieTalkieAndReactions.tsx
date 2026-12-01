import React, { useRef, useState } from 'react';
import { Mic, MicOff, Radio, Smile } from 'lucide-react';
import { REACTIONS } from '../game/constants';
import { PlayerInfo, ReactionEvent, ReactionId } from '../game/types';

interface WalkieTalkieAndReactionsProps {
  micAvailable: boolean;
  speakingPlayers: PlayerInfo[];
  localAudioLevel: number;
  activeReactions: ReactionEvent[];
  onPttStart: () => void;
  onPttEnd: () => void;
  onSendReaction: (id: ReactionId) => void;
}

export const WalkieTalkieAndReactions: React.FC<WalkieTalkieAndReactionsProps> = ({
  micAvailable,
  speakingPlayers,
  localAudioLevel,
  activeReactions,
  onPttStart,
  onPttEnd,
  onSendReaction,
}) => {
  const [holdingPtt, setHoldingPtt] = useState(false);
  const [reactionsOpen, setReactionsOpen] = useState(false);
  const activePointerId = useRef<number | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (!micAvailable) return;
    activePointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore pointer capture issues
    }
    if (!holdingPtt) {
      setHoldingPtt(true);
      onPttStart();
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (activePointerId.current !== null && e.pointerId !== activePointerId.current) return;
    activePointerId.current = null;
    if (holdingPtt) {
      setHoldingPtt(false);
      onPttEnd();
    }
  };

  const someoneSpeaking = speakingPlayers.length > 0;
  const barMultipliers = [0.45, 0.85, 1, 0.72, 0.5];

  return (
    <>
      {/* Top-of-screen floating reactions overlay (pointer-events: none) */}
      <div
        aria-live="polite"
        className="fixed top-14 left-1/2 -translate-x-1/2 z-40 pointer-events-none flex flex-col items-center gap-1.5 w-full max-w-sm px-3"
      >
        {activeReactions.map((ev) => {
          const def = REACTIONS.find((r) => r.id === ev.reactionId);
          if (!def) return null;
          return (
            <div
              key={ev.uid}
              className="animate-reaction-float bg-[#091538]/92 backdrop-blur-md border border-amber-300/45 rounded-full px-3.5 py-1.5 shadow-xl flex items-center gap-2 text-xs sm:text-sm text-slate-100"
            >
              <span className="text-base leading-none">{def.emoji}</span>
              <span className="font-bold text-amber-300">{ev.senderName}:</span>
              <span className="font-medium">{def.label}</span>
            </div>
          );
        })}
      </div>

      {/* Live Speaking Indicator Banner (pointer-events: none) */}
      {someoneSpeaking && (
        <div className="fixed top-14 right-3 z-40 pointer-events-none bg-emerald-950/90 border border-emerald-400/50 rounded-xl px-3 py-1.5 shadow-lg flex items-center gap-2">
          <Radio className="w-3.5 h-3.5 text-emerald-400" />
          <span className="text-xs font-semibold text-emerald-200 max-w-[140px] truncate">
            {speakingPlayers.map((p) => p.name).join(', ')}
          </span>
          <div className="flex items-end gap-[2px] h-3.5">
            {barMultipliers.map((mult, idx) => {
              const lvl = holdingPtt ? Math.max(0.22, localAudioLevel * mult) : 0.35 + ((idx % 3) * 0.25);
              return (
                <span
                  key={idx}
                  className="w-[3px] bg-emerald-400 rounded-full transition-all duration-75"
                  style={{ height: `${Math.min(100, Math.round(lvl * 100))}%` }}
                />
              );
            })}
          </div>
        </div>
      )}

      {/* Compact Inline Online Comms Bar */}
      <div className="relative flex items-center justify-center gap-2 w-full">
        {/* Push-To-Talk Walkie-Talkie Button */}
        <button
          type="button"
          disabled={!micAvailable}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onLostPointerCapture={handlePointerEnd}
          onContextMenu={(e) => e.preventDefault()}
          style={{ touchAction: 'none' }}
          className={`select-none flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-xl border text-xs sm:text-sm font-bold whitespace-nowrap transition-all ${
            !micAvailable
              ? 'bg-slate-900/60 border-slate-700/60 text-slate-500 cursor-not-allowed'
              : holdingPtt
                ? 'bg-emerald-500 border-emerald-200 text-slate-950 shadow-[0_0_20px_rgba(16,185,129,0.75)] scale-[0.98]'
                : 'bg-[#0e1f4d]/90 border-emerald-400/45 text-emerald-200 hover:border-emerald-300 cursor-pointer'
          }`}
        >
          {micAvailable ? (
            <Mic className="w-4 h-4 shrink-0" />
          ) : (
            <MicOff className="w-4 h-4 shrink-0" />
          )}
          <span>
            {!micAvailable
              ? 'Микрофон выкл.'
              : holdingPtt
                ? 'В эфире… отпустите'
                : 'РАЦИЯ (держать)'}
          </span>
          {holdingPtt && (
            <span className="flex items-end gap-[2px] h-3.5 ml-0.5">
              {barMultipliers.map((mult, idx) => (
                <span
                  key={idx}
                  className="w-[2.5px] bg-slate-950 rounded-full"
                  style={{
                    height: `${Math.max(25, Math.min(100, Math.round(localAudioLevel * mult * 120)))}%`,
                  }}
                />
              ))}
            </span>
          )}
        </button>

        {/* Quick Reactions Toggle / Inline Picker */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setReactionsOpen((v) => !v)}
            className={`flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl border text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              reactionsOpen
                ? 'bg-amber-500/25 border-amber-300 text-amber-200'
                : 'bg-[#0e1f4d]/90 border-slate-400/35 text-slate-200 hover:border-amber-300/60'
            }`}
          >
            <Smile className="w-4 h-4 text-amber-300" />
            <span>Эмоции</span>
          </button>

          {reactionsOpen && (
            <div className="absolute bottom-full mb-2 right-0 sm:left-1/2 sm:-translate-x-1/2 sm:right-auto z-50 w-[276px] sm:w-[320px] bg-[#081332]/96 backdrop-blur-xl border border-amber-300/35 rounded-2xl p-2 shadow-2xl grid grid-cols-2 gap-1.5">
              {REACTIONS.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    onSendReaction(r.id);
                    setReactionsOpen(false);
                  }}
                  className="flex items-center gap-2 px-2.5 py-2 min-h-[40px] rounded-xl bg-slate-800/65 hover:bg-amber-500/20 border border-transparent hover:border-amber-300/45 text-left text-xs font-semibold text-slate-100 transition-colors cursor-pointer"
                >
                  <span className="text-base leading-none">{r.emoji}</span>
                  <span className="truncate">{r.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
};
