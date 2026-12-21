'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { R1Section, R1Meter, R1Index } from '@/components/r1/R1';

const questions = [
  {
    id: 1,
    text: 'What is the derivative of f(x) = x³ · sin(x)?',
    options: [
      'f\'(x) = 3x² · sin(x) + x³ · cos(x)',
      'f\'(x) = 3x² · cos(x)',
      'f\'(x) = x³ · cos(x) + 3x²',
      'f\'(x) = 3x² · sin(x) - x³ · cos(x)',
    ],
    correctIndex: 0,
  },
  {
    id: 2,
    text: 'Which integration technique is best for ∫ x · eˣ dx?',
    options: [
      'U-Substitution',
      'Integration by Parts',
      'Partial Fractions',
      'Trigonometric Substitution',
    ],
    correctIndex: 1,
  },
  {
    id: 3,
    text: 'The limit lim(x→0) sin(x)/x equals:',
    options: ['0', '∞', '1', 'undefined'],
    correctIndex: 2,
  },
  {
    id: 4,
    text: 'What is the second derivative used to determine?',
    options: [
      'Slope of the tangent line',
      'Concavity and inflection points',
      'Area under the curve',
      'The y-intercept',
    ],
    correctIndex: 1,
  },
];

export default function QuizPage() {
  const [currentQ, setCurrentQ] = useState(0);
  const [selected, setSelected] = useState<(number | null)[]>(new Array(questions.length).fill(null));
  const [submitted, setSubmitted] = useState(false);
  const reportedRef = useRef(false);

  const handleSelect = (optionIndex: number) => {
    if (submitted) return;
    const updated = [...selected];
    updated[currentQ] = optionIndex;
    setSelected(updated);
  };

  const score: number = selected.reduce<number>((acc, sel, i) => acc + (sel === questions[i].correctIndex ? 1 : 0), 0);
  const percentage: number = Math.round((score / questions.length) * 100);

  const handleSubmit = () => {
    setSubmitted(true);
    if (reportedRef.current) return;
    reportedRef.current = true;
    // Report the result as R1 progress events (domain: mathematics — this quiz
    // covers Calculus). The R1 engine merges the observation into the learner
    // profile and placement via deterministic rules; fire-and-forget so a
    // missing R1 schema never blocks the quiz.
    void fetch('/api/r1/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        domain: 'mathematics',
        source: 'quiz',
        observations: [
          { dimension: 'knowledge', value: percentage },
          { dimension: 'accuracy', value: percentage },
        ],
      }),
    }).catch(() => {});

    // Real, server-validated XP: the award goes through the award_xp RPC
    // (self-only, bounded, whitelisted source, idempotent per source id) with
    // a SERVER-ISSUED deterministic source id — a client cannot mint
    // unlimited awards or double-claim after a retry. Fire-and-forget so a
    // missing R1 schema never blocks the quiz.
    void fetch('/api/quiz/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quiz_id: 'calculus-derivatives', score: percentage }),
    }).catch(() => {});
  };

  if (submitted) {
    return (
      <div className="mx-auto max-w-6xl space-y-6 pb-10">
        <R1Section label="Result" hint={`${score}/${questions.length} correct`}>
          <div className="border-t-2 border-[var(--color-border-emphasized)] pt-5">
            <p className="r1-display text-[22px] leading-tight text-[color:var(--color-text-primary)]">{percentage}%</p>
            <div className="mt-4 max-w-md">
              <R1Meter value={percentage} label="Score" detail={`${score}/${questions.length}`} />
            </div>
            <p className="mt-2 text-[11px] tabular-nums text-[color:var(--color-text-secondary)]">
              +15 XP earned{percentage >= 75 && ' · Passed'}
            </p>
          </div>

          {/* Answers Review — ledger rows */}
          <h3 className="r1-section-label mt-8 text-[color:var(--color-text-secondary)]">Answers review</h3>
          <ol className="mt-1">
            {questions.map((q, i) => {
              const correct = selected[i] === q.correctIndex;
              return (
                <li key={q.id} className="border-t border-[var(--color-border)] py-3.5 last:border-b">
                  <div className="flex items-baseline gap-4">
                    <R1Index n={i + 1} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-semibold text-[color:var(--color-text-primary)]">{q.text}</p>
                      <p className="mt-0.5 text-xs text-[color:var(--color-text-secondary)]">
                        Your answer: <span className="font-medium text-[color:var(--color-text-primary)]">{q.options[selected[i] ?? 0]}</span>
                        {!correct && (
                          <span className="ms-2">• Correct: {q.options[q.correctIndex]}</span>
                        )}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] font-semibold text-[color:var(--color-text-secondary)]">
                      {correct ? 'Correct' : 'Review'}
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>

          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-[var(--color-border)] pt-5">
            <Link href="/lessons"><Button variant="outline" size="sm" className="text-xs">Browse lessons</Button></Link>
            <Link href="/dashboard"><Button size="sm" className="gap-1.5 text-xs">Dashboard <ArrowRight className="h-3.5 w-3.5" /></Button></Link>
          </div>
        </R1Section>
      </div>
    );
  }

  const q = questions[currentQ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      <div className="flex items-center justify-end">
        <Link href="/lessons" aria-label="Back to lessons"><Button variant="outline" size="sm" className="text-xs font-medium">Back to lessons</Button></Link>
      </div>
      <R1Section label={`Question ${currentQ + 1}`} hint={`${currentQ + 1} of ${questions.length}`}>
        <R1Meter value={((currentQ + 1) / questions.length) * 100} label="Quiz progress" detail={`${currentQ + 1} / ${questions.length}`} />
        <div className="mt-5 border-t border-[var(--color-border)] pt-5">
          <h2 className="r1-display text-[22px] leading-snug text-[color:var(--color-text-primary)]">{q.text}</h2>
        </div>

        <ol className="mt-1">
          {q.options.map((opt, i) => (
            <li key={i} className="border-t border-slate-200 last:border-b dark:border-slate-800">
              <button
                onClick={() => handleSelect(i)}
                aria-pressed={selected[currentQ] === i}
                className={cn(
                  'group flex w-full items-center gap-4 px-1 py-3.5 text-left text-[14px] font-medium transition-colors',
                  selected[currentQ] === i
                    ? 'text-slate-900 dark:text-slate-100'
                    : 'text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                )}
              >
                <R1Index n={i + 1} />
                <span className="min-w-0 flex-1 group-hover:underline group-hover:underline-offset-4">
                  {opt}
                </span>
                <span className={cn(
                  'h-2 w-2 shrink-0 rounded-full',
                  selected[currentQ] === i ? 'bg-slate-900 dark:bg-white' : 'bg-slate-200 dark:bg-slate-700'
                )} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ol>

      {/* Navigation Buttons */}
      <div className="flex items-center justify-between border-t border-slate-200 pt-5 dark:border-slate-800">
        <Button variant="outline" size="sm" className="text-xs font-semibold" disabled={currentQ === 0} onClick={() => setCurrentQ(currentQ - 1)}>
          Previous
        </Button>
        <span className="text-[11px] tabular-nums text-slate-400">Question {currentQ + 1} of {questions.length}</span>
        {currentQ < questions.length - 1 ? (
          <Button size="sm" className="text-xs font-semibold" onClick={() => setCurrentQ(currentQ + 1)} disabled={selected[currentQ] === null}>
            Next <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
          </Button>
        ) : (
          <Button size="sm" className="text-xs font-semibold" onClick={handleSubmit} disabled={selected.some((s) => s === null)}>
            Submit <CheckCircle2 className="ml-1.5 h-3.5 w-3.5" />
          </Button>
        )}
      </div>
      </R1Section>
    </div>
  );
}
