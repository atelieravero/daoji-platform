'use client';

import React from 'react';
import { Calendar, ShieldAlert, Plus, Trash2 } from 'lucide-react';
import type {
  DateAvailabilityBound,
  DateAvailabilityConfig,
  DateBoundRef,
  DateExclusionRange,
  DatePredicate,
  DateRuleGroup,
} from '@/lib/form-engine-utils';
import type { FormField } from './QuestionCanvasItem';

interface DateRulesInspectorProps {
  availability?: DateAvailabilityConfig;
  validation?: DateRuleGroup[];
  otherDateFields: FormField[];
  disabled?: boolean;
  onChangeAvailability: (next: DateAvailabilityConfig | undefined) => void;
  onChangeValidation: (next: DateRuleGroup[] | undefined) => void;
}

const OP_OPTIONS: { value: DatePredicate['op']; label: string }[] = [
  { value: '>', label: 'After (>)' },
  { value: '>=', label: 'On or after (>=)' },
  { value: '<', label: 'Before (<)' },
  { value: '<=', label: 'On or before (<=)' },
];

const WEEKDAY_BUTTONS = [
  { day: 0, label: 'Sun' },
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
];

function cleanAvailability(
  cfg: DateAvailabilityConfig
): DateAvailabilityConfig | undefined {
  const next: DateAvailabilityConfig = {};
  if (cfg.min) next.min = cfg.min;
  if (cfg.max) next.max = cfg.max;
  if (cfg.excludedRanges && cfg.excludedRanges.length > 0) {
    next.excludedRanges = cfg.excludedRanges;
  }
  if (cfg.excludedWeekdays && cfg.excludedWeekdays.length > 0) {
    next.excludedWeekdays = cfg.excludedWeekdays;
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

export default function DateRulesInspector({
  availability,
  validation = [],
  otherDateFields,
  disabled = false,
  onChangeAvailability,
  onChangeValidation,
}: DateRulesInspectorProps) {
  const avail = availability || {};

  // ---- TYPE 1: PICKER AVAILABILITY HANDLERS ----
  const updateAvail = (patch: Partial<DateAvailabilityConfig>) => {
    if (disabled) return;
    onChangeAvailability(cleanAvailability({ ...avail, ...patch }));
  };

  const renderBoundControl = (
    which: 'min' | 'max',
    label: string,
    bound: DateAvailabilityBound | undefined
  ) => {
    const mode = bound ? bound.kind : 'none';
    return (
      <div className="space-y-1.5">
        <label className="block text-[11px] font-bold text-gray-700">
          {label}
        </label>
        <div className="grid grid-cols-12 gap-1.5 items-center">
          <select
            disabled={disabled}
            value={mode}
            onChange={(e) => {
              const nextMode = e.target.value;
              if (nextMode === 'none') {
                updateAvail({ [which]: undefined });
              } else if (nextMode === 'today') {
                updateAvail({
                  [which]: { kind: 'today', offsetDays: which === 'min' ? 0 : 90 },
                });
              } else {
                updateAvail({ [which]: { kind: 'fixed', date: '' } });
              }
            }}
            className="col-span-6 px-2 py-1.5 text-[11px] bg-white border border-gray-300 rounded-lg text-gray-800 disabled:bg-gray-100"
          >
            <option value="none">No Limit</option>
            <option value="today">Today (Event TZ) ± days</option>
            <option value="fixed">Fixed Date</option>
          </select>

          {bound?.kind === 'today' && (
            <div className="col-span-6 flex items-center gap-1 text-[11px] text-gray-600">
              <span>±</span>
              <input
                type="number"
                disabled={disabled}
                value={bound.offsetDays ?? 0}
                onChange={(e) =>
                  updateAvail({
                    [which]: {
                      kind: 'today',
                      offsetDays: parseInt(e.target.value || '0', 10) || 0,
                    },
                  })
                }
                className="w-full px-2 py-1.5 bg-white border border-gray-300 rounded-lg font-mono text-gray-900 disabled:bg-gray-100"
              />
              <span>d</span>
            </div>
          )}

          {bound?.kind === 'fixed' && (
            <input
              type="date"
              disabled={disabled}
              value={bound.date || ''}
              onChange={(e) =>
                updateAvail({
                  [which]: { kind: 'fixed', date: e.target.value },
                })
              }
              className="col-span-6 px-2 py-1.5 text-[11px] bg-white border border-gray-300 rounded-lg font-mono text-gray-900 disabled:bg-gray-100"
            />
          )}
        </div>
      </div>
    );
  };

  const handleAddExclusion = () => {
    if (disabled) return;
    const next: DateExclusionRange = {
      id: `excl_${Date.now()}`,
      start: '',
      end: '',
    };
    updateAvail({ excludedRanges: [...(avail.excludedRanges || []), next] });
  };

  const updateExclusion = (id: string, patch: Partial<DateExclusionRange>) => {
    if (disabled) return;
    updateAvail({
      excludedRanges: (avail.excludedRanges || []).map((r) =>
        r.id === id ? { ...r, ...patch } : r
      ),
    });
  };

  const removeExclusion = (id: string) => {
    if (disabled) return;
    updateAvail({
      excludedRanges: (avail.excludedRanges || []).filter((r) => r.id !== id),
    });
  };

  const toggleWeekday = (day: number) => {
    if (disabled) return;
    const current = avail.excludedWeekdays || [];
    const next = current.includes(day)
      ? current.filter((d) => d !== day)
      : [...current, day].sort((a, b) => a - b);
    updateAvail({ excludedWeekdays: next });
  };

  // ---- TYPE 2: PARAMETER VALIDATION HANDLERS (OPTION B) ----
  const handleAddGroup = () => {
    if (disabled) return;
    const defaultRef: DateBoundRef =
      otherDateFields.length > 0
        ? { kind: 'field', dataKey: otherDateFields[0].dataKey, offsetDays: 0 }
        : { kind: 'today', offsetDays: 0 };

    const newGroup: DateRuleGroup = {
      id: `dval_${Date.now()}`,
      match: 'all',
      predicates: [{ op: '>', ref: defaultRef }],
      errorZh: '',
      errorEn: '',
    };
    onChangeValidation([...validation, newGroup]);
  };

  const updateGroup = (groupId: string, patch: Partial<DateRuleGroup>) => {
    if (disabled) return;
    onChangeValidation(
      validation.map((g) => (g.id === groupId ? { ...g, ...patch } : g))
    );
  };

  const removeGroup = (groupId: string) => {
    if (disabled) return;
    const next = validation.filter((g) => g.id !== groupId);
    onChangeValidation(next.length > 0 ? next : undefined);
  };

  const addPredicate = (groupId: string) => {
    if (disabled) return;
    const target = validation.find((g) => g.id === groupId);
    if (!target) return;
    const defaultRef: DateBoundRef =
      otherDateFields.length > 0
        ? { kind: 'field', dataKey: otherDateFields[0].dataKey, offsetDays: 8 }
        : { kind: 'today', offsetDays: 0 };
    updateGroup(groupId, {
      predicates: [...target.predicates, { op: '<', ref: defaultRef }],
    });
  };

  const updatePredicate = (
    groupId: string,
    predIndex: number,
    patch: Partial<DatePredicate>
  ) => {
    if (disabled) return;
    const target = validation.find((g) => g.id === groupId);
    if (!target) return;
    updateGroup(groupId, {
      predicates: target.predicates.map((p, idx) =>
        idx === predIndex ? { ...p, ...patch } : p
      ),
    });
  };

  const removePredicate = (groupId: string, predIndex: number) => {
    if (disabled) return;
    const target = validation.find((g) => g.id === groupId);
    if (!target) return;
    const nextPreds = target.predicates.filter((_, idx) => idx !== predIndex);
    if (nextPreds.length === 0) removeGroup(groupId);
    else updateGroup(groupId, { predicates: nextPreds });
  };

  const switchRefKind = (
    groupId: string,
    predIndex: number,
    kind: DateBoundRef['kind']
  ) => {
    let nextRef: DateBoundRef;
    if (kind === 'today') {
      nextRef = { kind: 'today', offsetDays: 0 };
    } else if (kind === 'fixed') {
      nextRef = { kind: 'fixed', date: '' };
    } else {
      nextRef = {
        kind: 'field',
        dataKey: otherDateFields[0]?.dataKey || '',
        offsetDays: 0,
      };
    }
    updatePredicate(groupId, predIndex, { ref: nextRef });
  };

  return (
    <div className="space-y-4">
      {/* PANEL 1: PICKER AVAILABILITY */}
      <div className="p-4 bg-teal-50/50 border border-teal-200/80 rounded-xl space-y-3.5">
        <div className="flex items-center gap-1.5">
          <Calendar className="w-4 h-4 text-teal-700" />
          <span className="text-xs font-bold text-teal-950 uppercase tracking-wider">
            1. Selectable Dates (Picker Availability)
          </span>
        </div>
        <p className="text-[11px] text-teal-900/75 leading-relaxed">
          Controls which dates can be clicked in the calendar (evaluated strictly in the linked event&apos;s timezone).
        </p>

        {renderBoundControl('min', 'Earliest Selectable Date (Min)', avail.min)}
        {renderBoundControl('max', 'Latest Selectable Date (Max)', avail.max)}

        {/* Excluded Dates / Closed Ranges */}
        <div className="space-y-2 pt-2 border-t border-teal-200/60">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-gray-700">
              Excluded Dates / Closed Windows
            </span>
            {!disabled && (
              <button
                type="button"
                onClick={handleAddExclusion}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white hover:bg-teal-100/60 text-teal-800 border border-teal-300 text-[11px] font-semibold cursor-pointer"
              >
                <Plus className="w-3 h-3" /> Add Exclusion
              </button>
            )}
          </div>

          {(avail.excludedRanges || []).length === 0 ? (
            <p className="text-[11px] text-gray-400 italic">
              No blackout dates configured.
            </p>
          ) : (
            <div className="space-y-2">
              {(avail.excludedRanges || []).map((range) => (
                <div
                  key={range.id}
                  className="grid grid-cols-12 gap-1.5 items-center bg-white p-2 rounded-lg border border-teal-200"
                >
                  <input
                    type="date"
                    disabled={disabled}
                    value={range.start}
                    onChange={(e) =>
                      updateExclusion(range.id, {
                        start: e.target.value,
                        end: range.end || e.target.value,
                      })
                    }
                    className="col-span-5 px-1.5 py-1 text-[11px] font-mono border border-gray-300 rounded-md text-gray-900 disabled:bg-gray-100"
                  />
                  <span className="col-span-1 text-center text-[11px] text-gray-400">
                    to
                  </span>
                  <input
                    type="date"
                    disabled={disabled}
                    value={range.end}
                    min={range.start || undefined}
                    onChange={(e) =>
                      updateExclusion(range.id, { end: e.target.value })
                    }
                    className="col-span-5 px-1.5 py-1 text-[11px] font-mono border border-gray-300 rounded-md text-gray-900 disabled:bg-gray-100"
                  />
                  {!disabled && (
                    <button
                      type="button"
                      onClick={() => removeExclusion(range.id)}
                      className="col-span-1 flex justify-center text-gray-400 hover:text-red-600 cursor-pointer"
                      title="Remove exclusion"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Excluded Weekdays */}
        <div className="space-y-1.5 pt-2 border-t border-teal-200/60">
          <span className="block text-[11px] font-bold text-gray-700">
            Disabled Days of Week (Optional)
          </span>
          <div className="grid grid-cols-7 gap-1">
            {WEEKDAY_BUTTONS.map(({ day, label }) => {
              const active = (avail.excludedWeekdays || []).includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  disabled={disabled}
                  onClick={() => toggleWeekday(day)}
                  className={`py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                    disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                  } ${
                    active
                      ? 'bg-red-50 text-red-700 border-red-300 line-through'
                      : 'bg-white text-gray-600 border-gray-200 hover:border-teal-300'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* PANEL 2: PARAMETER VALIDATION RULES (OPTION B) */}
      <div className="p-4 bg-indigo-50/40 border border-indigo-200/80 rounded-xl space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 text-indigo-700" />
            <span className="text-xs font-bold text-indigo-950 uppercase tracking-wider">
              2. Parameter Validation Rules
            </span>
          </div>
          {!disabled && (
            <button
              type="button"
              onClick={handleAddGroup}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-100/60 text-indigo-800 border border-indigo-300 text-[11px] font-semibold cursor-pointer"
            >
              <Plus className="w-3 h-3" /> Add Rule Group
            </button>
          )}
        </div>
        <p className="text-[11px] text-indigo-900/75 leading-relaxed">
          Validates this date against other date fields (e.g. <code className="font-mono">dep_date &gt; arr_date</code> AND <code className="font-mono">&lt; arr_date + 8d</code>). Failing rules show an inline error and disable Submit.
        </p>

        {validation.length === 0 ? (
          <p className="text-xs text-indigo-900/50 italic py-1">
            No cross-field validation rules configured.
          </p>
        ) : (
          <div className="space-y-3">
            {validation.map((group, gIdx) => (
              <div
                key={group.id}
                className="p-3 bg-white rounded-xl border border-indigo-200 space-y-2.5 shadow-2xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-gray-500">
                      Rule {gIdx + 1}
                    </span>
                    <select
                      disabled={disabled}
                      value={group.match}
                      onChange={(e) =>
                        updateGroup(group.id, {
                          match: e.target.value as 'all' | 'any',
                        })
                      }
                      className="px-2 py-0.5 text-[11px] font-semibold bg-gray-50 border border-gray-300 rounded-md text-gray-800 disabled:opacity-60"
                    >
                      <option value="all">Match ALL (AND)</option>
                      <option value="any">Match ANY (OR)</option>
                    </select>
                  </div>

                  {!disabled && (
                    <button
                      type="button"
                      onClick={() => removeGroup(group.id)}
                      className="p-1 text-gray-400 hover:text-red-600 cursor-pointer"
                      title="Delete Rule Group"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Clauses */}
                <div className="space-y-2">
                  {group.predicates.map((pred, pIdx) => (
                    <div
                      key={pIdx}
                      className="p-2.5 bg-gray-50 rounded-lg border border-gray-200 space-y-2"
                    >
                      <div className="grid grid-cols-12 gap-1.5 items-center">
                        <select
                          disabled={disabled}
                          value={pred.op}
                          onChange={(e) =>
                            updatePredicate(group.id, pIdx, {
                              op: e.target.value as DatePredicate['op'],
                            })
                          }
                          className="col-span-5 px-2 py-1 text-[11px] bg-white border border-gray-300 rounded-md text-gray-800"
                        >
                          {OP_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>

                        <select
                          disabled={disabled}
                          value={pred.ref.kind}
                          onChange={(e) =>
                            switchRefKind(
                              group.id,
                              pIdx,
                              e.target.value as DateBoundRef['kind']
                            )
                          }
                          className="col-span-6 px-2 py-1 text-[11px] bg-white border border-gray-300 rounded-md text-gray-800"
                        >
                          <option
                            value="field"
                            disabled={otherDateFields.length === 0}
                          >
                            Date Field ± days
                          </option>
                          <option value="today">Today (Event TZ) ± days</option>
                          <option value="fixed">Fixed Date</option>
                        </select>

                        {!disabled && (
                          <button
                            type="button"
                            onClick={() => removePredicate(group.id, pIdx)}
                            className="col-span-1 flex justify-center text-gray-400 hover:text-red-600 cursor-pointer"
                            title="Remove Condition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {pred.ref.kind === 'today' && (
                        <div className="flex items-center gap-2 text-[11px] text-gray-600">
                          <span>Offset (days):</span>
                          <input
                            type="number"
                            disabled={disabled}
                            value={pred.ref.offsetDays ?? 0}
                            onChange={(e) =>
                              updatePredicate(group.id, pIdx, {
                                ref: {
                                  kind: 'today',
                                  offsetDays:
                                    parseInt(e.target.value || '0', 10) || 0,
                                },
                              })
                            }
                            className="w-24 px-2 py-1 bg-white border border-gray-300 rounded-md font-mono text-gray-900"
                          />
                        </div>
                      )}

                      {pred.ref.kind === 'fixed' && (
                        <input
                          type="date"
                          disabled={disabled}
                          value={pred.ref.date || ''}
                          onChange={(e) =>
                            updatePredicate(group.id, pIdx, {
                              ref: { kind: 'fixed', date: e.target.value },
                            })
                          }
                          className="w-full px-2 py-1 text-[11px] bg-white border border-gray-300 rounded-md font-mono text-gray-900"
                        />
                      )}

                      {pred.ref.kind === 'field' && (
                        <div className="grid grid-cols-12 gap-2 items-center">
                          <select
                            disabled={disabled}
                            value={pred.ref.dataKey || ''}
                            onChange={(e) =>
                              updatePredicate(group.id, pIdx, {
                                ref: {
                                  kind: 'field',
                                  dataKey: e.target.value,
                                  offsetDays:
                                    pred.ref.kind === 'field'
                                      ? pred.ref.offsetDays ?? 0
                                      : 0,
                                },
                              })
                            }
                            className="col-span-7 px-2 py-1 text-[11px] font-mono bg-white border border-gray-300 rounded-md text-gray-900"
                          >
                            <option value="">-- Select Date Field --</option>
                            {otherDateFields.map((df) => (
                              <option key={df.id} value={df.dataKey}>
                                {df.dataKey} ({df.labelZh || df.labelEn})
                              </option>
                            ))}
                          </select>
                          <div className="col-span-5 flex items-center gap-1 text-[11px] text-gray-600">
                            <span>±</span>
                            <input
                              type="number"
                              disabled={disabled}
                              value={pred.ref.offsetDays ?? 0}
                              onChange={(e) =>
                                updatePredicate(group.id, pIdx, {
                                  ref: {
                                    kind: 'field',
                                    dataKey:
                                      pred.ref.kind === 'field'
                                        ? pred.ref.dataKey
                                        : '',
                                    offsetDays:
                                      parseInt(e.target.value || '0', 10) || 0,
                                  },
                                })
                              }
                              className="w-full px-2 py-1 bg-white border border-gray-300 rounded-md font-mono text-gray-900"
                            />
                            <span>d</span>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {!disabled && (
                  <button
                    type="button"
                    onClick={() => addPredicate(group.id)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Add Condition
                  </button>
                )}

                {/* Bilingual Custom Errors */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-gray-100">
                  <input
                    type="text"
                    disabled={disabled}
                    value={group.errorZh || ''}
                    onChange={(e) =>
                      updateGroup(group.id, { errorZh: e.target.value })
                    }
                    placeholder="錯誤提示 (中文)，例如：退房日期須在入住後 1–7 天內"
                    className="px-2.5 py-1.5 text-[11px] bg-white border border-gray-300 rounded-lg text-gray-900"
                  />
                  <input
                    type="text"
                    disabled={disabled}
                    value={group.errorEn || ''}
                    onChange={(e) =>
                      updateGroup(group.id, { errorEn: e.target.value })
                    }
                    placeholder="Error message (EN), e.g. Stay must be 1–7 nights"
                    className="px-2.5 py-1.5 text-[11px] bg-white border border-gray-300 rounded-lg text-gray-900"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}