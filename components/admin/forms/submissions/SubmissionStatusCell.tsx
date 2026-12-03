// components/admin/forms/submissions/SubmissionStatusCell.tsx
'use client';

import React from 'react';
import {
  StatusFieldConfig,
  getStatusToneStyle,
} from '@/lib/status-inquiry';

interface SubmissionStatusCellProps {
  submissionId: string;
  field?: StatusFieldConfig;
  value: string;
  disabled?: boolean;
  showOptionLabels?: boolean;
  onChange: (nextValue: string) => void;
}

export default function SubmissionStatusCell({
  submissionId,
  field,
  value,
  disabled = false,
  showOptionLabels = false,
  onChange,
}: SubmissionStatusCellProps) {
  const fieldType = field?.type || 'select';

  if (fieldType === 'date' || fieldType === 'text') {
    return (
      <input
        type={fieldType === 'date' ? 'date' : 'text'}
        disabled={disabled}
        defaultValue={value}
        key={`${submissionId}-${field?.key || 'sf'}-${value}`}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const nextVal = e.target.value.trim();
          if (nextVal !== value) {
            onChange(nextVal);
          }
        }}
        className="px-2 py-0.5 rounded-md text-xs font-mono border border-gray-200 bg-white text-gray-800 outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-gray-50 disabled:text-gray-500 max-w-[144px]"
      />
    );
  }

  const hasDefault = Boolean(field?.defaultValue?.trim());
  const effectiveVal = value || field?.defaultValue?.trim() || '';
  const matchedOpt = field?.options.find((o) => o.value === effectiveVal);
  const toneStyle = getStatusToneStyle(matchedOpt?.tone);

  return (
    <select
      disabled={disabled}
      value={effectiveVal}
      title={
        matchedOpt
          ? `${matchedOpt.labelZh || ''} / ${matchedOpt.labelEn || ''} (${matchedOpt.value})`
          : 'Unset (Hidden on public inquiry)'
      }
      onChange={(e) => onChange(e.target.value)}
      className={`px-2 py-0.5 rounded-md text-xs font-mono font-semibold border outline-none transition-colors ${
        matchedOpt
          ? toneStyle.adminBadgeClass
          : 'bg-gray-50 text-gray-400 border-gray-200'
      } ${disabled ? 'cursor-default opacity-80' : 'cursor-pointer'}`}
    >
      {!hasDefault && <option value="">—</option>}
      {(field?.options || []).map((opt) => (
        <option key={opt.value} value={opt.value}>
          {showOptionLabels
            ? opt.labelZh || opt.labelEn || opt.value
            : opt.value}
        </option>
      ))}
    </select>
  );
}