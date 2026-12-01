import React, { useEffect, useRef } from 'react';
import { QuestionTier } from '../game/types';

interface StudioBackgroundCanvasProps {
  tier: QuestionTier;
  suspense: boolean;
  celebrationTrigger: number; // increment to spawn golden/emerald spark burst
}

interface DustParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  phase: number;
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  color: string;
}

export const StudioBackgroundCanvas: React.FC<StudioBackgroundCanvasProps> = ({
  tier,
  suspense,
  celebrationTrigger,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({ tier, suspense });
  const burstsRef = useRef<BurstParticle[]>([]);

  useEffect(() => {
    stateRef.current = { tier, suspense };
  }, [tier, suspense]);

  useEffect(() => {
    if (celebrationTrigger <= 0) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const cx = w * 0.5;
    const cy = h * 0.56;
    const palette = ['#34d399', '#fbbf24', '#fef08a', '#6ee7b7', '#f59e0b'];
    const spawned: BurstParticle[] = [];
    for (let i = 0; i < 42; i++) {
      const angle = (Math.PI * 2 * i) / 42 + (Math.random() - 0.5) * 0.25;
      const speed = 1.8 + Math.random() * 5.2;
      spawned.push({
        x: cx + (Math.random() - 0.5) * 140,
        y: cy + (Math.random() - 0.5) * 40,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.4,
        r: 1.8 + Math.random() * 2.8,
        alpha: 1,
        color: palette[i % palette.length],
      });
    }
    burstsRef.current.push(...spawned);
  }, [celebrationTrigger]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    // Golden dust motes
    const dustCount = width < 640 ? 28 : 48;
    const dust: DustParticle[] = Array.from({ length: dustCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.22,
      vy: -0.12 - Math.random() * 0.28,
      r: 0.9 + Math.random() * 1.9,
      alpha: 0.16 + Math.random() * 0.42,
      phase: Math.random() * Math.PI * 2,
    }));

    // Smooth color interpolation for studio lighting
    const currentBg = { r1: 4, g1: 11, b1: 36, r2: 11, g2: 29, b2: 84 };
    const currentBeam = { r: 74, g: 148, b: 255, spread: 0.26 };

    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

    const getTargets = (t: QuestionTier, isSuspense: boolean) => {
      if (t === 1) {
        return {
          bg: { r1: 4, g1: 11, b1: 36, r2: 11, g2: 33, b2: 92 },
          beam: { r: 72, g: 158, b: 255, spread: isSuspense ? 0.14 : 0.25 },
        };
      }
      if (t === 2) {
        return {
          bg: { r1: 9, g1: 8, b1: 34, r2: 34, g2: 19, b2: 84 },
          beam: { r: 129, g: 108, b: 255, spread: isSuspense ? 0.12 : 0.18 },
        };
      }
      return {
        bg: { r1: 15, g1: 5, b1: 18, r2: 56, g2: 14, b2: 34 },
        beam: { r: 235, g: 142, b: 64, spread: isSuspense ? 0.1 : 0.15 },
      };
    };

    const draw = (timeMs: number) => {
      const t = reducedMotion ? 0 : timeMs * 0.001;
      const { tier: activeTier, suspense: isSuspense } = stateRef.current;
      const targets = getTargets(activeTier, isSuspense);

      const smooth = 0.035;
      currentBg.r1 = lerp(currentBg.r1, targets.bg.r1, smooth);
      currentBg.g1 = lerp(currentBg.g1, targets.bg.g1, smooth);
      currentBg.b1 = lerp(currentBg.b1, targets.bg.b1, smooth);
      currentBg.r2 = lerp(currentBg.r2, targets.bg.r2, smooth);
      currentBg.g2 = lerp(currentBg.g2, targets.bg.g2, smooth);
      currentBg.b2 = lerp(currentBg.b2, targets.bg.b2, smooth);

      currentBeam.r = lerp(currentBeam.r, targets.beam.r, smooth);
      currentBeam.g = lerp(currentBeam.g, targets.beam.g, smooth);
      currentBeam.b = lerp(currentBeam.b, targets.beam.b, smooth);
      currentBeam.spread = lerp(currentBeam.spread, targets.beam.spread, smooth);

      // 1. Studio radial stage floor backdrop
      const bgGrad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.34,
        20,
        width * 0.5,
        height * 0.45,
        Math.max(width, height) * 0.85
      );
      bgGrad.addColorStop(
        0,
        `rgb(${Math.round(currentBg.r2)}, ${Math.round(currentBg.g2)}, ${Math.round(currentBg.b2)})`
      );
      bgGrad.addColorStop(
        1,
        `rgb(${Math.round(currentBg.r1)}, ${Math.round(currentBg.g1)}, ${Math.round(currentBg.b1)})`
      );
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // 2. Subtle architectural studio floor rings
      ctx.save();
      ctx.strokeStyle =
        activeTier === 3
          ? 'rgba(245, 158, 11, 0.07)'
          : activeTier === 2
            ? 'rgba(139, 92, 246, 0.08)'
            : 'rgba(96, 165, 250, 0.08)';
      ctx.lineWidth = 1;
      for (let i = 1; i <= 4; i++) {
        ctx.beginPath();
        ctx.ellipse(
          width * 0.5,
          height * 0.52,
          width * (0.16 * i),
          height * (0.11 * i),
          0,
          0,
          Math.PI * 2
        );
        ctx.stroke();
      }
      ctx.restore();

      // 3. Sweeping volumetric spotlight cones
      const beamSources = [
        { x: width * 0.14, y: -40, baseAngle: 0.42, swing: 0.14, speed: 0.42 },
        { x: width * 0.86, y: -40, baseAngle: Math.PI - 0.42, swing: 0.14, speed: 0.37 },
        { x: width * 0.5, y: -60, baseAngle: Math.PI * 0.5, swing: 0.08, speed: 0.28 },
        { x: width * 0.28, y: height + 50, baseAngle: -1.18, swing: 0.1, speed: 0.31 },
        { x: width * 0.72, y: height + 50, baseAngle: -Math.PI + 1.18, swing: 0.1, speed: 0.35 },
      ];

      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const beamLen = Math.max(width, height) * 1.15;

      beamSources.forEach((src, idx) => {
        // On tier 2 & 3, beams converge tighter toward center stage
        const converge = activeTier === 1 ? 0 : activeTier === 2 ? 0.06 : 0.11;
        const dirAdjust = src.x < width * 0.5 ? converge : src.x > width * 0.5 ? -converge : 0;
        const angle =
          src.baseAngle + dirAdjust + Math.sin(t * src.speed + idx * 1.4) * src.swing;
        const halfSpread = currentBeam.spread * (idx === 2 ? 0.85 : 0.65);

        const x1 = src.x + Math.cos(angle - halfSpread) * beamLen;
        const y1 = src.y + Math.sin(angle - halfSpread) * beamLen;
        const x2 = src.x + Math.cos(angle + halfSpread) * beamLen;
        const y2 = src.y + Math.sin(angle + halfSpread) * beamLen;

        const grad = ctx.createRadialGradient(src.x, src.y, 10, src.x, src.y, beamLen * 0.88);
        const intensity = isSuspense ? 0.14 : activeTier === 3 ? 0.13 : 0.11;
        grad.addColorStop(
          0,
          `rgba(${Math.round(currentBeam.r)}, ${Math.round(currentBeam.g)}, ${Math.round(currentBeam.b)}, ${intensity})`
        );
        grad.addColorStop(
          0.5,
          `rgba(${Math.round(currentBeam.r)}, ${Math.round(currentBeam.g)}, ${Math.round(currentBeam.b)}, ${intensity * 0.35})`
        );
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(src.x, src.y);
        ctx.lineTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.closePath();
        ctx.fill();
      });
      ctx.restore();

      // 4. Floating golden studio dust motes
      ctx.save();
      for (const p of dust) {
        if (!reducedMotion) {
          p.x += p.vx;
          p.y += p.vy;
          if (p.y < -10) {
            p.y = height + 10;
            p.x = Math.random() * width;
          }
          if (p.x < -10) p.x = width + 10;
          if (p.x > width + 10) p.x = -10;
        }
        const twinkle = 0.55 + 0.45 * Math.sin(t * 1.8 + p.phase);
        ctx.fillStyle = `rgba(251, 211, 128, ${(p.alpha * twinkle).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 5. Celebration spark bursts
      if (burstsRef.current.length > 0) {
        ctx.save();
        for (let i = burstsRef.current.length - 1; i >= 0; i--) {
          const b = burstsRef.current[i];
          b.x += b.vx;
          b.y += b.vy;
          b.vy += 0.08; // gentle gravity
          b.vx *= 0.985;
          b.alpha -= 0.018;
          if (b.alpha <= 0) {
            burstsRef.current.splice(i, 1);
            continue;
          }
          ctx.globalAlpha = Math.max(0, b.alpha);
          ctx.fillStyle = b.color;
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 6. Dramatic vignette (intensified in tier 3 & suspense)
      const vigAlpha = isSuspense ? 0.72 : activeTier === 3 ? 0.68 : activeTier === 2 ? 0.54 : 0.42;
      const vigGrad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.46,
        Math.min(width, height) * 0.25,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.76
      );
      vigGrad.addColorStop(0, 'rgba(0,0,0,0)');
      vigGrad.addColorStop(1, `rgba(2, 4, 14, ${vigAlpha})`);
      ctx.fillStyle = vigGrad;
      ctx.fillRect(0, 0, width, height);

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 -z-10 pointer-events-none select-none"
    />
  );
};
