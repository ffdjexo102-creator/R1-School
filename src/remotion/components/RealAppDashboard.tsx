import React from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  GraduationCap,
  LayoutDashboard,
  MessageSquareText,
  Presentation,
  Sparkles,
  TrendingUp,
  Users,
  Wand2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { PaperIndex, PaperMeter, PaperRow, PaperSection, PaperStats } from '@/components/landing/previews/paper';
import { MetricCard } from '@/components/r1tube/studio/MetricCard';
import { ViewsChart } from '@/components/r1tube/studio/ViewsChart';
import {
  MOCK_FOCUS_CARD,
  MOCK_LEARNER,
  MOCK_MASTERY_SERIES,
  MOCK_RECENT_LESSONS,
  MOCK_STANDING_STATS,
  MOCK_UPCOMING_PATH,
  MOCK_UP_NEXT,
} from '../mockData';

const RAIL_ITEMS = [
  { label: 'Dashboard', Icon: LayoutDashboard, active: true },
  { label: 'Lessons', Icon: BookOpen, active: false },
  { label: 'Generator', Icon: Wand2, active: false },
  { label: 'Studio', Icon: Presentation, active: false },
  { label: 'Assistant', Icon: MessageSquareText, badge: 'AI', active: false },
  { label: 'Community', Icon: Users, active: false },
  { label: 'Progress', Icon: TrendingUp, active: false },
] as const;

export interface RealAppDashboardProps {
  readonly studentName: string;
  readonly courseTitle: string;
  readonly fontFamily: string;
  /** 0..1 button press compression during tap contact */
  readonly ctaPress: number;
  /** 0..1 choreographed focus state: blurs/dims background & elevates result card */
  readonly focusProgress: number;
  /** 0..1 progressive reveal for the mastery progress bar and ViewsChart */
  readonly cardTelemetryProgress: number;
  /** Initial mastery value animated cleanly from 0 -> 71% on entry */
  readonly meterEntryProgress: number;
}

/**
 * Renders the genuine R1 University components from `src/` populated with
 * deterministic mock data, plus the choreographed resulting UI card on tap.
 */
export const RealAppDashboard: React.FC<RealAppDashboardProps> = ({
  studentName,
  courseTitle,
  fontFamily,
  ctaPress,
  focusProgress,
  cardTelemetryProgress,
  meterEntryProgress,
}) => {
  const initialPct = Math.round(MOCK_UP_NEXT.initialMasteryPct * meterEntryProgress);
  const focusedPct = Math.round(
    MOCK_UP_NEXT.initialMasteryPct +
      (MOCK_UP_NEXT.focusedMasteryPct - MOCK_UP_NEXT.initialMasteryPct) * cardTelemetryProgress
  );

  const bgBlurPx = focusProgress * 6.5;
  const bgOpacity = 1 - focusProgress * 0.56;
  const bgScale = 1 - focusProgress * 0.015;

  const cardOpacity = Math.min(1, focusProgress * 1.25);
  const cardScale = 0.94 + focusProgress * 0.06;
  const cardTranslateY = (1 - focusProgress) * 28;
  const chartClipRight = Math.max(0, (1 - cardTelemetryProgress) * 100);

  return (
    <div
      data-theme="green"
      className="paper-window relative flex h-full w-full overflow-hidden text-foreground"
      style={{ fontFamily }}
    >
      {/* ── Background Layer: Real R1 University Dashboard ─────────────── */}
      <div
        className="flex h-full w-full"
        style={{
          filter: bgBlurPx > 0.05 ? `blur(${bgBlurPx.toFixed(2)}px)` : undefined,
          opacity: bgOpacity,
          transform: `scale(${bgScale.toFixed(4)})`,
          transformOrigin: 'center center',
        }}
      >
        {/* Left Navigation Rail (exact R1 sidebar order) */}
        <nav
          aria-label="R1 workspace navigation"
          className="flex w-[76px] shrink-0 flex-col gap-1 border-r border-paper-line bg-[#F7F3EC] py-3"
        >
          {RAIL_ITEMS.map((item) => (
            <div
              key={item.label}
              className={`relative mx-1.5 flex flex-col items-center gap-1 rounded-lg px-1 py-2 ${
                item.active ? 'bg-paper-ink text-paper' : 'text-paper-dim opacity-75'
              }`}
            >
              <item.Icon className="h-4 w-4" aria-hidden="true" />
              <span className="w-full truncate text-center text-[7px] font-semibold uppercase tracking-[0.04em]">
                {item.label}
              </span>
              {'badge' in item && item.badge ? (
                <span className="ink-mono absolute -top-0.5 right-0.5 rounded-sm bg-paper-ink px-[4px] text-[7px] font-bold leading-[1.4] text-paper">
                  {item.badge}
                </span>
              ) : null}
            </div>
          ))}
          <span className="mt-auto flex items-center justify-center pt-2 text-paper-dim">
            <GraduationCap className="h-4 w-4" aria-hidden="true" />
          </span>
        </nav>

        {/* Main Workspace Canvas */}
        <div className="flex min-w-0 flex-1 flex-col px-7 py-5">
          <header>
            <p className="paper-kicker">R1 University · Academic overview</p>
            <div className="mt-1.5 flex items-end justify-between gap-4">
              <h2 className="r1-display text-[26px] leading-none text-paper-ink">
                Good to see you, {studentName}.
              </h2>
              <p className="ink-mono text-[11px] text-paper-dim">
                Level {MOCK_LEARNER.level} · {MOCK_LEARNER.xpLabel} · {MOCK_LEARNER.academicYear}
              </p>
            </div>
            <div className="mt-2.5 h-[2px] w-full bg-paper-ink" />
          </header>

          <div className="mt-5 grid min-h-0 flex-1 grid-cols-5 gap-6">
            {/* Left Column: Continue Studying + Main CTA */}
            <PaperSection
              label="Continue studying"
              className="col-span-3 min-w-0"
              action={<span className="ink-mono text-[10px] text-paper-dim">All lessons</span>}
            >
              <div className="mt-3.5">
                <p className="paper-kicker">{MOCK_UP_NEXT.kicker}</p>
                <p className="r1-display mt-1 text-[22px] leading-tight text-paper-ink">
                  {courseTitle}
                </p>
                <p className="mt-1 text-[12px] text-paper-dim">{MOCK_UP_NEXT.subtitle}</p>

                <div className="mt-4 max-w-[340px]">
                  <PaperMeter
                    value={initialPct}
                    label="Stage mastery"
                    detail={`${initialPct}%`}
                    ember
                  />
                </div>

                {/* Main CTA Button (target of CursorTap) */}
                <div className="mt-5 flex items-center gap-3.5">
                  <Button
                    type="button"
                    size="default"
                    className="rounded-full bg-paper-ink px-5 text-[12.5px] font-semibold text-paper shadow-sm"
                    style={{
                      transform: `scale(${(1 - 0.055 * ctaPress).toFixed(4)})`,
                      boxShadow:
                        ctaPress > 0.05
                          ? `0 0 0 ${(ctaPress * 6).toFixed(1)}px rgba(242, 100, 48, ${(ctaPress * 0.35).toFixed(2)})`
                          : undefined,
                    }}
                  >
                    {MOCK_UP_NEXT.ctaLabel}
                    <ArrowRight className="ml-2 h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  <span className="ink-mono text-[10.5px] text-paper-dim">
                    {MOCK_UP_NEXT.domainTag}
                  </span>
                </div>
              </div>

              <div className="mt-6">
                <p className="paper-kicker">Recent lessons</p>
                <div className="mt-2">
                  {MOCK_RECENT_LESSONS.slice(0, 3).map((lesson, i) => (
                    <PaperRow
                      key={lesson.title}
                      n={i + 1}
                      title={lesson.title}
                      meta={lesson.meta}
                      trailing={`${lesson.pct}%`}
                    />
                  ))}
                </div>
              </div>
            </PaperSection>

            {/* Right Column: Academic Standing */}
            <PaperSection label="Standing" className="col-span-2 min-w-0">
              <div className="mt-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="paper-kicker">{MOCK_LEARNER.domain}</p>
                  <Badge variant="default" className="text-[10px]">
                    Active Path
                  </Badge>
                </div>
                <p className="r1-display mt-1.5 text-[21px] leading-tight text-paper-ink">
                  {MOCK_LEARNER.stageTitle}
                </p>
                <p className="mt-1 text-[12px] text-paper-dim">{MOCK_LEARNER.unitSubtitle}</p>
              </div>

              <div className="mt-4">
                <PaperStats items={MOCK_STANDING_STATS} />
              </div>

              <ol className="mt-5 space-y-2.5">
                {MOCK_UPCOMING_PATH.map((step, i) => (
                  <li key={step.title} className="flex items-baseline gap-2.5 text-[12.5px]">
                    <PaperIndex n={i + 1} />
                    <span className="min-w-0 flex-1 truncate font-medium text-paper-ink/85">
                      {step.title}
                    </span>
                    <span className="ink-mono shrink-0 text-[10px] text-paper-dim">
                      {step.code}
                    </span>
                  </li>
                ))}
              </ol>

              <div className="mt-5 flex items-center justify-between border-t border-paper-line pt-3">
                <span className="text-[11.5px] font-semibold text-paper-ink">
                  View learning path →
                </span>
                <Badge variant="outline" className="text-[10px]">
                  3 stages
                </Badge>
              </div>
            </PaperSection>
          </div>
        </div>
      </div>

      {/* ── Ambient Dimming Scrim during Choreographed Focus ──────────── */}
      {focusProgress > 0.005 ? (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: `rgba(245, 245, 247, ${(focusProgress * 0.48).toFixed(3)})`,
            pointerEvents: 'none',
            zIndex: 20,
          }}
        />
      ) : null}

      {/* ── Foreground Layer: Focused UI Card Revealed on Tap ─────────── */}
      {focusProgress > 0.005 ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            paddingLeft: 32,
            paddingRight: 28,
            pointerEvents: 'none',
            zIndex: 30,
          }}
        >
          <Card
            className="w-full max-w-[740px] border-slate-200/90 bg-white/95 p-6 text-slate-900"
            style={{
              opacity: cardOpacity,
              transform: `translate3d(0px, ${cardTranslateY.toFixed(2)}px, 0px) scale(${cardScale.toFixed(4)})`,
              boxShadow:
                '0 32px 72px -18px rgba(15, 23, 42, 0.24), 0 12px 28px -8px rgba(15, 23, 42, 0.12), 0 0 0 1px rgba(15, 23, 42, 0.05)',
            }}
          >
            <CardHeader className="pb-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Badge variant="ai">{MOCK_FOCUS_CARD.domainBadge}</Badge>
                  <Badge variant="success">{MOCK_FOCUS_CARD.statusBadge}</Badge>
                </div>
                <span className="ink-mono text-[11px] font-medium text-slate-500">
                  {MOCK_FOCUS_CARD.modulesBadge}
                </span>
              </div>

              <CardTitle className="r1-display pt-2 text-[24px] font-normal tracking-tight text-slate-950">
                {courseTitle} — ATP &amp; Cellular Respiration
              </CardTitle>
              <CardDescription className="text-[13px] leading-relaxed text-slate-600">
                {MOCK_FOCUS_CARD.description}
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              {/* Real Progress component */}
              <div className="rounded-lg border border-slate-100 bg-slate-50/90 px-4 py-3">
                <div className="mb-2 flex items-center justify-between text-[12px]">
                  <span className="font-semibold text-slate-800">Stage Mastery Progress</span>
                  <span className="ink-mono font-semibold tabular-nums text-primary">
                    {focusedPct}%
                  </span>
                </div>
                <Progress value={focusedPct} className="h-2 bg-slate-200/80" />
              </div>

              {/* Real MetricCard pair + Real ViewsChart */}
              <div className="grid grid-cols-12 gap-3.5">
                <div className="col-span-5 flex flex-col gap-3">
                  {MOCK_FOCUS_CARD.metrics.map((metric) => (
                    <MetricCard
                      key={metric.label}
                      label={metric.label}
                      value={metric.value}
                      delta={metric.delta}
                      className="p-3.5"
                    />
                  ))}
                </div>

                <div className="col-span-7 flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500">
                      10-Day Mastery Curve
                    </span>
                    <span className="ink-mono text-[11px] font-semibold text-emerald-600">
                      +54 pts
                    </span>
                  </div>
                  <div
                    style={{
                      clipPath: `inset(0 ${chartClipRight.toFixed(2)}% 0 0)`,
                    }}
                  >
                    <ViewsChart
                      points={MOCK_MASTERY_SERIES}
                      formatValue={(v) => `${v}%`}
                      label="Mastery momentum"
                      height={108}
                    />
                  </div>
                </div>
              </div>

              {/* Checkpoints & Primary Action */}
              <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-3">
                <div className="flex items-center gap-3">
                  {MOCK_FOCUS_CARD.checkpoints.map((cp) => (
                    <span
                      key={cp.label}
                      className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-slate-700"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                      {cp.label}
                    </span>
                  ))}
                </div>
                <Button size="sm" className="rounded-full bg-paper-ink px-4 text-paper">
                  <Sparkles className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  {MOCK_FOCUS_CARD.actionLabel}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
};
