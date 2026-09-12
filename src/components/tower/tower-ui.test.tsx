// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { ExercisePanel } from './ExercisePanel';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const TOWER = { towerId: 't1', towerName: 'Mathematics' };

function progress(over: Partial<Parameters<typeof ExercisePanel>['0']['progress']> = {}) {
  return {
    current_floor: 1,
    highest_floor: 0,
    exercises_solved: 0,
    solved_on_current_floor: 0,
    exercises_per_floor: 5,
    floor_difficulty: 'GUIDED',
    stage: 1,
    level: 1,
    tower_xp: 0,
    faculty_id: null,
    faculty_slug: null,
    faculty_name: null,
    tower_id: 't1',
    tower_slug: 'mathematics',
    tower_name: 'Mathematics',
    color: '#3B82F6',
    icon: 'Calculator',
    position: 1,
    ...over,
  };
}

function mockExerciseResponse(over: Record<string, unknown> = {}) {
  return {
    exercise: {
      id: 'e1',
      floor: 1,
      difficulty: 'GUIDED',
      title: 'Your first step',
      question: 'Solve: what is 2 + 2?',
      options: ['4', '5', '22', 'None of these'],
      hints: ['Trust yourself.'],
      source: 'builtin',
      ...over,
    },
  };
}

describe('ExercisePanel — progression contract (no manual floor/difficulty)', () => {
  it('renders the server-derived floor + progress, NO floor selector and NO difficulty selector', () => {
    render(<ExercisePanel {...TOWER} progress={progress({ current_floor: 1, solved_on_current_floor: 2 })} onProgressChange={() => {}} />);
    // Progression display (read-only). The worksheet section carries the
    // floor in its accessible name ("Floor 1 worksheet"); the visible
    // "Floor 1" title is split across text nodes so match by function.
    expect(screen.getByRole('region', { name: 'Floor 1 worksheet' })).toBeTruthy();
    expect(screen.getByText('2 / 5 exercises')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Generate exercise/ })).toBeTruthy();

    // No manual selectors exist.
    expect(document.querySelector('select')).toBeNull();
    expect(screen.queryByRole('button', { name: /^GUIDED$/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^EASY$/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^MEDIUM$/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^HARD$/ })).toBeNull();
  });

  it('posts ONLY the tower id (floor/difficulty are never sent)', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => mockExerciseResponse(),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<ExercisePanel {...TOWER} progress={progress()} onProgressChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Generate exercise/ }));

    await waitFor(() => {
      expect(screen.getByText('Your first step')).toBeTruthy();
    });

    expect(fetchMock).toHaveBeenCalledWith('/api/tower/exercise', expect.objectContaining({ method: 'POST' }));
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toEqual({ towerId: 't1' });
  });

  it('lets the user answer and submit with only safe fields', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => mockExerciseResponse() })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          result: {
            correct: true,
            xp_awarded: 1,
            tower_xp: 1,
            stage: 1,
            level: 1,
            leveled_up: false,
            highest_floor: 1,
            current_floor: 1,
            solved_on_floor: 1,
            exercises_per_floor: 5,
            floor_complete: false,
            unlocked_next: false,
            score: 1000,
            record: null,
            archive: null,
          },
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    render(<ExercisePanel {...TOWER} progress={progress()} onProgressChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Generate exercise/ }));
    await waitFor(() => {
      expect(screen.getByText('Your first step')).toBeTruthy();
    });

    // Options are an exclusive-choice radiogroup (A11y): role="radio".
    fireEvent.click(screen.getByRole('radio', { name: 'A. 4' }));
    fireEvent.click(screen.getByRole('button', { name: /Submit answer/ }));

    await waitFor(() => {
      expect(screen.getByText('Correct.')).toBeTruthy();
    });
    const submitCall = fetchMock.mock.calls[1];
    expect(submitCall[0]).toBe('/api/tower/submit');
    const submitBody = JSON.parse(submitCall[1].body);
    expect(submitBody.exerciseId).toBe('e1');
    expect(submitBody.answer).toBe('option_0');
    expect(Object.keys(submitBody).sort()).toEqual(['answer', 'exerciseId', 'hintsUsed', 'timeMs']);
  });

  it('prefetches exactly one exercise after a correct answer and serves it instantly', async () => {
    const nextExercise = {
      exercise: {
        id: 'e2',
        floor: 1,
        difficulty: 'GUIDED',
        title: 'The prepared paper',
        question: 'Prefetched question?',
        options: ['1', '2', '3', '4'],
        hints: [],
        source: 'builtin',
      },
      progress: {
        current_floor: 1, highest_floor: 0, solved_on_floor: 1,
        exercises_per_floor: 5, floor_difficulty: 'GUIDED',
        tower_xp: 1, stage: 1, level: 1,
      },
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => mockExerciseResponse() })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          result: {
            correct: true, xp_awarded: 1, tower_xp: 1, stage: 1, level: 1,
            leveled_up: false, highest_floor: 0, current_floor: 1, solved_on_floor: 1,
            exercises_per_floor: 5, floor_complete: false, unlocked_next: false,
            score: 1000, record: null, archive: null,
          },
        }),
      })
      // The bounded background prefetch fired right after the correct submit.
      .mockResolvedValueOnce({ ok: true, json: async () => nextExercise });
    vi.stubGlobal('fetch', fetchMock);

    render(<ExercisePanel {...TOWER} progress={progress()} onProgressChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Generate exercise/ }));
    await waitFor(() => expect(screen.getByText('Your first step')).toBeTruthy());

    fireEvent.click(screen.getByRole('radio', { name: 'A. 4' }));
    fireEvent.click(screen.getByRole('button', { name: /Submit answer/ }));
    await waitFor(() => expect(screen.getByText('Correct.')).toBeTruthy());

    // Exactly one bounded background prefetch fired after the correct submit.
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(fetchMock.mock.calls[2][0]).toBe('/api/tower/exercise');
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ towerId: 't1' });

    // Serving the prefetched exercise makes NO additional network call.
    fireEvent.click(screen.getByRole('button', { name: /Climb again/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Next exercise — ready/ }));
    expect(await screen.findByText('The prepared paper')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('discards a stale prefetched exercise when the floor has advanced', async () => {
    const nextExercise = {
      exercise: {
        id: 'e2',
        floor: 1,
        difficulty: 'GUIDED',
        title: 'Stale paper',
        question: 'Prefetched question?',
        options: ['1', '2', '3', '4'],
        hints: [],
        source: 'builtin',
      },
      progress: {
        current_floor: 1, highest_floor: 0, solved_on_floor: 1,
        exercises_per_floor: 5, floor_difficulty: 'GUIDED',
        tower_xp: 1, stage: 1, level: 1,
      },
    };
    const freshExercise = {
      exercise: { ...nextExercise.exercise, id: 'e3', title: 'Fresh paper' },
      progress: { ...nextExercise.progress, current_floor: 2 },
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => mockExerciseResponse() })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          result: {
            correct: true, xp_awarded: 5, tower_xp: 5, stage: 1, level: 1,
            leveled_up: false, highest_floor: 1, current_floor: 2, solved_on_floor: 5,
            exercises_per_floor: 5, floor_complete: true, unlocked_next: true,
            score: 1000, record: null, archive: null,
          },
        }),
      })
      .mockResolvedValueOnce({ ok: true, json: async () => nextExercise })
      // The student clicked Generate after the floor advanced → fresh paper.
      .mockResolvedValueOnce({ ok: true, json: async () => freshExercise });
    vi.stubGlobal('fetch', fetchMock);

    const view = render(
      <ExercisePanel {...TOWER} progress={progress()} onProgressChange={() => {}} />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Generate exercise/ }));
    await waitFor(() => expect(screen.getByText('Your first step')).toBeTruthy());

    fireEvent.click(screen.getByRole('radio', { name: 'A. 4' }));
    fireEvent.click(screen.getByRole('button', { name: /Submit answer/ }));
    await waitFor(() => expect(screen.getByText('Correct.')).toBeTruthy());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));

    // Authoritative progress advanced to floor 2 → the floor-1 prefetch is stale.
    view.rerender(
      <ExercisePanel
        {...TOWER}
        progress={progress({ current_floor: 2, highest_floor: 1, solved_on_current_floor: 0 })}
        onProgressChange={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Climb again/i }));
    // NOT served from prefetch: a fresh generation request is made instead.
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /^Generate exercise/ })).toBeTruthy(),
    );
    fireEvent.click(screen.getByRole('button', { name: /^Generate exercise/ }));
    expect(await screen.findByText('Fresh paper')).toBeTruthy();
    expect(screen.queryByText('Stale paper')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock.mock.calls[3][0]).toBe('/api/tower/exercise');
  });

  it('surfaces route errors instead of crashing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: false,
        json: async () => ({ error: 'This floor is out of reach — climb in order first.' }),
      }),
    );
    render(<ExercisePanel {...TOWER} progress={progress({ current_floor: 5, solved_on_current_floor: 1 })} onProgressChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Generate exercise/ }));
    await waitFor(() => {
      expect(screen.getByText(/out of reach/)).toBeTruthy();
    });
  });

  it('reports the no-key fallback message when the backend has no AI key', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: false,
        json: async () => ({
          error: 'No AI key available — connect your Gemini key to climb past floor 4.',
        }),
      }),
    );
    render(<ExercisePanel {...TOWER} progress={progress({ current_floor: 5, solved_on_current_floor: 0, floor_difficulty: 'EASY' })} onProgressChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Generate exercise/ }));
    await waitFor(() => {
      expect(screen.getByText(/connect a key in AI settings/i)).toBeTruthy();
    });
  });
});
