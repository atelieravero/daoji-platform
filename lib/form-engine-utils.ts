export const parseMobileString = (raw: string) => {
  const digits = raw.replace(/\D/g, '');
  let ccLength = 0;
  if (['1', '7'].includes(digits.substring(0, 1))) ccLength = 1;
  else if (/^(2[07]|3[0-469]|4[013-9]|5[1-8]|6[0-6]|8[1246]|9[0-58])/.test(digits)) ccLength = 2;
  else if (digits.length >= 3) ccLength = 3;
  else ccLength = digits.length;
  return { digits, ccLength };
};

export const formatPhoneDisplay = (raw: string) => {
  if (!raw) return '';
  const { digits, ccLength } = parseMobileString(raw);
  if (digits.length === 0) return '';
  if (digits.length <= ccLength) return digits;
  const cc = digits.substring(0, ccLength);
  const rest = digits.substring(ccLength);
  return cc + ' ' + rest;
};

/**
 * Strictly extracts up to 8 numeric digits (0-9) from a raw or prefixed token string.
 */
export const extractTokenDigits = (raw: string, eventCode?: string) => {
  if (!raw) return '';
  const upper = raw.trim().toUpperCase();
  const prefix = eventCode ? `${eventCode.toUpperCase()}-` : '';
  const body = prefix && upper.startsWith(prefix) ? upper.slice(prefix.length) : upper;
  return body.replace(/\D/g, '').slice(0, 8);
};

/**
 * Formats an 8-digit token body with a readability hyphen (e.g., "1234-5678").
 */
export const formatTokenBodyDisplay = (raw: string, eventCode?: string) => {
  const digits = extractTokenDigits(raw, eventCode);
  if (digits.length > 4) {
    return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  }
  return digits;
};

/**
 * Assembles the full canonical token [EVENT_CODE]-DDDD-DDDD.
 */
export const buildFullToken = (eventCode: string, rawBody: string) => {
  const digits = extractTokenDigits(rawBody, eventCode);
  if (!digits) return '';
  if (digits.length > 4) {
    return `${eventCode}-${digits.slice(0, 4)}-${digits.slice(4)}`;
  }
  return `${eventCode}-${digits}`;
};

/**
 * Evaluates field visibility based on conditional rules and active answers.
 */
export const shouldShowField = (field: any, activeAnswers: Record<string, any>): boolean => {
  if (!field.condition || !field.condition.rules || field.condition.rules.length === 0) return true;
  const { match, rules } = field.condition;

  const normalize = (val: any): any => {
    if (typeof val !== 'string') return val;
    const s = val.trim();
    const dmyMatch = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (dmyMatch) {
      const [, d, m, y] = dmyMatch;
      return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    }
    return s;
  };

  const isStrictNumeric = (val: any): boolean => {
    if (typeof val === 'number') return !isNaN(val);
    if (typeof val !== 'string') return false;
    const trimmed = val.trim();
    if (trimmed === '') return false;
    return !isNaN(Number(trimmed));
  };

  const evaluations = rules.map((rule: any) => {
    const dependentVal = activeAnswers[rule.dependsOn];
    const isEmpty =
      dependentVal === undefined ||
      dependentVal === null ||
      dependentVal === '' ||
      (Array.isArray(dependentVal) && dependentVal.length === 0);

    if (rule.operator === 'is_blank') return isEmpty;
    if (rule.operator === 'is_not_blank') return !isEmpty;

    if (isEmpty) return false;

    const normDependentVal = Array.isArray(dependentVal) ? dependentVal.map(normalize) : normalize(dependentVal);
    const normRuleVal = normalize(rule.value);

    switch (rule.operator) {
      case 'greater_than': {
        if (isStrictNumeric(normDependentVal) && isStrictNumeric(normRuleVal)) {
          return Number(normDependentVal) > Number(normRuleVal);
        }
        return normDependentVal > normRuleVal;
      }

      case 'less_than': {
        if (isStrictNumeric(normDependentVal) && isStrictNumeric(normRuleVal)) {
          return Number(normDependentVal) < Number(normRuleVal);
        }
        return normDependentVal < normRuleVal;
      }

      case 'within_range': {
        const [startStr, endStr] = String(normRuleVal)
          .split('..')
          .map((s: string) => normalize(s.trim()));
        if (!startStr || !endStr) return false;
        if (isStrictNumeric(normDependentVal) && isStrictNumeric(startStr) && isStrictNumeric(endStr)) {
          const num = Number(normDependentVal);
          return num >= Number(startStr) && num <= Number(endStr);
        }
        return normDependentVal >= startStr && normDependentVal <= endStr;
      }

      case 'not_within_range': {
        const [startStr, endStr] = String(normRuleVal)
          .split('..')
          .map((s: string) => normalize(s.trim()));
        if (!startStr || !endStr) return true;
        if (isStrictNumeric(normDependentVal) && isStrictNumeric(startStr) && isStrictNumeric(endStr)) {
          const num = Number(normDependentVal);
          return num < Number(startStr) || num > Number(endStr);
        }
        return normDependentVal < startStr || normDependentVal > endStr;
      }

      case 'equals': {
        if (Array.isArray(normDependentVal)) {
          return (
            normDependentVal.length === 1 &&
            (isStrictNumeric(normDependentVal[0]) && isStrictNumeric(normRuleVal)
              ? Number(normDependentVal[0]) === Number(normRuleVal)
              : normDependentVal[0] === normRuleVal)
          );
        }
        if (isStrictNumeric(normDependentVal) && isStrictNumeric(normRuleVal)) {
          return Number(normDependentVal) === Number(normRuleVal);
        }
        return normDependentVal === normRuleVal;
      }

      case 'not_equals': {
        if (Array.isArray(normDependentVal)) {
          return (
            normDependentVal.length !== 1 ||
            (isStrictNumeric(normDependentVal[0]) && isStrictNumeric(normRuleVal)
              ? Number(normDependentVal[0]) !== Number(normRuleVal)
              : normDependentVal[0] !== normRuleVal)
          );
        }
        if (isStrictNumeric(normDependentVal) && isStrictNumeric(normRuleVal)) {
          return Number(normDependentVal) !== Number(normRuleVal);
        }
        return normDependentVal !== normRuleVal;
      }

      case 'contains':
        return Array.isArray(normDependentVal)
          ? normDependentVal.includes(normRuleVal)
          : typeof normDependentVal === 'string'
          ? normDependentVal.toLowerCase().includes(String(normRuleVal).toLowerCase())
          : false;

      case 'not_contains':
        return Array.isArray(normDependentVal)
          ? !normDependentVal.includes(normRuleVal)
          : typeof normDependentVal === 'string'
          ? !normDependentVal.toLowerCase().includes(String(normRuleVal).toLowerCase())
          : false;

      case 'is_one_of': {
        const allowed = (
          Array.isArray(rule.value) ? rule.value : typeof rule.value === 'string' ? rule.value.split(',') : []
        ).map((v: string) => normalize(v.trim()));
        return Array.isArray(normDependentVal)
          ? normDependentVal.some((val: string) => allowed.includes(val))
          : allowed.includes(normDependentVal);
      }

      case 'is_not_one_of': {
        const disallowed = (
          Array.isArray(rule.value) ? rule.value : typeof rule.value === 'string' ? rule.value.split(',') : []
        ).map((v: string) => normalize(v.trim()));
        return Array.isArray(normDependentVal)
          ? !normDependentVal.some((val: string) => disallowed.includes(val))
          : !disallowed.includes(normDependentVal);
      }

      default:
        return true;
    }
  });

  return match === 'OR' ? evaluations.some(Boolean) : evaluations.every(Boolean);
};

export const SUPPORTED_SUCCESS_VARIABLE_TYPES = new Set([
  'text',
  'number',
  'email',
  'mobile',
  'date',
  'time',
  'select',
  'radio',
  'checkbox',
  'textarea',
  'applicant_token',
]);

/**
 * Escapes HTML and inline Markdown control characters so user-entered text
 * renders as literal inline text inside MarkdownRenderer.
 */
function escapeInlineMarkdownText(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/([\\*_~`\[\]])/g, '\\$1');
}

/**
 * Formats a single field's stored answer into an inline display string.
 * Returns null if the field is unsupported, or '' if the answer is blank.
 */
export function formatFieldAnswerInline(
  field: any,
  rawVal: any,
  locale: string
): string | null {
  if (!field || !SUPPORTED_SUCCESS_VARIABLE_TYPES.has(field.type)) {
    return null;
  }

  // Valid key, but blank / unanswered -> output empty string
  if (
    rawVal === undefined ||
    rawVal === null ||
    rawVal === '' ||
    (Array.isArray(rawVal) && rawVal.length === 0)
  ) {
    return '';
  }

  const isZh = locale === 'zh';

  switch (field.type) {
    case 'select':
    case 'radio': {
      const strVal = String(rawVal);
      const matchedOpt = (field.options || []).find(
        (opt: any) => String(opt.value) === strVal
      );
      if (matchedOpt) {
        return (
          (isZh
            ? matchedOpt.labelZh || matchedOpt.labelEn || matchedOpt.value
            : matchedOpt.labelEn || matchedOpt.labelZh || matchedOpt.value) || ''
        );
      }
      return strVal;
    }

    case 'checkbox': {
      const values = Array.isArray(rawVal) ? rawVal : [rawVal];
      const labels = values
        .map((v) => {
          const strVal = String(v);
          const matchedOpt = (field.options || []).find(
            (opt: any) => String(opt.value) === strVal
          );
          if (matchedOpt) {
            return (
              (isZh
                ? matchedOpt.labelZh || matchedOpt.labelEn || matchedOpt.value
                : matchedOpt.labelEn || matchedOpt.labelZh || matchedOpt.value) || ''
            );
          }
          return strVal;
        })
        .filter(Boolean);
      return labels.join(isZh ? '、' : ', ');
    }

    case 'date': {
      const s = String(rawVal).trim();
      // Already yyyy-mm-dd
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
      // Convert dd/mm/yyyy or dd-mm-yyyy -> yyyy-mm-dd
      const dmyMatch = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
      if (dmyMatch) {
        const [, d, m, y] = dmyMatch;
        return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
      }
      // ISO string fallback
      if (/^\d{4}-\d{2}-\d{2}T/.test(s)) return s.slice(0, 10);
      return s;
    }

    case 'time': {
      const s = String(rawVal).trim();
      const timeMatch = s.match(/^(\d{1,2}):(\d{1,2})/);
      if (timeMatch) {
        const [, h, m] = timeMatch;
        return `${h.padStart(2, '0')}:${m.padStart(2, '0')}`;
      }
      return s;
    }

    case 'number': {
      return String(rawVal).trim();
    }

    default: {
      // text, textarea, email, mobile, applicant_token -> single-line inline string
      return String(rawVal).replace(/\r?\n+/g, ' ').trim();
    }
  }
}

/**
 * Interpolates {{dataKey}} placeholders in a template string using the DB response.
 * - Preserves {{TOKEN_BOX}} untouched.
 * - Unknown or unsupported keys output {{dataKey}} literally.
 * - Valid keys with blank answers output "".
 */
export function interpolateSuccessText(
  template: string,
  fields: any[] | undefined,
  response: Record<string, any> | undefined | null,
  locale: string,
  options?: { escapeForMarkdown?: boolean }
): string {
  if (!template) return '';
  const fieldList = Array.isArray(fields) ? fields : [];
  const answerMap = response && typeof response === 'object' ? response : {};
  const shouldEscape = Boolean(options?.escapeForMarkdown);

  return template.replace(/\{\{([^{}]+)\}\}/g, (fullMatch, rawKey: string) => {
    const key = rawKey.trim();
    if (!key || key === 'TOKEN_BOX') return fullMatch;

    const field = fieldList.find(
      (f: any) => f.dataKey === key && SUPPORTED_SUCCESS_VARIABLE_TYPES.has(f.type)
    );

    if (!field) {
      // Invalid or unsupported key -> output literal {{dataKey}}
      return fullMatch;
    }

    const formatted = formatFieldAnswerInline(field, answerMap[key], locale);
    if (formatted === null) return fullMatch;
    if (formatted === '') return '';

    return shouldEscape ? escapeInlineMarkdownText(formatted) : formatted;
  });
}

/**
 * Replaces valid {{dataKey}} tokens with styled HTML preview badges for MarkdownRenderer
 * in the Admin Form Builder's Success Screen Preview tab. Invalid keys remain {{key}}.
 */
export function interpolateSuccessPreviewMarkdown(
  template: string,
  fields: any[] | undefined,
  locale: 'en' | 'zh'
): string {
  if (!template) return '';
  const fieldList = Array.isArray(fields) ? fields : [];

  return template.replace(/\{\{([^{}]+)\}\}/g, (fullMatch, rawKey: string) => {
    const key = rawKey.trim();
    if (!key || key === 'TOKEN_BOX') return fullMatch;

    const field = fieldList.find(
      (f: any) => f.dataKey === key && SUPPORTED_SUCCESS_VARIABLE_TYPES.has(f.type)
    );

    if (!field) {
      return fullMatch;
    }

    const rawLabel =
      locale === 'zh'
        ? field.labelZh || field.labelEn || key
        : field.labelEn || field.labelZh || key;
    const safeLabel = String(rawLabel)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    return `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 mx-0.5 rounded-md text-xs font-mono font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 align-baseline">{{${key}}} <span class="font-sans font-normal text-indigo-500">(${safeLabel})</span></span>`;
  });
}

// ============================================================================
// Two-Tier Event-Timezone Date Engine (Ticket 28)
// Type 1: dateAvailability (selectable dates in picker)
// Type 2: dateValidation   (cross-field parameter rules; disables Submit)
// ============================================================================

export type DateAvailabilityBound =
  | { kind: 'today'; offsetDays?: number }
  | { kind: 'fixed'; date: string };

export interface DateExclusionRange {
  id: string;
  start: string; // ISO YYYY-MM-DD (inclusive)
  end: string;   // ISO YYYY-MM-DD (inclusive; same as start for single date)
}

export interface DateAvailabilityConfig {
  min?: DateAvailabilityBound;
  max?: DateAvailabilityBound;
  excludedRanges?: DateExclusionRange[];
  excludedWeekdays?: number[]; // 0 = Sun .. 6 = Sat
}

export type DateBoundRef =
  | { kind: 'today'; offsetDays?: number }
  | { kind: 'fixed'; date: string }
  | { kind: 'field'; dataKey: string; offsetDays?: number };

export interface DatePredicate {
  op: '>' | '>=' | '<' | '<=';
  ref: DateBoundRef;
}

export interface DateRuleGroup {
  id: string;
  match: 'all' | 'any';
  predicates: DatePredicate[];
  errorZh?: string;
  errorEn?: string;
}

export interface DateRuleEvaluationResult {
  valid: boolean;
  reason?: 'invalid_format' | 'unavailable' | 'validation_rule';
  failedGroup?: DateRuleGroup;
  errorZh?: string;
  errorEn?: string;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!ISO_DATE_RE.test(trimmed)) return false;
  const [y, m, d] = trimmed.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() + 1 === m &&
    dt.getUTCDate() === d
  );
}

/**
 * Returns today's calendar date (YYYY-MM-DD) strictly in the linked event's IANA timezone,
 * completely disregarding the user's browser or local timezone.
 */
export function getTodayIsoInTimeZone(
  timeZone: string = 'Asia/Hong_Kong',
  now: Date = new Date()
): string {
  const safeTz = (timeZone || 'Asia/Hong_Kong').trim() || 'Asia/Hong_Kong';
  try {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone: safeTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    if (ISO_DATE_RE.test(formatted)) return formatted;
  } catch {
    // Fallback to Hong Kong timezone if an invalid IANA string is configured
  }
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/**
 * Pure UTC-midnight calendar day arithmetic (zero DST drift).
 */
export function addDaysToIsoDate(isoDate: string, offsetDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const safeOffset = Number.isFinite(offsetDays) ? Math.trunc(offsetDays) : 0;
  const dt = new Date(Date.UTC(y, m - 1, d + safeOffset));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Returns day of week (0 = Sun .. 6 = Sat) for an ISO YYYY-MM-DD string.
 */
export function getIsoWeekday(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function resolveAvailabilityBound(
  bound: DateAvailabilityBound | undefined,
  todayIso: string
): string | null {
  if (!bound) return null;
  if (bound.kind === 'today') {
    if (!isValidIsoDate(todayIso)) return null;
    return addDaysToIsoDate(todayIso, bound.offsetDays ?? 0);
  }
  if (bound.kind === 'fixed') {
    return isValidIsoDate(bound.date) ? bound.date.trim() : null;
  }
  return null;
}

export function resolveAvailabilityWindow(
  availability: DateAvailabilityConfig | undefined,
  todayIso: string
): { minDate: string | null; maxDate: string | null } {
  if (!availability) return { minDate: null, maxDate: null };
  return {
    minDate: resolveAvailabilityBound(availability.min, todayIso),
    maxDate: resolveAvailabilityBound(availability.max, todayIso),
  };
}

/**
 * Type 1 evaluator: determines whether a calendar date is selectable in the picker.
 */
export function isDateAvailable(
  isoDate: string,
  availability: DateAvailabilityConfig | undefined,
  todayIso: string
): boolean {
  if (!isValidIsoDate(isoDate)) return false;
  if (!availability) return true;

  const { minDate, maxDate } = resolveAvailabilityWindow(availability, todayIso);
  if (minDate && isoDate < minDate) return false;
  if (maxDate && isoDate > maxDate) return false;

  if (
    Array.isArray(availability.excludedWeekdays) &&
    availability.excludedWeekdays.length > 0
  ) {
    const weekday = getIsoWeekday(isoDate);
    if (availability.excludedWeekdays.includes(weekday)) return false;
  }

  if (Array.isArray(availability.excludedRanges)) {
    for (const range of availability.excludedRanges) {
      const start = isValidIsoDate(range.start) ? range.start.trim() : null;
      const end = isValidIsoDate(range.end) ? range.end.trim() : start;
      if (!start || !end) continue;
      const [lo, hi] = start <= end ? [start, end] : [end, start];
      if (isoDate >= lo && isoDate <= hi) return false;
    }
  }

  return true;
}

function resolveDateBoundRef(
  ref: DateBoundRef,
  allValues: Record<string, unknown>,
  todayIso: string
): string | null {
  if (!ref) return null;
  if (ref.kind === 'today') {
    if (!isValidIsoDate(todayIso)) return null;
    return addDaysToIsoDate(todayIso, ref.offsetDays ?? 0);
  }
  if (ref.kind === 'fixed') {
    return isValidIsoDate(ref.date) ? ref.date.trim() : null;
  }
  if (ref.kind === 'field') {
    const raw = allValues?.[ref.dataKey];
    if (!isValidIsoDate(raw)) return null;
    return addDaysToIsoDate(raw.trim(), ref.offsetDays ?? 0);
  }
  return null;
}

function compareIsoDate(
  value: string,
  op: DatePredicate['op'],
  target: string
): boolean {
  switch (op) {
    case '>':
      return value > target;
    case '>=':
      return value >= target;
    case '<':
      return value < target;
    case '<=':
      return value <= target;
    default:
      return true;
  }
}

/**
 * Type 2 evaluator: checks structured cross-field parameter validation clauses.
 * Gracefully skips `field` predicates when the referenced field is still blank.
 */
export function evaluateDateValidation(
  value: string | null | undefined,
  rules: DateRuleGroup[] | undefined,
  allValues: Record<string, unknown>,
  todayIso: string
): DateRuleEvaluationResult {
  if (!rules || rules.length === 0) return { valid: true };
  if (!value || !String(value).trim()) return { valid: true };

  const trimmed = String(value).trim();
  if (!isValidIsoDate(trimmed)) {
    return {
      valid: false,
      reason: 'invalid_format',
      errorZh: '請輸入有效的日期。',
      errorEn: 'Please enter a valid date.',
    };
  }

  for (const group of rules) {
    const predicates = Array.isArray(group.predicates) ? group.predicates : [];
    if (predicates.length === 0) continue;

    const evaluated: boolean[] = [];
    for (const pred of predicates) {
      const target = resolveDateBoundRef(pred.ref, allValues, todayIso);
      if (target === null) continue;
      evaluated.push(compareIsoDate(trimmed, pred.op, target));
    }

    if (evaluated.length === 0) continue;

    const groupPassed =
      group.match === 'any'
        ? evaluated.some(Boolean)
        : evaluated.every(Boolean);

    if (!groupPassed) {
      return {
        valid: false,
        reason: 'validation_rule',
        failedGroup: group,
        errorZh:
          group.errorZh?.trim() || '所選日期不符合規定範圍，請重新選擇。',
        errorEn:
          group.errorEn?.trim() ||
          'The selected date does not meet the required constraints.',
      };
    }
  }

  return { valid: true };
}

/**
 * Combined evaluator enforced identically on both client and server:
 * 1) Validates ISO format
 * 2) Enforces Type 1 `dateAvailability`
 * 3) Enforces Type 2 `dateValidation` (falls back to legacy `dateRules` if present)
 */
export function evaluateDateField(
  value: string | null | undefined,
  field: {
    dateAvailability?: DateAvailabilityConfig;
    dateValidation?: DateRuleGroup[];
    dateRules?: DateRuleGroup[];
  },
  allValues: Record<string, unknown>,
  todayIso: string
): DateRuleEvaluationResult {
  if (!value || !String(value).trim()) return { valid: true };

  const trimmed = String(value).trim();
  if (!isValidIsoDate(trimmed)) {
    return {
      valid: false,
      reason: 'invalid_format',
      errorZh: '請輸入有效的日期。',
      errorEn: 'Please enter a valid date.',
    };
  }

  if (
    field.dateAvailability &&
    !isDateAvailable(trimmed, field.dateAvailability, todayIso)
  ) {
    return {
      valid: false,
      reason: 'unavailable',
      errorZh: '此日期暫不開放選擇，請另選其他日期。',
      errorEn: 'This date is not available for selection. Please choose another date.',
    };
  }

  const validationRules = field.dateValidation || field.dateRules;
  return evaluateDateValidation(trimmed, validationRules, allValues, todayIso);
}