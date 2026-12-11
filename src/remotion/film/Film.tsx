import React from 'react';
import {
  AbsoluteFill,
  continueRender,
  delayRender,
  Img,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {
  C,
  H,
  TOTAL,
  W,
  WIN_H,
  WIN_W,
  WIN_X,
  WIN_Y,
  easeInOut,
  easeOut,
  easeStd,
  sec,
} from './tokens';
import { CALLOUTS, CAMERA, HEADLINES, SHOTS, type Crop, type Shot } from './timeline';

// Inter ships with the app (public/fonts/inter) – loaded locally so renders work offline.
const inter = 'R1 Inter';
if (typeof document !== 'undefined') {
  const handle = delayRender('Loading local Inter');
  Promise.all(
    ['400', '600', '700'].map((w) =>
      new FontFace(inter, `url(${staticFile(`fonts/inter-latin-${w}-normal.woff2`)})`, { weight: w })
        .load()
        .then((ff) => document.fonts.add(ff)),
    ),
  )
    .catch((e) => console.error(e))
    .finally(() => continueRender(handle));
}
const FONT = `"${inter}", -apple-system, BlinkMacSystemFont, "SF Pro Display", "Helvetica Neue", sans-serif`;

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const seg = (f: number, a: number, b: number, ease = easeStd) =>
  interpolate(f, [a, b], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease });

/* ───────────────────────── background ───────────────────────── */

const Glow: React.FC<{ strength: number }> = ({ strength }) => {
  const f = useCurrentFrame();
  const t = f / 60;
  const blob = (x: number, y: number, r: number, color: string, o: number) => (
    <div
      style={{
        position: 'absolute',
        left: x - r,
        top: y - r,
        width: r * 2,
        height: r * 2,
        borderRadius: '50%',
        background: `radial-gradient(circle, ${color} 0%, transparent 68%)`,
        opacity: o * strength,
        filter: 'blur(40px)',
      }}
    />
  );
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {blob(560 + Math.sin(t * 0.35) * 120, 760 + Math.cos(t * 0.3) * 60, 620, C.blue, 0.42)}
      {blob(1420 + Math.cos(t * 0.28) * 140, 700 + Math.sin(t * 0.33) * 70, 560, C.violet, 0.34)}
      {blob(960 + Math.sin(t * 0.22) * 90, 980, 520, C.sky, 0.2)}
    </AbsoluteFill>
  );
};

const Grain: React.FC = () => (
  <AbsoluteFill
    style={{
      pointerEvents: 'none',
      background: 'radial-gradient(ellipse at 50% 45%, transparent 62%, rgba(0,0,0,0.32) 100%)',
    }}
  />
);

/* ───────────────────────── typography ───────────────────────── */

const Word: React.FC<{ children: string; delay: number; color: string; gradient?: boolean; size: number }> = ({
  children,
  delay,
  color,
  gradient,
  size,
}) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: f - delay, fps, config: { damping: 22, stiffness: 120, mass: 0.9 } });
  const o = clamp01(p * 1.3);
  return (
    <span
      style={{
        display: 'inline-block',
        marginRight: size * 0.26,
        opacity: o,
        transform: `translateY(${(1 - p) * size * 0.35}px)`,
        filter: `blur(${(1 - p) * 14}px)`,
        color: gradient ? 'transparent' : color,
        background: gradient ? `linear-gradient(100deg, ${C.sky}, ${C.blue} 45%, ${C.violet})` : undefined,
        WebkitBackgroundClip: gradient ? 'text' : undefined,
        backgroundClip: gradient ? 'text' : undefined,
      }}
    >
      {children}
    </span>
  );
};

/** Two-tone Apple headline: bright first line, #86868b second line. Local time starts at 0. */
const Headline: React.FC<{
  l1: string;
  l2?: string;
  duration: number;
  size?: number;
  y?: number;
  accent?: string;
}> = ({ l1, l2, duration, size = 82, y = 62, accent }) => {
  const f = useCurrentFrame();
  const out = seg(f, duration - 18, duration, easeInOut);
  const words1 = l1.split(' ');
  const words2 = (l2 ?? '').split(' ').filter(Boolean);
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        top: y,
        textAlign: 'center',
        fontFamily: FONT,
        fontWeight: 700,
        fontSize: size,
        lineHeight: 1.06,
        letterSpacing: '-0.035em',
        opacity: 1 - out,
        transform: `translateY(${-out * 28}px) scale(${1 - out * 0.03})`,
        filter: `blur(${out * 12}px)`,
      }}
    >
      <div>
        {words1.map((w, i) => (
          <Word key={i} delay={i * 4} color={C.text} size={size} gradient={w === accent}>
            {w}
          </Word>
        ))}
      </div>
      <div>
        {words2.map((w, i) => (
          <Word key={i} delay={words1.length * 4 + 6 + i * 3} color={C.dim} size={size}>
            {w}
          </Word>
        ))}
      </div>
    </div>
  );
};

/* ───────────────────────── callouts ───────────────────────── */

const Callout: React.FC<{ text: string; x: number; y: number; duration: number; align?: 'left' | 'right' }> = ({
  text,
  x,
  y,
  duration,
  align = 'left',
}) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: f, fps, config: { damping: 16, stiffness: 160, mass: 0.7 } });
  const out = seg(f, duration - 12, duration, easeInOut);
  const o = clamp01(p) * (1 - out);
  return (
    <div
      style={{
        position: 'absolute',
        top: y,
        ...(align === 'left' ? { left: x } : { right: W - x }),
        opacity: o,
        transform: `translateY(${(1 - p) * 18 - out * 8}px) scale(${0.9 + p * 0.1})`,
        transformOrigin: align === 'left' ? 'left center' : 'right center',
        filter: `blur(${(1 - p) * 8 + out * 6}px)`,
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: '16px 28px 16px 20px',
        borderRadius: 999,
        background: 'rgba(28,28,30,0.72)',
        backdropFilter: 'blur(28px) saturate(1.6)',
        border: '1px solid rgba(255,255,255,0.16)',
        boxShadow: '0 24px 60px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.12)',
        fontFamily: FONT,
        fontWeight: 600,
        fontSize: 30,
        letterSpacing: '-0.015em',
        color: C.text,
        whiteSpace: 'nowrap',
      }}
    >
      <span
        style={{
          width: 14,
          height: 14,
          borderRadius: 999,
          background: `linear-gradient(135deg, ${C.sky}, ${C.violet})`,
          boxShadow: `0 0 18px ${C.blue}`,
        }}
      />
      {text}
    </div>
  );
};

/* ───────────────────────── app window ───────────────────────── */

const DEFAULT_CROP: Crop = { x: 16, y: 0, w: 1888, h: 1062 };

const ShotVideo: React.FC<{ shot: Shot }> = ({ shot }) => {
  const f = useCurrentFrame();
  const crop = shot.crop ?? DEFAULT_CROP;
  const k = WIN_W / crop.w;
  const fadeIn = shot.hardCut ? 1 : seg(f, 0, 12, easeStd);
  const speed = (shot.to - shot.from) / shot.dur;
  return (
    <AbsoluteFill style={{ opacity: fadeIn }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: WIN_W, height: WIN_H, overflow: 'hidden' }}>
        <OffthreadVideo
          src={staticFile(`clips/${shot.clip}.mp4`)}
          startFrom={Math.round(shot.from * 60)}
          playbackRate={speed}
          muted
          style={{
            position: 'absolute',
            width: 1920 * k,
            height: 1080 * k,
            left: -crop.x * k,
            top: -crop.y * k,
          }}
        />
      </div>
    </AbsoluteFill>
  );
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const useCamera = (f: number) => {
  let s = 1;
  let u = 0.5;
  let v = 0.5;
  for (let i = 0; i < CAMERA.length - 1; i++) {
    const a = CAMERA[i];
    const b = CAMERA[i + 1];
    const fa = sec(a.t);
    const fb = sec(b.t);
    if (f >= fa && f <= fb) {
      const t = seg(f, fa, fb, easeInOut);
      s = lerp(a.s, b.s, t);
      u = lerp(a.u, b.u, t);
      v = lerp(a.v, b.v, t);
      return { s, u, v };
    }
    if (f > fb) {
      s = b.s;
      u = b.u;
      v = b.v;
    } else if (i === 0) {
      s = a.s;
      u = a.u;
      v = a.v;
    }
  }
  return { s, u, v };
};

const AppWindow: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enterAt = sec(9.3);
  const exitAt = sec(57.3);
  const enter = spring({ frame: f - enterAt, fps, config: { damping: 24, stiffness: 70, mass: 1.1 } });
  const exit = seg(f, exitAt, exitAt + sec(1.1), easeInOut);
  if (f < enterAt - 2 || exit >= 1) return null;

  const cam = useCamera(f);
  // Camera: keep focal point (u,v) of the window centred in the viewport, clamped so the window
  // always covers the frame once it is big enough.
  const cx = W / 2;
  const cy = WIN_Y + WIN_H / 2;
  const px = WIN_X + cam.u * WIN_W;
  const py = WIN_Y + cam.v * WIN_H;
  let tx = cx - cam.s * px;
  let ty = cy - cam.s * py;
  const sw = WIN_W * cam.s;
  const sh = WIN_H * cam.s;
  if (sw >= W) tx = Math.min(-cam.s * WIN_X, Math.max(W - cam.s * (WIN_X + WIN_W), tx));
  if (sh >= H) ty = Math.min(-cam.s * WIN_Y, Math.max(H - cam.s * (WIN_Y + WIN_H), ty));
  // when window is smaller than the frame, centre with the identity position for s=1
  if (sw < W) tx = lerp(tx, W / 2 - cam.s * (WIN_X + WIN_W / 2), 0.0);

  const ent = 1 - enter;
  const rotX = ent * 16 + exit * -6;
  const lift = ent * 260 + exit * -60;
  const scaleEnter = 0.92 + enter * 0.08 - exit * 0.06;
  const opacity = clamp01(enter * 1.6) * (1 - exit);
  const frameRadius = lerp(26, 6, clamp01((cam.s - 1) / 0.5));
  const blur = exit * 14;

  return (
    <AbsoluteFill style={{ perspective: 1800, perspectiveOrigin: '50% 40%' }}>
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: W,
          height: H,
          transformOrigin: '0 0',
          transform: `translate(${tx}px, ${ty}px) scale(${cam.s})`,
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: WIN_X,
            top: WIN_Y,
            width: WIN_W,
            height: WIN_H,
            opacity,
            filter: `blur(${blur}px)`,
            transformOrigin: '50% 100%',
            transform: `translateY(${lift}px) rotateX(${rotX}deg) scale(${scaleEnter})`,
            borderRadius: frameRadius,
            overflow: 'hidden',
            background: '#0a0b0a',
            boxShadow:
              '0 0 0 1px rgba(255,255,255,0.16), 0 50px 120px rgba(0,0,0,0.75), 0 0 140px rgba(79,109,245,0.22)',
          }}
        >
          {SHOTS.map((shot, i) => (
            <Sequence key={i} from={sec(shot.start)} durationInFrames={sec(shot.dur) + 12} layout="none">
              <WindowShot shot={shot} />
            </Sequence>
          ))}
          {/* glass specular edge */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: frameRadius,
              pointerEvents: 'none',
              background:
                'linear-gradient(135deg, rgba(255,255,255,0.10) 0%, rgba(255,255,255,0) 22%, rgba(255,255,255,0) 78%, rgba(255,255,255,0.04) 100%)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22)',
            }}
          />
        </div>
      </div>
    </AbsoluteFill>
  );
};

const WindowShot: React.FC<{ shot: Shot }> = ({ shot }) => <ShotVideo shot={shot} />;

/* ───────────────────────── intro / statements / outro ───────────────────────── */

const Logo: React.FC<{ size: number; rotate?: number }> = ({ size, rotate = 0 }) => (
  <Img
    src={staticFile('logo.png')}
    style={{
      width: size,
      height: size,
      objectFit: 'contain',
      transform: `rotate(${rotate}deg)`,
      filter: 'drop-shadow(0 0 60px rgba(79,109,245,0.55))',
    }}
  />
);

const Intro: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: f - 10, fps, config: { damping: 26, stiffness: 55, mass: 1.2 } });
  const out = seg(f, sec(3.3), sec(4.1), easeInOut);
  const textP = spring({ frame: f - 70, fps, config: { damping: 30, stiffness: 60 } });
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', opacity: 1 - out, filter: `blur(${out * 16}px)` }}>
      <div style={{ transform: `scale(${0.7 + p * 0.3 + out * 0.35}) translateY(${-textP * 40}px)`, opacity: clamp01(p * 1.5), filter: `blur(${(1 - p) * 28}px)` }}>
        <Logo size={300} rotate={-40 + p * 40} />
      </div>
      <div
        style={{
          position: 'absolute',
          top: 640,
          fontFamily: FONT,
          fontWeight: 600,
          fontSize: 74,
          letterSpacing: `${-0.02 + (1 - textP) * 0.25}em`,
          color: C.text,
          opacity: textP,
          filter: `blur(${(1 - textP) * 10}px)`,
        }}
      >
        R1 University
      </div>
    </AbsoluteFill>
  );
};

const Rsvp: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const words = ['Learn.', 'Create.', 'Connect.'];
  const per = sec(0.62);
  const idx = Math.floor(f / per);
  const local = f - idx * per;
  const base: React.CSSProperties = {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontFamily: FONT,
    fontWeight: 700,
    letterSpacing: '-0.045em',
  };
  if (idx < words.length) {
    const p = spring({ frame: local, fps, config: { damping: 20, stiffness: 190, mass: 0.6 } });
    const o = clamp01(local / 6) * (1 - seg(local, per - 6, per, easeStd));
    return (
      <AbsoluteFill>
        <div style={{ ...base, fontSize: 210, color: C.text, opacity: o, transform: `scale(${0.9 + p * 0.1})`, filter: `blur(${(1 - p) * 12}px)` }}>
          {words[idx]}
        </div>
      </AbsoluteFill>
    );
  }
  const f2 = f - per * words.length;
  const total = sec(3.0);
  const out = seg(f2, total - 16, total, easeInOut);
  return (
    <AbsoluteFill style={{ opacity: 1 - out, filter: `blur(${out * 12}px)`, transform: `scale(${1 - out * 0.04})` }}>
      <div style={{ ...base, flexDirection: 'column', fontSize: 132, lineHeight: 1.04 }}>
        <div>
          <Word delay={0} color={C.text} size={132}>One</Word>
          <Word delay={4} color={C.text} size={132} gradient>university.</Word>
        </div>
        <div>
          <Word delay={14} color={C.dim} size={132}>In</Word>
          <Word delay={18} color={C.dim} size={132}>your</Word>
          <Word delay={22} color={C.dim} size={132}>browser.</Word>
        </div>
      </div>
    </AbsoluteFill>
  );
};

const Outro: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: f, fps, config: { damping: 26, stiffness: 60, mass: 1.1 } });
  const t1 = spring({ frame: f - 28, fps, config: { damping: 26, stiffness: 80 } });
  const t2 = spring({ frame: f - 52, fps, config: { damping: 26, stiffness: 80 } });
  const t3 = spring({ frame: f - 80, fps, config: { damping: 26, stiffness: 80 } });
  const end = 0;
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', opacity: 1 - end * 0 }}>
      <div style={{ transform: `translateY(${-130 * t1}px) scale(${0.8 + p * 0.2})`, opacity: clamp01(p * 1.5), filter: `blur(${(1 - p) * 24}px)` }}>
        <Logo size={250} rotate={(1 - p) * 30} />
      </div>
      <div style={{ position: 'absolute', top: 560, fontFamily: FONT, fontWeight: 700, fontSize: 108, letterSpacing: '-0.04em', color: C.text, opacity: t1, transform: `translateY(${(1 - t1) * 30}px)`, filter: `blur(${(1 - t1) * 10}px)` }}>
        R1 University
      </div>
      <div style={{ position: 'absolute', top: 690, fontFamily: FONT, fontWeight: 600, fontSize: 54, letterSpacing: '-0.025em', color: C.dim, opacity: t2, transform: `translateY(${(1 - t2) * 24}px)`, filter: `blur(${(1 - t2) * 8}px)` }}>
        Study, elevated.
      </div>
      <div style={{ position: 'absolute', top: 810, fontFamily: FONT, fontWeight: 600, fontSize: 30, letterSpacing: '0.04em', color: C.sky, opacity: t3, filter: `blur(${(1 - t3) * 6}px)` }}>
        r1-university.vercel.app
      </div>
    </AbsoluteFill>
  );
};

/* ───────────────────────── composition ───────────────────────── */

export const R1AppleFilm: React.FC = () => {
  const f = useCurrentFrame();
  // Background glow breathes: strong on logo moments, soft behind the product.
  const strength =
    f < sec(9) ? 0.9 : f < sec(57.3) ? lerp(0.9, 0.55, seg(f, sec(9), sec(11))) : lerp(0.55, 1, seg(f, sec(57.3), sec(59.3)));
  return (
    <AbsoluteFill style={{ background: C.bg, fontFamily: FONT }}>
      <Glow strength={strength} />
      <Sequence from={0} durationInFrames={sec(4.2)} layout="none"><Intro /></Sequence>
      <Sequence from={sec(4.0)} durationInFrames={sec(5.4)} layout="none"><Rsvp /></Sequence>

      <AppWindow />

      {HEADLINES.map((h, i) => (
        <Sequence key={i} from={sec(h.t)} durationInFrames={sec(h.dur)} layout="none">
          <Headline l1={h.l1} l2={h.l2} duration={sec(h.dur)} accent={h.accent} />
        </Sequence>
      ))}
      {CALLOUTS.map((c, i) => (
        <Sequence key={i} from={sec(c.t)} durationInFrames={sec(c.dur)} layout="none">
          <Callout text={c.text} x={c.x} y={c.y} duration={sec(c.dur)} align={c.align} />
        </Sequence>
      ))}

      <Sequence from={sec(58.0)} durationInFrames={TOTAL - sec(58.0)} layout="none"><Outro /></Sequence>
      <Grain />
    </AbsoluteFill>
  );
};
