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
    return sub.created_at
      ? new Date(sub.created_at).toISOString().slice(0, 10)
      : '';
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
  const fileDataKeys: string[] =
    formConfig?.schema?.fields
      ?.filter((f: any) => f.type === 'file')
      .map((f: any) => f.dataKey) || [];

  const selectedSubs = submissions.filter((s) => selectedIds.includes(s.id));
  const csvRows = selectedSubs.map((sub) => {
    const rawEventCode =
      formConfig?.schema?.interimEventCode || formConfig?.event_id || 'MMC';
    const eventIdVal = escapeCSV(rawEventCode);
    const formTitleVal = escapeCSV(formConfig?.title || '');
    const isTestVal = escapeCSV(sub.is_test ? 'TRUE' : 'FALSE');
    const isArchivedVal = escapeCSV(sub.is_archived ? 'TRUE' : 'FALSE');

    const rowValues = activeCols.map((c) => {
      if (c.id === 'created_at')
        return escapeCSV(new Date(sub.created_at).toLocaleString());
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
        return escapeCSV(rawStatusVal);
      }

      let rawVal = sub.response?.[c.id];
      if (
        fileDataKeys.includes(c.id) &&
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
  link.download = `${formConfig?.title || 'Form'}_Export_${new Date().toISOString().split('T')[0]}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}