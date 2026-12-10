import { describe, it, expect } from 'vitest';
import {
  evaluateDateValidation,
  getTodayIsoInTimeZone,
  interpolateSuccessText,
  isDateAvailable,
  type DateAvailabilityConfig,
  type DateRuleGroup,
} from '@/lib/form-engine-utils';

describe('getTodayIsoInTimeZone', () => {
  it('computes calendar date strictly in the target IANA timezone across midnight boundaries', () => {
    // 2026-05-10 16:30 UTC -> 2026-05-11 00:30 in Asia/Hong_Kong, 2026-05-10 09:30 in America/Los_Angeles
    const utcMoment = new Date('2026-05-10T16:30:00.000Z');

    expect(getTodayIsoInTimeZone('Asia/Hong_Kong', utcMoment)).toBe('2026-05-11');
    expect(getTodayIsoInTimeZone('America/Los_Angeles', utcMoment)).toBe('2026-05-10');
    expect(getTodayIsoInTimeZone('UTC', utcMoment)).toBe('2026-05-10');
  });

  it('falls back to Asia/Hong_Kong when given an empty or invalid timezone', () => {
    const utcMoment = new Date('2026-05-10T16:30:00.000Z');

    expect(getTodayIsoInTimeZone('', utcMoment)).toBe('2026-05-11');
    expect(getTodayIsoInTimeZone('Mars/Olympus_Mons', utcMoment)).toBe('2026-05-11');
  });
});

describe('isDateAvailable (Type 1 availability)', () => {
  const todayIso = '2026-05-10'; // Sunday

  it('rejects malformed or impossible ISO dates and allows valid dates when unconfigured', () => {
    expect(isDateAvailable('2026-02-30', undefined, todayIso)).toBe(false);
    expect(isDateAvailable('10/05/2026', undefined, todayIso)).toBe(false);
    expect(isDateAvailable('2026-05-15', undefined, todayIso)).toBe(true);
  });

  it('enforces relative today ± N and fixed min/max bounds', () => {
    const relativeCfg: DateAvailabilityConfig = {
      min: { kind: 'today', offsetDays: 3 }, // 2026-05-13
      max: { kind: 'today', offsetDays: 10 }, // 2026-05-20
    };

    expect(isDateAvailable('2026-05-12', relativeCfg, todayIso)).toBe(false);
    expect(isDateAvailable('2026-05-13', relativeCfg, todayIso)).toBe(true);
    expect(isDateAvailable('2026-05-20', relativeCfg, todayIso)).toBe(true);
    expect(isDateAvailable('2026-05-21', relativeCfg, todayIso)).toBe(false);

    const fixedCfg: DateAvailabilityConfig = {
      min: { kind: 'fixed', date: '2026-06-01' },
      max: { kind: 'fixed', date: '2026-06-15' },
    };

    expect(isDateAvailable('2026-05-31', fixedCfg, todayIso)).toBe(false);
    expect(isDateAvailable('2026-06-01', fixedCfg, todayIso)).toBe(true);
    expect(isDateAvailable('2026-06-16', fixedCfg, todayIso)).toBe(false);
  });

  it('blocks single-day, multi-day, and reversed blackout ranges', () => {
    const cfg: DateAvailabilityConfig = {
      excludedRanges: [
        { id: 'r1', start: '2026-05-15', end: '2026-05-15' },
        { id: 'r2', start: '2026-05-20', end: '2026-05-22' },
        { id: 'r3', start: '2026-05-28', end: '2026-05-26' }, // reversed bounds
      ],
    };

    expect(isDateAvailable('2026-05-14', cfg, todayIso)).toBe(true);
    expect(isDateAvailable('2026-05-15', cfg, todayIso)).toBe(false);
    expect(isDateAvailable('2026-05-20', cfg, todayIso)).toBe(false);
    expect(isDateAvailable('2026-05-21', cfg, todayIso)).toBe(false);
    expect(isDateAvailable('2026-05-22', cfg, todayIso)).toBe(false);
    expect(isDateAvailable('2026-05-23', cfg, todayIso)).toBe(true);
    expect(isDateAvailable('2026-05-27', cfg, todayIso)).toBe(false);
  });

  it('blocks excluded weekdays (0 = Sun .. 6 = Sat)', () => {
    const cfg: DateAvailabilityConfig = {
      excludedWeekdays: [0, 6], // Sunday & Saturday
    };

    expect(isDateAvailable('2026-05-09', cfg, todayIso)).toBe(false); // Sat
    expect(isDateAvailable('2026-05-10', cfg, todayIso)).toBe(false); // Sun
    expect(isDateAvailable('2026-05-11', cfg, todayIso)).toBe(true); // Mon
  });
});

describe('evaluateDateValidation (Type 2 validation)', () => {
  const todayIso = '2026-05-10';

  const stayWindowRules: DateRuleGroup[] = [
    {
      id: 'stay-length',
      match: 'all',
      predicates: [
        { op: '>', ref: { kind: 'field', dataKey: 'arr_date', offsetDays: 0 } },
        { op: '<', ref: { kind: 'field', dataKey: 'arr_date', offsetDays: 8 } },
      ],
      errorZh: '住宿天數須為 1 至 7 晚。',
      errorEn: 'Stay must be between 1 and 7 nights.',
    },
  ];

  it('enforces AND (match: all) cross-field predicates and returns bilingual errors on failure', () => {
    // 1 night and 7 nights pass
    expect(
      evaluateDateValidation('2026-05-16', stayWindowRules, { arr_date: '2026-05-15' }, todayIso)
    ).toEqual({ valid: true });
    expect(
      evaluateDateValidation('2026-05-22', stayWindowRules, { arr_date: '2026-05-15' }, todayIso)
    ).toEqual({ valid: true });

    // Same-day departure fails (> arr_date)
    const sameDay = evaluateDateValidation(
      '2026-05-15',
      stayWindowRules,
      { arr_date: '2026-05-15' },
      todayIso
    );
    expect(sameDay.valid).toBe(false);
    expect(sameDay.reason).toBe('validation_rule');
    expect(sameDay.errorEn).toBe('Stay must be between 1 and 7 nights.');

    // 8 nights fails (< arr_date + 8)
    const tooLong = evaluateDateValidation(
      '2026-05-23',
      stayWindowRules,
      { arr_date: '2026-05-15' },
      todayIso
    );
    expect(tooLong.valid).toBe(false);
    expect(tooLong.reason).toBe('validation_rule');
  });

  it('enforces OR (match: any) groups and supplies fallback messages when omitted', () => {
    const anyRules: DateRuleGroup[] = [
      {
        id: 'window-or',
        match: 'any',
        predicates: [
          { op: '<=', ref: { kind: 'fixed', date: '2026-05-12' } },
          { op: '>=', ref: { kind: 'today', offsetDays: 10 } }, // 2026-05-20
        ],
      },
    ];

    expect(evaluateDateValidation('2026-05-12', anyRules, {}, todayIso).valid).toBe(true);
    expect(evaluateDateValidation('2026-05-20', anyRules, {}, todayIso).valid).toBe(true);

    const middle = evaluateDateValidation('2026-05-15', anyRules, {}, todayIso);
    expect(middle.valid).toBe(false);
    expect(middle.reason).toBe('validation_rule');
    expect(middle.errorZh).toBeTruthy();
    expect(middle.errorEn).toBeTruthy();
  });

  it('gracefully skips blank values and predicates referencing blank fields', () => {
    expect(
      evaluateDateValidation('', stayWindowRules, { arr_date: '2026-05-15' }, todayIso)
    ).toEqual({ valid: true });

    expect(
      evaluateDateValidation('2026-05-20', stayWindowRules, { arr_date: '' }, todayIso)
    ).toEqual({ valid: true });

    expect(evaluateDateValidation('2026-05-20', stayWindowRules, {}, todayIso)).toEqual({
      valid: true,
    });
  });

  it('rejects non-ISO formatted values', () => {
    const res = evaluateDateValidation('not-a-date', stayWindowRules, {}, todayIso);
    expect(res.valid).toBe(false);
    expect(res.reason).toBe('invalid_format');
  });
});

describe('interpolateSuccessText', () => {
  const fields = [
    { dataKey: 'full_name', type: 'text' },
    { dataKey: 'notes', type: 'textarea' },
    { dataKey: 'nights', type: 'number' },
    {
      dataKey: 'sex',
      type: 'radio',
      options: [
        { value: 'male', labelZh: '男眾', labelEn: 'Male' },
        { value: 'female', labelZh: '女眾', labelEn: 'Female' },
      ],
    },
    {
      dataKey: 'meals',
      type: 'checkbox',
      options: [
        { value: 'breakfast', labelZh: '早齋', labelEn: 'Breakfast' },
        { value: 'lunch', labelZh: '午齋', labelEn: 'Lunch' },
      ],
    },
    { dataKey: 'arr_date', type: 'date' },
    { dataKey: 'arr_time', type: 'time' },
    { dataKey: 'passport_file', type: 'file' },
    { dataKey: 'banner_info', type: 'info' },
  ];

  const response = {
    full_name: 'Chan Tai Man',
    notes: 'Line 1\nLine 2',
    nights: 3,
    sex: 'male',
    meals: ['breakfast', 'lunch'],
    arr_date: '5/6/2026',
    arr_time: '9:5',
    passport_file: 'submissions/real/id.pdf',
  };

  it('formats supported field types per locale and preserves {{TOKEN_BOX}}', () => {
    const template =
      'Hi {{full_name}} ({{sex}}), {{arr_date}} {{arr_time}}, {{nights}}n, {{meals}}, {{notes}} {{TOKEN_BOX}}';

    expect(interpolateSuccessText(template, fields, response, 'zh')).toBe(
      'Hi Chan Tai Man (男眾), 2026-06-05 09:05, 3n, 早齋、午齋, Line 1 Line 2 {{TOKEN_BOX}}'
    );

    expect(interpolateSuccessText(template, fields, response, 'en')).toBe(
      'Hi Chan Tai Man (Male), 2026-06-05 09:05, 3n, Breakfast, Lunch, Line 1 Line 2 {{TOKEN_BOX}}'
    );
  });

  it('renders blank valid keys as empty string and keeps unknown/unsupported keys literal', () => {
    const template = 'Note:[{{notes}}] Unknown:{{missing_key}} File:{{passport_file}} Info:{{banner_info}}';

    expect(interpolateSuccessText(template, fields, { notes: '' }, 'en')).toBe(
      'Note:[] Unknown:{{missing_key}} File:{{passport_file}} Info:{{banner_info}}'
    );
  });

  it('escapes HTML and Markdown syntax when escapeForMarkdown is enabled', () => {
    const res = interpolateSuccessText(
      'Welcome {{full_name}}',
      fields,
      { full_name: '*Admin* <script>' },
      'en',
      { escapeForMarkdown: true }
    );

    expect(res).toBe('Welcome \\*Admin\\* &lt;script&gt;');
  });
});
