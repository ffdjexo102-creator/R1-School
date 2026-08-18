import { q, sk, st, impossible, type R1SeedDomain } from './types.ts';

const astSkills = [
  sk('ast-celestial-mechanics', 'Celestial Mechanics', 'Orbits, gravity and the motion of celestial bodies.', 1, 1),
  sk('ast-solar-system', 'The Solar System', 'Planets, moons, asteroids and small bodies.', 1, 2),
  sk('ast-stellar-physics', 'Stellar Physics', 'How stars form, shine and evolve.', 2, 1),
  sk('ast-galaxies', 'Galaxies & Large Structure', 'Galaxies, clusters and the large-scale universe.', 2, 2),
  sk('ast-cosmology', 'Cosmology', 'The Big Bang, expansion and the fate of the universe.', 3, 1),
  sk('ast-observational-astronomy', 'Observational Astronomy', 'Telescopes, spectra and how we measure the sky.', 3, 2),
  sk('ast-space-systems', 'Space Systems', 'Rockets, orbits, missions and space environments.', 4, 1),
  sk('ast-exoplanets-astrobiology', 'Exoplanets & Astrobiology', 'Detecting planets and searching for life beyond Earth.', 4, 2),
];

const astQuestions = [
  // ���� Celestial Mechanics ��������������������������������������������������������������������������������������������������������
  q('ast-celestial-mechanics', 1, 'Which force keeps planets in orbit around the Sun?', ['Gravity', 'Magnetism', 'Friction', 'Electrostatics'], 0, 'Gravitational attraction binds planets to their orbits.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('ast-celestial-mechanics', 2, 'A planet closer to the Sun orbits:', ['Faster', 'Slower', 'At the same speed', 'Backwards'], 0, 'Kepler\'s third law: closer orbits are faster.', { knowledge: 1, reasoning: 1 }, 30),
  q('ast-celestial-mechanics', 3, 'The Moon always shows the same face to Earth because:', ['It is tidally locked', 'It does not rotate', 'Earth hides its other side', 'It is spherical'], 0, 'Tidal locking makes its rotation period equal its orbital period.', { knowledge: 1, reasoning: 1, memory: 0.6 }, 40),
  q('ast-celestial-mechanics', 4, 'A satellite in low Earth orbit speeds up slightly. What happens to its orbit?', ['It moves to a lower, faster orbit', 'It falls to Earth immediately', 'It escapes the planet', 'It stops moving'], 0, 'Adding energy at a point raises the opposite side; shedding energy lowers the orbit � burns move to lower orbits.', { reasoning: 1, knowledge: 1 }, 50),
  q('ast-celestial-mechanics', 5, 'Two planets have the same mass; planet B orbits at twice the distance of A. How does the Sun\'s gravitational force on B compare?', ['One quarter of the force on A', 'Half the force on A', 'The same force', 'Twice the force on A'], 0, 'Gravity falls as the square of distance: 1/2² = 1/4.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 45),
  // ���� The Solar System ��������������������������������������������������������������������������������������������������������������
  q('ast-solar-system', 1, 'Which is the largest planet?', ['Jupiter', 'Earth', 'Mars', 'Mercury'], 0, 'Jupiter is the most massive planet.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('ast-solar-system', 2, 'Which planet is known for its prominent rings?', ['Saturn', 'Venus', 'Mercury', 'Neptune'], 0, 'Saturn\'s ring system is the most prominent.', { knowledge: 1, memory: 0.8 }, 30),
  q('ast-solar-system', 3, 'Why is Venus hotter than Mercury despite being farther from the Sun?', ['Its thick CO2 atmosphere traps heat', 'It is closer to the Sun', 'It has no atmosphere', 'It spins fastest'], 0, 'A runaway greenhouse effect warms Venus above Mercury.', { knowledge: 1, reasoning: 1 }, 40),
  q('ast-solar-system', 4, 'Asteroids are mostly found between:', ['Mars and Jupiter', 'Earth and the Moon', 'Saturn and Uranus', 'Venus and Mercury'], 0, 'The main asteroid belt lies between Mars and Jupiter.', { knowledge: 1, memory: 0.8 }, 30),
  q('ast-solar-system', 5, 'Mars\'s thin atmosphere causes its surface temperature to:', ['Vary widely between day and night', 'Stay constant', 'Equal Earth\'s', 'Never fall below zero'], 0, 'Low atmospheric mass means little heat retention � extreme swings.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Stellar Physics ����������������������������������������������������������������������������������������������������������������
  q('ast-stellar-physics', 1, 'What powers the Sun?', ['Nuclear fusion of hydrogen', 'Chemical burning', 'Radioactive decay of iron', 'Gravitational collapse alone'], 0, 'Hydrogen fusion in the core powers the Sun.', { knowledge: 1, memory: 0.8 }, 30),
  q('ast-stellar-physics', 2, 'Which stars are hotter and bluer: O-type or M-type?', ['O-type', 'M-type', 'They are equal', 'Colour is unrelated to temperature'], 0, 'O stars are the hottest and bluest.', { knowledge: 1, reasoning: 1 }, 30),
  q('ast-stellar-physics', 3, 'A star\'s colour depends primarily on its:', ['Surface temperature', 'Distance from Earth', 'Number of moons', 'Rotation speed'], 0, 'Colour maps to surface temperature.', { knowledge: 1, reasoning: 0.8 }, 30),
  q('ast-stellar-physics', 4, 'A massive star ends its life in a supernova, leaving behind a:', ['Neutron star or black hole', 'Red dwarf', 'White dwarf made of hydrogen', 'Planetary nebula only'], 0, 'Core collapse leaves a neutron star or black hole.', { knowledge: 1, memory: 0.8 }, 35),
  q('ast-stellar-physics', 5, 'Two stars have the same apparent brightness, but star A is twice as far away. How do their luminosities compare?', ['Star A is 4� more luminous', 'They are equal', 'Star B is 4� more luminous', 'Star A is 2� more luminous'], 0, 'Apparent brightness �Ɲ L/d²; at twice the distance, luminosity must be 4� higher.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 45),
  // ���� Galaxies & Large Structure ������������������������������������������������������������������������������������������
  q('ast-galaxies', 1, 'What is at the centre of most large galaxies, including ours?', ['A supermassive black hole', 'A giant star', 'An empty void', 'A planet'], 0, 'Supermassive black holes sit at galactic centres.', { knowledge: 1, memory: 0.8 }, 30),
  q('ast-galaxies', 2, 'Our galaxy is called:', ['The Milky Way', 'Andromeda', 'The Sombrero', 'The Magellanic Cloud'], 0, 'The Milky Way is our home galaxy.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('ast-galaxies', 3, 'Most of a galaxy\'s mass appears to be:', ['Dark matter', 'Visible stars', 'Dust clouds', 'Gas planets'], 0, 'Rotation curves require dark matter � most galactic mass is non-luminous.', { knowledge: 1, reasoning: 1 }, 40),
  q('ast-galaxies', 4, 'Galaxies recede from us faster when they are farther away. What does this support?', ['The expansion of space', 'A shrinking universe', 'The geocentric model', 'Steady-state matter'], 0, 'The Hubble relation shows cosmic expansion.', { knowledge: 1, reasoning: 1 }, 35),
  q('ast-galaxies', 5, 'A galaxy cluster\'s hot gas orbits faster than its visible mass can explain. Which additional mass source resolves the mismatch?', ['Dark matter haloes', 'Extra stars in the halo', 'Dust lanes', 'Black hole jets only'], 0, 'Dark matter must dominate cluster mass to bind the observed motions.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Cosmology ����������������������������������������������������������������������������������������������������������������������������
  q('ast-cosmology', 1, 'What provides the strongest evidence for the Big Bang?', ['Cosmic microwave background radiation', 'The zodiacal light', 'Star twinkling', 'Solar flares'], 0, 'The CMB is relic radiation from the hot early universe.', { knowledge: 1, reasoning: 1, memory: 0.6 }, 40),
  q('ast-cosmology', 2, 'The universe began roughly:', ['13.8 billion years ago', '6,000 years ago', '100 million years ago', '4.5 billion years ago'], 0, 'Cosmology places the Big Bang ~13.8 billion years ago.', { knowledge: 1, memory: 0.8 }, 30),
  q('ast-cosmology', 3, 'Distant galaxies have spectra shifted toward:', ['Red', 'Blue', 'Green', 'No shift'], 0, 'Cosmological expansion stretches light to longer (redder) wavelengths.', { knowledge: 1, reasoning: 1 }, 30),
  q('ast-cosmology', 4, 'Dark energy is inferred from:', ['Accelerating cosmic expansion', 'Planet orbits', 'Star colours', 'Asteroid belts'], 0, 'Supernova surveys show expansion accelerating � attributed to dark energy.', { knowledge: 1, reasoning: 1 }, 40),
  q('ast-cosmology', 5, 'Light from the CMB has been stretched ~1,100-fold since emission. What does this imply about the early universe?', ['It was much hotter and denser', 'It was cooler', 'It was empty', 'It was static'], 0, 'Massive redshift implies extreme earlier temperature and density.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Observational Astronomy ������������������������������������������������������������������������������������������������
  q('ast-observational-astronomy', 1, 'Which instrument collects light from distant objects?', ['Telescope', 'Barometer', 'Seismograph', 'Thermometer'], 0, 'Telescopes gather and focus electromagnetic radiation.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('ast-observational-astronomy', 2, 'A star\'s composition is revealed mainly by its:', ['Spectrum', 'Brightness alone', 'Distance', 'Motion alone'], 0, 'Spectral lines reveal elemental composition.', { knowledge: 1, reasoning: 0.8 }, 35),
  q('ast-observational-astronomy', 3, 'Putting a telescope in space avoids:', ['Atmospheric distortion and absorption', 'Sunlight entirely', 'Meteor strikes', 'Cosmic rays completely'], 0, 'Above the atmosphere, seeing and UV/IR absorption vanish.', { knowledge: 1, reasoning: 1 }, 40),
  q('ast-observational-astronomy', 4, 'The Doppler shift of a star\'s spectrum can reveal:', ['An orbiting planet\'s gravity', 'Its colour temperature only', 'Its distance exactly', 'Its magnetic poles'], 0, 'Radial-velocity wobbles betray companion planets.', { knowledge: 1, reasoning: 1 }, 40),
  q('ast-observational-astronomy', 5, 'An astronomer measures a star\'s parallax of 0.1 arcseconds. Its distance is:', ['10 parsecs', '1 parsec', '0.1 parsecs', '100 parsecs'], 0, 'Distance = 1/parallax = 1/0.1 = 10 parsecs.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 45),
  // ���� Space Systems ��������������������������������������������������������������������������������������������������������������������
  q('ast-space-systems', 1, 'A rocket must reach which velocity to enter low Earth orbit?', ['About 7.8 km/s', 'About 30 m/s', 'About 1 km/s', 'Exactly 300 m/s'], 0, 'Orbital velocity near Earth\'s surface is ~7.8 km/s.', { knowledge: 1, memory: 0.8 }, 30),
  q('ast-space-systems', 2, 'A geostationary satellite:', ['Stays above one longitude', 'Drifts across the sky', 'Orbits the Moon', 'Falls back daily'], 0, 'Geostationary orbits match Earth\'s rotation, fixing longitude.', { knowledge: 1, reasoning: 1 }, 35),
  q('ast-space-systems', 3, 'Astronauts appear weightless in orbit because they:', ['Are in continuous free fall', 'Have no mass', 'Are outside gravity', 'Are pushed by solar wind'], 0, 'Free fall around Earth is what we experience as weightlessness.', { reasoning: 1, knowledge: 1 }, 40),
  q('ast-space-systems', 4, 'Which fuel property matters most for a rocket\'s efficiency?', ['Exhaust velocity', 'Colour', 'Odour', 'Density at room temperature'], 0, 'Rocket efficiency depends on exhaust velocity (Isp).', { knowledge: 1, reasoning: 1, adaptability: 0.6 }, 45),
  q('ast-space-systems', 5, 'To leave Earth\'s gravity entirely, a probe needs:', ['Escape velocity and sufficient trajectory energy', 'Any velocity at all', 'Only solar panels', 'A crew'], 0, 'Escape requires kinetic energy exceeding gravitational binding energy.', { reasoning: 1, knowledge: 1 }, 45),
  // ���� Exoplanets & Astrobiology ��������������������������������������������������������������������������������������������
  q('ast-exoplanets-astrobiology', 1, 'Most known exoplanets are detected by:', ['Transits and radial velocity', 'Direct photography only', 'Radio signals', 'Spacecraft visits'], 0, 'Transit photometry and radial velocity dominate detections.', { knowledge: 1, memory: 0.8 }, 30),
  q('ast-exoplanets-astrobiology', 2, 'The habitable zone is the region where:', ['Liquid water can exist on a planet', 'Stars form', 'Black holes live', 'Comets originate'], 0, 'The habitable zone permits liquid water at the surface.', { knowledge: 1, reasoning: 0.8 }, 30),
  q('ast-exoplanets-astrobiology', 3, 'A transit is detected when a planet:', ['Passes in front of its star', 'Explodes', 'Forms a moon', 'Leaves the galaxy'], 0, 'Transits dim the star slightly as the planet crosses it.', { knowledge: 1, reasoning: 0.8 }, 30),
  q('ast-exoplanets-astrobiology', 4, 'A planet in the habitable zone of a red dwarf may still be uninhabitable because:', ['Tidal locking and flares could strip its atmosphere', 'Red dwarfs are too bright', 'It would be too cold always', 'It would have no gravity'], 0, 'Close-in planets face tidal locking and stellar flare stripping.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  impossible('ast-exoplanets-astrobiology', 'You observe a biosignature in an exoplanet atmosphere. Construct the argument chain from raw spectrum to the claim of life, list the abiotic alternative explanations at each link, and design the observation sequence (wavelengths, time baselines, model checks) that would raise confidence to the level used for a major discovery claim.', 'A strong answer builds the chain spectrum -> molecule -> chemistry -> process; lists abiotic alternates (photochemistry, geochemistry, instrumental false positives) at each link; and designs an observational program (multi-epoch transit spectroscopy, consistency across molecules, photochemical and forward modelling) that explicitly raises confidence step by step.', 'evidence-chain-construction-and-observation-design', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const astronomy: R1SeedDomain = {
  slug: 'astronomy-and-space-science',
  stages: [
    st(1, 'The Sky & Mechanics', 'Gravity, orbits and the solar system.'),
    st(2, 'Stars & Galaxies', 'Stellar life cycles and galactic structure.'),
    st(3, 'Cosmology & Observation', 'The universe\'s origin and how we observe it.'),
    st(4, 'Space & Exoplanets', 'Spaceflight and worlds beyond our Sun.'),
  ],
  skills: astSkills,
  questions: astQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const geoSkills = [
  sk('geo-physical-geography', 'Physical Geography', 'Landforms, geology and the processes shaping Earth.', 1, 1),
  sk('geo-climate-geography', 'Climate & Weather', 'Climate systems, weather and their spatial patterns.', 1, 2),
  sk('geo-cartography', 'Cartography & Maps', 'Maps, scale, coordinates and spatial data.', 2, 1),
  sk('geo-spatial-reasoning', 'Spatial Reasoning', 'Reading landscapes and reasoning about location.', 2, 2),
  sk('geo-human-geography', 'Human Geography', 'Population, migration, urbanisation and culture.', 3, 1),
  sk('geo-economic-geography', 'Economic Geography', 'Trade, development and economic regions.', 3, 2),
  sk('geo-geopolitics', 'Geopolitics & Borders', 'Political geography, borders and resources.', 4, 1),
  sk('geo-environmental-geography', 'Environmental Geography', 'Human-environment interaction and sustainability.', 4, 2),
];

const geoQuestions = [
  // ���� Physical Geography ����������������������������������������������������������������������������������������������������������
  q('geo-physical-geography', 1, 'Which layer of Earth forms the land surface?', ['Crust', 'Core', 'Mantle', 'Asthenosphere'], 0, 'The crust is Earth\'s outermost solid shell.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('geo-physical-geography', 2, 'Which process forms valleys through moving ice?', ['Glaciation', 'Volcanism', 'Earthquakes', 'Wind deposition'], 0, 'Glaciers carve U-shaped valleys.', { knowledge: 1, memory: 0.8 }, 30),
  q('geo-physical-geography', 3, 'Mountains like the Himalayas formed by:', ['Continental collision', 'River erosion', 'Sea-level fall', 'Wind carving'], 0, 'Collision of continental plates builds fold mountains.', { knowledge: 1, reasoning: 1 }, 35),
  q('geo-physical-geography', 4, 'A river deposits sediment where its speed drops. Which feature forms?', ['A delta', 'A canyon', 'A waterfall', 'A moraine'], 0, 'Slack water at river mouths deposits sediment into deltas.', { knowledge: 1, reasoning: 1 }, 35),
  q('geo-physical-geography', 5, 'Two plates slide past each other horizontally along a fault. This boundary is:', ['Transform', 'Divergent', 'Convergent', 'Subduction'], 0, 'Transform boundaries feature lateral slip (e.g., San Andreas).', { knowledge: 1, reasoning: 1, memory: 0.6 }, 40),
  // ���� Climate & Weather ������������������������������������������������������������������������������������������������������������
  q('geo-climate-geography', 1, 'Which zone lies near the Equator with high rainfall?', ['Tropical rainforest', 'Tundra', 'Desert', 'Polar ice'], 0, 'The equatorial zone hosts tropical rainforest climates.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('geo-climate-geography', 2, 'Which factor most strongly controls a place\'s climate?', ['Latitude', 'Zip code', 'Population', 'Language'], 0, 'Latitude drives solar input and climate.', { knowledge: 1, reasoning: 0.8 }, 30),
  q('geo-climate-geography', 3, 'Deserts often occur at 30° latitude because:', ['Descending dry air suppresses rainfall', 'The air is too hot for rain', 'Oceans are far', 'Mountains block wind'], 0, 'Hadley cell descent brings dry, stable air at ~30°.', { knowledge: 1, reasoning: 1, memory: 0.6 }, 45),
  q('geo-climate-geography', 4, 'A coastal city has milder winters than an inland city at the same latitude because:', ['The ocean moderates temperature', 'Cities emit heat only', 'Coasts have less wind', 'Inland air is denser'], 0, 'Water\'s high heat capacity buffers coastal temperatures.', { reasoning: 1, knowledge: 1 }, 40),
  q('geo-climate-geography', 5, 'A mountain range forces moist air to rise, cool and rain, leaving the far side dry. This is:', ['Orographic rain shadow', 'Urban heat island', 'Maritime effect', 'El Niño'], 0, 'Orographic uplift rains out windward slopes, shadowing the lee.', { knowledge: 1, reasoning: 1, adaptability: 0.6 }, 45),
  // ���� Cartography & Maps ����������������������������������������������������������������������������������������������������������
  q('geo-cartography', 1, 'Lines of latitude are also called:', ['Parallels', 'Meridians', 'Poles', 'Equators'], 0, 'Latitude lines run parallel to the Equator.', { knowledge: 1, memory: 0.8 }, 30),
  q('geo-cartography', 2, 'A map scale of 1:100,000 means:', ['1 cm on the map = 1 km on the ground', '1 cm = 100 m', '1 cm = 10 m', '1 cm = 100 km'], 0, '1:100,000 �  1 cm represents 100,000 cm = 1 km.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 40),
  q('geo-cartography', 3, 'Which map projection preserves area but distorts shape?', ['Equal-area projection', 'Mercator', 'Conformal', 'Linear'], 0, 'Equal-area projections trade shape fidelity for area fidelity.', { knowledge: 1, reasoning: 1, memory: 0.6 }, 40),
  q('geo-cartography', 4, 'Contour lines that are very close together indicate:', ['A steep slope', 'Flat ground', 'A river', 'A city'], 0, 'Close contours mean rapid elevation change.', { knowledge: 1, reasoning: 1 }, 30),
  q('geo-cartography', 5, 'GPS locates a point precisely using:', ['Time differences from satellites', 'Magnetic compasses', 'Sun position', 'Road signs'], 0, 'Trilateration from satellite timing yields position.', { knowledge: 1, reasoning: 0.8 }, 35),
  // ���� Spatial Reasoning ������������������������������������������������������������������������������������������������������������
  q('geo-spatial-reasoning', 1, 'Which direction faces the North Pole?', ['North', 'South', 'East', 'West'], 0, 'North points toward the North Pole.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('geo-spatial-reasoning', 2, 'A town is 60 km east of a port. A ship sails 40 km west of the port. How far apart are the town and the ship?', ['100 km', '20 km', '60 km', '240 km'], 0, '60 + 40 = 100 km separation along the same line.', { reasoning: 1, accuracy: 1 }, 35),
  q('geo-spatial-reasoning', 3, 'A river meanders through flat land. Where is erosion strongest?', ['On the outside of bends', 'On the inside of bends', 'At the source only', 'In the delta'], 0, 'Outside bends carry faster flow and erode.', { knowledge: 1, reasoning: 1 }, 40),
  q('geo-spatial-reasoning', 4, 'A village is on a south-facing hillside with a river to the north and forest to the south. Where is the best vineyard site?', ['The south-facing slope, for maximum sun', 'The north riverbank', 'Inside the forest', 'The hilltop without soil'], 0, 'South-facing slopes get more sunlight � ideal for vines.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  q('geo-spatial-reasoning', 5, 'Two cities are 3 cm apart on a 1:4,000,000 map. Their real separation is:', ['120 km', '12 km', '1,200 km', '40 km'], 0, '3 cm � 4,000,000 = 12,000,000 cm = 120 km.', { reasoning: 1, accuracy: 1 }, 40),
  // ���� Human Geography ����������������������������������������������������������������������������������������������������������������
  q('geo-human-geography', 1, 'The study of population size, growth and distribution is:', ['Demography', 'Cartography', 'Geology', 'Meteorology'], 0, 'Demography studies population dynamics.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('geo-human-geography', 2, 'Most of the world\'s population lives in:', ['Urban areas', 'Deserts', 'Polar regions', 'High mountains'], 0, 'A majority now lives in urban areas.', { knowledge: 1, memory: 0.8 }, 30),
  q('geo-human-geography', 3, 'People moving out of a country permanently is called:', ['Emigration', 'Immigration', 'Urbanisation', 'Nomadism'], 0, 'Emigration is exit; immigration is entry.', { knowledge: 1, memory: 0.8 }, 30),
  q('geo-human-geography', 4, 'A city grows outward rapidly with low-density housing and car dependence. This pattern is:', ['Urban sprawl', 'Compact city', 'Gentrification', 'Smart growth'], 0, 'Low-density outward expansion is urban sprawl.', { knowledge: 1, reasoning: 1 }, 35),
  q('geo-human-geography', 5, 'An ageing population most directly strains:', ['Pension and healthcare systems', 'Schools', 'Kindergartens', 'Playgrounds'], 0, 'More elderly depend on pensions and care systems.', { reasoning: 1, knowledge: 1 }, 40),
  // ���� Economic Geography ����������������������������������������������������������������������������������������������������������
  q('geo-economic-geography', 1, 'A country exporting mostly raw materials and importing manufactured goods has:', ['A primary-heavy economy', 'A fully industrial economy', 'No trade', 'A closed market'], 0, 'Primary exports signal a less diversified economy.', { knowledge: 1, reasoning: 1 }, 35),
  q('geo-economic-geography', 2, 'Why do factories often locate near ports?', ['Cheap transport of goods', 'Cheaper weather', 'Better schools', 'Less regulation'], 0, 'Ports lower import/export transport costs.', { knowledge: 1, reasoning: 1 }, 35),
  q('geo-economic-geography', 3, 'A country has abundant cheap labour and improves roads and ports. Its comparative advantage most likely lies in:', ['Labour-intensive manufacturing', 'High-tech research', 'Spaceflight', 'None of these'], 0, 'Cheap labour plus logistics supports labour-intensive exports.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  q('geo-economic-geography', 4, 'Tariffs on imported steel protect local steelmakers but:', ['Raise costs for local manufacturers', 'Lower all prices', 'Increase imports', 'Improve product quality automatically'], 0, 'Protection shifts costs onto downstream industries and consumers.', { reasoning: 1, knowledge: 1 }, 45),
  q('geo-economic-geography', 5, 'A region\'s economy collapses after its single mine closes. Which principle explains the fragility?', ['Lack of economic diversification', 'Excess trade', 'Over-urbanisation', 'High savings'], 0, 'Mono-industry dependence creates boom-bust fragility.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Geopolitics & Borders ����������������������������������������������������������������������������������������������������
  q('geo-geopolitics', 1, 'A river forming the boundary between two countries is a:', ['Natural border', 'Cultural border', 'Latitudinal border', 'Religious border'], 0, 'Rivers are natural political borders.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('geo-geopolitics', 2, 'A landlocked country faces which main disadvantage?', ['No direct sea access for trade', 'Too much rain', 'Cold winters', 'Mountain borders'], 0, 'Landlocked states lack direct maritime trade.', { knowledge: 1, reasoning: 1 }, 35),
  q('geo-geopolitics', 3, 'Control of a strategic strait matters because it:', ['Chokes key shipping routes', 'Produces fresh water', 'Defines climate', 'Limits fishing'], 0, 'Straits like Hormuz control vital sea lanes.', { reasoning: 1, knowledge: 1 }, 40),
  q('geo-geopolitics', 4, 'A country upstream dams a river shared with a downstream neighbour. The likely conflict is over:', ['Water allocation', 'Air quality', 'Wildlife', 'Border stones'], 0, 'Upstream damming reduces downstream flow � classic water geopolitics.', { reasoning: 1, knowledge: 1 }, 45),
  q('geo-geopolitics', 5, 'An exclave separated from its own country by foreign territory usually suffers from:', ['Difficult logistics and jurisdiction', 'Warmer climate', 'Higher rainfall', 'Fertile soil'], 0, 'Enclaves/exclaves complicate access and administration.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Environmental Geography ������������������������������������������������������������������������������������������������
  q('geo-environmental-geography', 1, 'Clearing forests for farmland is an example of:', ['Land-use change', 'Climate stability', 'Reforestation', 'Urban greening'], 0, 'Converting forest to farmland changes land use.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('geo-environmental-geography', 2, 'Which region is most vulnerable to desertification from overgrazing?', ['Sahel margins', 'Boreal forest', 'Tundra', 'Andes peaks'], 0, 'Semi-arid margins degrade into desert under pressure.', { knowledge: 1, reasoning: 1 }, 35),
  q('geo-environmental-geography', 3, 'Building levees on a floodplain river:', ['Increases flood risk downstream', 'Eliminates all flooding', 'Raises the water table', 'Cools the river'], 0, 'Constrained rivers convey water downstream faster, raising risks there.', { reasoning: 1, knowledge: 1 }, 45),
  q('geo-environmental-geography', 4, 'Terracing hillsides for farming primarily prevents:', ['Soil erosion', 'Drought', 'Pests', 'Weeds'], 0, 'Terraces slow runoff and hold soil.', { knowledge: 1, reasoning: 0.8 }, 35),
  impossible('geo-environmental-geography', 'A coastal city is sinking from groundwater extraction while sea level rises. Produce an integrated adaptation strategy: quantify the coupled drivers, compare structural and non-structural options with their cost and benefit time horizons, and identify the governance arrangement that makes implementation possible.', 'A complete answer explains the coupling of subsidence and sea-level rise, compares options (seawalls, managed retreat, aquifer recharge, zoning) with time horizons and costs, and addresses governance: institutions, funding, stakeholders and equity � with explicit monitoring and triggers for adaptation.', 'integrated-assessment-and-governance-design', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const geography: R1SeedDomain = {
  slug: 'geography',
  stages: [
    st(1, 'Physical Geography', 'Earth processes, landforms and climate systems.'),
    st(2, 'Maps & Space', 'Cartography and spatial reasoning.'),
    st(3, 'Human Geography', 'Population, cities and economic patterns.'),
    st(4, 'Political & Environmental', 'Borders, geopolitics and sustainability.'),
  ],
  skills: geoSkills,
  questions: geoQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const spoSkills = [
  sk('spo-exercise-physiology', 'Exercise Physiology', 'How the body responds to exercise.', 1, 1),
  sk('spo-biomechanics', 'Biomechanics', 'Forces, levers and efficient movement.', 1, 2),
  sk('spo-training-theory', 'Training Theory', 'Principles of fitness, periodisation and load.', 2, 1),
  sk('spo-recovery', 'Recovery & Adaptation', 'Fatigue, rest and regeneration.', 2, 2),
  sk('spo-performance-analysis', 'Performance Analysis', 'Measuring and interpreting performance data.', 3, 1),
  sk('spo-sports-nutrition', 'Sports Nutrition Foundations', 'Fuelling, hydration and nutrient timing.', 3, 2),
  sk('spo-skill-acquisition', 'Skill Acquisition', 'How motor skills are learned and refined.', 4, 1),
  sk('spo-sports-psychology', 'Sports Psychology', 'Motivation, focus and pressure in sport.', 4, 2),
];

const spoQuestions = [
  // ���� Exercise Physiology ��������������������������������������������������������������������������������������������������������
  q('spo-exercise-physiology', 1, 'Which system provides rapid ATP during a 100 m sprint?', ['Phosphocreatine system', 'Aerobic system', 'Digestive system', 'Endocrine system'], 0, 'Phosphocreatine powers explosive short efforts.', { knowledge: 1, memory: 0.8 }, 30),
  q('spo-exercise-physiology', 2, 'During steady jogging, most ATP comes from:', ['Aerobic respiration', 'Anaerobic phosphocreatine', 'Fermentation only', 'Proteins'], 0, 'Steady aerobic exercise is fuelled oxidatively.', { knowledge: 1, reasoning: 0.8 }, 35),
  q('spo-exercise-physiology', 3, 'Heart rate during endurance exercise is expected to:', ['Rise and stabilise near a steady state', 'Fall continuously', 'Stay at resting levels', 'Zero out'], 0, 'Cardiovascular drift aside, HR settles at a steady-state level.', { knowledge: 1, reasoning: 1 }, 35),
  q('spo-exercise-physiology', 4, 'VO2max is best described as:', ['Maximum oxygen uptake during exercise', 'Resting breathing rate', 'Lung capacity in litres', 'Carbon dioxide output'], 0, 'VO2max measures peak oxygen consumption � a key endurance marker.', { knowledge: 1, memory: 0.8 }, 35),
  q('spo-exercise-physiology', 5, 'At the lactate threshold, which change predominates?', ['Blood lactate rises faster than it is cleared', 'Lactate disappears entirely', 'Oxygen use stops', 'Muscles switch to fat only'], 0, 'Above threshold, production outpaces clearance.', { knowledge: 1, reasoning: 1, accuracy: 0.6 }, 45),
  // ���� Biomechanics ����������������������������������������������������������������������������������������������������������������������
  q('spo-biomechanics', 1, 'Which lever type is most common in the body?', ['Third-class lever', 'First-class lever', 'Second-class lever', 'No levers'], 0, 'Most body levers are third-class (speed-advantaged).', { knowledge: 1, memory: 0.8 }, 30),
  q('spo-biomechanics', 2, 'A runner increases stride frequency without changing stride length. What happens to speed?', ['Speed increases', 'Speed decreases', 'Speed stays the same', 'Speed becomes zero'], 0, 'Speed = stride length � frequency.', { reasoning: 1, accuracy: 1 }, 35),
  q('spo-biomechanics', 3, 'Landing with bent knees during a jump absorbs force because it:', ['Increases the time over which force acts', 'Reduces the landing distance', 'Removes gravity', 'Doubles the force'], 0, 'Longer impact time lowers peak force for the same momentum change.', { knowledge: 1, reasoning: 1 }, 45),
  q('spo-biomechanics', 4, 'A golfer increases clubhead speed by rotating the hips first. This uses:', ['The kinetic chain', 'Pure arm strength', 'Air resistance', 'Friction'], 0, 'Sequential segment rotation transfers momentum � the kinetic chain.', { knowledge: 1, reasoning: 1, adaptability: 0.6 }, 45),
  q('spo-biomechanics', 5, 'An athlete of mass 70 kg accelerates from 2 m/s to 8 m/s. The change in kinetic energy is:', ['2,100 J', '1,680 J', '280 J', '560 J'], 0, '�KE = ½m(v2²��v1²) = ½�70�(64��4) = 2,100 J.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 50),
  // ���� Training Theory ����������������������������������������������������������������������������������������������������������������
  q('spo-training-theory', 1, 'Gradually increasing training load over time is called:', ['Progressive overload', 'Overtraining', 'Tapering', 'Detraining'], 0, 'Progressive overload drives adaptation.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('spo-training-theory', 2, 'Training must stress a system specifically to improve it. This is the principle of:', ['Specificity', 'Reversibility', 'Diminishing returns', 'Periodisation'], 0, 'Specificity: adaptations match the demands imposed.', { knowledge: 1, memory: 0.8 }, 30),
  q('spo-training-theory', 3, 'Rest weeks within a season are part of:', ['Periodisation', 'Overreaching errors', 'Injury management only', 'Nutrition'], 0, 'Periodisation structures load and recovery cycles.', { knowledge: 1, reasoning: 0.8 }, 35),
  q('spo-training-theory', 4, 'A runner trains the same distance at the same pace every day. The most likely outcome is:', ['A plateau with no further gains', 'Continuous rapid gains', 'Immediate elite performance', 'Loss of all fitness'], 0, 'Without progressive overload, adaptations stall.', { reasoning: 1, knowledge: 1 }, 40),
  q('spo-training-theory', 5, 'Two athletes train identically but respond differently. Which factor most plausibly explains this?', ['Individual genetic response', 'Shoe colour', 'Training at the same time', 'Hair length'], 0, 'Inter-individual variation in trainability is well established.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 45),
  // ���� Recovery & Adaptation ����������������������������������������������������������������������������������������������������
  q('spo-recovery', 1, 'Which activity best promotes overnight recovery?', ['Sleep', 'Extra training', 'Skipping meals', 'Caffeine at midnight'], 0, 'Sleep drives growth hormone and repair processes.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('spo-recovery', 2, 'Persistent underperformance, fatigue and disturbed sleep despite training define:', ['Overtraining syndrome', 'The warm-up', 'Tapering', 'Peaking'], 0, 'Chronic imbalance between load and recovery = overtraining syndrome.', { knowledge: 1, reasoning: 1 }, 35),
  q('spo-recovery', 3, 'Which practice most directly speeds muscle glycogen restoration?', ['Carbohydrate intake soon after training', 'Long naps only', 'Cold showers alone', 'Stretching immediately'], 0, 'Early carb intake after exercise accelerates glycogen resynthesis.', { knowledge: 1, reasoning: 1 }, 40),
  q('spo-recovery', 4, 'A light active-recovery session after a hard race helps most by:', ['Maintaining blood flow and clearing waste', 'Building maximal strength', 'Increasing muscle mass', 'Reducing lung capacity'], 0, 'Light activity sustains circulation, aiding recovery.', { knowledge: 1, reasoning: 1 }, 40),
  q('spo-recovery', 5, 'An athlete trains hard every day and reports worsening performance for three weeks. The best coaching decision is:', ['Reduce load and plan recovery', 'Double the training', 'Ignore the reports', 'Add more races'], 0, 'Load reduction with recovery is the evidence-based response to overreaching.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Performance Analysis ������������������������������������������������������������������������������������������������������
  q('spo-performance-analysis', 1, 'Split times during a race are examples of:', ['Performance data', 'Scouting reports', 'Rules', 'Equipment'], 0, 'Split times are measurable performance data.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('spo-performance-analysis', 2, 'Comparing an athlete\'s current 100 m time to their personal best reveals:', ['Progress over time', 'Team ranking', 'Tactical errors', 'Weather only'], 0, 'Time-series comparison shows improvement or decline.', { reasoning: 1, knowledge: 0.8 }, 35),
  q('spo-performance-analysis', 3, 'A basketball player\'s shooting percentage is most meaningful when:', ['Compared across many attempts', 'Taken from one shot', 'Ignored', 'Doubled'], 0, 'Percentages stabilise only with sufficient attempts.', { reasoning: 1, knowledge: 1, accuracy: 0.6 }, 40),
  q('spo-performance-analysis', 4, 'A coach compares two athletes\' power outputs from different tests. The comparison is valid only if:', ['The tests measure the same quality', 'The athletes are friends', 'The tests are fast', 'The results are round'], 0, 'Like-for-like measurement is essential for comparison.', { reasoning: 1, knowledge: 1 }, 45),
  q('spo-performance-analysis', 5, 'An athlete\'s best race of the season occurred on an unusually cool day. Concluding the cool weather caused the result is:', ['Confusing correlation with causation', 'Sound proof', 'Statistical certainty', 'A rule violation'], 0, 'Single-event correlation is not causal evidence.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Sports Nutrition Foundations ��������������������������������������������������������������������������������������
  q('spo-sports-nutrition', 1, 'Which nutrient is the main fuel for high-intensity exercise?', ['Carbohydrate', 'Protein', 'Fat', 'Fiber'], 0, 'Carbohydrate fuels high-intensity work.', { knowledge: 1, memory: 0.8 }, 30),
  q('spo-sports-nutrition', 2, 'Sweating heavily during a long race increases the need for:', ['Water and electrolytes', 'More fat only', 'Less carbohydrate', 'More sleep'], 0, 'Fluid and electrolyte losses must be replaced.', { knowledge: 1, reasoning: 1 }, 35),
  q('spo-sports-nutrition', 3, 'Protein after resistance training mainly supports:', ['Muscle repair and synthesis', 'Immediate sprint power', 'Hydration', 'Bone growth alone'], 0, 'Post-exercise protein supports recovery and synthesis.', { knowledge: 1, reasoning: 0.8 }, 35),
  q('spo-sports-nutrition', 4, 'Carbohydrate loading before a marathon is most useful for:', ['Topping up muscle glycogen stores', 'Losing weight quickly', 'Reducing water intake', 'Avoiding all food'], 0, 'Carbo-loading maximises stored glycogen for endurance events.', { knowledge: 1, reasoning: 1 }, 40),
  q('spo-sports-nutrition', 5, 'An athlete trains twice daily in the heat. Which dietary strategy best supports adaptation and safety?', ['High fluid and carbohydrate intake with regular salt', 'Fasting during sessions', 'Only protein shakes', 'Eliminating electrolytes'], 0, 'High carb + fluid + sodium supports the added demands of heat training.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Skill Acquisition ������������������������������������������������������������������������������������������������������������
  q('spo-skill-acquisition', 1, 'Learning a new tennis serve begins in which phase?', ['Cognitive phase', 'Autonomous phase', 'Fatigue phase', 'Recovery phase'], 0, 'Early learning is cognitive � thinking about the skill.', { knowledge: 1, memory: 0.8 }, 30),
  q('spo-skill-acquisition', 2, 'A coach breaks a complex skill into parts for practice. This is:', ['Part practice', 'Whole practice', 'Random practice', 'Mental rehearsal'], 0, 'Part practice isolates components of complex skills.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('spo-skill-acquisition', 3, 'Variable practice across contexts generally improves:', ['Transfer to new situations', 'Performance on day one', 'Memory of rules', 'Equipment quality'], 0, 'Variability enhances generalisation and transfer.', { knowledge: 1, reasoning: 1 }, 40),
  q('spo-skill-acquisition', 4, 'Immediate, specific feedback after a trial is most valuable when the learner:', ['Is in the early cognitive phase', 'Is fully autonomous', 'Is resting', 'Has mastered the skill'], 0, 'Beginners benefit most from immediate augmented feedback.', { reasoning: 1, knowledge: 1 }, 45),
  q('spo-skill-acquisition', 5, 'A gymnast practises the same routine 200 times a season but never varies it. The most likely deficit is:', ['Poor adaptability to unexpected errors', 'Too much transfer', 'Excess autonomy', 'Rapid learning'], 0, 'Fixed practice builds habit, not adaptability.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Sports Psychology ������������������������������������������������������������������������������������������������������������
  q('spo-sports-psychology', 1, 'Setting specific, challenging but achievable goals improves:', ['Motivation and performance', 'Shoe comfort', 'Referee calls', 'Stadium size'], 0, 'SMART goals enhance motivation and focus.', { knowledge: 1, reasoning: 0.8 }, 30),
  q('spo-sports-psychology', 2, 'A player performs worse under pressure despite training well. This is:', ['Choking under pressure', 'Overtraining', 'Peaking', 'Detraining'], 0, 'Pressure-induced performance decline is choking.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('spo-sports-psychology', 3, 'Focusing on controllable factors during competition reduces:', ['Anxiety and distraction', 'Physical strength', 'Heart rate recovery', 'Coach confidence'], 0, 'Control focus reduces anxiety about uncontrollables.', { reasoning: 1, knowledge: 1 }, 40),
  q('spo-sports-psychology', 4, 'Routine use of pre-performance imagery mainly:', ['Rehearses execution mentally', 'Builds muscle', 'Cools the body', 'Changes rules'], 0, 'Imagery rehearses the motor plan without physical action.', { knowledge: 1, reasoning: 0.8 }, 35),
  impossible('spo-sports-psychology', 'A team has lost three finals in a row and morale collapses. Design an evidence-based psychological intervention: specify the theory (attribution, self-efficacy, or another), the delivery format, the outcome measures with timelines, and how you would guard against placebo effects and the pressure of a future final.', 'Needs explicit theoretical grounding (e.g. attribution retraining or self-efficacy building), concrete intervention components (imagery, process goals, reframing), measurement (self-efficacy, anxiety, performance indicators) with timelines, and a design that controls for placebo effects and addresses the unique pressure of finals.', 'intervention-design-and-measurement', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const sportsScience: R1SeedDomain = {
  slug: 'sports-science-and-physical-performance',
  stages: [
    st(1, 'The Body in Motion', 'Exercise physiology and biomechanics.'),
    st(2, 'Training & Recovery', 'Load principles and regeneration.'),
    st(3, 'Analysis & Fuel', 'Performance data and nutrition.'),
    st(4, 'Performance Science', 'Skill acquisition and psychology.'),
  ],
  skills: spoSkills,
  questions: spoQuestions,
};