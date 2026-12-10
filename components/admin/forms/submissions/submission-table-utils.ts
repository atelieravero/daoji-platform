// components/admin/forms/submissions/submission-table-utils.ts
import type { FormStatusConfig, StatusFieldConfig } from '@/lib/status-inquiry';

export interface SubmissionColumnDef {
  id: string;
  label: string;
  tooltip?: string;
  visible: boolean;
  isMeta: boolean;
  isCompactIcon?: boolean;
  isStatus?: boolean;
  statusKey?: string;
}

/**
 * Formats any date or ISO timestamp value strictly as `yyyy-mm-dd`.
 * - Bare dates (`YYYY-MM-DD`, `YYYY/M/D`) are zero-padded directly with no timezone shift.
 * - Full timestamps (e.g. `created_at`) are formatted in the linked event's IANA timezone.
 */
export function formatCsvDate(
  val: unknown,
  timeZone: string = 'Asia/Hong_Kong'
): string {
  if (val === null || val === undefined || val === '') return '';
  const str = String(val).trim();
  if (!str) return '';

  const ymdMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (ymdMatch) {
    const [, y, m, d] = ymdMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return str;

  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(parsed);
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (year && month && day) return `${year}-${month}-${day}`;
  } catch {
    // Fallback if timezone is invalid
  }

  return parsed.toISOString().slice(0, 10);
}

/**
 * Formats an ISO timestamp strictly as `yyyy-mm-dd hh:mm:ss` (24-hour)
 * in the linked event's IANA timezone.
 */
export function formatCsvDateTime(
  val: unknown,
  timeZone: string = 'Asia/Hong_Kong'
): string {
  if (val === null || val === undefined || val === '') return '';
  const str = String(val).trim();
  if (!str) return '';

  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return str;

  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(parsed);

    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    const rawHour = parts.find((p) => p.type === 'hour')?.value;
    const minute = parts.find((p) => p.type === 'minute')?.value;
    const second = parts.find((p) => p.type === 'second')?.value;

    if (year && month && day && rawHour && minute && second) {
      const hour = rawHour === '24' ? '00' : rawHour;
      return `${year}-${month}-${day} ${hour}:${minute}:${second}`;
    }
  } catch {
    // Fallback if timezone is invalid
  }

  return parsed.toISOString().replace('T', ' ').slice(0, 19);
}

export function buildSubmissionColumns(
  form: any,
  parsedStatusConfig: FormStatusConfig
): SubmissionColumnDef[] {
  const cols: SubmissionColumnDef[] = [
    { id: 'created_at', label: 'created_at', visible: true, isMeta: true },
    {
      id: 'locale',
      label: 'locale',
      tooltip: 'Submission Locale (zh / en)',
      visible: true,
      isMeta: true,
      isCompactIcon: true,
    },
    {
      id: 'applicant_seq_num',
      label: 'seq_num',
      tooltip: 'Sequence Number (#)',
      visible: true,
      isMeta: true,
      isCompactIcon: true,
    },
    {
      id: 'applicant_token',
      label: 'application_code',
      visible: true,
      isMeta: true,
    },
  ];

  parsedStatusConfig.fields.forEach((sf) => {
    if (sf.key) {
      cols.push({
        id: `status:${sf.key}`,
        label: sf.key,
        tooltip: `${sf.labelZh || ''} / ${sf.labelEn || ''} (${sf.key})`,
        visible: true,
        isMeta: false,
        isStatus: true,
        statusKey: sf.key,
      });
    }
  });

  const fields = form?.schema?.fields || [];
  fields.forEach((field: any) => {
    if (field.type !== 'info' && field.dataKey) {
      cols.push({
        id: field.dataKey,
        label: field.dataKey,
        tooltip: `${field.labelZh || ''} / ${field.labelEn || ''} (${field.dataKey})`,
        visible: true,
        isMeta: false,
      });
    }
  });

  return cols;
}

export function getSubmissionFilterValue(
  sub: any,
  colId: string,
  statusFields: StatusFieldConfig[]
): string | string[] | null {
  if (colId === '_processed')
    return sub.is_processed ? 'Processed' : 'Unprocessed';
  if (colId === '_archived') return sub.is_archived ? 'Archived' : 'Active';
  if (colId === '_test') return sub.is_test ? 'Test' : 'Real';
  if (colId === 'created_at') {
    return sub.created_at ? formatCsvDate(sub.created_at) : '';
  }
  if (colId === 'locale') return sub.locale || '';
  if (colId === 'applicant_seq_num') {
    return sub.applicant_seq_num
      ? `#${String(sub.applicant_seq_num).padStart(3, '0')}`
      : '';
  }
  if (colId === 'applicant_token') return sub.applicant_token || '';

  if (colId.startsWith('status:')) {
    const statusKey = colId.slice('status:'.length);
    const sf = statusFields.find((f) => f.key === statusKey);
    return sub.status_data?.[statusKey] || sf?.defaultValue || '';
  }

  const rawVal = sub.response?.[colId];
  if (Array.isArray(rawVal)) return rawVal.map(String);
  return rawVal !== undefined && rawVal !== null ? String(rawVal) : '';
}

function escapeCSV(val: any): string {
  if (val === null || val === undefined || val === '') return '""';
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadSubmissionsCSV(params: {
  formConfig: any;
  statusConfig: FormStatusConfig;
  columns: SubmissionColumnDef[];
  submissions: any[];
  selectedIds: string[];
}) {
  const { formConfig, statusConfig, columns, submissions, selectedIds } =
    params;
  if (selectedIds.length === 0) return;

  const activeCols = columns.filter((c) => c.visible);
  const headers = [
    'Event',
    'Form',
    'Is Test',
    'Is Archived',
    ...activeCols.map((c) => escapeCSV(c.label)),
  ].join(',');

  const baseUrl =
    process.env.NEXT_PUBLIC_SITE_URL ||
    (typeof window !== 'undefined' ? window.location.origin : '');
  const linkedEvent = Array.isArray(formConfig?.events)
    ? formConfig.events[0]
    : formConfig?.events;
  const eventTimezone = linkedEvent?.timezone || 'Asia/Hong_Kong';

  const schemaFields: any[] = formConfig?.schema?.fields || [];
  const fileDataKeys = new Set<string>(
    schemaFields.filter((f) => f.type === 'file').map((f) => f.dataKey)
  );
  const dateDataKeys = new Set<string>(
    schemaFields.filter((f) => f.type === 'date').map((f) => f.dataKey)
  );

  const selectedSubs = submissions.filter((s) => selectedIds.includes(s.id));
  const csvRows = selectedSubs.map((sub) => {
    const rawEventCode =
      linkedEvent?.code ||
      formConfig?.schema?.interimEventCode ||
      formConfig?.event_id ||
      'MMC';
    const eventIdVal = escapeCSV(rawEventCode);
    const formTitleVal = escapeCSV(formConfig?.title || '');
    const isTestVal = escapeCSV(sub.is_test ? 'TRUE' : 'FALSE');
    const isArchivedVal = escapeCSV(sub.is_archived ? 'TRUE' : 'FALSE');

    const rowValues = activeCols.map((c) => {
      if (c.id === 'created_at') {
        return escapeCSV(formatCsvDateTime(sub.created_at, eventTimezone));
      }
      if (c.id === 'locale') return escapeCSV(sub.locale);
      if (c.id === 'applicant_seq_num')
        return escapeCSV(
          sub.applicant_seq_num
            ? `#${String(sub.applicant_seq_num).padStart(3, '0')}`
            : '-'
        );
      if (c.id === 'applicant_token') return escapeCSV(sub.applicant_token);

      if (c.isStatus && c.statusKey) {
        const sf = statusConfig.fields.find((f) => f.key === c.statusKey);
        const rawStatusVal =
          sub.status_data?.[c.statusKey] || sf?.defaultValue || '';
        return escapeCSV(
          sf?.type === 'date'
            ? formatCsvDate(rawStatusVal, eventTimezone)
            : rawStatusVal
        );
      }

      let rawVal = sub.response?.[c.id];
      if (dateDataKeys.has(c.id)) {
        rawVal = formatCsvDate(rawVal, eventTimezone);
      } else if (
        fileDataKeys.has(c.id) &&
        typeof rawVal === 'string' &&
        rawVal.startsWith('submissions/')
      ) {
        rawVal = `${baseUrl}/admin/file?path=${encodeURIComponent(rawVal)}`;
      } else if (Array.isArray(rawVal)) {
        rawVal = rawVal.join(', ');
      }

      return escapeCSV(rawVal);
    });

    return [
      eventIdVal,
      formTitleVal,
      isTestVal,
      isArchivedVal,
      ...rowValues,
    ].join(',');
  });

  const csvString = [headers, ...csvRows].join('\n');
  const blob = new Blob(['\uFEFF' + csvString], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${formConfig?.title || 'Form'}_Export_${formatCsvDate(new Date(), eventTimezone)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}