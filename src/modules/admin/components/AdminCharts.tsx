import React, { useMemo, useState } from 'react';
import { BarChart3, Building2, CheckCircle2, Layers } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
} from '../../../shared/ui';
import type { CategoryMetric, EventMetricRow, SocietyMetric } from '../types';

const CATEGORY_SWATCHES = [
  '#047857', // emerald-700
  '#0F172A', // slate-900
  '#D97706', // amber-600
  '#0284C7', // sky-600
  '#475569', // slate-600
  '#059669', // emerald-600
];

interface AdminChartsProps {
  eventMetrics: EventMetricRow[];
  categoryMetrics: CategoryMetric[];
  societyMetrics: SocietyMetric[];
  overallAttendanceRate: number;
  totalConfirmed: number;
  totalCheckedIn: number;
}

export function AdminCharts({
  eventMetrics,
  categoryMetrics,
  societyMetrics,
  overallAttendanceRate,
  totalConfirmed,
  totalCheckedIn,
}: AdminChartsProps) {
  const [showAllEvents, setShowAllEvents] = useState(false);
  const [hoveredEventId, setHoveredEventId] = useState<string | null>(null);
  const [hoveredSocietyId, setHoveredSocietyId] = useState<string | null>(null);

  // 1. Registrations per Event (sorted by active registrations desc)
  const sortedEventRegs = useMemo(
    () =>
      [...eventMetrics].sort(
        (a, b) => b.totalActiveRegistrations - a.totalActiveRegistrations || b.capacity - a.capacity
      ),
    [eventMetrics]
  );
  const visibleEventRegs = showAllEvents ? sortedEventRegs : sortedEventRegs.slice(0, 8);
  const maxEventScale = useMemo(() => {
    const maxVal = Math.max(
      1,
      ...visibleEventRegs.map((e) => Math.max(e.capacity, e.totalActiveRegistrations))
    );
    return maxVal;
  }, [visibleEventRegs]);

  // 2. Attendance Rate per event (only events with confirmed attendees)
  const attendanceEvents = useMemo(
    () =>
      eventMetrics
        .filter((e) => e.confirmedCount > 0)
        .sort((a, b) => b.attendanceRate - a.attendanceRate || b.checkedInCount - a.checkedInCount)
        .slice(0, 8),
    [eventMetrics]
  );

  // 3. Popular Categories
  const totalCatRegistrations = useMemo(
    () => categoryMetrics.reduce((acc, c) => acc + c.totalRegistrations, 0),
    [categoryMetrics]
  );
  const maxCategoryValue = useMemo(
    () => Math.max(1, ...categoryMetrics.map((c) => Math.max(c.totalRegistrations, c.eventsCount))),
    [categoryMetrics]
  );

  // 4. Events per Society (SVG column chart for top 8 + tabular summary)
  const visibleSocieties = useMemo(() => societyMetrics.slice(0, 8), [societyMetrics]);
  const maxSocietyEvents = useMemo(
    () => Math.max(1, ...visibleSocieties.map((s) => s.eventsCount)),
    [visibleSocieties]
  );

  const hoveredSociety = useMemo(
    () => visibleSocieties.find((s) => s.societyId === hoveredSocietyId) ?? null,
    [visibleSocieties, hoveredSocietyId]
  );

  const ringRadius = 52;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const clampedRate = Math.min(100, Math.max(0, overallAttendanceRate));
  const ringOffset = ringCircumference * (1 - clampedRate / 100);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
      {/* Chart 1: Registrations per Event */}
      <Card>
        <CardHeader className="flex-row items-start justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <span>Registrations per Event</span>
            </CardTitle>
            <CardDescription>
              Confirmed and waitlisted attendees compared against venue seat capacity.
            </CardDescription>
          </div>
          {sortedEventRegs.length > 8 && (
            <button
              type="button"
              onClick={() => setShowAllEvents((prev) => !prev)}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {showAllEvents ? 'Show Top 8' : `View All (${sortedEventRegs.length})`}
            </button>
          )}
        </CardHeader>

        <CardContent className="space-y-4">
          {visibleEventRegs.length === 0 ? (
            <EmptyState
              icon={<BarChart3 className="h-7 w-7" />}
              title="No events in selected window"
              description="Adjust the reporting period or create campus events to visualize registrations."
            />
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-5 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-emerald-700" aria-hidden="true" />
                  Confirmed
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" aria-hidden="true" />
                  Waitlisted
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-slate-200" aria-hidden="true" />
                  Remaining Capacity
                </span>
              </div>

              <div className="space-y-3">
                {visibleEventRegs.map((evt) => {
                  const confirmedPct = Math.min(100, (evt.confirmedCount / maxEventScale) * 100);
                  const waitlistedPct = Math.min(
                    100 - confirmedPct,
                    (evt.waitlistedCount / maxEventScale) * 100
                  );
                  const capacityPct = Math.min(100, (evt.capacity / maxEventScale) * 100);
                  const isHovered = hoveredEventId === evt.eventId;

                  return (
                    <div
                      key={evt.eventId}
                      onMouseEnter={() => setHoveredEventId(evt.eventId)}
                      onMouseLeave={() => setHoveredEventId(null)}
                      className={`rounded-lg px-2.5 py-2 transition-colors ${
                        isHovered ? 'bg-slate-50' : ''
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-3 text-xs mb-1.5">
                        <span className="font-medium text-slate-800 truncate">{evt.title}</span>
                        <span className="font-mono text-slate-600 tabular-nums shrink-0">
                          {evt.confirmedCount}
                          {evt.waitlistedCount > 0 ? `+${evt.waitlistedCount}w` : ''} / {evt.capacity}
                        </span>
                      </div>

                      <div className="relative h-3 w-full rounded-sm bg-slate-100 overflow-hidden">
                        {/* Capacity reference marker */}
                        <div
                          className="absolute inset-y-0 left-0 bg-slate-200/80"
                          style={{ width: `${capacityPct}%` }}
                          aria-hidden="true"
                        />
                        <div className="relative flex h-full w-full">
                          <div
                            className="h-full bg-emerald-700 transition-all duration-200"
                            style={{ width: `${confirmedPct}%` }}
                            title={`Confirmed: ${evt.confirmedCount}`}
                          />
                          {evt.waitlistedCount > 0 && (
                            <div
                              className="h-full bg-amber-500 transition-all duration-200"
                              style={{ width: `${waitlistedPct}%` }}
                              title={`Waitlisted: ${evt.waitlistedCount}`}
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Chart 2: Attendance Rate */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <span>Attendance Rate</span>
            </CardTitle>
            <CardDescription>
              Verified QR and manual gate check-ins divided by confirmed registrations.
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent>
          {totalConfirmed === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="h-7 w-7" />}
              title="No confirmed registrations yet"
              description="Attendance rates appear once students register and check in at event gates."
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-center">
              {/* Overall Turnout Donut Gauge */}
              <div className="sm:col-span-5 flex flex-col items-center justify-center py-2">
                <svg
                  width="144"
                  height="144"
                  viewBox="0 0 144 144"
                  role="img"
                  aria-label={`Overall attendance rate ${overallAttendanceRate.toFixed(1)} percent`}
                >
                  <circle
                    cx="72"
                    cy="72"
                    r={ringRadius}
                    fill="none"
                    stroke="#E2E8F0"
                    strokeWidth="12"
                  />
                  <circle
                    cx="72"
                    cy="72"
                    r={ringRadius}
                    fill="none"
                    stroke="#047857"
                    strokeWidth="12"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    transform="rotate(-90 72 72)"
                  />
                  <text
                    x="72"
                    y="68"
                    textAnchor="middle"
                    className="fill-slate-900 font-bold text-xl"
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    {overallAttendanceRate.toFixed(1)}%
                  </text>
                  <text
                    x="72"
                    y="87"
                    textAnchor="middle"
                    className="fill-slate-500 text-[10px] font-medium"
                  >
                    Overall Turnout
                  </text>
                </svg>

                <div className="mt-3 text-center text-xs text-slate-600 tabular-nums space-y-0.5">
                  <p className="font-semibold text-slate-900">
                    {totalCheckedIn} checked in / {totalConfirmed} confirmed
                  </p>
                  <p className="text-slate-500">
                    {Math.max(0, totalConfirmed - totalCheckedIn)} pending or no-show
                  </p>
                </div>
              </div>

              {/* Per-event Attendance Breakdown */}
              <div className="sm:col-span-7 space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Turnout by Event
                </p>
                <div className="space-y-2.5">
                  {attendanceEvents.map((evt) => {
                    const barColor =
                      evt.attendanceRate >= 70
                        ? 'bg-emerald-700'
                        : evt.attendanceRate >= 40
                          ? 'bg-amber-500'
                          : 'bg-slate-400';

                    return (
                      <div key={evt.eventId} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-slate-800 truncate">{evt.title}</span>
                          <span className="font-mono text-slate-600 tabular-nums shrink-0">
                            {evt.checkedInCount}/{evt.confirmedCount} ({evt.attendanceRate.toFixed(0)}%)
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-sm bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full ${barColor}`}
                            style={{ width: `${Math.min(100, evt.attendanceRate)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Chart 3: Popular Categories */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <span>Popular Categories</span>
            </CardTitle>
            <CardDescription>
              Event volume and total student demand across campus event categories.
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {categoryMetrics.length === 0 ? (
            <EmptyState
              icon={<Layers className="h-7 w-7" />}
              title="No category metrics available"
              description="Categories will populate automatically once events are recorded."
            />
          ) : (
            <>
              {/* Stacked proportional bar */}
              {totalCatRegistrations > 0 && (
                <div className="space-y-1.5">
                  <div className="flex h-3.5 w-full rounded-sm overflow-hidden bg-slate-100">
                    {categoryMetrics.map((cat, idx) => {
                      const share = (cat.totalRegistrations / totalCatRegistrations) * 100;
                      if (share <= 0) return null;
                      return (
                        <div
                          key={cat.category}
                          style={{
                            width: `${share}%`,
                            backgroundColor: CATEGORY_SWATCHES[idx % CATEGORY_SWATCHES.length],
                          }}
                          title={`${cat.category}: ${cat.totalRegistrations} registrations (${share.toFixed(1)}%)`}
                        />
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    Registration share across {categoryMetrics.length} categories ({totalCatRegistrations} total registrations)
                  </p>
                </div>
              )}

              <div className="space-y-3 pt-1">
                {categoryMetrics.map((cat, idx) => {
                  const widthPct = Math.max(
                    4,
                    Math.round((cat.totalRegistrations / maxCategoryValue) * 100)
                  );
                  const swatch = CATEGORY_SWATCHES[idx % CATEGORY_SWATCHES.length];
                  const sharePct =
                    totalCatRegistrations > 0
                      ? ((cat.totalRegistrations / totalCatRegistrations) * 100).toFixed(1)
                      : '0.0';

                  return (
                    <div key={cat.category} className="space-y-1">
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="inline-flex items-center gap-2 font-medium text-slate-800 truncate">
                          <span
                            className="h-2.5 w-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: swatch }}
                            aria-hidden="true"
                          />
                          <span className="truncate">{cat.category}</span>
                        </span>
                        <span className="font-mono text-slate-600 tabular-nums shrink-0">
                          {cat.eventsCount} evt · {cat.totalRegistrations} reg ({sharePct}%)
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-sm bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-sm transition-all duration-200"
                          style={{
                            width: `${cat.totalRegistrations > 0 ? widthPct : 0}%`,
                            backgroundColor: swatch,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Chart 4: Events per Society */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <span>Events per Society</span>
            </CardTitle>
            <CardDescription>
              Events hosted and attendance turnout grouped by registered campus society.
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {visibleSocieties.length === 0 ? (
            <EmptyState
              icon={<Building2 className="h-7 w-7" />}
              title="No societies registered"
              description="Add campus societies in the Societies tab to compare event activity."
            />
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 border border-slate-200/80 px-3.5 py-2 text-xs text-slate-700 min-h-[36px]">
                {hoveredSociety ? (
                  <>
                    <span className="font-semibold text-slate-900 truncate">
                      {hoveredSociety.societyName}
                    </span>
                    <span className="font-mono tabular-nums shrink-0">
                      {hoveredSociety.eventsCount} events · {hoveredSociety.totalRegistrations} reg ·{' '}
                      {hoveredSociety.attendanceRate.toFixed(1)}% attendance
                    </span>
                  </>
                ) : (
                  <span className="text-slate-500">
                    Hover or focus any bar to inspect society events, registrations, and turnout.
                  </span>
                )}
              </div>

              {/* Clean SVG Vertical Column Chart */}
              <div className="w-full overflow-x-auto">
                <svg
                  viewBox="0 0 560 220"
                  className="w-full min-w-[440px] h-52"
                  role="img"
                  aria-label="Column chart of events hosted per society"
                >
                  {/* Horizontal Gridlines */}
                  {[0, 0.25, 0.5, 0.75, 1].map((step) => {
                    const y = 170 - step * 140;
                    const tickVal = Math.round(step * maxSocietyEvents);
                    return (
                      <g key={step}>
                        <line
                          x1="36"
                          y1={y}
                          x2="544"
                          y2={y}
                          stroke="#E2E8F0"
                          strokeDasharray={step === 0 ? undefined : '3 3'}
                        />
                        <text
                          x="28"
                          y={y + 4}
                          textAnchor="end"
                          className="fill-slate-400 text-[10px] font-mono"
                        >
                          {tickVal}
                        </text>
                      </g>
                    );
                  })}

                  {/* Bars */}
                  {visibleSocieties.map((soc, idx) => {
                    const slotWidth = 500 / visibleSocieties.length;
                    const barWidth = Math.min(44, slotWidth * 0.54);
                    const x = 42 + idx * slotWidth + (slotWidth - barWidth) / 2;
                    const barHeight = Math.max(
                      soc.eventsCount > 0 ? 6 : 2,
                      (soc.eventsCount / maxSocietyEvents) * 140
                    );
                    const y = 170 - barHeight;
                    const isHovered = hoveredSocietyId === soc.societyId;
                    const shortLabel =
                      soc.societyName.length > 11
                        ? `${soc.societyName.slice(0, 10)}…`
                        : soc.societyName;

                    return (
                      <g
                        key={soc.societyId}
                        tabIndex={0}
                        className="cursor-pointer outline-none"
                        onMouseEnter={() => setHoveredSocietyId(soc.societyId)}
                        onMouseLeave={() => setHoveredSocietyId(null)}
                        onFocus={() => setHoveredSocietyId(soc.societyId)}
                        onBlur={() => setHoveredSocietyId(null)}
                      >
                        <rect
                          x={x}
                          y={y}
                          width={barWidth}
                          height={barHeight}
                          rx="4"
                          fill={
                            soc.eventsCount === 0
                              ? '#CBD5E1'
                              : isHovered
                                ? '#065F46'
                                : '#047857'
                          }
                        />
                        <text
                          x={x + barWidth / 2}
                          y={y - 6}
                          textAnchor="middle"
                          className="fill-slate-700 text-[11px] font-mono font-semibold"
                        >
                          {soc.eventsCount}
                        </text>
                        <text
                          x={x + barWidth / 2}
                          y={192}
                          textAnchor="middle"
                          className="fill-slate-600 text-[10px]"
                        >
                          {shortLabel}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
