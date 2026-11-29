import React from 'react';
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { loadFont } from '@remotion/google-fonts/Inter';
import { DeviceFrame } from './components/DeviceFrame';
import { RealAppDashboard } from './components/RealAppDashboard';
import { CursorTap, APPLE_SPRING } from './components/CursorTap';
import { KineticCopy } from './components/KineticCopy';

const { fontFamily: interFont } = loadFont('normal', {
  weights: ['400', '500', '600', '700'],
  subsets: ['latin'],
});

const APP_FONT_FAMILY = `${interFont}, -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", sans-serif`;

export type R1ApplePromoProps = {
  readonly studentName: string;
  readonly courseTitle: string;
  readonly brandTagline: string;
};

/**
 * 15-second Apple-style UI motion graphics promo composition (1920x1080 @ 60fps).
 * Uses real R1 University React components from `src/components/` inside a sleek
 * floating device frame driven by Remotion's Apple spring physics.
 */
export const R1ApplePromo: React.FC<R1ApplePromoProps> = ({
  studentName,
  courseTitle,
  brandTagline,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Keyframe timing anchored to fps (60fps -> 900 frames = 15s)
  const cursorEnterFrame = Math.round(3.5 * fps); // 210
  const tapFrame = Math.round(4.75 * fps); // 285
  const focusStartFrame = Math.round(5.25 * fps); // 315
  const telemetryStartFrame = Math.round(5.9 * fps); // 354
  const cursorExitFrame = Math.round(5.65 * fps); // 339
  const outroStartFrame = Math.round(11.5 * fps); // 690

  // 1. Entrance: subtle 3D tilt (perspective 1200px) glides into flat front-facing view
  const enterSpring = spring({
    frame,
    fps,
    config: APPLE_SPRING,
  });

  // Initial meter fill inside the dashboard
  const meterEntryProgress = spring({
    frame: Math.max(0, frame - Math.round(0.45 * fps)),
    fps,
    config: APPLE_SPRING,
  });

  // 2. Tap button depression curve on CTA click
  const pressDown = spring({
    frame: Math.max(0, frame - tapFrame),
    fps,
    config: APPLE_SPRING,
  });
  const pressUp = spring({
    frame: Math.max(0, frame - (tapFrame + 14)),
    fps,
    config: APPLE_SPRING,
  });
  const ctaPress = Math.max(0, pressDown - pressUp);

  // 3. Choreographed focus zoom (1.0 -> 1.15) + background dim/blur + resulting card
  const focusProgress = spring({
    frame: Math.max(0, frame - focusStartFrame),
    fps,
    config: APPLE_SPRING,
  });

  const cardTelemetryProgress = spring({
    frame: Math.max(0, frame - telemetryStartFrame),
    fps,
    config: APPLE_SPRING,
  });

  // 4. Outro poise: gracefully eases zoom from 1.15 -> 0.98 into a light resting tilt
  const outroProgress = spring({
    frame: Math.max(0, frame - outroStartFrame),
    fps,
    config: APPLE_SPRING,
  });

  // Camera transform values
  const rotateX = (1 - enterSpring) * 14 + outroProgress * 4;
  const rotateY = (1 - enterSpring) * -18 + outroProgress * -6;
  const baseScale = 0.92 + enterSpring * 0.08;
  const zoomScale = baseScale + focusProgress * 0.15 - outroProgress * 0.17;
  const translateX = focusProgress * 18 - outroProgress * 10;
  const translateY = (1 - enterSpring) * 44;
  const frameOpacity = Math.min(1, enterSpring * 1.4);

  return (
    <AbsoluteFill
      className="remotion-stage"
      style={{
        background: 'linear-gradient(145deg, #F5F5F7 0%, #EFEFF3 52%, #E8E8ED 100%)',
        fontFamily: APP_FONT_FAMILY,
        overflow: 'hidden',
      }}
    >
      {/* Subtle Apple studio radial light wash */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(920px circle at 72% 24%, rgba(255, 255, 255, 0.78) 0%, rgba(255, 255, 255, 0.12) 48%, transparent 72%)',
          pointerEvents: 'none',
        }}
      />

      {/* Left-aligned timed kinetic typography */}
      <KineticCopy fontFamily={APP_FONT_FAMILY} brandTagline={brandTagline} />

      {/* Right floating device frame stage */}
      <div
        style={{
          position: 'absolute',
          left: 760,
          top: 206,
          width: 1020,
          height: 668,
        }}
      >
        <DeviceFrame
          rotateX={rotateX}
          rotateY={rotateY}
          scale={zoomScale}
          translateX={translateX}
          translateY={translateY}
          opacity={frameOpacity}
          transformOrigin="53% 50%"
          kicker={
            focusProgress > 0.35
              ? `R1 University · ${courseTitle}`
              : 'R1 University · Academic Workspace'
          }
          meta="Academic year 2025–2026"
        >
          <RealAppDashboard
            studentName={studentName}
            courseTitle={courseTitle}
            fontFamily={APP_FONT_FAMILY}
            ctaPress={ctaPress}
            focusProgress={focusProgress}
            cardTelemetryProgress={cardTelemetryProgress}
            meterEntryProgress={meterEntryProgress}
          />
          <CursorTap
            enterFrame={cursorEnterFrame}
            tapFrame={tapFrame}
            exitFrame={cursorExitFrame}
            targetX={178}
            targetY={288}
          />
        </DeviceFrame>
      </div>
    </AbsoluteFill>
  );
};
