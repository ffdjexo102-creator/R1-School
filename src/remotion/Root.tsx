import React from 'react';
import { Composition } from 'remotion';
import { R1ApplePromo } from './R1ApplePromo';

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="R1ApplePromo"
      component={R1ApplePromo}
      durationInFrames={900}
      fps={60}
      width={1920}
      height={1080}
      defaultProps={{
        studentName: 'Amine',
        courseTitle: 'Cellular Processes',
        brandTagline: 'Study, elevated.',
      }}
    />
  );
};
