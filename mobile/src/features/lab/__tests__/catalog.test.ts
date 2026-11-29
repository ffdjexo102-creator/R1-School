import { beforeEach, describe, expect, it } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  getDirectPhetHtmlUrl,
  getSimulationById,
  getSimulationSources,
  LAB_SIMULATIONS,
  readLabFavorites,
  searchSimulations,
  toggleLabFavorite,
} from '../catalog';

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('Simulation Library catalog', () => {
  it('ships all 109 PhET simulations with valid metadata', () => {
    expect(LAB_SIMULATIONS).toHaveLength(109);
    for (const sim of LAB_SIMULATIONS) {
      expect(sim.id.length).toBeGreaterThan(0);
      expect(sim.title.length).toBeGreaterThan(0);
      expect(sim.launchUrl.startsWith('/phet/sims/')).toBe(true);
      expect(sim.phetUrl.startsWith('https://')).toBe(true);
      expect(['physics', 'chemistry', 'mathematics']).toContain(sim.discipline);
    }
    expect(getSimulationById('projectile-motion')?.title).toBe('Projectile Motion');
  });

  it('filters by discipline, search query, and saved favorites', () => {
    const physics = searchSimulations({ filter: 'physics' });
    const chemistry = searchSimulations({ filter: 'chemistry' });
    const mathematics = searchSimulations({ filter: 'mathematics' });

    expect(physics).toHaveLength(69);
    expect(chemistry).toHaveLength(13);
    expect(mathematics).toHaveLength(27);

    const projectileMatches = searchSimulations({ query: 'projectile' });
    expect(projectileMatches.some((sim) => sim.id === 'projectile-motion')).toBe(true);

    const savedOnly = searchSimulations({
      filter: 'saved',
      favoriteIds: new Set(['projectile-motion']),
    });
    expect(savedOnly.map((sim) => sim.id)).toEqual(['projectile-motion']);
  });

  it('persists and toggles favorite simulation ids', async () => {
    expect(await readLabFavorites()).toEqual([]);
    const afterAdd = await toggleLabFavorite('projectile-motion');
    expect(afterAdd).toEqual(['projectile-motion']);
    expect(await readLabFavorites()).toEqual(['projectile-motion']);

    const afterRemove = await toggleLabFavorite('projectile-motion');
    expect(afterRemove).toEqual([]);
  });

  it('builds playable direct PhET HTML5 fallback URLs instead of marketing pages', () => {
    const sim = getSimulationById('ohms-law')!;
    expect(getDirectPhetHtmlUrl('ohms-law')).toBe(
      'https://phet.colorado.edu/sims/html/ohms-law/latest/ohms-law_en.html',
    );
    expect(getSimulationSources(sim, 'https://r1-univercity.vercel.app/')).toEqual({
      primaryUrl: 'https://r1-univercity.vercel.app/phet/sims/ohms-law/ohms-law_en_phet.html',
      fallbackUrl: 'https://phet.colorado.edu/sims/html/ohms-law/latest/ohms-law_en.html',
      infoUrl: 'https://phet.colorado.edu/en/simulations/ohms-law',
    });
    expect(getSimulationSources(sim, '')).toEqual({
      primaryUrl: 'https://phet.colorado.edu/sims/html/ohms-law/latest/ohms-law_en.html',
      fallbackUrl: 'https://phet.colorado.edu/sims/html/ohms-law/latest/ohms-law_en.html',
      infoUrl: 'https://phet.colorado.edu/en/simulations/ohms-law',
    });
  });
});
