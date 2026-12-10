import { describe, it, expect } from 'vitest';
import {
  computeDailyOccupancy,
  hydrateLodgeStays,
  type LodgeConfig,
} from '@/lib/lodge';
import type { FormStatusConfig } from '@/lib/status-inquiry';

const formSchema = {
  fields: [
    { dataKey: 'full_name', type: 'text', is_identity_name: true },
    { dataKey: 'mobile', type: 'mobile', is_identity_phone: true },
    { dataKey: 'sex', type: 'radio' },
    { dataKey: 'arr_date', type: 'date' },
    { dataKey: 'dep_date', type: 'date' },
  ],
};

const statusConfig: FormStatusConfig = {
  enabled: true,
  historyLimit: 3,
  fields: [
    {
      id: 'sf_approval',
      key: 'approval',
      type: 'select',
      labelZh: '審批狀態',
      labelEn: 'Approval',
      defaultValue: 'pending',
      options: [
        { value: 'pending', labelZh: '待審核', labelEn: 'Pending', tone: 'warning' },
        { value: 'approved', labelZh: '已批准', labelEn: 'Approved', tone: 'success' },
        { value: 'cancelled', labelZh: '已取消', labelEn: 'Cancelled', tone: 'danger' },
      ],
    },
    {
      id: 'sf_ci',
      key: 'actual_check_in',
      type: 'date',
      labelZh: '實際入住',
      labelEn: 'Check-In',
      initFromResponseKey: 'arr_date',
      options: [],
    },
    {
      id: 'sf_co',
      key: 'actual_check_out',
      type: 'date',
      labelZh: '實際離營',
      labelEn: 'Check-Out',
      initFromResponseKey: 'dep_date',
      options: [],
    },
  ],
};

const lodgeConfig: LodgeConfig = {
  statusKey: 'approval',
  checkInKey: 'actual_check_in',
  checkOutKey: 'actual_check_out',
  countedStatuses: ['approved'],
  pendingStatuses: ['pending'],
  sexResponseKey: 'sex',
  maleOptionValue: 'male',
  femaleOptionValue: 'female',
};

describe('hydrateLodgeStays', () => {
  it('partitions real vs test anchors so test records never pollute real returning stays', () => {
    const submissions = [
      {
        id: 'test-anchor',
        form_id: 'f1',
        event_code: 'STAY',
        applicant_token: 'STAY-1111-2222',
        applicant_seq_num: 1,
        applicant_name: 'testguest',
        applicant_phone_suffix: '99998888',
        created_at: '2026-12-01T08:00:00Z',
        is_test: true,
        is_processed: false,
        is_archived: false,
        response: { full_name: 'Test Guest', mobile: '85299998888', sex: 'female' },
        status_data: { approval: 'approved', actual_check_in: '2026-12-10', actual_check_out: '2026-12-12' },
      },
      {
        id: 'real-anchor',
        form_id: 'f1',
        event_code: 'STAY',
        applicant_token: 'STAY-1111-2222',
        applicant_seq_num: 2,
        applicant_name: 'realguest',
        applicant_phone_suffix: '12345678',
        created_at: '2026-12-02T08:00:00Z',
        is_test: false,
        is_processed: false,
        is_archived: false,
        response: {
          full_name: 'Real Guest',
          mobile: '85212345678',
          sex: 'male',
          arr_date: '2026-12-10',
          dep_date: '2026-12-13',
        },
        status_data: {
          approval: 'approved',
          actual_check_in: '2026-12-11', // adjusted from requested
          actual_check_out: '2026-12-13',
        },
      },
      {
        id: 'real-returning',
        form_id: 'f1',
        event_code: 'STAY',
        applicant_token: 'STAY-1111-2222',
        applicant_seq_num: 2,
        applicant_name: null,
        applicant_phone_suffix: null,
        created_at: '2026-12-05T08:00:00Z',
        is_test: false,
        is_processed: false,
        is_archived: false,
        response: { arr_date: '2026-12-20', dep_date: '2026-12-22' },
        status_data: { actual_check_in: '2026-12-20', actual_check_out: '2026-12-22' },
      },
    ];

    const stays = hydrateLodgeStays({ submissions, formSchema, statusConfig, lodgeConfig });
    const realAnchor = stays.find((s) => s.id === 'real-anchor')!;
    const realReturning = stays.find((s) => s.id === 'real-returning')!;
    const testAnchor = stays.find((s) => s.id === 'test-anchor')!;

    expect(testAnchor.profile.displayName).toBe('Test Guest');
    expect(testAnchor.profile.sex).toBe('female');

    expect(realAnchor.guestType).toBe('new');
    expect(realAnchor.activeReturningStayCount).toBe(1);
    expect(realAnchor.isCheckInAdjusted).toBe(true);
    expect(realAnchor.isCheckOutAdjusted).toBe(false);
    expect(realAnchor.nights).toBe(2);

    // Returning stay inherits real anchor profile (not test anchor) & default status
    expect(realReturning.guestType).toBe('returning');
    expect(realReturning.profile.displayName).toBe('Real Guest');
    expect(realReturning.profile.sex).toBe('male');
    expect(realReturning.profile.anchorSubmissionId).toBe('real-anchor');
    expect(realReturning.statusValue).toBe('pending');
    expect(realReturning.statusBucket).toBe('pending');
  });

  it('flags duplicate active anchors for both same_token and same_identity', () => {
    const submissions = [
      // Duplicate active anchors sharing the same token
      {
        id: 'dup-tok-1',
        form_id: 'f1',
        event_code: 'STAY',
        applicant_token: 'STAY-3333-4444',
        applicant_name: 'alice',
        applicant_phone_suffix: '11111111',
        created_at: '2026-12-01T08:00:00Z',
        is_test: false,
        is_archived: false,
        response: { full_name: 'Alice', sex: 'female' },
        status_data: {},
      },
      {
        id: 'dup-tok-2',
        form_id: 'f1',
        event_code: 'STAY',
        applicant_token: 'STAY-3333-4444',
        applicant_name: 'alice',
        applicant_phone_suffix: '11111111',
        created_at: '2026-12-02T08:00:00Z',
        is_test: false,
        is_archived: false,
        response: { full_name: 'Alice Newer', sex: 'female' },
        status_data: {},
      },
      // Duplicate active anchors sharing the same canonical identity across two tokens
      {
        id: 'dup-id-1',
        form_id: 'f1',
        event_code: 'STAY',
        applicant_token: 'STAY-5555-6666',
        applicant_name: 'bob',
        applicant_phone_suffix: '22222222',
        created_at: '2026-12-01T08:00:00Z',
        is_test: false,
        is_archived: false,
        response: { full_name: 'Bob', sex: 'male' },
        status_data: {},
      },
      {
        id: 'dup-id-2',
        form_id: 'f1',
        event_code: 'STAY',
        applicant_token: 'STAY-7777-8888',
        applicant_name: 'bob',
        applicant_phone_suffix: '22222222',
        created_at: '2026-12-03T08:00:00Z',
        is_test: false,
        is_archived: false,
        response: { full_name: 'Bob Second', sex: 'male' },
        status_data: {},
      },
    ];

    const stays = hydrateLodgeStays({ submissions, formSchema, statusConfig, lodgeConfig });

    const alice = stays.find((s) => s.id === 'dup-tok-1')!;
    expect(alice.profile.hasDuplicateAnchors).toBe(true);
    expect(alice.profile.duplicateReason).toBe('same_token');
    expect(alice.profile.anchorSubmissionId).toBe('dup-tok-2'); // newest anchor wins

    const bob1 = stays.find((s) => s.id === 'dup-id-1')!;
    const bob2 = stays.find((s) => s.id === 'dup-id-2')!;
    expect(bob1.profile.hasDuplicateAnchors).toBe(true);
    expect(bob1.profile.duplicateReason).toBe('same_identity');
    expect(bob2.profile.hasDuplicateAnchors).toBe(true);
    expect(bob2.profile.duplicateReason).toBe('same_identity');
  });
});

describe('computeDailyOccupancy', () => {
  it('computes Arrivals, Staying (excluding departures), Departures, and counted vs pending buckets', () => {
    const submissions = [
      // Approved Male: Dec 10 -> Dec 13 (3 nights)
      {
        id: 's-approved-male',
        form_id: 'f1',
        event_code: 'STAY',
        applicant_token: 'STAY-0001-0001',
        applicant_name: 'maleone',
        applicant_phone_suffix: '00000001',
        created_at: '2026-12-01T00:00:00Z',
        is_test: false,
        is_archived: false,
        response: { full_name: 'Male One', sex: 'male' },
        status_data: {
          approval: 'approved',
          actual_check_in: '2026-12-10',
          actual_check_out: '2026-12-13',
        },
      },
      // Pending Female: Dec 11 -> Dec 12 (1 night)
      {
        id: 's-pending-female',
        form_id: 'f1',
        event_code: 'STAY',
        applicant_token: 'STAY-0002-0002',
        applicant_name: 'femaleone',
        applicant_phone_suffix: '00000002',
        created_at: '2026-12-02T00:00:00Z',
        is_test: false,
        is_archived: false,
        response: { full_name: 'Female One', sex: 'female' },
        status_data: {
          approval: 'pending',
          actual_check_in: '2026-12-11',
          actual_check_out: '2026-12-12',
        },
      },
      // Cancelled (excluded)
      {
        id: 's-cancelled',
        form_id: 'f1',
        event_code: 'STAY',
        applicant_token: 'STAY-0003-0003',
        applicant_name: 'cancelled',
        applicant_phone_suffix: '00000003',
        created_at: '2026-12-03T00:00:00Z',
        is_test: false,
        is_archived: false,
        response: { full_name: 'Cancelled Guest', sex: 'male' },
        status_data: {
          approval: 'cancelled',
          actual_check_in: '2026-12-10',
          actual_check_out: '2026-12-13',
        },
      },
      // Archived (excluded)
      {
        id: 's-archived',
        form_id: 'f1',
        event_code: 'STAY',
        applicant_token: 'STAY-0004-0004',
        applicant_name: 'archived',
        applicant_phone_suffix: '00000004',
        created_at: '2026-12-04T00:00:00Z',
        is_test: false,
        is_archived: true,
        response: { full_name: 'Archived Guest', sex: 'female' },
        status_data: {
          approval: 'approved',
          actual_check_in: '2026-12-10',
          actual_check_out: '2026-12-13',
        },
      },
      // Test stay (excluded unless includeTest: true)
      {
        id: 's-test',
        form_id: 'f1',
        event_code: 'STAY',
        applicant_token: 'STAY-0005-0005',
        applicant_name: 'teststay',
        applicant_phone_suffix: '00000005',
        created_at: '2026-12-05T00:00:00Z',
        is_test: true,
        is_archived: false,
        response: { full_name: 'Test Stay', sex: 'male' },
        status_data: {
          approval: 'approved',
          actual_check_in: '2026-12-10',
          actual_check_out: '2026-12-11',
        },
      },
    ];

    const stays = hydrateLodgeStays({ submissions, formSchema, statusConfig, lodgeConfig });
    const buckets = computeDailyOccupancy({
      stays,
      startDateIso: '2026-12-10',
      daysCount: 4,
    });

    expect(buckets).toHaveLength(4);

    // Dec 10: Male arrives and stays
    expect(buckets[0]).toMatchObject({
      dateIso: '2026-12-10',
      arrivalsCount: 1,
      arrivalsPending: 0,
      stayingCount: 1,
      stayingPending: 0,
      departuresCount: 0,
      departuresPending: 0,
      maleCounted: 1,
      femalePending: 0,
    });
    expect(buckets[0].entries[0].roles).toEqual(['in', 'stay']);

    // Dec 11: Male staying; Pending Female arrives and stays
    expect(buckets[1]).toMatchObject({
      dateIso: '2026-12-11',
      arrivalsCount: 0,
      arrivalsPending: 1,
      stayingCount: 1,
      stayingPending: 1,
      departuresCount: 0,
      departuresPending: 0,
      maleCounted: 1,
      femalePending: 1,
    });

    // Dec 12: Male staying; Pending Female departs (excluded from stayingPending)
    expect(buckets[2]).toMatchObject({
      dateIso: '2026-12-12',
      arrivalsCount: 0,
      arrivalsPending: 0,
      stayingCount: 1,
      stayingPending: 0,
      departuresCount: 0,
      departuresPending: 1,
      maleCounted: 1,
      femalePending: 0,
    });

    // Dec 13: Male departs (excluded from stayingCount)
    expect(buckets[3]).toMatchObject({
      dateIso: '2026-12-13',
      arrivalsCount: 0,
      stayingCount: 0,
      departuresCount: 1,
      maleCounted: 0,
    });
    expect(buckets[3].entries[0].roles).toEqual(['out']);

    // Including test rows adds the test stay on Dec 10
    const withTest = computeDailyOccupancy({
      stays,
      startDateIso: '2026-12-10',
      daysCount: 1,
      includeTest: true,
    });
    expect(withTest[0].maleCounted).toBe(2);
    expect(withTest[0].arrivalsCount).toBe(2);
  });
});
