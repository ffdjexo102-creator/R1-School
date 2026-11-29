import React from 'react';
import { Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { APPLE_SPRING } from './CursorTap';

interface BeatConfig {
  readonly id: string;
  readonly startFrame: number;
  readonly endFrame: number;
  readonly eyebrow: string;
  readonly headline: readonly string[];
  readonly subhead: string;
  readonly showBrand?: boolean;
}

export interface KineticCopyProps {
  readonly fontFamily: string;
  readonly brandTagline: string;
}

const BeatBlock: React.FC<{
  readonly beat: BeatConfig;
  readonly fontFamily: string;
  readonly isLast?: boolean;
}> = ({ beat, fontFamily, isLast = false }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = spring({
    frame: Math.max(0, frame - beat.startFrame),
    fps,
    config: APPLE_SPRING,
  });

  const exit = isLast
    ? 0
    : spring({
        frame: Math.max(0, frame - (beat.endFrame - 24)),
        fps,
        config: APPLE_SPRING,
      });

  const enterOpacity =
    frame < beat.startFrame
      ? 0
      : interpolate(enter, [0, 0.65, 1], [0, 0.92, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });

  const exitOpacity = isLast
    ? 1
    : interpolate(exit, [0, 0.8, 1], [1, 0.08, 0], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      });

  const opacity = enterOpacity * exitOpacity;
  if (opacity <= 0.005) {
    return null;
  }

  const translateY = (1 - enter) * 26 - exit * 18;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        fontFamily,
        opacity,
        transform: `translate3d(0px, ${translateY.toFixed(2)}px, 0px)`,
        willChange: 'transform, opacity',
      }}
    >
      {beat.showBrand ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            marginBottom: 24,
          }}
        >
          <Img
            src={staticFile('logo.png')}
            style={{
              width: 44,
              height: 44,
              objectFit: 'contain',
              borderRadius: 10,
            }}
          />
          <span
            style={{
              fontSize: 16,
              fontWeight: 600,
              letterSpacing: '-0.01em',
              color: '#1D1D1F',
            }}
          >
            R1 University
          </span>
        </div>
      ) : null}

      <p
        style={{
          margin: 0,
          marginBottom: 16,
          fontSize: 13,
          fontWeight: 600,
          letterSpacing: '0.18em',
          textTransform: 'uppercase',
          color: '#F26430',
        }}
      >
        {beat.eyebrow}
      </p>

      <h1
        style={{
          margin: 0,
          fontSize: 66,
          fontWeight: 700,
          letterSpacing: '-0.035em',
          lineHeight: 1.05,
          color: '#1D1D1F',
        }}
      >
        {beat.headline.map((line, i) => (
          <React.Fragment key={line}>
            {line}
            {i < beat.headline.length - 1 ? <br /> : null}
          </React.Fragment>
        ))}
      </h1>

      <p
        style={{
          margin: 0,
          marginTop: 22,
          maxWidth: 460,
          fontSize: 24,
          fontWeight: 400,
          lineHeight: 1.42,
          letterSpacing: '-0.015em',
          color: '#6E6E73',
        }}
      >
        {beat.subhead}
      </p>
    </div>
  );
};

/**
 * Timed Apple-keynote kinetic typography placed alongside the device frame.
 * Each headline fades and slides up cleanly in lockstep with UI interactions.
 */
export const KineticCopy: React.FC<KineticCopyProps> = ({ fontFamily, brandTagline }) => {
  const taglineLines = brandTagline.includes(' ')
    ? [
        brandTagline.slice(0, brandTagline.indexOf(' ')),
        brandTagline.slice(brandTagline.indexOf(' ') + 1),
      ]
    : [brandTagline];

  const beats: readonly BeatConfig[] = [
    {
      id: 'intro',
      startFrame: 12,
      endFrame: 230,
      eyebrow: 'R1 UNIVERSITY',
      headline: ['Learning,', 'crafted.'],
      subhead: 'Every lesson, mastery meter, and milestone in one quiet workspace.',
    },
    {
      id: 'tap',
      startFrame: 225,
      endFrame: 345,
      eyebrow: 'ONE TAP TO FOCUS',
      headline: ['Pick up where', 'you left off.'],
      subhead: 'Adaptive study pathways tuned to your stage, pace, and progress.',
    },
    {
      id: 'focus',
      startFrame: 345,
      endFrame: 690,
      eyebrow: 'REAL-TIME MASTERY',
      headline: ['Clarity in', 'every milestone.'],
      subhead: 'Live mastery telemetry and momentum curves — built without clutter.',
    },
    {
      id: 'outro',
      startFrame: 690,
      endFrame: 900,
      eyebrow: 'ACADEMIC WORKSPACE',
      headline: taglineLines,
      subhead: 'Intelligent curriculum and visual insights for deeper focus.',
      showBrand: true,
    },
  ];

  return (
    <div
      style={{
        position: 'absolute',
        left: 96,
        top: 120,
        bottom: 120,
        width: 530,
        pointerEvents: 'none',
      }}
    >
      {beats.map((beat, idx) => (
        <BeatBlock
          key={beat.id}
          beat={beat}
          fontFamily={fontFamily}
          isLast={idx === beats.length - 1}
        />
      ))}
    </div>
  );
};
