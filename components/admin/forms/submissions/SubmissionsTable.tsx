// components/admin/forms/submissions/SubmissionsTable.tsx
'use client';

import React from 'react';
import {
  CheckCircle2,
  Circle,
  Beaker,
  Trash2,
  Globe,
  Hash,
} from 'lucide-react';
import { AdminColumnHeaderFilter } from '@/components/admin/shared/AdminColumnFilter';
import type { FormStatusConfig } from '@/lib/status-inquiry';
import type { SubmissionColumnDef } from './submission-table-utils';
import SubmissionStatusCell from './SubmissionStatusCell';

type HeaderFilterProps = React.ComponentProps<typeof AdminColumnHeaderFilter>;

interface SubmissionsTableProps {
  formConfig: any;
  statusConfig: FormStatusConfig;
  columns: SubmissionColumnDef[];
  submissions: any[];
  selectedRows: string[];
  hasTestData: boolean;
  permissions: {
    canViewTest?: boolean;
    canViewReal?: boolean;
    canProcess?: boolean;
    canArchive?: boolean;
  };
  optionsByColumn: Record<string, HeaderFilterProps['options']>;
  columnFilters: Record<string, HeaderFilterProps['selectedValues']>;
  sortConfig: HeaderFilterProps['sortConfig'];
  onChangeFilter: (
    colId: string,
    vals: Parameters<HeaderFilterProps['onChangeFilter']>[0]
  ) => void;
  onChangeSort: HeaderFilterProps['onChangeSort'];
  onSelectAll: (checked: boolean) => void;
  onSelectRow: (id: string) => void;
  onToggleProcessed: (sub: any) => void;
  onToggleArchived: (sub: any) => void;
  onInlineStatusChange: (sub: any, fieldKey: string, nextValue: string) => void;
}

export default function SubmissionsTable({
  formConfig,
  statusConfig,
  columns,
  submissions,
  selectedRows,
  hasTestData,
  permissions,
  optionsByColumn,
  columnFilters,
  sortConfig,
  onChangeFilter,
  onChangeSort,
  onSelectAll,
  onSelectRow,
  onToggleProcessed,
  onToggleArchived,
  onInlineStatusChange,
}: SubmissionsTableProps) {
  const visibleColumns = columns.filter((c) => c.visible);

  const renderHeaderIcon = (colId: string) => {
    if (colId === 'locale') return <Globe className="w-3.5 h-3.5" />;
    if (colId === 'applicant_seq_num') return <Hash className="w-3.5 h-3.5" />;
    return undefined;
  };

  return (
    <table className="min-w-full divide-y divide-gray-200">
      <thead className="bg-gray-50/80">
        <tr>
          <th
            scope="col"
            className="px-4 py-3.5 text-center w-10 border-r border-gray-100"
          >
            <input
              type="checkbox"
              className="w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500 cursor-pointer"
              onChange={(e) => onSelectAll(e.target.checked)}
              checked={
                submissions.length > 0 &&
                selectedRows.length === submissions.length
              }
            />
          </th>

          {/* PROCESSED */}
          <th
            scope="col"
            className="px-2 py-3 text-center w-11 border-r border-gray-100 group"
          >
            <AdminColumnHeaderFilter
              colId="_processed"
              title="Processed"
              icon={<CheckCircle2 className="w-4 h-4 text-gray-500" />}
              options={optionsByColumn['_processed'] || []}
              selectedValues={columnFilters['_processed']}
              sortConfig={sortConfig}
              onChangeFilter={(vals) => onChangeFilter('_processed', vals)}
              onChangeSort={onChangeSort}
              align="center"
            />
          </th>

          {/* ARCHIVED */}
          <th
            scope="col"
            className="px-2 py-3 text-center w-11 border-r border-gray-100 group"
          >
            <AdminColumnHeaderFilter
              colId="_archived"
              title="Archived (Rubbish Bin)"
              icon={<Trash2 className="w-4 h-4 text-gray-500" />}
              options={optionsByColumn['_archived'] || []}
              selectedValues={columnFilters['_archived']}
              sortConfig={sortConfig}
              onChangeFilter={(vals) => onChangeFilter('_archived', vals)}
              onChangeSort={onChangeSort}
              align="center"
            />
          </th>

          {/* TEST */}
          {hasTestData && (
            <th
              scope="col"
              className="px-2 py-3 text-center w-11 border-r border-gray-100 group"
            >
              <AdminColumnHeaderFilter
                colId="_test"
                title="Test Submission"
                icon={<Beaker className="w-4 h-4 text-gray-500" />}
                options={optionsByColumn['_test'] || []}
                selectedValues={columnFilters['_test']}
                sortConfig={sortConfig}
                onChangeFilter={(vals) => onChangeFilter('_test', vals)}
                onChangeSort={onChangeSort}
                align="center"
              />
            </th>
          )}

          {/* DYNAMIC COLUMNS */}
          {visibleColumns.map((col) => (
            <th
              key={col.id}
              scope="col"
              className={`py-3 text-xs font-semibold whitespace-nowrap font-mono border-r border-gray-100 last:border-r-0 group ${
                col.isCompactIcon
                  ? 'px-2 text-center w-12'
                  : col.isStatus
                    ? 'px-2.5 text-center'
                    : 'px-3.5 text-left'
              } ${
                col.isStatus
                  ? 'text-emerald-800 bg-emerald-50/50'
                  : col.isMeta
                    ? 'text-gray-500'
                    : 'text-indigo-700 bg-indigo-50/30'
              }`}
            >
              <AdminColumnHeaderFilter
                colId={col.id}
                title={col.label}
                tooltip={col.tooltip}
                icon={col.isCompactIcon ? renderHeaderIcon(col.id) : undefined}
                options={optionsByColumn[col.id] || []}
                selectedValues={columnFilters[col.id]}
                sortConfig={sortConfig}
                onChangeFilter={(vals) => onChangeFilter(col.id, vals)}
                onChangeSort={onChangeSort}
                align={col.isCompactIcon || col.isStatus ? 'center' : 'left'}
              />
            </th>
          ))}
        </tr>
      </thead>

      <tbody className="bg-white divide-y divide-gray-100">
        {submissions.length === 0 ? (
          <tr>
            <td
              colSpan={visibleColumns.length + (hasTestData ? 4 : 3)}
              className="px-6 py-12 text-center text-sm text-gray-400"
            >
              No submissions match your active filters.
            </td>
          </tr>
        ) : (
          submissions.map((sub) => {
            const isSelected = selectedRows.includes(sub.id);
            return (
              <tr
                key={sub.id}
                className={`transition-colors group ${
                  isSelected
                    ? 'bg-indigo-100/90 hover:bg-indigo-200/75 ring-1 ring-inset ring-indigo-300'
                    : sub.is_archived
                      ? 'bg-amber-50/40 hover:bg-amber-50/70'
                      : 'hover:bg-gray-50/90'
                } ${sub.is_processed && !isSelected ? 'opacity-60' : ''}`}
              >
                <td
                  className={`px-4 py-3.5 whitespace-nowrap text-center border-r border-gray-100 ${
                    isSelected ? 'border-l-4 border-l-indigo-600' : ''
                  }`}
                >
                  <input
                    type="checkbox"
                    className="w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500 cursor-pointer"
                    checked={isSelected}
                    onChange={() => onSelectRow(sub.id)}
                  />
                </td>

                {/* PROCESSED CELL */}
                <td className="px-2 py-3.5 whitespace-nowrap text-center border-r border-gray-100">
                  {permissions.canProcess ? (
                    <button
                      type="button"
                      onClick={() => onToggleProcessed(sub)}
                      className="focus:outline-none focus:ring-2 focus:ring-indigo-500 rounded-full p-0.5 transition-transform active:scale-95 cursor-pointer"
                      title={
                        sub.is_processed
                          ? 'Mark as Unprocessed'
                          : 'Mark as Processed'
                      }
                    >
                      {sub.is_processed ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      ) : (
                        <Circle className="w-4 h-4 text-gray-300 hover:text-gray-400" />
                      )}
                    </button>
                  ) : (
                    <div className="inline-flex rounded-full p-0.5 cursor-default">
                      {sub.is_processed ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      ) : (
                        <Circle className="w-4 h-4 text-gray-300" />
                      )}
                    </div>
                  )}
                </td>

                {/* ARCHIVED CELL */}
                <td className="px-2 py-3.5 whitespace-nowrap text-center border-r border-gray-100">
                  {permissions.canArchive ? (
                    <button
                      type="button"
                      onClick={() => onToggleArchived(sub)}
                      className={`focus:outline-none focus:ring-2 focus:ring-amber-500 rounded-md p-1 transition-transform active:scale-95 cursor-pointer ${
                        sub.is_archived
                          ? 'text-amber-700 bg-amber-100 hover:bg-amber-200'
                          : 'text-gray-300 hover:text-red-500'
                      }`}
                      title={
                        sub.is_archived
                          ? 'Archived: Excluded from identity lookup. Click to restore.'
                          : 'Active: Click to move to archived.'
                      }
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  ) : (
                    <div
                      className={`inline-flex rounded-md p-1 ${
                        sub.is_archived
                          ? 'text-amber-700 bg-amber-100'
                          : 'text-gray-300'
                      }`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </div>
                  )}
                </td>

                {/* TEST CELL */}
                {hasTestData && (
                  <td className="px-2 py-3.5 whitespace-nowrap text-center border-r border-gray-100">
                    {sub.is_test && (
                      <div
                        title="Test Submission"
                        className="inline-flex items-center justify-center"
                      >
                        <Beaker className="w-4 h-4 text-amber-500" />
                      </div>
                    )}
                  </td>
                )}

                {/* DYNAMIC CELLS */}
                {visibleColumns.map((col) => {
                  let cellValue: React.ReactNode = '-';

                  if (col.id === 'created_at') {
                    cellValue = new Date(sub.created_at).toLocaleString();
                  } else if (col.id === 'locale') {
                    cellValue = sub.locale || '-';
                  } else if (col.id === 'applicant_seq_num') {
                    cellValue = sub.applicant_seq_num
                      ? `#${String(sub.applicant_seq_num).padStart(3, '0')}`
                      : '-';
                  } else if (col.id === 'applicant_token') {
                    cellValue = sub.applicant_token || '-';
                  } else if (col.isStatus && col.statusKey) {
                    const sf = statusConfig.fields.find(
                      (f) => f.key === col.statusKey
                    );
                    const explicitVal = sub.status_data?.[col.statusKey] || '';
                    cellValue = (
                      <SubmissionStatusCell
                        submissionId={sub.id}
                        field={sf}
                        value={explicitVal}
                        disabled={!permissions.canProcess}
                        onChange={(nextVal) =>
                          onInlineStatusChange(sub, col.statusKey!, nextVal)
                        }
                      />
                    );
                  } else {
                    const rawVal = sub.response?.[col.id];
                    const isFileField =
                      formConfig?.schema?.fields?.find(
                        (f: any) => f.dataKey === col.id
                      )?.type === 'file';

                    if (
                      isFileField &&
                      typeof rawVal === 'string' &&
                      rawVal.startsWith('submissions/')
                    ) {
                      const baseUrl =
                        process.env.NEXT_PUBLIC_SITE_URL ||
                        (typeof window !== 'undefined'
                          ? window.location.origin
                          : '');
                      const fileUrl = `${baseUrl}/admin/file?path=${encodeURIComponent(rawVal)}`;
                      const canViewThisFile = sub.is_test
                        ? permissions?.canViewTest !== false
                        : permissions?.canViewReal;

                      cellValue = canViewThisFile ? (
                        <a
                          href={fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-indigo-600 hover:text-indigo-800 hover:underline font-medium truncate block"
                          title="Open secure file"
                        >
                          {rawVal.split('/').pop()}
                        </a>
                      ) : (
                        <span
                          className="text-gray-400 italic cursor-not-allowed truncate block select-none"
                          title="Restricted: Requires production submission view permissions"
                        >
                          {rawVal.split('/').pop()}
                        </span>
                      );
                    } else {
                      cellValue = Array.isArray(rawVal)
                        ? rawVal.join(', ')
                        : rawVal || '-';
                    }
                  }

                  return (
                    <td
                      key={col.id}
                      className={`py-3.5 text-sm whitespace-nowrap truncate max-w-[240px] border-r border-gray-100 last:border-r-0 ${
                        col.isCompactIcon
                          ? 'px-2 text-center font-mono text-xs text-gray-500'
                          : col.isMeta
                            ? 'px-4 text-gray-500 font-mono text-xs'
                            : col.isStatus
                              ? 'px-3 text-center'
                              : 'px-4 text-gray-900'
                      }`}
                    >
                      {cellValue}
                    </td>
                  );
                })}
              </tr>
            );
          })
        )}
      </tbody>
    </table>
  );
}