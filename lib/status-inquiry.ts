// lib/status-inquiry.ts

export type StatusBadgeTone = 'neutral' | 'info' | 'warning' | 'success' | 'danger';
export type StatusFieldType = 'select' | 'date' | 'text';

export interface StatusOptionConfig {
  value: string;
  labelZh: string;
  labelEn: string;
  tone: StatusBadgeTone;
  instructionZh?: string;
  instructionEn?: string;
}

export interface StatusFieldConfig {
  id: string;
  key: string;
  type?: StatusFieldType;
  labelZh: string;
  labelEn: string;
  defaultValue?: string;
  initFromResponseKey?: string;
  options: StatusOptionConfig[];
}

export interface FormStatusConfig {
  enabled: boolean;
  historyLimit?: number;
  introZh?: string;
  introEn?: string;
  fields: StatusFieldConfig[];
}

export interface ResolvedPublicStatusItem {
  key: string;
  type: StatusFieldType;
  fieldLabelZh: string;
  fieldLabelEn: string;
  optionValue: string;
  optionLabelZh: string;
  optionLabelEn: string;
  tone: StatusBadgeTone;
  instructionZh: string;
  instructionEn: string;
}

export interface PublicStatusStayRecord {
  createdAt: string;
  items: ResolvedPublicStatusItem[];
}

export const STATUS_TONE_OPTIONS: {
  value: StatusBadgeTone;
  label: string;
  adminBadgeClass: string;
  publicBadgeClass: string;
}[] = [
  {
    value: 'neutral',
    label: 'Neutral (Stone / Gray)',
    adminBadgeClass: 'bg-gray-100 text-gray-700 border-gray-200',
    publicBadgeClass: 'bg-surface-cream text-ink-body border-surface-dark',
  },
  {
    value: 'info',
    label: 'Info (Blue / Indigo)',
    adminBadgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    publicBadgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  {
    value: 'warning',
    label: 'Action Required / Pending (Amber)',
    adminBadgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    publicBadgeClass: 'bg-amber-50 text-status-warning border-amber-200',
  },
  {
    value: 'success',
    label: 'Confirmed / Completed (Green)',
    adminBadgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    publicBadgeClass: 'bg-emerald-50 text-status-success border-emerald-200',
  },
  {
    value: 'danger',
    label: 'Alert / Declined (Red)',
    adminBadgeClass: 'bg-red-50 text-red-700 border-red-200',
    publicBadgeClass: 'bg-red-50 text-status-danger border-red-200',
  },
];

export function getStatusToneStyle(tone?: StatusBadgeTone) {
  return (
    STATUS_TONE_OPTIONS.find((t) => t.value === tone) || STATUS_TONE_OPTIONS[0]
  );
}

export function normalizeStatusConfig(raw: any): FormStatusConfig {
  if (!raw || typeof raw !== 'object') {
    return { enabled: false, historyLimit: 1, introZh: '', introEn: '', fields: [] };
  }

  const parsedLimit = Number(raw.historyLimit);
  const historyLimit =
    Number.isFinite(parsedLimit) && parsedLimit >= 1
      ? Math.min(20, Math.floor(parsedLimit))
      : 1;

  return {
    enabled: Boolean(raw.enabled),
    historyLimit,
    introZh: typeof raw.introZh === 'string' ? raw.introZh : '',
    introEn: typeof raw.introEn === 'string' ? raw.introEn : '',
    fields: Array.isArray(raw.fields)
      ? raw.fields.map((f: any, idx: number) => {
          const fieldType: StatusFieldType =
            f.type === 'date' || f.type === 'text' ? f.type : 'select';
          return {
            id: f.id || `sf_${idx}`,
            key: String(f.key || '').trim(),
            type: fieldType,
            labelZh: String(f.labelZh || ''),
            labelEn: String(f.labelEn || ''),
            defaultValue: typeof f.defaultValue === 'string' ? f.defaultValue : '',
            initFromResponseKey:
              typeof f.initFromResponseKey === 'string'
                ? f.initFromResponseKey.trim()
                : '',
            options: Array.isArray(f.options)
              ? f.options.map((opt: any) => ({
                  value: String(opt.value || '').trim(),
                  labelZh: String(opt.labelZh || ''),
                  labelEn: String(opt.labelEn || ''),
                  tone: (['neutral', 'info', 'warning', 'success', 'danger'].includes(opt.tone)
                    ? opt.tone
                    : 'neutral') as StatusBadgeTone,
                  instructionZh:
                    typeof opt.instructionZh === 'string' ? opt.instructionZh : '',
                  instructionEn:
                    typeof opt.instructionEn === 'string' ? opt.instructionEn : '',
                }))
              : [],
          };
        })
      : [],
  };
}

/**
 * Computes initial `submissions.status_data` atomically on INSERT:
 * - Copies `initFromResponseKey` from submitted answers when present
 * - Applies `defaultValue` for select fields when not otherwise initialized
 */
export function buildInitialStatusData(
  config: FormStatusConfig,
  answers: Record<string, any> | null | undefined
): Record<string, string> {
  const response = answers && typeof answers === 'object' ? answers : {};
  const initial: Record<string, string> = {};

  for (const field of config.fields) {
    if (!field.key) continue;

    if (field.initFromResponseKey) {
      const rawVal = response[field.initFromResponseKey];
      if (rawVal !== undefined && rawVal !== null) {
        const strVal = Array.isArray(rawVal)
          ? rawVal.join(', ').trim()
          : String(rawVal).trim();
        if (strVal !== '') {
          initial[field.key] = strVal;
          continue;
        }
      }
    }

    if (field.type === 'select' && field.defaultValue?.trim()) {
      initial[field.key] = field.defaultValue.trim();
    }
  }

  return initial;
}

/**
 * Resolves active status fields for a given submission.
 * Supports `select` (matched against configured options with {{TOKEN}} instructions)
 * as well as `date` and `text` fields. Unset fields without defaultValue are omitted.
 */
export function resolveApplicantStatusItems(
  config: FormStatusConfig,
  statusData: Record<string, any> | null | undefined,
  applicantToken: string
): ResolvedPublicStatusItem[] {
  const data = statusData && typeof statusData === 'object' ? statusData : {};
  const results: ResolvedPublicStatusItem[] = [];

  const interpolateToken = (text?: string) => {
    if (!text) return '';
    return text.replace(/\{\{\s*TOKEN\s*\}\}/g, applicantToken);
  };

  for (const field of config.fields) {
    if (!field.key) continue;
    const rawVal = data[field.key];
    const effectiveValue =
      rawVal !== undefined && rawVal !== null && String(rawVal).trim() !== ''
        ? String(rawVal).trim()
        : field.defaultValue
          ? String(field.defaultValue).trim()
          : '';

    if (!effectiveValue) continue;

    const fieldType: StatusFieldType = field.type || 'select';

    if (fieldType === 'date' || fieldType === 'text') {
      results.push({
        key: field.key,
        type: fieldType,
        fieldLabelZh: field.labelZh || field.labelEn || field.key,
        fieldLabelEn: field.labelEn || field.labelZh || field.key,
        optionValue: effectiveValue,
        optionLabelZh: effectiveValue,
        optionLabelEn: effectiveValue,
        tone: 'neutral',
        instructionZh: '',
        instructionEn: '',
      });
      continue;
    }

    const matchedOption = field.options.find((opt) => opt.value === effectiveValue);
    if (!matchedOption) continue;

    results.push({
      key: field.key,
      type: 'select',
      fieldLabelZh: field.labelZh || field.labelEn || field.key,
      fieldLabelEn: field.labelEn || field.labelZh || field.key,
      optionValue: matchedOption.value,
      optionLabelZh:
        matchedOption.labelZh || matchedOption.labelEn || matchedOption.value,
      optionLabelEn:
        matchedOption.labelEn || matchedOption.labelZh || matchedOption.value,
      tone: matchedOption.tone || 'neutral',
      instructionZh: interpolateToken(matchedOption.instructionZh),
      instructionEn: interpolateToken(matchedOption.instructionEn),
    });
  }

  return results;
}