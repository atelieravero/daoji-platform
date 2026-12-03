// components/admin/forms/submissions/SubmissionToolbarExtras.tsx
'use client';

import React from 'react';
import {
  Layers,
  Settings2,
  ChevronUp,
  ChevronDown,
  Eye,
  EyeOff,
} from 'lucide-react';
import type { StatusFieldConfig } from '@/lib/status-inquiry';
import type { SubmissionColumnDef } from './submission-table-utils';

interface BulkStatusBarProps {
  selectedCount: number;
  selectFields: StatusFieldConfig[];
  bulkFieldKey: string;
  bulkOptionValue: string;
  isApplying: boolean;
  onChangeFieldKey: (key: string) => void;
  onChangeOptionValue: (value: string) => void;
  onApply: () => void;
}

export function BulkStatusBar({
  selectedCount,
  selectFields,
  bulkFieldKey,
  bulkOptionValue,
  isApplying,
  onChangeFieldKey,
  onChangeOptionValue,
  onApply,
}: BulkStatusBarProps) {
  if (selectedCount === 0 || selectFields.length === 0) return null;

  const activeField =
    selectFields.find((f) => f.key === bulkFieldKey) || selectFields[0];

  return (
    <div className="mb-4 p-3.5 bg-indigo-50 border border-indigo-200 rounded-xl flex flex-wrap items-center justify-between gap-3 animate-in fade-in">
      <div className="flex items-center gap-2 text-xs font-bold text-indigo-950">
        <Layers className="w-4 h-4 text-indigo-600" />
        <span>Bulk Assign Status ({selectedCount} selected):</span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          value={activeField.key}
          onChange={(e) => {
            onChangeFieldKey(e.target.value);
            onChangeOptionValue('');
          }}
          className="px-3 py-1.5 text-xs font-mono font-semibold bg-white border border-indigo-200 rounded-lg text-gray-800"
        >
          {selectFields.map((sf) => (
            <option key={sf.id} value={sf.key}>
              {sf.key} ({sf.labelZh || sf.labelEn})
            </option>
          ))}
        </select>

        <select
          value={bulkOptionValue}
          onChange={(e) => onChangeOptionValue(e.target.value)}
          className="px-3 py-1.5 text-xs font-mono bg-white border border-indigo-200 rounded-lg text-gray-800"
        >
          <option value="">— Clear / Reset —</option>
          {(activeField?.options || []).map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.value} ({opt.labelZh || opt.labelEn})
            </option>
          ))}
        </select>

        <button
          type="button"
          disabled={isApplying}
          onClick={onApply}
          className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg shadow-2xs transition-colors disabled:opacity-50 cursor-pointer"
        >
          {isApplying ? 'Applying...' : `Apply to ${selectedCount} Selected`}
        </button>
      </div>
    </div>
  );
}

interface ColumnManagerPopoverProps {
  columns: SubmissionColumnDef[];
  isOpen: boolean;
  onToggleOpen: () => void;
  onMoveColumn: (index: number, direction: 'up' | 'down') => void;
  onToggleVisibility: (colId: string) => void;
}

export function ColumnManagerPopover({
  columns,
  isOpen,
  onToggleOpen,
  onMoveColumn,
  onToggleVisibility,
}: ColumnManagerPopoverProps) {
  return (
    <div className="relative">
      <button
        type="button"
        onClick={onToggleOpen}
        className="inline-flex items-center px-3 py-2 border border-gray-300 shadow-xs text-sm font-medium rounded-lg text-gray-700 bg-white hover:bg-gray-50 transition-colors cursor-pointer"
      >
        <Settings2 className="w-4 h-4 mr-2 text-gray-500" /> View Settings
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full mt-2 w-72 bg-white rounded-xl shadow-xl border border-gray-100 z-30 p-2 animate-in fade-in slide-in-from-top-2">
          <div className="px-3 py-2 text-xs font-bold text-gray-500 uppercase tracking-wider border-b border-gray-100 mb-2">
            Manage Columns
          </div>
          <div className="max-h-64 overflow-y-auto space-y-1 pr-1">
            {columns.map((col, idx) => (
              <div
                key={col.id}
                className="flex items-center justify-between p-2 hover:bg-gray-50 rounded-lg group"
              >
                <div className="flex flex-col gap-0.5 mr-2 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => onMoveColumn(idx, 'up')}
                    className="text-gray-400 hover:text-indigo-600 disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === columns.length - 1}
                    onClick={() => onMoveColumn(idx, 'down')}
                    className="text-gray-400 hover:text-indigo-600 disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>
                <span
                  className="text-sm text-gray-700 font-mono truncate flex-1"
                  title={col.tooltip || col.label}
                >
                  {col.label}
                </span>
                <button
                  type="button"
                  onClick={() => onToggleVisibility(col.id)}
                  className={`p-1.5 rounded-md ml-2 transition-colors cursor-pointer ${
                    col.visible
                      ? 'text-indigo-600 bg-indigo-50'
                      : 'text-gray-400 hover:bg-gray-100'
                  }`}
                >
                  {col.visible ? (
                    <Eye className="w-4 h-4" />
                  ) : (
                    <EyeOff className="w-4 h-4" />
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}