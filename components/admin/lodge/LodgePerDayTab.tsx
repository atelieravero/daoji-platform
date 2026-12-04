// components/admin/lodge/LodgePerDayTab.tsx
'use client';

import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Moon,
  Beaker,
  Eye,
} from 'lucide-react';
import {
  addDaysToIsoDate,
  isValidIsoDate,
} from '@/lib/form-engine-utils';
import {
  computeDailyOccupancy,
  formatShortCalendarDate,
  isLodgeConfigComplete,
  type DailyOccupancyBucket,
  type DailyOccupancyEntry,
  type HydratedLodgeStay,
  type LodgeConfig,
} from '@/lib/lodge';
import type { FormStatusConfig } from '@/lib/status-inquiry';
import SubmissionStatusCell from '@/components/admin/forms/submissions/SubmissionStatusCell';

type MovementFilter = 'all' | 'in' | 'stay' | 'out';

interface LodgePerDayTabProps {
  stays: HydratedLodgeStay[];
  statusConfig: FormStatusConfig;
  lodgeConfig: LodgeConfig;
  todayIso: string;
  eventTimezone: string;
  canProcess: boolean;
  canManage: boolean;
  showTest: boolean;
  hasTestData: boolean;
  onToggleShowTest: () => void;
  onInspectStay: (stay: HydratedLodgeStay) => void;
  onInlineStatusChange: (
    stay: HydratedLodgeStay,
    fieldKey: string,
    nextValue: string
  ) => Promise<void>;
  onJumpToSettings: () => void;
}

function formatAgendaDate(isoDate: string): { weekday: string; label: string } {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const weekday = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    timeZone: 'UTC',
  }).format(dt);
  const label = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
  return { weekday, label };
}

export default function LodgePerDayTab({
  stays,
  statusConfig,
  lodgeConfig,
  todayIso,
  eventTimezone,
  canProcess,
  canManage,
  showTest,
  hasTestData,
  onToggleShowTest,
  onInspectStay,
  onInlineStatusChange,
  onJumpToSettings,
}: LodgePerDayTabProps) {
  const [startDateIso, setStartDateIso] = useState(todayIso);
  const [daysCount, setDaysCount] = useState<number>(30);
  const [selectedDateIso, setSelectedDateIso] = useState(todayIso);
  const [movementFilter, setMovementFilter] = useState<MovementFilter>('all');

  const configReady = isLodgeConfigComplete(lodgeConfig);
  const statusField = statusConfig.fields.find(
    (f) => f.key === lodgeConfig.statusKey
  );

  const buckets = useMemo(
    () =>
      computeDailyOccupancy({
        stays,
        startDateIso: isValidIsoDate(startDateIso) ? startDateIso : todayIso,
        daysCount,
        includeTest: showTest,
      }),
    [stays, startDateIso, daysCount, showTest, todayIso]
  );

  const selectedBucket: DailyOccupancyBucket | null = useMemo(() => {
    if (buckets.length === 0) return null;
    return (
      buckets.find((b) => b.dateIso === selectedDateIso) || buckets[0] || null
    );
  }, [buckets, selectedDateIso]);

  const handleSelectDay = (dateIso: string, filter?: MovementFilter) => {
    setSelectedDateIso(dateIso);
    if (filter) setMovementFilter(filter);
  };

  const handleJumpToday = () => {
    setStartDateIso(todayIso);
    setSelectedDateIso(todayIso);
    setMovementFilter('all');
  };

  const filteredEntries = useMemo(() => {
    if (!selectedBucket) return [];
    if (movementFilter === 'all') return selectedBucket.entries;
    return selectedBucket.entries.filter((e) =>
      e.roles.includes(movementFilter)
    );
  }, [selectedBucket, movementFilter]);

  const groupedEntries = useMemo(() => {
    const male: DailyOccupancyEntry[] = [];
    const female: DailyOccupancyEntry[] = [];
    const unknown: DailyOccupancyEntry[] = [];

    for (const entry of filteredEntries) {
      if (entry.stay.profile.sex === 'male') male.push(entry);
      else if (entry.stay.profile.sex === 'female') female.push(entry);
      else unknown.push(entry);
    }

    return { male, female, unknown };
  }, [filteredEntries]);

  const renderSpaceSection = (
    title: string,
    entries: DailyOccupancyEntry[],
    tone: 'male' | 'female' | 'unknown',
    capacity?: number
  ) => {
    if (tone === 'unknown' && entries.length === 0) return null;

    const headerClasses =
      tone === 'male'
        ? 'bg-sky-50/70 text-sky-900 border-sky-200/80'
        : tone === 'female'
          ? 'bg-rose-50/70 text-rose-900 border-rose-200/80'
          : 'bg-amber-50 text-amber-900 border-amber-200';

    const stayingCounted = entries.filter(
      (e) => e.roles.includes('stay') && e.stay.statusBucket === 'counted'
    ).length;
    const isOverCap = Boolean(capacity && stayingCounted > capacity);

    return (
      <div className="rounded-xl border border-gray-200 overflow-hidden bg-white">
        <div
          className={`px-4 py-2.5 border-b flex items-center justify-between gap-2 ${headerClasses}`}
        >
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider">
            {tone === 'unknown' && (
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
            )}
            <span>{title}</span>
            <span className="px-1.5 py-0.5 rounded-full bg-white/80 text-[11px] font-mono">
              {entries.length}
            </span>
          </div>

          {capacity ? (
            <span
              className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-full ${
                isOverCap
                  ? 'bg-red-100 text-red-700 border border-red-200'
                  : 'bg-white/80 text-gray-600'
              }`}
            >
              Overnight: {stayingCounted} / {capacity}
            </span>
          ) : null}
        </div>

        {entries.length === 0 ? (
          <div className="px-4 py-5 text-xs text-gray-400 italic">
            No guests matching this filter.
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {entries.map(({ stay, roles }) => (
              <div
                key={stay.id}
                onClick={() => onInspectStay(stay)}
                className={`px-4 py-3 flex items-center justify-between gap-3 hover:bg-indigo-50/30 transition-colors cursor-pointer ${
                  stay.statusBucket === 'pending' ? 'bg-amber-50/20' : ''
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-gray-900 truncate">
                      {stay.profile.displayName}
                    </span>
                    {roles.includes('in') && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        IN
                      </span>
                    )}
                    {roles.includes('stay') && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                        STAY
                      </span>
                    )}
                    {roles.includes('out') && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                        OUT
                      </span>
                    )}
                    {stay.isTest && (
                      <Beaker className="w-3.5 h-3.5 text-amber-500" />
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-xs font-mono text-gray-500 flex-wrap">
                    <span>{stay.applicantToken}</span>
                    <span>·</span>
                    <span>
                      {formatShortCalendarDate(stay.actualCheckIn)} –{' '}
                      {formatShortCalendarDate(stay.actualCheckOut)}
                    </span>
                  </div>
                </div>

                <div
                  className="flex items-center gap-2 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  {statusField && (
                    <SubmissionStatusCell
                      submissionId={stay.id}
                      field={statusField}
                      value={stay.statusData?.[statusField.key] || ''}
                      disabled={!canProcess}
                      showOptionLabels
                      onChange={(nextVal) => {
                        void onInlineStatusChange(
                          stay,
                          statusField.key,
                          nextVal
                        );
                      }}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => onInspectStay(stay)}
                    className="p-1.5 rounded-lg text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                    title="Inspect stay"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {!configReady && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-4 text-xs text-amber-900">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold block">
                Lodge Field Mapping Incomplete
              </span>
              <span>
                Configure Status Key, Check-In/Out Keys, and Counted Statuses so daily Male/Female headcounts can calculate accurately.
              </span>
            </div>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={onJumpToSettings}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold shrink-0 cursor-pointer"
            >
              Configure Mapping
            </button>
          )}
        </div>
      )}

      {/* TOP RANGE CONTROLS */}
      <div className="bg-white p-3.5 rounded-xl border border-gray-200 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-700">
            <CalendarDays className="w-4 h-4 text-indigo-600" />
            <span>Start:</span>
          </div>
          <input
            type="date"
            value={startDateIso}
            onChange={(e) => {
              const next = e.target.value;
              if (isValidIsoDate(next)) {
                setStartDateIso(next);
                setSelectedDateIso(next);
              }
            }}
            className="px-2.5 py-1.5 text-xs font-mono border border-gray-300 rounded-lg text-gray-900 focus:ring-2 focus:ring-indigo-500 outline-none"
          />

          <div className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-0.5">
            {[14, 30, 60].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDaysCount(d)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  daysCount === d
                    ? 'bg-white text-indigo-700 shadow-2xs'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                {d}d
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleJumpToday}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 transition-colors cursor-pointer"
          >
            Jump to Today ({todayIso})
          </button>

          <button
            type="button"
            onClick={() => {
              const prevStart = addDaysToIsoDate(startDateIso, -daysCount);
              setStartDateIso(prevStart);
              setSelectedDateIso(prevStart);
            }}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-gray-600 bg-white hover:bg-gray-50 border border-gray-200 cursor-pointer"
          >
            ← Prev
          </button>
          <button
            type="button"
            onClick={() => {
              const nextStart = addDaysToIsoDate(startDateIso, daysCount);
              setStartDateIso(nextStart);
              setSelectedDateIso(nextStart);
            }}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-gray-600 bg-white hover:bg-gray-50 border border-gray-200 cursor-pointer"
          >
            Next →
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs text-gray-500">
          <span className="font-mono text-[11px]">TZ: {eventTimezone}</span>
          {hasTestData && (
            <button
              type="button"
              onClick={onToggleShowTest}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                showTest
                  ? 'bg-amber-50 text-amber-800 border-amber-300'
                  : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'
              }`}
            >
              <Beaker className="w-3.5 h-3.5" />
              <span>{showTest ? 'Including Test' : 'Include Test'}</span>
            </button>
          )}
        </div>
      </div>

      {/* TWO-PANE MASTER-DETAIL SPLIT */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT PANE: SCROLLABLE DAILY AGENDA */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden">
          <div className="px-4 py-3 bg-gray-50 border-b border-gray-200 flex items-center justify-between text-xs font-bold uppercase tracking-wider text-gray-500">
            <span>Daily Agenda ({daysCount} Days)</span>
            <span className="font-normal normal-case text-[11px]">
              Confirmed (+Pending)
            </span>
          </div>

          <div className="max-h-[68vh] overflow-y-auto divide-y divide-gray-100">
            {buckets.map((b) => {
              const isSelected = selectedBucket?.dateIso === b.dateIso;
              const isToday = b.dateIso === todayIso;
              const { weekday, label } = formatAgendaDate(b.dateIso);

              const maleOver = Boolean(
                lodgeConfig.maleCapacity &&
                  b.maleCounted > lodgeConfig.maleCapacity
              );
              const femaleOver = Boolean(
                lodgeConfig.femaleCapacity &&
                  b.femaleCounted > lodgeConfig.femaleCapacity
              );

              return (
                <div
                  key={b.dateIso}
                  onClick={() => handleSelectDay(b.dateIso, 'all')}
                  className={`px-4 py-3 transition-colors cursor-pointer space-y-2 ${
                    isSelected
                      ? 'bg-indigo-50/70 border-l-4 border-l-indigo-600'
                      : 'hover:bg-gray-50/80 border-l-4 border-l-transparent'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-gray-900">
                        {weekday}, {label}
                      </span>
                      {isToday && (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-bold uppercase">
                          Today
                        </span>
                      )}
                    </div>

                    {/* MALE / FEMALE OVERNIGHT PILLS */}
                    <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold">
                      <span
                        className={`px-2 py-0.5 rounded-full border ${
                          maleOver
                            ? 'bg-red-50 text-red-700 border-red-300'
                            : 'bg-sky-50 text-sky-800 border-sky-200'
                        }`}
                        title={
                          lodgeConfig.maleCapacity
                            ? `Male overnight (cap: ${lodgeConfig.maleCapacity})`
                            : 'Male overnight'
                        }
                      >
                        M: {b.maleCounted}
                        {b.malePending > 0 && (
                          <span className="text-sky-600/75 font-normal">
                            {' '}
                            (+{b.malePending})
                          </span>
                        )}
                      </span>

                      <span
                        className={`px-2 py-0.5 rounded-full border ${
                          femaleOver
                            ? 'bg-red-50 text-red-700 border-red-300'
                            : 'bg-rose-50 text-rose-800 border-rose-200'
                        }`}
                        title={
                          lodgeConfig.femaleCapacity
                            ? `Female overnight (cap: ${lodgeConfig.femaleCapacity})`
                            : 'Female overnight'
                        }
                      >
                        F: {b.femaleCounted}
                        {b.femalePending > 0 && (
                          <span className="text-rose-600/75 font-normal">
                            {' '}
                            (+{b.femalePending})
                          </span>
                        )}
                      </span>
                    </div>
                  </div>

                  {/* 3 CLICKABLE MOVEMENT SUMMARY PILLS */}
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectDay(b.dateIso, 'in');
                      }}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                        isSelected && movementFilter === 'in'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                      }`}
                    >
                      <ArrowUpRight className="w-3 h-3" />
                      <span>
                        {b.arrivalsCount}
                        {b.arrivalsPending > 0 ? ` (+${b.arrivalsPending})` : ''}{' '}
                        in
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectDay(b.dateIso, 'stay');
                      }}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                        isSelected && movementFilter === 'stay'
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
                      }`}
                    >
                      <Moon className="w-3 h-3" />
                      <span>
                        {b.stayingCount}
                        {b.stayingPending > 0 ? ` (+${b.stayingPending})` : ''}{' '}
                        stay
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectDay(b.dateIso, 'out');
                      }}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                        isSelected && movementFilter === 'out'
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-white text-amber-800 border-amber-200 hover:bg-amber-50'
                      }`}
                    >
                      <ArrowDownLeft className="w-3 h-3" />
                      <span>
                        {b.departuresCount}
                        {b.departuresPending > 0
                          ? ` (+${b.departuresPending})`
                          : ''}{' '}
                        out
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* RIGHT PANE: SELECTED DAY INSPECTOR */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden">
          {selectedBucket ? (
            <>
              <div className="px-5 py-4 bg-gray-50 border-b border-gray-200 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <h3 className="text-base font-bold text-gray-900">
                      {formatAgendaDate(selectedBucket.dateIso).weekday},{' '}
                      {formatAgendaDate(selectedBucket.dateIso).label}{' '}
                      <span className="font-mono text-xs text-gray-400 font-normal ml-1">
                        ({selectedBucket.dateIso})
                      </span>
                    </h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Overnight headcount excludes same-day departures.
                    </p>
                  </div>
                </div>

                {/* FILTER TABS */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      {
                        key: 'all',
                        label: `All (${selectedBucket.entries.length})`,
                      },
                      {
                        key: 'in',
                        label: `Arrivals (${selectedBucket.arrivalsCount + selectedBucket.arrivalsPending})`,
                      },
                      {
                        key: 'stay',
                        label: `Staying (${selectedBucket.stayingCount + selectedBucket.stayingPending})`,
                      },
                      {
                        key: 'out',
                        label: `Departures (${selectedBucket.departuresCount + selectedBucket.departuresPending})`,
                      },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setMovementFilter(tab.key)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        movementFilter === tab.key
                          ? 'bg-indigo-600 text-white shadow-2xs'
                          : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-100'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-5 space-y-4">
                {renderSpaceSection(
                  'Male Space',
                  groupedEntries.male,
                  'male',
                  lodgeConfig.maleCapacity
                )}
                {renderSpaceSection(
                  'Female Space',
                  groupedEntries.female,
                  'female',
                  lodgeConfig.femaleCapacity
                )}
                {renderSpaceSection(
                  'Unassigned Sex (Review Anchor Profile)',
                  groupedEntries.unknown,
                  'unknown'
                )}
              </div>
            </>
          ) : (
            <div className="p-10 text-center text-sm text-gray-400">
              Select a date on the left to inspect occupancy.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}