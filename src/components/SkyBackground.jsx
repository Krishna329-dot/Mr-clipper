import { useEffect, useRef, useState } from 'react';

const RIM_VIDEO_URL =
  'https://d2ol7oe51mr4n9.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/e859f229-8ebd-43fb-a5a0-58006ba75327.mp4';

function drawStars(canvas) {
  if (!canvas) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  let seed = 133742;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const count = Math.min(340, Math.max(120, Math.floor((w * h) / 5200)));
  for (let i = 0; i < count; i += 1) {
    const x = rand() * w;
    const y = rand() * h;
    const r = rand() < 0.82 ? 0.8 + rand() * 0.6 : 1.5 + rand() * 0.7;
    const alpha = 0.22 + rand() * 0.65;
    ctx.fillStyle = `rgba(247, 247, 248, ${alpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPlanetRim(canvas, isMobile) {
  if (!canvas) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(320, Math.round(rect.width || (isMobile ? window.innerWidth : 1672)));
  const h = Math.max(260, Math.round(rect.height || (isMobile ? 360 : 717)));
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  // Giant planet sphere sitting below/behind the top rim arch
  const cx = w * 0.5;
  const radius = isMobile ? w * 1.45 : w * 0.96;
  const cy = (isMobile ? h * 0.34 : h * 0.28) + radius;

  // Deep outer violet atmospheric bloom arching above the rim
  const outerGlow = ctx.createRadialGradient(cx, cy, radius * 0.93, cx, cy, radius * 1.13);
  outerGlow.addColorStop(0, 'rgba(0, 0, 0, 0)');
  outerGlow.addColorStop(0.32, 'rgba(147, 18, 255, 0.32)');
  outerGlow.addColorStop(0.46, 'rgba(186, 98, 255, 0.56)');
  outerGlow.addColorStop(0.54, 'rgba(147, 18, 255, 0.28)');
  outerGlow.addColorStop(0.75, 'rgba(92, 12, 185, 0.08)');
  outerGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = outerGlow;
  ctx.fillRect(0, 0, w, h);

  // Crisp glowing horizon arc along the top of the planet
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, Math.PI * 1.15, Math.PI * 1.85);
  ctx.lineWidth = isMobile ? 4 : 6;
  ctx.strokeStyle = 'rgba(220, 165, 255, 0.9)';
  ctx.shadowColor = '#9312ff';
  ctx.shadowBlur = isMobile ? 24 : 38;
  ctx.stroke();

  // Inner sharp highlight
  ctx.beginPath();
  ctx.arc(cx, cy, radius, Math.PI * 1.24, Math.PI * 1.76);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(255, 240, 255, 0.95)';
  ctx.shadowBlur = 12;
  ctx.stroke();
  ctx.restore();

  // Dark planet body masking stars inside the upper curve softly
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 2, 0, Math.PI * 2);
  const bodyGrad = ctx.createLinearGradient(0, cy - radius, 0, h);
  bodyGrad.addColorStop(0, 'rgba(18, 6, 36, 0.65)');
  bodyGrad.addColorStop(0.28, 'rgba(0, 0, 0, 0.94)');
  bodyGrad.addColorStop(1, 'rgba(0, 0, 0, 0.98)');
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.restore();
}

export default function SkyBackground({ isMobile, reducedMotion }) {
  const starsRef = useRef(null);
  const rimRef = useRef(null);
  const [videoReady, setVideoReady] = useState(false);

  useEffect(() => {
    const paint = () => {
      drawStars(starsRef.current);
      drawPlanetRim(rimRef.current, isMobile);
    };
    paint();
    window.addEventListener('resize', paint);
    return () => window.removeEventListener('resize', paint);
  }, [isMobile]);

  const showVideo = !isMobile && !reducedMotion;

  return (
    <div className="sky-bg" aria-hidden="true">
      <canvas ref={starsRef} className="sky-stars-canvas" />
      <div className="sky-top-layer">
        <canvas
          ref={rimRef}
          className={`sky-rim-canvas${reducedMotion ? '' : ' is-pulsing'}`}
          style={{ opacity: showVideo && videoReady ? 0.35 : 1 }}
        />
        {showVideo && (
          <video
            className={`sky-rim-video${videoReady ? ' is-ready' : ''}`}
            src={RIM_VIDEO_URL}
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            onCanPlay={() => setVideoReady(true)}
            onPlaying={() => setVideoReady(true)}
          />
        )}
      </div>
    </div>
  );
}
