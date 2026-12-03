// lib/lodge.ts
import {
  addDaysToIsoDate,
  isValidIsoDate,
} from '@/lib/form-engine-utils';
import type { FormStatusConfig } from '@/lib/status-inquiry';

export type LodgeSex = 'male' | 'female' | 'unknown';
export type LodgeOccupancyRole = 'in' | 'stay' | 'out';
export type LodgeStatusBucket = 'counted' | 'pending' | 'excluded';

export interface LodgeConfig {
  // Stay-level keys (read/written on each submission's status_data)
  statusKey: string;
  checkInKey: string;
  checkOutKey: string;
  countedStatuses: string[];
  pendingStatuses: string[];

  // Guest-level keys (read from the guest's single active anchor row's response)
  sexResponseKey: string;
  maleOptionValue: string;
  femaleOptionValue: string;

  // Optional soft warning thresholds in Per Day view
  maleCapacity?: number;
  femaleCapacity?: number;
}

export interface GuestAnchorProfile {
  applicantToken: string;
  displayName: string;
  mobile: string;
  sex: LodgeSex;
  anchorSubmissionId: string | null;
  anchorResponse: Record<string, any>;
  hasDuplicateAnchors: boolean;
  duplicateReason?: 'same_token' | 'same_identity';
}

export interface HydratedLodgeStay {
  id: string;
  formId: string;
  eventCode: string;
  locale: string | null;
  applicantToken: string;
  applicantSeqNum: number | null;
  createdAt: string;
  isTest: boolean;
  isProcessed: boolean;
  isArchived: boolean;

  // Anchor & guest attributes (projected at read time; never duplicated into status_data)
  isAnchorRow: boolean;
  guestType: 'new' | 'returning';
  activeReturningStayCount: number;
  profile: GuestAnchorProfile;

  // Immutable original submission payload + editable operational status_data
  response: Record<string, any>;
  statusData: Record<string, any>;

  // Operational stay fields resolved via lodge_config & status_config
  statusValue: string;
  statusBucket: LodgeStatusBucket;
  requestedCheckIn: string | null;
  requestedCheckOut: string | null;
  actualCheckIn: string | null;
  actualCheckOut: string | null;
  isCheckInAdjusted: boolean;
  isCheckOutAdjusted: boolean;
  nights: number | null;
}

export interface LodgeGuestSummary {
  applicantToken: string;
  applicantSeqNum: number | null;
  profile: GuestAnchorProfile;
  totalStays: number;
  activeStays: number;
  nextOrLatestStay: HydratedLodgeStay | null;
  stays: HydratedLodgeStay[];
}

export interface DailyOccupancyEntry {
  stay: HydratedLodgeStay;
  roles: LodgeOccupancyRole[];
}

export interface DailyOccupancyBucket {
  dateIso: string;
  maleCounted: number;
  malePending: number;
  femaleCounted: number;
  femalePending: number;
  unknownCounted: number;
  unknownPending: number;
  arrivalsCount: number;
  arrivalsPending: number;
  stayingCount: number;
  stayingPending: number;
  departuresCount: number;
  departuresPending: number;
  entries: DailyOccupancyEntry[];
}

export interface LodgeAuditLogItem {
  id: string;
  operation: string;
  old_values: Record<string, any> | null;
  new_values: Record<string, any> | null;
  actor_name: string;
  actor_email: string;
  created_at: string;
}

export function normalizeLodgeConfig(raw: any): LodgeConfig {
  const obj = raw && typeof raw === 'object' ? raw : {};

  const parseStringArray = (val: unknown, fallback: string[]): string[] => {
    if (!Array.isArray(val)) return fallback;
    return val.map((v) => String(v || '').trim()).filter(Boolean);
  };

  const parseCapacity = (val: unknown): number | undefined => {
    if (val === '' || val === null || val === undefined) return undefined;
    const num = Number(val);
    return Number.isFinite(num) && num > 0 ? Math.floor(num) : undefined;
  };

  return {
    statusKey: typeof obj.statusKey === 'string' ? obj.statusKey.trim() : '',
    checkInKey: typeof obj.checkInKey === 'string' ? obj.checkInKey.trim() : '',
    checkOutKey:
      typeof obj.checkOutKey === 'string' ? obj.checkOutKey.trim() : '',
    countedStatuses: parseStringArray(obj.countedStatuses, []),
    pendingStatuses: parseStringArray(obj.pendingStatuses, []),
    sexResponseKey:
      typeof obj.sexResponseKey === 'string' ? obj.sexResponseKey.trim() : '',
    maleOptionValue:
      typeof obj.maleOptionValue === 'string' ? obj.maleOptionValue.trim() : '',
    femaleOptionValue:
      typeof obj.femaleOptionValue === 'string'
        ? obj.femaleOptionValue.trim()
        : '',
    maleCapacity: parseCapacity(obj.maleCapacity),
    femaleCapacity: parseCapacity(obj.femaleCapacity),
  };
}

export function isLodgeConfigComplete(cfg: LodgeConfig): boolean {
  return Boolean(
    cfg.statusKey &&
      cfg.checkInKey &&
      cfg.checkOutKey &&
      cfg.countedStatuses.length > 0
  );
}

/**
 * Pure UTC-midnight difference in whole days (endIso - startIso).
 */
export function diffIsoDays(
  startIso: string | null | undefined,
  endIso: string | null | undefined
): number | null {
  if (!isValidIsoDate(startIso) || !isValidIsoDate(endIso)) return null;
  const [y1, m1, d1] = startIso.split('-').map(Number);
  const [y2, m2, d2] = endIso.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86_400_000);
}

function resolveSex(
  rawVal: unknown,
  cfg: LodgeConfig
): LodgeSex {
  if (rawVal === null || rawVal === undefined) return 'unknown';
  const str = String(rawVal).trim().toLowerCase();
  if (!str) return 'unknown';
  if (cfg.maleOptionValue && str === cfg.maleOptionValue.toLowerCase()) {
    return 'male';
  }
  if (cfg.femaleOptionValue && str === cfg.femaleOptionValue.toLowerCase()) {
    return 'female';
  }
  return 'unknown';
}

function resolveStatusBucket(
  statusValue: string,
  cfg: LodgeConfig
): LodgeStatusBucket {
  if (!statusValue) return 'excluded';
  if (cfg.countedStatuses.includes(statusValue)) return 'counted';
  if (cfg.pendingStatuses.includes(statusValue)) return 'pending';
  return 'excluded';
}

function cleanIsoOrNull(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return isValidIsoDate(trimmed) ? trimmed : null;
}

/**
 * Hydrates raw submissions with read-time GuestAnchorProfiles and resolved operational stay dates.
 * Real and test submissions are partitioned when building anchor maps so test data never pollutes real guests.
 */
export function hydrateLodgeStays(params: {
  submissions: any[];
  formSchema: any;
  statusConfig: FormStatusConfig;
  lodgeConfig: LodgeConfig;
}): HydratedLodgeStay[] {
  const { submissions, formSchema, statusConfig, lodgeConfig } = params;
  const fields: any[] = Array.isArray(formSchema?.fields)
    ? formSchema.fields
    : [];

  const nameFieldKey = fields.find((f) => f.is_identity_name)?.dataKey || '';
  const phoneFieldKey = fields.find((f) => f.is_identity_phone)?.dataKey || '';

  const statusField = statusConfig.fields.find(
    (f) => f.key === lodgeConfig.statusKey
  );
  const checkInField = statusConfig.fields.find(
    (f) => f.key === lodgeConfig.checkInKey
  );
  const checkOutField = statusConfig.fields.find(
    (f) => f.key === lodgeConfig.checkOutKey
  );

  const reqCheckInKey = checkInField?.initFromResponseKey || '';
  const reqCheckOutKey = checkOutField?.initFromResponseKey || '';

  // Partition anchor resolution by environment (`real` vs `test`)
  const buildAnchorLookup = (rows: any[]) => {
    const anchorRowsByToken = new Map<string, any[]>();
    const activeTokensByIdentity = new Map<string, Set<string>>();
    const activeReturningCounts = new Map<string, number>();

    for (const sub of rows) {
      const token = String(sub.applicant_token || '').trim();
      if (!token || sub.is_archived) continue;

      const isAnchor = Boolean(
        sub.applicant_name && String(sub.applicant_name).trim() !== ''
      );

      if (isAnchor) {
        const list = anchorRowsByToken.get(token) || [];
        list.push(sub);
        anchorRowsByToken.set(token, list);

        const canonicalIdentity = `${String(sub.applicant_name).trim()}::${String(sub.applicant_phone_suffix || '').trim()}`;
        const tokenSet =
          activeTokensByIdentity.get(canonicalIdentity) || new Set<string>();
        tokenSet.add(token);
        activeTokensByIdentity.set(canonicalIdentity, tokenSet);
      } else {
        activeReturningCounts.set(
          token,
          (activeReturningCounts.get(token) || 0) + 1
        );
      }
    }

    const profileByToken = new Map<string, GuestAnchorProfile>();

    for (const [token, anchors] of anchorRowsByToken.entries()) {
      // Pick the newest active anchor row if duplicates exist
      const sortedAnchors = [...anchors].sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
      const primary = sortedAnchors[0];
      const resp =
        primary.response && typeof primary.response === 'object'
          ? primary.response
          : {};

      const canonicalIdentity = `${String(primary.applicant_name).trim()}::${String(primary.applicant_phone_suffix || '').trim()}`;
      const sharedIdentityTokens =
        activeTokensByIdentity.get(canonicalIdentity);

      const sameTokenDup = anchors.length > 1;
      const sameIdentityDup = Boolean(
        sharedIdentityTokens && sharedIdentityTokens.size > 1
      );

      const displayName =
        (nameFieldKey && resp[nameFieldKey]
          ? String(resp[nameFieldKey]).trim()
          : '') ||
        String(primary.applicant_name || '').trim() ||
        token;

      const mobile =
        (phoneFieldKey && resp[phoneFieldKey]
          ? String(resp[phoneFieldKey]).trim()
          : '') ||
        String(primary.applicant_phone_suffix || '').trim() ||
        '';

      const sex = lodgeConfig.sexResponseKey
        ? resolveSex(resp[lodgeConfig.sexResponseKey], lodgeConfig)
        : 'unknown';

      profileByToken.set(token, {
        applicantToken: token,
        displayName,
        mobile,
        sex,
        anchorSubmissionId: primary.id,
        anchorResponse: resp,
        hasDuplicateAnchors: sameTokenDup || sameIdentityDup,
        duplicateReason: sameTokenDup
          ? 'same_token'
          : sameIdentityDup
            ? 'same_identity'
            : undefined,
      });
    }

    return { profileByToken, activeReturningCounts };
  };

  const realLookup = buildAnchorLookup(submissions.filter((s) => !s.is_test));
  const testLookup = buildAnchorLookup(submissions.filter((s) => s.is_test));

  return submissions.map((sub) => {
    const token = String(sub.applicant_token || '').trim();
    const isTest = Boolean(sub.is_test);
    const lookup = isTest ? testLookup : realLookup;

    const resp =
      sub.response && typeof sub.response === 'object' ? sub.response : {};
    const statusData =
      sub.status_data && typeof sub.status_data === 'object'
        ? sub.status_data
        : {};

    const isAnchorRow = Boolean(
      sub.applicant_name && String(sub.applicant_name).trim() !== ''
    );

    const fallbackProfile: GuestAnchorProfile = {
      applicantToken: token,
      displayName:
        (nameFieldKey && resp[nameFieldKey]
          ? String(resp[nameFieldKey]).trim()
          : '') ||
        String(sub.applicant_name || '').trim() ||
        token ||
        'Unknown Guest',
      mobile:
        (phoneFieldKey && resp[phoneFieldKey]
          ? String(resp[phoneFieldKey]).trim()
          : '') ||
        String(sub.applicant_phone_suffix || '').trim() ||
        '',
      sex: lodgeConfig.sexResponseKey
        ? resolveSex(resp[lodgeConfig.sexResponseKey], lodgeConfig)
        : 'unknown',
      anchorSubmissionId: isAnchorRow ? sub.id : null,
      anchorResponse: isAnchorRow ? resp : {},
      hasDuplicateAnchors: false,
    };

    const profile = lookup.profileByToken.get(token) || fallbackProfile;

    const requestedCheckIn = reqCheckInKey
      ? cleanIsoOrNull(resp[reqCheckInKey])
      : null;
    const requestedCheckOut = reqCheckOutKey
      ? cleanIsoOrNull(resp[reqCheckOutKey])
      : null;

    const statusCheckIn = lodgeConfig.checkInKey
      ? cleanIsoOrNull(statusData[lodgeConfig.checkInKey])
      : null;
    const statusCheckOut = lodgeConfig.checkOutKey
      ? cleanIsoOrNull(statusData[lodgeConfig.checkOutKey])
      : null;

    const actualCheckIn = statusCheckIn || requestedCheckIn;
    const actualCheckOut = statusCheckOut || requestedCheckOut;

    const isCheckInAdjusted = Boolean(
      requestedCheckIn && statusCheckIn && statusCheckIn !== requestedCheckIn
    );
    const isCheckOutAdjusted = Boolean(
      requestedCheckOut &&
        statusCheckOut &&
        statusCheckOut !== requestedCheckOut
    );

    const rawNights = diffIsoDays(actualCheckIn, actualCheckOut);
    const nights = rawNights !== null && rawNights > 0 ? rawNights : null;

    const rawStatus = lodgeConfig.statusKey
      ? statusData[lodgeConfig.statusKey]
      : '';
    const statusValue =
      rawStatus !== undefined &&
      rawStatus !== null &&
      String(rawStatus).trim() !== ''
        ? String(rawStatus).trim()
        : statusField?.defaultValue?.trim() || '';

    return {
      id: sub.id,
      formId: sub.form_id,
      eventCode: sub.event_code,
      locale: sub.locale ?? null,
      applicantToken: token,
      applicantSeqNum: sub.applicant_seq_num ?? null,
      createdAt: sub.created_at,
      isTest,
      isProcessed: Boolean(sub.is_processed),
      isArchived: Boolean(sub.is_archived),
      isAnchorRow,
      guestType: isAnchorRow ? 'new' : 'returning',
      activeReturningStayCount:
        isAnchorRow && !sub.is_archived
          ? lookup.activeReturningCounts.get(token) || 0
          : 0,
      profile,
      response: resp,
      statusData,
      statusValue,
      statusBucket: resolveStatusBucket(statusValue, lodgeConfig),
      requestedCheckIn,
      requestedCheckOut,
      actualCheckIn,
      actualCheckOut,
      isCheckInAdjusted,
      isCheckOutAdjusted,
      nights,
    };
  });
}

/**
 * Exact Per-Day Occupancy Aggregator:
 * - Arrivals (D):   actualCheckIn === D
 * - Staying (D):    actualCheckIn <= D && actualCheckOut > D (includes arrivals, excludes departures)
 * - Departures (D): actualCheckOut === D
 * Primary counts include `countedStatuses`; `pendingStatuses` surface as muted (+N) indicators.
 */
export function computeDailyOccupancy(params: {
  stays: HydratedLodgeStay[];
  startDateIso: string;
  daysCount: number;
  includeTest?: boolean;
}): DailyOccupancyBucket[] {
  const { stays, startDateIso, daysCount, includeTest = false } = params;
  if (!isValidIsoDate(startDateIso) || daysCount <= 0) return [];

  const eligibleStays = stays.filter((s) => {
    if (s.isArchived) return false;
    if (!includeTest && s.isTest) return false;
    if (s.statusBucket === 'excluded') return false;
    if (!s.actualCheckIn || !s.actualCheckOut) return false;
    return s.actualCheckOut >= s.actualCheckIn;
  });

  const buckets: DailyOccupancyBucket[] = [];

  for (let i = 0; i < daysCount; i++) {
    const dateIso = addDaysToIsoDate(startDateIso, i);
    const bucket: DailyOccupancyBucket = {
      dateIso,
      maleCounted: 0,
      malePending: 0,
      femaleCounted: 0,
      femalePending: 0,
      unknownCounted: 0,
      unknownPending: 0,
      arrivalsCount: 0,
      arrivalsPending: 0,
      stayingCount: 0,
      stayingPending: 0,
      departuresCount: 0,
      departuresPending: 0,
      entries: [],
    };

    for (const stay of eligibleStays) {
      const ci = stay.actualCheckIn!;
      const co = stay.actualCheckOut!;
      const isArrival = ci === dateIso;
      const isStaying = ci <= dateIso && co > dateIso;
      const isDeparture = co === dateIso;

      if (!isArrival && !isStaying && !isDeparture) continue;

      const roles: LodgeOccupancyRole[] = [];
      if (isArrival) roles.push('in');
      if (isStaying) roles.push('stay');
      if (isDeparture) roles.push('out');

      bucket.entries.push({ stay, roles });

      const isCounted = stay.statusBucket === 'counted';

      if (isArrival) {
        if (isCounted) bucket.arrivalsCount += 1;
        else bucket.arrivalsPending += 1;
      }

      if (isStaying) {
        if (isCounted) {
          bucket.stayingCount += 1;
          if (stay.profile.sex === 'male') bucket.maleCounted += 1;
          else if (stay.profile.sex === 'female') bucket.femaleCounted += 1;
          else bucket.unknownCounted += 1;
        } else {
          bucket.stayingPending += 1;
          if (stay.profile.sex === 'male') bucket.malePending += 1;
          else if (stay.profile.sex === 'female') bucket.femalePending += 1;
          else bucket.unknownPending += 1;
        }
      }

      if (isDeparture) {
        if (isCounted) bucket.departuresCount += 1;
        else bucket.departuresPending += 1;
      }
    }

    buckets.push(bucket);
  }

  return buckets;
}

/**
 * Groups stays into a 1-row-per-guest directory keyed by applicant_token.
 */
export function buildLodgeGuestDirectory(params: {
  stays: HydratedLodgeStay[];
  todayIso: string;
  includeTest?: boolean;
  includeArchived?: boolean;
}): LodgeGuestSummary[] {
  const {
    stays,
    todayIso,
    includeTest = false,
    includeArchived = false,
  } = params;

  const map = new Map<string, HydratedLodgeStay[]>();

  for (const stay of stays) {
    if (!includeTest && stay.isTest) continue;
    if (!includeArchived && stay.isArchived) continue;
    const key = stay.applicantToken || stay.id;
    const list = map.get(key) || [];
    list.push(stay);
    map.set(key, list);
  }

  const summaries: LodgeGuestSummary[] = [];

  for (const [token, guestStays] of map.entries()) {
    const sorted = [...guestStays].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    const active = sorted.filter((s) => !s.isArchived);
    const upcoming = active
      .filter((s) => s.actualCheckOut && s.actualCheckOut >= todayIso)
      .sort((a, b) =>
        (a.actualCheckIn || '9999-99-99').localeCompare(
          b.actualCheckIn || '9999-99-99'
        )
      );

    const anchorStay = sorted.find((s) => s.isAnchorRow && !s.isArchived);
    const primary = anchorStay || sorted[0];

    summaries.push({
      applicantToken: token,
      applicantSeqNum: primary.applicantSeqNum,
      profile: primary.profile,
      totalStays: sorted.length,
      activeStays: active.length,
      nextOrLatestStay: upcoming[0] || active[0] || sorted[0] || null,
      stays: sorted,
    });
  }

  return summaries.sort((a, b) => {
    const aTime = a.stays[0] ? new Date(a.stays[0].createdAt).getTime() : 0;
    const bTime = b.stays[0] ? new Date(b.stays[0].createdAt).getTime() : 0;
    return bTime - aTime;
  });
}

/**
 * Formats an ISO YYYY-MM-DD date as a short readable label (e.g. "Dec 14").
 */
export function formatShortCalendarDate(isoDate: string | null): string {
  if (!isValidIsoDate(isoDate)) return '—';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}