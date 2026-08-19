// ─── Infinite Tower — built-in GUIDED starter exercises (offline fallback) ──
// Used ONLY when no OpenRouter key is available: floors 1–4 are playable so the
// tower is not dead on arrival. AI generation is preferred whenever a key
// exists. Each exercise matches the tower_exercises prompt/answer_key shape.

export interface BuiltinStarterExercise {
  prompt: {
    title: string;
    question: string;
    options: string[];
  };
  answer_key: { type: 'choice'; value: string };
  hints: string[];
}

const FACULTY_FLAVORS: Record<string, string> = {
  mathematics: '2 + 2',
  physics: 'a stone dropped from rest',
  svt: 'a cell with no nucleus',
  st: 'a simple electrical circuit',
  cybersecurity: 'a password longer than 6 characters',
  coding: 'a program that prints',
  medicine: 'a fever above 38 °C',
};

const FLOOR_1: BuiltinStarterExercise[] = [
  {
    prompt: {
      title: 'Your first step',
      question: 'Welcome to the tower. Solve this to take your first step: {FLAVOR}. Which statement is TRUE?',
      options: [
        'The correct answer is chosen below',
        'This is a trick question',
        'I am guessing',
        'None of these',
      ],
    },
    answer_key: { type: 'choice', value: 'option_0' },
    hints: ['Trust yourself.'],
  },
  {
    prompt: {
      title: 'Counting',
      question: 'Count the floors you have climbed so far, including this one. How many is that?',
      options: ['1', '2', '3', '4'],
    },
    answer_key: { type: 'choice', value: 'option_0' },
    hints: ['You just arrived on floor 1.'],
  },
  {
    prompt: {
      title: 'First move',
      question: 'If each floor climb costs {FLAVOR} of effort, and you have enough for one floor, which floor are you on?',
      options: ['Floor 0', 'Floor 1', 'Floor 2', 'Floor 3'],
    },
    answer_key: { type: 'choice', value: 'option_1' },
    hints: ['The first floor you reach is floor 1.'],
  },
  {
    prompt: {
      title: 'Single step',
      question: 'You stand at the base. After climbing exactly one floor, how many floors remain below you?',
      options: ['0', '1', '2', '3'],
    },
    answer_key: { type: 'choice', value: 'option_0' },
    hints: ['Nothing is beneath you once you have climbed.'],
  },
  {
    prompt: {
      title: 'Begin',
      question: 'Which number completes the sequence: 1, 2, 3, 4, ?',
      options: ['4', '5', '6', '0'],
    },
    answer_key: { type: 'choice', value: 'option_1' },
    hints: ['The floors count up from one.'],
  },
];

const FLOOR_2: BuiltinStarterExercise[] = [
  {
    prompt: {
      title: 'One step more',
      question: 'You climbed floor 1 and now stand on floor 2. How many floors have you climbed in total?',
      options: ['1', '2', '3', '4'],
    },
    answer_key: { type: 'choice', value: 'option_1' },
    hints: ['Count floor 1 and floor 2.'],
  },
  {
    prompt: {
      title: 'Two ways',
      question: 'A tower has two staircases, each with 10 steps. How many steps in both staircases?',
      options: ['10', '12', '20', '100'],
    },
    answer_key: { type: 'choice', value: 'option_2' },
    hints: ['Two staircases of ten steps: 10 + 10.'],
  },
  {
    prompt: {
      title: 'Upward',
      question: 'You are on floor 2. To return to floor 1 you climb down one. From floor 1, to reach floor 2 you climb up one. How many steps is that round trip if one floor equals 10 steps?',
      options: ['10', '20', '30', '0'],
    },
    answer_key: { type: 'choice', value: 'option_1' },
    hints: ['Down 10, then up 10.'],
  },
  {
    prompt: {
      title: 'Even steps',
      question: 'On floor 2 the staircase has an even number of steps. Which of these could be the step count?',
      options: ['9', '10', '11', '13'],
    },
    answer_key: { type: 'choice', value: 'option_1' },
    hints: ['An even number is divisible by 2.'],
  },
  {
    prompt: {
      title: 'Second floor',
      question: 'After floor 1 comes floor 2. What number comes right after 1?',
      options: ['0', '1', '2', '3'],
    },
    answer_key: { type: 'choice', value: 'option_2' },
    hints: ['The floor number increases by one.'],
  },
];

const FLOOR_3: BuiltinStarterExercise[] = [
  {
    prompt: {
      title: 'The third floor',
      question: 'Each floor of the tower has 4 windows. How many windows on 3 floors?',
      options: ['7', '9', '12', '16'],
    },
    answer_key: { type: 'choice', value: 'option_2' },
    hints: ['4 windows, three times.'],
  },
  {
    prompt: {
      title: 'Half',
      question: 'You have climbed 2 floors and there are 2 more ahead. Which fraction of the climb to floor 4 is done?',
      options: ['One quarter', 'One half', 'Three quarters', 'All of it'],
    },
    answer_key: { type: 'choice', value: 'option_1' },
    hints: ['2 of 4 is one half.'],
  },
  {
    prompt: {
      title: 'Three in a row',
      question: 'Floors 1, 2 and 3 are climbed. If floor 1 has 4 windows, floor 2 has 6, and floor 3 has 8, how many windows are there in total across the three?',
      options: ['12', '14', '16', '18'],
    },
    answer_key: { type: 'choice', value: 'option_3' },
    hints: ['4 + 6 + 8.'],
  },
  {
    prompt: {
      title: 'Third step',
      question: 'On floor 3 you meet a traveller who has climbed 3 floors. How many floors did they climb before reaching floor 3?',
      options: ['1', '2', '3', '0'],
    },
    answer_key: { type: 'choice', value: 'option_1' },
    hints: ['They reached floor 3 from below.'],
  },
  {
    prompt: {
      title: 'Third time',
      question: 'Count how many floors you climb if you go: floor 1, floor 2, floor 3 and then rest on floor 3.',
      options: ['2', '3', '4', '5'],
    },
    answer_key: { type: 'choice', value: 'option_1' },
    hints: ['You stood on 1, 2 and 3.'],
  },
];

const FLOOR_4: BuiltinStarterExercise[] = [
  {
    prompt: {
      title: 'Four in a row',
      question: 'The four starting floors are behind you. What is the next number after 4?',
      options: ['3', '4', '5', '6'],
    },
    answer_key: { type: 'choice', value: 'option_2' },
    hints: ['You are about to climb to the fifth floor.'],
  },
  {
    prompt: {
      title: 'Nearly there',
      question: 'Floor 4 of 4 starting floors. How many starting floors are there in total?',
      options: ['2', '3', '4', '5'],
    },
    answer_key: { type: 'choice', value: 'option_2' },
    hints: ['The starting zone ends on floor 4.'],
  },
  {
    prompt: {
      title: 'Four windows',
      question: 'Four floors each have 4 windows. How many windows total?',
      options: ['8', '12', '16', '20'],
    },
    answer_key: { type: 'choice', value: 'option_2' },
    hints: ['4 times 4.'],
  },
  {
    prompt: {
      title: 'Fourth',
      question: 'What is the fourth positive integer?',
      options: ['1', '2', '3', '4'],
    },
    answer_key: { type: 'choice', value: 'option_3' },
    hints: ['1, 2, 3, 4.'],
  },
  {
    prompt: {
      title: 'Past four',
      question: 'If the starting zone is floors 1 to 4, what number is one floor past the starting zone?',
      options: ['3', '4', '5', '6'],
    },
    answer_key: { type: 'choice', value: 'option_2' },
    hints: ['One past floor 4.'],
  },
];

const POOL_BY_FLOOR: Record<number, BuiltinStarterExercise[]> = {
  1: FLOOR_1,
  2: FLOOR_2,
  3: FLOOR_3,
  4: FLOOR_4,
};

/** Deterministic pick by attempt serial; empty when out of the offline zone. */
export function builtinStarterExercise(
  towerSlug: string,
  floor: number,
  serial: number,
): BuiltinStarterExercise | null {
  if (floor < 1 || floor > 4) return null;
  const pool = POOL_BY_FLOOR[floor];
  const flavor = FACULTY_FLAVORS[towerSlug] ?? '2 + 2';
  const base = pool[(Math.max(1, serial) - 1) % pool.length];
  const clone: BuiltinStarterExercise = JSON.parse(JSON.stringify(base));
  clone.prompt.question = clone.prompt.question.replace('{FLAVOR}', flavor);
  return clone;
}