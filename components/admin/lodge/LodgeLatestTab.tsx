// components/admin/lodge/LodgeLatestTab.tsx
'use client';

import React, { useCallback, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Beaker,
  Eye,
  Trash2,
} from 'lucide-react';
import AdminTableToolbar from '@/components/admin/shared/AdminTableToolbar';
import AdminTableCard from '@/components/admin/shared/AdminTableCard';
import {
  AdminColumnHeaderFilter,
  AdminFilterResetButton,
  useAdminTableFilters,
} from '@/components/admin/shared/AdminColumnFilter';
import SubmissionStatusCell from '@/components/admin/forms/submissions/SubmissionStatusCell';
import type { HydratedLodgeStay, LodgeConfig } from '@/lib/lodge';
import { formatShortCalendarDate } from '@/lib/lodge';
import type { FormStatusConfig } from '@/lib/status-inquiry';

interface LodgeLatestTabProps {
  stays: HydratedLodgeStay[];
  statusConfig: FormStatusConfig;
  lodgeConfig: LodgeConfig;
  canProcess: boolean;
  canArchive: boolean;
  showTest: boolean;
  hasTestData: boolean;
  onToggleShowTest: () => void;
  onInspectStay: (stay: HydratedLodgeStay) => void;
  onInlineStatusChange: (
    stay: HydratedLodgeStay,
    fieldKey: string,
    nextValue: string
  ) => Promise<void>;
  onToggleArchived: (stay: HydratedLodgeStay) => Promise<void>;
}

const FILTER_COLS = ['status', 'sex', 'guestType'];

export default function LodgeLatestTab({
  stays,
  statusConfig,
  lodgeConfig,
  canProcess,
  canArchive,
  showTest,
  hasTestData,
  onToggleShowTest,
  onInspectStay,
  onInlineStatusChange,
  onToggleArchived,
}: LodgeLatestTabProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [showArchived, setShowArchived] = useState(false);

  const statusField = statusConfig.fields.find(
    (f) => f.key === lodgeConfig.statusKey
  );

  const preFiltered = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return stays.filter((s) => {
      if (!showTest && s.isTest) return false;
      if (!showArchived && s.isArchived) return false;
      if (!term) return true;
      return (
        s.profile.displayName.toLowerCase().includes(term) ||
        s.applicantToken.toLowerCase().includes(term) ||
        s.profile.mobile.toLowerCase().includes(term) ||
        (s.actualCheckIn || '').includes(term) ||
        (s.actualCheckOut || '').includes(term)
      );
    });
  }, [stays, showTest, showArchived, searchTerm]);

  const getCellValue = useCallback((stay: HydratedLodgeStay, colId: string) => {
    if (colId === 'status') return stay.statusValue || '—';
    if (colId === 'sex') {
      if (stay.profile.sex === 'male') return 'Male';
      if (stay.profile.sex === 'female') return 'Female';
      return 'Unknown';
    }
    if (colId === 'guestType') {
      return stay.guestType === 'new' ? 'New' : 'Returning';
    }
    return '';
  }, []);

  const {
    filteredRows,
    optionsByColumn,
    columnFilters,
    sortConfig,
    activeFilterCount,
    setColumnFilter,
    setSortConfig,
    clearAllFilters,
  } = useAdminTableFilters({
    rows: preFiltered,
    columnIds: FILTER_COLS,
    getCellValue,
  });

  const handleArchiveClick = async (
    e: React.MouseEvent,
    stay: HydratedLodgeStay
  ) => {
    e.stopPropagation();
    if (!canArchive) return;
    if (
      !stay.isArchived &&
      stay.isAnchorRow &&
      stay.activeReturningStayCount > 0
    ) {
      const confirmed = window.confirm(
        `Warning: This is the active anchor submission for ${stay.applicantToken}, which has ${stay.activeReturningStayCount} active returning stay(s).\n\nArchiving it will remove hydrated guest profile details from those returning stays and disable Name+Mobile lookup for this token.\n\nProceed anyway?`
      );
      if (!confirmed) return;
    }
    await onToggleArchived(stay);
  };

  return (
    <div className="space-y-4">
      <AdminTableToolbar
        search={searchTerm}
        onSearchChange={setSearchTerm}
        searchPlaceholder="Search guest name, application code, phone, or date..."
      >
        <AdminFilterResetButton
          activeFilterCount={activeFilterCount}
          onReset={clearAllFilters}
        />

        <button
          type="button"
          onClick={() => setShowArchived((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
            showArchived
              ? 'bg-amber-50 text-amber-800 border-amber-300'
              : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'
          }`}
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>{showArchived ? 'Showing Archived' : 'Show Archived'}</span>
        </button>

        {hasTestData && (
          <button
            type="button"
            onClick={onToggleShowTest}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
              showTest
                ? 'bg-amber-50 text-amber-800 border-amber-300'
                : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'
            }`}
          >
            <Beaker className="w-3.5 h-3.5" />
            <span>{showTest ? 'Showing Test' : 'Show Test'}</span>
          </button>
        )}
      </AdminTableToolbar>

      <AdminTableCard
        isLoading={false}
        isEmpty={filteredRows.length === 0}
        emptyTitle="No stay requests found"
        emptyDescription="Try clearing your search or column filters."
      >
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50/80">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 whitespace-nowrap">
                Submitted
              </th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 whitespace-nowrap">
                <AdminColumnHeaderFilter
                  colId="guestType"
                  title="Guest"
                  options={optionsByColumn['guestType'] || []}
                  selectedValues={columnFilters['guestType']}
                  sortConfig={sortConfig}
                  onChangeFilter={(vals) => setColumnFilter('guestType', vals)}
                  onChangeSort={setSortConfig}
                />
              </th>
              <th className="px-3 py-3 text-center text-xs font-semibold text-gray-700 whitespace-nowrap">
                <AdminColumnHeaderFilter
                  colId="sex"
                  title="Sex"
                  options={optionsByColumn['sex'] || []}
                  selectedValues={columnFilters['sex']}
                  sortConfig={sortConfig}
                  onChangeFilter={(vals) => setColumnFilter('sex', vals)}
                  onChangeSort={setSortConfig}
                  align="center"
                />
              </th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 whitespace-nowrap">
                Stay Dates
              </th>
              <th className="px-3 py-3 text-center text-xs font-semibold text-emerald-800 bg-emerald-50/40 whitespace-nowrap">
                <AdminColumnHeaderFilter
                  colId="status"
                  title="Status"
                  options={optionsByColumn['status'] || []}
                  selectedValues={columnFilters['status']}
                  sortConfig={sortConfig}
                  onChangeFilter={(vals) => setColumnFilter('status', vals)}
                  onChangeSort={setSortConfig}
                  align="center"
                />
              </th>
              <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 whitespace-nowrap">
                Actions
              </th>
            </tr>
          </thead>

          <tbody className="bg-white divide-y divide-gray-100">
            {filteredRows.map((stay) => {
              const isAdjusted =
                stay.isCheckInAdjusted || stay.isCheckOutAdjusted;

              return (
                <tr
                  key={stay.id}
                  onClick={() => onInspectStay(stay)}
                  className={`transition-colors cursor-pointer ${
                    stay.isArchived
                      ? 'bg-amber-50/40 hover:bg-amber-50/70'
                      : 'hover:bg-indigo-50/30'
                  }`}
                >
                  {/* SUBMITTED AT */}
                  <td className="px-4 py-3.5 whitespace-nowrap text-xs font-mono text-gray-500">
                    <div className="flex items-center gap-1.5">
                      {stay.isTest && (
                        <Beaker
                          className="w-3.5 h-3.5 text-amber-500 shrink-0"
                          aria-label="Test"
                        />
                      )}
                      <span>
                        {new Date(stay.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  </td>

                  {/* GUEST */}
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-gray-900">
                        {stay.profile.displayName}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                          stay.guestType === 'new'
                            ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                            : 'bg-gray-100 text-gray-600 border border-gray-200'
                        }`}
                      >
                        {stay.guestType === 'new' ? 'New' : 'Returning'}
                      </span>
                      {stay.profile.hasDuplicateAnchors && (
                        <span
                          title="Duplicate active anchor profile detected"
                          className="text-amber-600"
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-mono text-gray-500 mt-0.5">
                      {stay.applicantToken}
                      {stay.profile.mobile ? ` · ${stay.profile.mobile}` : ''}
                    </div>
                  </td>

                  {/* SEX */}
                  <td className="px-3 py-3.5 whitespace-nowrap text-center">
                    <span
                      className={`inline-flex items-center justify-center w-7 h-6 rounded-md text-xs font-bold border ${
                        stay.profile.sex === 'male'
                          ? 'bg-sky-50 text-sky-700 border-sky-200'
                          : stay.profile.sex === 'female'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-gray-100 text-gray-500 border-gray-200'
                      }`}
                    >
                      {stay.profile.sex === 'male'
                        ? 'M'
                        : stay.profile.sex === 'female'
                          ? 'F'
                          : '?'}
                    </span>
                  </td>

                  {/* STAY DATES */}
                  <td className="px-4 py-3.5 whitespace-nowrap text-xs">
                    <div className="flex items-center gap-2 font-mono text-gray-900 font-semibold">
                      <span>
                        {formatShortCalendarDate(stay.actualCheckIn)} →{' '}
                        {formatShortCalendarDate(stay.actualCheckOut)}
                      </span>
                      {stay.nights !== null && (
                        <span className="px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 text-[10px] font-bold">
                          {stay.nights}n
                        </span>
                      )}
                      {isAdjusted && (
                        <span
                          className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-sans font-bold"
                          title={`Originally requested ${stay.requestedCheckIn || '—'} → ${stay.requestedCheckOut || '—'}`}
                        >
                          Adjusted
                        </span>
                      )}
                    </div>
                    {isAdjusted && (
                      <div className="text-[11px] font-mono text-gray-400 line-through mt-0.5">
                        {stay.requestedCheckIn || '—'} →{' '}
                        {stay.requestedCheckOut || '—'}
                      </div>
                    )}
                  </td>

                  {/* INLINE STATUS */}
                  <td
                    className="px-3 py-3.5 whitespace-nowrap text-center"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {statusField ? (
                      <SubmissionStatusCell
                        submissionId={stay.id}
                        field={statusField}
                        value={stay.statusData?.[statusField.key] || ''}
                        disabled={!canProcess}
                        showOptionLabels
                        onChange={(nextVal) => {
                          void onInlineStatusChange(
                            stay,
                            statusField.key,
                            nextVal
                          );
                        }}
                      />
                    ) : (
                      <span className="text-xs text-gray-400">—</span>
                    )}
                  </td>

                  {/* ACTIONS */}
                  <td
                    className="px-4 py-3.5 whitespace-nowrap text-right"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onInspectStay(stay)}
                        className="p-1.5 rounded-lg text-gray-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                        title="Inspect & edit stay"
                      >
                        <Eye className="w-4 h-4" />
                      </button>

                      {canArchive && (
                        <button
                          type="button"
                          onClick={(e) => void handleArchiveClick(e, stay)}
                          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                            stay.isArchived
                              ? 'text-amber-700 bg-amber-100 hover:bg-amber-200'
                              : 'text-gray-400 hover:text-red-600 hover:bg-red-50'
                          }`}
                          title={
                            stay.isArchived
                              ? 'Restore submission'
                              : 'Archive submission'
                          }
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </AdminTableCard>
    </div>
  );
}