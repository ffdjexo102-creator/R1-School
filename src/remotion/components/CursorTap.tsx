import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';

export const APPLE_SPRING = {
  damping: 200,
  mass: 1,
  stiffness: 100,
} as const;

export interface CursorTapProps {
  /** Frame when the pointer begins gliding toward the CTA button. */
  readonly enterFrame: number;
  /** Frame when the tap press reaches full contact. */
  readonly tapFrame: number;
  /** Frame when the pointer gently fades away as focus card opens. */
  readonly exitFrame: number;
  /** Target center X inside the inner device viewport (excluding chrome). */
  readonly targetX: number;
  /** Target center Y inside the inner device viewport (excluding chrome). */
  readonly targetY: number;
}

/**
 * Apple-style translucent touch indicator rendered inside the device viewport
 * coordinate space so it tracks the CTA button accurately across 3D tilt and zoom.
 */
export const CursorTap: React.FC<CursorTapProps> = ({
  enterFrame,
  tapFrame,
  exitFrame,
  targetX,
  targetY,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const glideProgress = spring({
    frame: Math.max(0, frame - enterFrame),
    fps,
    config: APPLE_SPRING,
  });

  const pressDown = spring({
    frame: Math.max(0, frame - tapFrame),
    fps,
    config: APPLE_SPRING,
  });

  const releaseUp = spring({
    frame: Math.max(0, frame - (tapFrame + 14)),
    fps,
    config: APPLE_SPRING,
  });

  const rippleProgress = spring({
    frame: Math.max(0, frame - (tapFrame + 2)),
    fps,
    config: APPLE_SPRING,
  });

  const fadeIn = interpolate(frame, [enterFrame, enterFrame + 18], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const fadeOut = interpolate(frame, [exitFrame, exitFrame + 24], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const visibility = fadeIn * fadeOut;

  if (visibility <= 0.005) {
    return null;
  }

  const startX = targetX + 340;
  const startY = targetY + 175;
  const x = interpolate(glideProgress, [0, 1], [startX, targetX]);
  const y = interpolate(glideProgress, [0, 1], [startY, targetY]);

  const pointerScale = 1 - 0.24 * pressDown + 0.24 * releaseUp;
  const rippleScale = interpolate(rippleProgress, [0, 1], [0.65, 2.35]);
  const rippleOpacity =
    frame >= tapFrame + 2
      ? interpolate(rippleProgress, [0, 0.3, 1], [0, 0.5, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        })
      : 0;

  return (
    <div
      aria-hidden="true"
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: 0,
        height: 0,
        pointerEvents: 'none',
        zIndex: 50,
        opacity: visibility,
      }}
    >
      {/* Expanding tap ripple */}
      <div
        style={{
          position: 'absolute',
          left: -18,
          top: -18,
          width: 36,
          height: 36,
          borderRadius: 9999,
          border: '2px solid rgba(28, 25, 23, 0.55)',
          backgroundColor: 'rgba(242, 100, 48, 0.14)',
          transform: `scale(${rippleScale.toFixed(3)})`,
          opacity: rippleOpacity,
        }}
      />

      {/* Sleek Apple-style frosted touch cursor */}
      <div
        style={{
          position: 'absolute',
          left: -15,
          top: -15,
          width: 30,
          height: 30,
          borderRadius: 9999,
          transform: `scale(${pointerScale.toFixed(3)})`,
          background: 'rgba(255, 255, 255, 0.72)',
          border: '1.5px solid rgba(29, 29, 31, 0.75)',
          boxShadow:
            '0 10px 24px rgba(15, 23, 42, 0.24), inset 0 1px 1px rgba(255, 255, 255, 0.95)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div
          style={{
            width: 8,
            height: 8,
            borderRadius: 9999,
            backgroundColor: '#1D1D1F',
            opacity: 0.85,
          }}
        />
      </div>
    </div>
  );
};
