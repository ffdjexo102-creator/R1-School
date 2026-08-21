'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, Clock, CheckCircle2, XCircle, Sparkles, ArrowRight } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';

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
      <div className="max-w-2xl mx-auto space-y-8">
        <Card className="p-5 sm:p-10 text-center space-y-6">
          <div className={cn(
            'h-20 w-20 rounded-full mx-auto flex items-center justify-center',
            percentage >= 75 ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400' : 'bg-amber-100 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400'
          )}>
            {percentage >= 75 ? <CheckCircle2 className="h-10 w-10" /> : <XCircle className="h-10 w-10" />}
          </div>
          <div>
            <h1 className="text-3xl font-bold text-slate-900 dark:text-slate-100">{percentage >= 75 ? 'Excellent!' : 'Keep Practicing!'}</h1>
            <p className="text-slate-500 dark:text-slate-400 mt-1">You scored {score} out of {questions.length} questions correctly.</p>
          </div>

          <div className="text-5xl font-bold text-slate-900">{percentage}%</div>

          <div className="flex items-center justify-center gap-3">
            <Badge variant={percentage >= 75 ? 'success' : 'warning'} className="text-xs gap-1">
              <Sparkles className="h-3 w-3" /> +15 XP Earned
            </Badge>
            {percentage >= 75 && <Badge variant="success" className="text-xs">Passed</Badge>}
          </div>

          {/* Answers Review */}
          <div className="text-left space-y-3 pt-4 border-t border-slate-100">
            {questions.map((q, i) => (
              <div key={q.id} className={cn(
                'p-4 rounded-xl border text-sm',
                selected[i] === q.correctIndex ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'
              )}>
                <p className="font-semibold text-slate-900 mb-1">Q{i + 1}: {q.text}</p>
                <p className="text-xs">
                  Your answer: <span className="font-medium">{q.options[selected[i] ?? 0]}</span>
                  {selected[i] !== q.correctIndex && (
                    <span className="text-emerald-700 ml-2">• Correct: {q.options[q.correctIndex]}</span>
                  )}
                </p>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-center gap-3 pt-4">
            <Link href="/lessons"><Button variant="outline">Browse Lessons</Button></Link>
            <Link href="/dashboard"><Button className="gap-1.5">Dashboard <ArrowRight className="h-4 w-4" /></Button></Link>
          </div>
        </Card>
      </div>
    );
  }

  const q = questions[currentQ];

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Quiz Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <Link href="/lessons" aria-label="Back to lessons"><Button variant="ghost" size="icon" className="h-9 w-9 shrink-0"><ChevronLeft className="h-5 w-5" /></Button></Link>
          <div className="min-w-0">
            <Badge variant="default" className="text-[10px]">Mathematics</Badge>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 mt-1 truncate">Calculus: Derivatives Quiz</h1>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <Badge variant="secondary" className="gap-1.5 text-xs"><Clock className="h-3 w-3" /> 12:34</Badge>
          <Badge variant="outline" className="text-xs whitespace-nowrap">Question {currentQ + 1} / {questions.length}</Badge>
        </div>
      </div>

      <Progress value={((currentQ + 1) / questions.length) * 100} className="h-2" />

      {/* Question Card */}
      <Card className="p-5 sm:p-8 space-y-8">
        <div>
          <p className="text-xs font-semibold text-primary uppercase tracking-wider mb-2">Question {currentQ + 1}</p>
          <h2 className="text-xl font-bold text-slate-900 leading-relaxed">{q.text}</h2>
        </div>

        <div className="space-y-3">
          {q.options.map((opt, i) => (
            <button
              key={i}
              onClick={() => handleSelect(i)}
              className={cn(
                'w-full text-left p-4 rounded-xl border-2 text-sm font-medium transition-all',
                selected[currentQ] === i
                  ? 'border-primary bg-blue-50 dark:bg-blue-500/15 text-primary'
                  : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-700 dark:border-slate-700 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:text-slate-300'
              )}
            >
              <span className={cn(
                'inline-flex h-6 w-6 rounded-full text-xs font-bold items-center justify-center mr-3',
                selected[currentQ] === i ? 'bg-primary text-white' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
              )}>
                {String.fromCharCode(65 + i)}
              </span>
              {opt}
            </button>
          ))}
        </div>
      </Card>

      {/* Navigation Buttons */}
      <div className="flex items-center justify-between">
        <Button variant="outline" disabled={currentQ === 0} onClick={() => setCurrentQ(currentQ - 1)}>
          Previous
        </Button>
        {currentQ < questions.length - 1 ? (
          <Button onClick={() => setCurrentQ(currentQ + 1)} disabled={selected[currentQ] === null}>
            Next Question <ArrowRight className="h-4 w-4 ml-1.5" />
          </Button>
        ) : (
          <Button onClick={handleSubmit} disabled={selected.some((s) => s === null)} className="bg-emerald-600 hover:bg-emerald-700">
            Submit Quiz <CheckCircle2 className="h-4 w-4 ml-1.5" />
          </Button>
        )}
      </div>
    </div>
  );
}
