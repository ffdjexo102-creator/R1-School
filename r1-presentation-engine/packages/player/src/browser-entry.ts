import { createR1Player } from './index';

declare global {
  interface Window {
    R1Player: {
      createR1Player: typeof createR1Player;
    };
  }
}

window.R1Player = { createR1Player };
