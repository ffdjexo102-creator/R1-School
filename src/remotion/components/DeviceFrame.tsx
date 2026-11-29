import React from 'react';

export interface DeviceFrameProps {
  readonly rotateX: number;
  readonly rotateY: number;
  readonly scale: number;
  readonly translateX: number;
  readonly translateY: number;
  readonly opacity: number;
  readonly transformOrigin?: string;
  readonly kicker?: string;
  readonly meta?: string;
  readonly children: React.ReactNode;
}

/**
 * Minimal Apple-grade floating hardware/window bezel with 3D perspective,
 * subtle specular edge highlight, and layered soft ambient drop shadows.
 */
export const DeviceFrame: React.FC<DeviceFrameProps> = ({
  rotateX,
  rotateY,
  scale,
  translateX,
  translateY,
  opacity,
  transformOrigin = '53% 50%',
  kicker = 'R1 University · Academic Workspace',
  meta = 'Academic year 2025–2026',
  children,
}) => {
  return (
    <div
      style={{
        width: 1020,
        height: 668,
        opacity,
        transformOrigin,
        transform: `perspective(1200px) rotateX(${rotateX.toFixed(3)}deg) rotateY(${rotateY.toFixed(3)}deg) translate3d(${translateX.toFixed(2)}px, ${translateY.toFixed(2)}px, 0px) scale(${scale.toFixed(4)})`,
        borderRadius: 28,
        padding: 11,
        background: 'linear-gradient(155deg, #FBFBFD 0%, #D9D9E0 48%, #C6C6CE 100%)',
        boxShadow:
          '0 58px 116px -26px rgba(15, 23, 42, 0.18), 0 26px 52px -16px rgba(15, 23, 42, 0.11), 0 0 0 1px rgba(0, 0, 0, 0.08), inset 0 1px 1px rgba(255, 255, 255, 0.9)',
        position: 'relative',
        willChange: 'transform, opacity',
      }}
    >
      {/* Inner dark glass bezel */}
      <div
        style={{
          width: '100%',
          height: '100%',
          borderRadius: 19,
          padding: 3,
          background: '#1D1D1F',
          boxShadow: 'inset 0 0 0 1px rgba(255, 255, 255, 0.08)',
        }}
      >
        {/* Active viewport screen */}
        <div
          style={{
            width: '100%',
            height: '100%',
            borderRadius: 16,
            overflow: 'hidden',
            position: 'relative',
            backgroundColor: '#FAF7F1',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {/* Minimal Apple-style window chrome bar */}
          <div
            className="paper-chrome flex shrink-0 items-center justify-between px-4"
            style={{ height: 38 }}
          >
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5" aria-hidden="true">
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 9999,
                    backgroundColor: '#FF5F57',
                    boxShadow: 'inset 0 0 0 0.5px rgba(0,0,0,0.12)',
                  }}
                />
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 9999,
                    backgroundColor: '#FEBC2E',
                    boxShadow: 'inset 0 0 0 0.5px rgba(0,0,0,0.12)',
                  }}
                />
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 9999,
                    backgroundColor: '#28C840',
                    boxShadow: 'inset 0 0 0 0.5px rgba(0,0,0,0.12)',
                  }}
                />
              </div>
              <div
                style={{
                  width: 1,
                  height: 13,
                  backgroundColor: 'rgba(28, 25, 23, 0.12)',
                }}
              />
              <span className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="inline-block h-2 w-2 rounded-[2px] bg-ember"
                />
                <span className="paper-kicker" style={{ fontSize: 10 }}>
                  {kicker}
                </span>
              </span>
            </div>
            <span className="ink-mono text-[10px] uppercase tracking-[0.14em] text-paper-dim">
              {meta}
            </span>
          </div>

          {/* Real app body */}
          <div style={{ position: 'relative', flex: 1, minHeight: 0, overflow: 'hidden' }}>
            {children}
          </div>

          {/* Subtle glass edge sheen */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              borderRadius: 16,
              background:
                'linear-gradient(128deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.03) 26%, transparent 52%)',
            }}
          />
        </div>
      </div>
    </div>
  );
};
