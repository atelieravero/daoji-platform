'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import {
  DateAvailabilityConfig,
  isDateAvailable,
  isValidIsoDate,
  resolveAvailabilityWindow,
} from '@/lib/form-engine-utils';

interface DatePickerInputProps {
  value: string;
  locale: string;
  todayIso: string;
  availability?: DateAvailabilityConfig;
  required?: boolean;
  hasError?: boolean;
  onChange: (nextIsoDate: string) => void;
}

const WEEKDAYS_ZH = ['日', '一', '二', '三', '四', '五', '六'];
const WEEKDAYS_EN = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTHS_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getInitialYearMonth(
  value: string,
  availability: DateAvailabilityConfig | undefined,
  todayIso: string
): { year: number; month: number } {
  if (isValidIsoDate(value)) {
    const [y, m] = value.split('-').map(Number);
    return { year: y, month: m - 1 };
  }
  const { minDate } = resolveAvailabilityWindow(availability, todayIso);
  if (minDate && isValidIsoDate(todayIso) && minDate > todayIso) {
    const [y, m] = minDate.split('-').map(Number);
    return { year: y, month: m - 1 };
  }
  const [y, m] = todayIso.split('-').map(Number);
  return { year: y, month: m - 1 };
}

export default function DatePickerInput({
  value,
  locale,
  todayIso,
  availability,
  required = false,
  hasError = false,
  onChange,
}: DatePickerInputProps) {
  const isZh = locale === 'zh';
  const containerRef = useRef<HTMLDivElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [view, setView] = useState<{ year: number; month: number }>(() =>
    getInitialYearMonth(value, availability, todayIso)
  );

  // Close on outside click or Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleToggleOpen = () => {
    if (!isOpen) {
      setView(getInitialYearMonth(value, availability, todayIso));
    }
    setIsOpen((prev) => !prev);
  };

  const { minDate, maxDate } = useMemo(
    () => resolveAvailabilityWindow(availability, todayIso),
    [availability, todayIso]
  );

  // Build reasonable year selector range (tightened when availability bounds exist)
  const yearOptions = useMemo(() => {
    const todayYear = Number(todayIso.slice(0, 4)) || new Date().getFullYear();
    const minYear = minDate ? Number(minDate.slice(0, 4)) : 1920;
    const maxYear = maxDate ? Number(maxDate.slice(0, 4)) : todayYear + 10;
    const start = Math.min(minYear, view.year);
    const end = Math.max(maxYear, view.year);
    const years: number[] = [];
    for (let y = start; y <= end; y++) {
      years.push(y);
    }
    return years;
  }, [minDate, maxDate, todayIso, view.year]);

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(Date.UTC(view.year, view.month, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(view.year, view.month + 1, 0)).getUTCDate();
    const cells: Array<{ iso: string; day: number; available: boolean } | null> = [];

    for (let i = 0; i < firstWeekday; i++) {
      cells.push(null);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${view.year}-${pad2(view.month + 1)}-${pad2(d)}`;
      cells.push({
        iso,
        day: d,
        available: isDateAvailable(iso, availability, todayIso),
      });
    }
    return cells;
  }, [view.year, view.month, availability, todayIso]);

  const shiftMonth = (delta: number) => {
    setView((prev) => {
      const dt = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() };
    });
  };

  const isPrevDisabled = useMemo(() => {
    if (!minDate) return false;
    const prevLast = new Date(Date.UTC(view.year, view.month, 0));
    const prevLastIso = `${prevLast.getUTCFullYear()}-${pad2(prevLast.getUTCMonth() + 1)}-${pad2(prevLast.getUTCDate())}`;
    return prevLastIso < minDate;
  }, [minDate, view.year, view.month]);

  const isNextDisabled = useMemo(() => {
    if (!maxDate) return false;
    const nextFirst = new Date(Date.UTC(view.year, view.month + 1, 1));
    const nextFirstIso = `${nextFirst.getUTCFullYear()}-${pad2(nextFirst.getUTCMonth() + 1)}-01`;
    return nextFirstIso > maxDate;
  }, [maxDate, view.year, view.month]);

  const weekdays = isZh ? WEEKDAYS_ZH : WEEKDAYS_EN;
  const placeholder = isZh ? '請選擇日期 (YYYY-MM-DD)' : 'Select date (YYYY-MM-DD)';

  return (
    <div ref={containerRef} className="relative">
      {/* Trigger Button */}
      <div className="relative flex items-center">
        <button
          type="button"
          onClick={handleToggleOpen}
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          className={`w-full flex items-center justify-between pl-10 pr-9 py-2.5 rounded-xl border text-sm text-left transition-shadow outline-none cursor-pointer bg-surface-card ${
            hasError
              ? 'border-status-danger focus:ring-2 focus:ring-red-200'
              : isOpen
                ? 'border-primary ring-2 ring-primary/30'
                : 'border-surface-dark hover:border-primary/60 focus:ring-2 focus:ring-primary/30 focus:border-primary'
          }`}
        >
          <Calendar className="absolute left-3.5 top-3 w-4 h-4 text-ink-muted pointer-events-none" />
          <span
            className={
              value ? 'font-mono text-ink-primary font-medium' : 'text-ink-muted'
            }
          >
            {value || placeholder}
          </span>
        </button>

        {value && !required && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
            }}
            aria-label={isZh ? '清除日期' : 'Clear date'}
            className="absolute right-2.5 p-1 text-ink-muted hover:text-ink-primary rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Calendar Popover */}
      {isOpen && (
        <div
          role="dialog"
          className="absolute left-0 top-full mt-2 z-40 w-[308px] max-w-[calc(100vw-2rem)] bg-surface-card rounded-2xl border border-surface-dark shadow-xl p-4 animate-in fade-in zoom-in-95 duration-150"
        >
          {/* Month / Year Navigation */}
          <div className="flex items-center justify-between gap-1.5 mb-3">
            <button
              type="button"
              disabled={isPrevDisabled}
              onClick={() => shiftMonth(-1)}
              className="p-1.5 rounded-lg text-ink-body hover:bg-surface-cream disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
              aria-label={isZh ? '上個月' : 'Previous month'}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-1.5">
              <select
                value={view.year}
                onChange={(e) =>
                  setView((prev) => ({ ...prev, year: Number(e.target.value) }))
                }
                className="px-2 py-1 text-xs font-bold text-ink-primary bg-surface-base border border-surface-dark rounded-lg outline-none focus:border-primary cursor-pointer"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {isZh ? `${y}年` : y}
                  </option>
                ))}
              </select>

              <select
                value={view.month}
                onChange={(e) =>
                  setView((prev) => ({ ...prev, month: Number(e.target.value) }))
                }
                className="px-2 py-1 text-xs font-bold text-ink-primary bg-surface-base border border-surface-dark rounded-lg outline-none focus:border-primary cursor-pointer"
              >
                {MONTHS_EN.map((label, idx) => (
                  <option key={idx} value={idx}>
                    {isZh ? `${idx + 1}月` : label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              disabled={isNextDisabled}
              onClick={() => shiftMonth(1)}
              className="p-1.5 rounded-lg text-ink-body hover:bg-surface-cream disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
              aria-label={isZh ? '下個月' : 'Next month'}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Weekday Header */}
          <div className="grid grid-cols-7 gap-1 mb-1.5">
            {weekdays.map((wd, idx) => (
              <div
                key={idx}
                className="text-center text-[11px] font-bold text-ink-muted py-1 select-none"
              >
                {wd}
              </div>
            ))}
          </div>

          {/* Day Grid */}
          <div className="grid grid-cols-7 gap-1">
            {calendarCells.map((cell, idx) => {
              if (!cell) {
                return <div key={`empty_${idx}`} className="h-9" />;
              }
              const isSelected = cell.iso === value;
              const isToday = cell.iso === todayIso;

              return (
                <button
                  key={cell.iso}
                  type="button"
                  disabled={!cell.available}
                  onClick={() => {
                    onChange(cell.iso);
                    setIsOpen(false);
                  }}
                  className={`h-9 w-full rounded-lg text-xs font-semibold transition-colors flex items-center justify-center relative ${
                    isSelected
                      ? 'bg-primary text-white shadow-xs cursor-pointer'
                      : cell.available
                        ? isToday
                          ? 'bg-primary-soft text-primary font-bold ring-1 ring-primary-border hover:bg-primary hover:text-white cursor-pointer'
                          : 'text-ink-primary hover:bg-surface-cream cursor-pointer'
                        : 'text-ink-muted/40 line-through bg-surface-base/60 cursor-not-allowed'
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          {/* Footer: Quick Jump to Today (if available) or Clear */}
          <div className="mt-3 pt-2.5 border-t border-surface-dark/70 flex items-center justify-between text-[11px]">
            {isDateAvailable(todayIso, availability, todayIso) ? (
              <button
                type="button"
                onClick={() => {
                  onChange(todayIso);
                  setIsOpen(false);
                }}
                className="font-semibold text-primary hover:underline cursor-pointer"
              >
                {isZh ? `今天 (${todayIso})` : `Today (${todayIso})`}
              </button>
            ) : (
              <span className="text-ink-muted font-mono">
                {isZh ? `今日 ${todayIso}` : `Today ${todayIso}`}
              </span>
            )}

            {value && (
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setIsOpen(false);
                }}
                className="font-semibold text-ink-muted hover:text-ink-primary cursor-pointer"
              >
                {isZh ? '清除' : 'Clear'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}