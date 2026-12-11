import React from 'react';
import { Composition } from 'remotion';
import { R1AppleFilm } from './film/Film';
import { FPS, H, TOTAL, W } from './film/tokens';

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="R1AppleFilm"
      component={R1AppleFilm}
      durationInFrames={TOTAL}
      fps={FPS}
      width={W}
      height={H}
    />
  );
};
