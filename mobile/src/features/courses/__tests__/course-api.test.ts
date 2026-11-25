import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { LONG_TIMEOUT_MS } from '../../shared/r1fetch';
import {
  fetchScriptQuestion,
  generateDialogue,
  generateQuiz,
  generateScript,
  stripHtmlToText,
} from '../course-api';

const mockR1Fetch = jest.fn<(...args: unknown[]) => Promise<unknown>>();

jest.mock('../../shared/r1fetch', () => ({
  LONG_TIMEOUT_MS: 180_000,
  r1Fetch: (...args: unknown[]) => mockR1Fetch(...args),
}));

beforeEach(() => {
  mockR1Fetch.mockReset();
});

describe('course-api HTTP contract', () => {
  it('posts dialogue generation requests to /api/courses/dialogue', async () => {
    mockR1Fetch.mockResolvedValue({
      document: {
        title: 'Heat & Work',
        html: '<p>Dialogue</p>',
        participants: [{ name: 'Alex' }, { name: 'Dr. Noor' }],
      },
    });

    const doc = await generateDialogue({
      topic: ' Thermodynamics ',
      language: 'en',
      level: 'University',
      purpose: 'Clarify entropy',
      participants: [{ name: ' Alex ', role: ' Student ' }, { name: 'Dr. Noor' }],
    });

    expect(mockR1Fetch).toHaveBeenCalledWith('/api/courses/dialogue', {
      method: 'POST',
      body: {
        topic: 'Thermodynamics',
        language: 'en',
        level: 'University',
        purpose: 'Clarify entropy',
        participants: [
          { name: 'Alex', role: 'Student' },
          { name: 'Dr. Noor', role: undefined },
        ],
      },
      timeoutMs: LONG_TIMEOUT_MS,
      signal: undefined,
    });
    expect(doc.title).toBe('Heat & Work');
  });

  it('posts exam/quiz generation with optional PDF data URL to /api/courses/quiz', async () => {
    mockR1Fetch.mockResolvedValue({
      document: { title: 'Physics Mock', html: '<h1>Quiz</h1>' },
      analysis: { questionCount: 5 },
    });

    const doc = await generateQuiz({
      topic: 'Optics',
      referencePdf: 'data:application/pdf;base64,JVBERi0=',
    });

    expect(mockR1Fetch).toHaveBeenCalledWith('/api/courses/quiz', {
      method: 'POST',
      body: {
        topic: 'Optics',
        language: 'en',
        level: 'Secondary',
        instructions: '',
        referencePdf: 'data:application/pdf;base64,JVBERi0=',
      },
      timeoutMs: LONG_TIMEOUT_MS,
      signal: undefined,
    });
    expect(doc.analysis).toEqual({ questionCount: 5 });
  });

  it('fetches script discovery step questions and final script document', async () => {
    mockR1Fetch.mockResolvedValueOnce({
      question: { id: 'q2', question: 'Audience background?', choices: ['Beginner', 'Intermediate'] },
    });
    const q = await fetchScriptQuestion({
      topic: 'Linear Algebra',
      step: 2,
      answers: [{ question: 'Goal?', value: 'Lecture' }],
    });
    expect(mockR1Fetch).toHaveBeenLastCalledWith('/api/courses/script/question', expect.objectContaining({
      method: 'POST',
      timeoutMs: LONG_TIMEOUT_MS,
    }));
    expect(q.choices).toEqual(['Beginner', 'Intermediate']);

    mockR1Fetch.mockResolvedValueOnce({
      document: { title: 'Lecture Script', html: '<p>Hook</p>' },
    });
    const scriptDoc = await generateScript({
      topic: 'Linear Algebra',
      answers: [
        { question: '1', value: 'A' },
        { question: '2', value: 'B' },
        { question: '3', value: 'C' },
        { question: '4', value: 'D' },
        { question: '5', value: 'E' },
        { question: '6', value: 'IGNORED' },
      ],
    });
    expect(mockR1Fetch).toHaveBeenLastCalledWith('/api/courses/script', {
      method: 'POST',
      body: {
        topic: 'Linear Algebra',
        answers: expect.arrayContaining([{ question: '5', value: 'E' }]),
        language: 'en',
        level: 'Secondary',
      },
      timeoutMs: LONG_TIMEOUT_MS,
      signal: undefined,
    });
    const lastCallBody = (mockR1Fetch.mock.calls[1][1] as { body: { answers: unknown[] } }).body;
    expect(lastCallBody.answers).toHaveLength(5);
    expect(scriptDoc.title).toBe('Lecture Script');
  });

  it('strips HTML into clean readable plain text', () => {
    expect(stripHtmlToText('<h1>Title</h1><p>Hello &amp; welcome<br/>Line 2</p>')).toBe(
      'Title\nHello & welcome\nLine 2',
    );
  });
});
