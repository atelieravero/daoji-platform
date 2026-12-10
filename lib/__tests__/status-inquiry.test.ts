import { describe, it, expect } from 'vitest';
import {
  buildInitialStatusData,
  normalizeStatusConfig,
  type FormStatusConfig,
} from '@/lib/status-inquiry';

describe('normalizeStatusConfig', () => {
  it('returns safe defaults when input is null, undefined, or non-object', () => {
    expect(normalizeStatusConfig(null)).toEqual({
      enabled: false,
      historyLimit: 1,
      introZh: '',
      introEn: '',
      fields: [],
    });
    expect(normalizeStatusConfig('invalid')).toEqual({
      enabled: false,
      historyLimit: 1,
      introZh: '',
      introEn: '',
      fields: [],
    });
  });

  it('clamps historyLimit between 1 and 20 and normalizes field types, keys, and tones', () => {
    const low = normalizeStatusConfig({ enabled: true, historyLimit: 0, fields: [] });
    expect(low.historyLimit).toBe(1);

    const high = normalizeStatusConfig({ enabled: true, historyLimit: 50, fields: [] });
    expect(high.historyLimit).toBe(20);

    const normalized = normalizeStatusConfig({
      enabled: 1,
      historyLimit: 3.8,
      introZh: '查詢說明',
      fields: [
        {
          key: ' approval ',
          type: 'unknown_type',
          labelZh: '審批',
          labelEn: 'Approval',
          defaultValue: 'pending',
          options: [
            { value: ' pending ', labelZh: '待審核', labelEn: 'Pending', tone: 'bogus_tone' },
            { value: 'approved', labelZh: '已批准', labelEn: 'Approved', tone: 'success' },
          ],
        },
        {
          id: 'custom_id',
          key: 'actual_check_in',
          type: 'date',
          labelZh: '入住日期',
          labelEn: 'Check-In',
          initFromResponseKey: ' arr_date ',
        },
      ],
    });

    expect(normalized.enabled).toBe(true);
    expect(normalized.historyLimit).toBe(3);
    expect(normalized.introEn).toBe('');
    expect(normalized.fields).toHaveLength(2);
    expect(normalized.fields[0]).toMatchObject({
      id: 'sf_0',
      key: 'approval',
      type: 'select',
      defaultValue: 'pending',
    });
    expect(normalized.fields[0].options[0].value).toBe('pending');
    expect(normalized.fields[0].options[0].tone).toBe('neutral');
    expect(normalized.fields[0].options[1].tone).toBe('success');
    expect(normalized.fields[1]).toMatchObject({
      id: 'custom_id',
      key: 'actual_check_in',
      type: 'date',
      initFromResponseKey: 'arr_date',
      options: [],
    });
  });
});

describe('buildInitialStatusData', () => {
  const config: FormStatusConfig = {
    enabled: true,
    historyLimit: 3,
    fields: [
      {
        id: 'sf_1',
        key: 'approval',
        type: 'select',
        labelZh: '審批',
        labelEn: 'Approval',
        defaultValue: 'pending',
        initFromResponseKey: 'override_status',
        options: [],
      },
      {
        id: 'sf_2',
        key: 'actual_check_in',
        type: 'date',
        labelZh: '入住',
        labelEn: 'Check-In',
        defaultValue: '2026-01-01', // non-select defaultValue must not auto-populate
        initFromResponseKey: 'arr_date',
        options: [],
      },
      {
        id: 'sf_3',
        key: 'tags_summary',
        type: 'text',
        labelZh: '備註',
        labelEn: 'Notes',
        initFromResponseKey: 'prefs',
        options: [],
      },
      {
        id: 'sf_blank',
        key: '',
        type: 'select',
        labelZh: '空鍵',
        labelEn: 'Blank',
        defaultValue: 'ignored',
        options: [],
      },
    ],
  };

  it('copies initFromResponseKey answers and falls back to select defaultValue only when absent', () => {
    const initial = buildInitialStatusData(config, {
      arr_date: ' 2026-12-10 ',
      prefs: ['quiet', 'vegetarian'],
    });

    expect(initial).toEqual({
      approval: 'pending',
      actual_check_in: '2026-12-10',
      tags_summary: 'quiet, vegetarian',
    });
  });

  it('prefers non-blank initFromResponseKey over select defaultValue and skips blank/non-select defaults', () => {
    const initial = buildInitialStatusData(config, {
      override_status: 'approved',
      arr_date: '   ',
      prefs: null,
    });

    expect(initial).toEqual({
      approval: 'approved',
    });
  });

  it('handles null or undefined answers gracefully', () => {
    expect(buildInitialStatusData(config, null)).toEqual({
      approval: 'pending',
    });
  });
});
