import React, { useEffect, useState } from 'react';
import { HostMood } from '../game/types';

interface HostAvatarProps {
  mood: HostMood;
  message: string;
  compact?: boolean;
}

/**
 * «Хранитель Слова» — refined, modern editorial SVG studio host in a tailored suit
 * with five subtle facial expressions and calm broadcast speech plaque.
 */
export const HostAvatar: React.FC<HostAvatarProps> = ({ mood, message, compact = false }) => {
  const [blinking, setBlinking] = useState(false);

  useEffect(() => {
    let timeoutId: number;
    const scheduleBlink = () => {
      const delay = 2800 + Math.random() * 3200;
      timeoutId = window.setTimeout(() => {
        setBlinking(true);
        window.setTimeout(() => {
          setBlinking(false);
          scheduleBlink();
        }, 145);
      }, delay);
    };
    scheduleBlink();
    return () => window.clearTimeout(timeoutId);
  }, []);

  // Expressive eyebrows & mouth geometry by mood
  const leftBrowPath =
    mood === 'intrigued'
      ? 'M38 41 Q44 37 49 40'
      : mood === 'suspense'
        ? 'M38 41 Q44 40 49 42'
        : mood === 'celebrate'
          ? 'M38 39 Q44 36 49 39'
          : mood === 'empathy'
            ? 'M38 42 Q44 39 49 40'
            : 'M38 40.5 Q44 38.5 49 40.5';

  const rightBrowPath =
    mood === 'intrigued'
      ? 'M55 39 Q60 35 66 38.5'
      : mood === 'suspense'
        ? 'M55 42 Q60 40 66 41'
        : mood === 'celebrate'
          ? 'M55 39 Q60 36 66 39'
          : mood === 'empathy'
            ? 'M55 40 Q60 39 66 42'
            : 'M55 40.5 Q60 38.5 66 40.5';

  const mouthPath =
    mood === 'celebrate'
      ? 'M45 59 Q52 65.5 59 59'
      : mood === 'intrigued'
        ? 'M46 60 Q53 62.5 59 58.5'
        : mood === 'suspense'
          ? 'M47 60.5 Q52 60 57 60.5'
          : mood === 'empathy'
            ? 'M46 61.5 Q52 59 58 61.5'
            : 'M46 59.5 Q52 62.8 58 59.5';

  const ringAccent =
    mood === 'celebrate'
      ? 'border-emerald-400/70 shadow-[0_0_20px_rgba(16,185,129,0.35)]'
      : mood === 'suspense'
        ? 'border-amber-400/80 shadow-[0_0_20px_rgba(245,158,11,0.35)]'
        : mood === 'empathy'
          ? 'border-rose-400/55 shadow-[0_0_16px_rgba(244,63,94,0.22)]'
          : 'border-amber-300/45 shadow-[0_0_16px_rgba(59,130,246,0.24)]';

  return (
    <div className="flex items-center gap-3 sm:gap-4 w-full max-w-3xl mx-auto px-2 sm:px-0">
      {/* Studio Portrait Frame */}
      <div
        className={`relative shrink-0 rounded-full border-2 bg-gradient-to-b from-[#132556] via-[#0c1838] to-[#060c1f] overflow-hidden transition-all duration-300 ${ringAccent} ${
          compact ? 'w-12 h-12 sm:w-14 sm:h-14' : 'w-14 h-14 sm:w-16 sm:h-16'
        }`}
      >
        <svg
          viewBox="0 0 104 104"
          className="w-full h-full animate-host-breath"
          role="img"
          aria-label="Ведущий Хранитель Слова"
        >
          <defs>
            <radialGradient id="hostHalo" cx="50%" cy="32%" r="60%">
              <stop
                offset="0%"
                stopColor={
                  mood === 'celebrate'
                    ? '#34d399'
                    : mood === 'suspense'
                      ? '#f59e0b'
                      : '#60a5fa'
                }
                stopOpacity="0.34"
              />
              <stop offset="100%" stopColor="#09132d" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="suitGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#1e293b" />
              <stop offset="50%" stopColor="#0f172a" />
              <stop offset="100%" stopColor="#090e1a" />
            </linearGradient>
            <linearGradient id="skinGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#f3cfb6" />
              <stop offset="100%" stopColor="#dfa884" />
            </linearGradient>
            <linearGradient id="tieGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#d97706" />
              <stop offset="100%" stopColor="#92400e" />
            </linearGradient>
          </defs>

          {/* Studio backlight halo */}
          <rect width="104" height="104" fill="url(#hostHalo)" />

          {/* Tailored suit shoulders */}
          <path
            d="M12 104 C15 82 28 74 42 71 L52 74 L62 71 C76 74 89 82 92 104 Z"
            fill="url(#suitGrad)"
          />
          {/* Suit lapels */}
          <path d="M40 72 L48 92 L52 84 L44 71 Z" fill="#27354d" />
          <path d="M64 72 L56 92 L52 84 L60 71 Z" fill="#27354d" />

          {/* Crisp white dress shirt collar */}
          <path d="M43 71 L52 85 L61 71 Z" fill="#f8fafc" />
          {/* Gold-amber silk tie */}
          <path d="M49.5 76 L54.5 76 L53.5 89 L52 93 L50.5 89 Z" fill="url(#tieGrad)" />
          {/* Subtle gold lapel pin */}
          <circle cx="66" cy="83" r="1.6" fill="#fbbf24" />

          {/* Neck */}
          <path d="M45 64 L45 73 Q52 77 59 73 L59 64 Z" fill="#d59d7a" />

          {/* Ears */}
          <ellipse cx="33.5" cy="49" rx="2.8" ry="5" fill="#dfaa87" />
          <ellipse cx="70.5" cy="49" rx="2.8" ry="5" fill="#dfaa87" />

          {/* Face silhouette */}
          <path
            d="M34 42 C34 27 42 22 52 22 C62 22 70 27 70 42 C70 57 62 67.5 52 67.5 C42 67.5 34 57 34 42 Z"
            fill="url(#skinGrad)"
          />

          {/* Refined neat hair with silver temple touch */}
          <path
            d="M33 43 C32 29 38 19 52 19 C66 19 72 28 71 43 C69.5 34 65 29 59 27 C52 25.5 43 27 37 32 C35 35 34 39 33 43 Z"
            fill="#1e2430"
          />
          <path d="M34 39 C34.5 35 36 33 37.5 34.5" stroke="#94a3b8" strokeWidth="1.4" fill="none" strokeLinecap="round" />
          <path d="M70 39 C69.5 35 68 33 66.5 34.5" stroke="#94a3b8" strokeWidth="1.4" fill="none" strokeLinecap="round" />

          {/* Modern thin-rim glasses */}
          <g stroke="#cbd5e1" strokeWidth="1.15" fill="rgba(15, 23, 42, 0.08)">
            <rect x="37" y="42.5" width="12.5" height="8" rx="3" />
            <rect x="54.5" y="42.5" width="12.5" height="8" rx="3" />
            <line x1="49.5" y1="46" x2="54.5" y2="46" />
          </g>

          {/* Eyebrows */}
          <path d={leftBrowPath} stroke="#1f2937" strokeWidth="1.7" fill="none" strokeLinecap="round" />
          <path d={rightBrowPath} stroke="#1f2937" strokeWidth="1.7" fill="none" strokeLinecap="round" />

          {/* Eyes */}
          {blinking ? (
            <>
              <line x1="40.5" y1="46.5" x2="46" y2="46.5" stroke="#1e293b" strokeWidth="1.6" strokeLinecap="round" />
              <line x1="58" y1="46.5" x2="63.5" y2="46.5" stroke="#1e293b" strokeWidth="1.6" strokeLinecap="round" />
            </>
          ) : (
            <>
              <circle cx="43.3" cy="46.4" r="1.9" fill="#1e293b" />
              <circle cx="60.7" cy="46.4" r="1.9" fill="#1e293b" />
              <circle cx="44" cy="45.7" r="0.6" fill="#ffffff" />
              <circle cx="61.4" cy="45.7" r="0.6" fill="#ffffff" />
            </>
          )}

          {/* Subtle nose line */}
          <path d="M52 46 L51 54 L53.5 54.5" stroke="#bd8666" strokeWidth="1.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />

          {/* Well-groomed short beard shadow */}
          <path
            d="M36 53 C38 62.5 45 67 52 67 C59 67 66 62.5 68 53 C65 59 59 63.5 52 63.5 C45 63.5 39 59 36 53 Z"
            fill="rgba(30, 36, 48, 0.22)"
          />

          {/* Mouth */}
          <path d={mouthPath} stroke="#7c3f2c" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        </svg>
      </div>

      {/* Broadcast Host Commentary Plaque */}
      <div className="flex-1 min-w-0 bg-[#0b1533]/80 backdrop-blur-md border border-slate-300/20 rounded-xl px-3.5 py-2 sm:px-4 sm:py-2.5 shadow-lg">
        <div className="flex items-center gap-2 text-[11px] font-medium text-amber-300/90 mb-0.5">
          <span>Хранитель Слова</span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span className="text-slate-400">
            {mood === 'suspense'
              ? 'Окончательный ответ'
              : mood === 'celebrate'
                ? 'Верное решение'
                : mood === 'empathy'
                  ? 'Разбор Писания'
                  : 'Ведущий студии'}
          </span>
        </div>
        <p className="text-xs sm:text-sm text-slate-100 leading-snug line-clamp-2">
          {message}
        </p>
      </div>
    </div>
  );
};
