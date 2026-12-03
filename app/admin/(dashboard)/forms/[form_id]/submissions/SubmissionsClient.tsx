// app/admin/(dashboard)/forms/[form_id]/submissions/SubmissionsClient.tsx
'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Download, Check, ClipboardCheck } from 'lucide-react';
import {
  getFormAndSubmissions,
  toggleSubmissionProcessedStatus,
  toggleSubmissionArchivedStatus,
  bulkMarkAsProcessed,
  saveFormStatusConfig,
  updateSubmissionStatusField,
  bulkUpdateSubmissionStatusField,
} from './actions';
import AdminPageHeader from '@/components/admin/shared/AdminPageHeader';
import AdminTableToolbar from '@/components/admin/shared/AdminTableToolbar';
import AdminTableCard from '@/components/admin/shared/AdminTableCard';
import {
  useAdminTableFilters,
  AdminFilterResetButton,
} from '@/components/admin/shared/AdminColumnFilter';
import StatusConfigModal from '@/components/admin/forms/StatusConfigModal';
import {
  FormStatusConfig,
  normalizeStatusConfig,
} from '@/lib/status-inquiry';
import {
  SubmissionColumnDef,
  buildSubmissionColumns,
  getSubmissionFilterValue,
  downloadSubmissionsCSV,
} from '@/components/admin/forms/submissions/submission-table-utils';
import {
  BulkStatusBar,
  ColumnManagerPopover,
} from '@/components/admin/forms/submissions/SubmissionToolbarExtras';
import SubmissionsTable from '@/components/admin/forms/submissions/SubmissionsTable';

interface SubmissionsClientProps {
  form_id: string;
  permissions: {
    canViewTest?: boolean;
    canViewReal?: boolean;
    canExport?: boolean;
    canProcess?: boolean;
    canArchive?: boolean;
  };
}

export default function SubmissionsClient({
  form_id,
  permissions,
}: SubmissionsClientProps) {
  const [formConfig, setFormConfig] = useState<any>(null);
  const [statusConfig, setStatusConfig] = useState<FormStatusConfig>({
    enabled: false,
    historyLimit: 1,
    fields: [],
  });
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedRows, setSelectedRows] = useState<string[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [showStatusModal, setShowStatusModal] = useState(false);
  const [bulkFieldKey, setBulkFieldKey] = useState<string>('');
  const [bulkOptionValue, setBulkOptionValue] = useState<string>('');
  const [isBulkUpdatingStatus, setIsBulkUpdatingStatus] = useState(false);

  const [columns, setColumns] = useState<SubmissionColumnDef[]>([]);
  const [showColManager, setShowColManager] = useState(false);

  const triggerToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  useEffect(() => {
    let isMounted = true;
    if (!form_id) {
      setFetchError('Invalid form ID provided.');
      setIsLoading(false);
      return;
    }

    getFormAndSubmissions(form_id)
      .then(({ form, submissions: rows }) => {
        if (!isMounted) return;
        const parsedStatus = normalizeStatusConfig(form?.status_config);
        setFormConfig(form);
        setStatusConfig(parsedStatus);
        setSubmissions(rows || []);
        setColumns(buildSubmissionColumns(form, parsedStatus));

        const firstSelect = parsedStatus.fields.find(
          (f) => (f.type || 'select') === 'select'
        );
        if (firstSelect) setBulkFieldKey(firstSelect.key);
        setIsLoading(false);
      })
      .catch((err) => {
        console.error('Failed to load submissions:', err);
        if (isMounted) {
          setFetchError(err.message || 'Failed to load form submissions.');
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [form_id]);

  const selectStatusFields = useMemo(
    () => statusConfig.fields.filter((f) => (f.type || 'select') === 'select'),
    [statusConfig.fields]
  );

  // 1. Global search filter
  const searchFilteredSubmissions = useMemo(() => {
    if (!searchTerm.trim()) return submissions;
    const term = searchTerm.toLowerCase();
    return submissions.filter((sub) => {
      return (
        (sub.applicant_token || '').toLowerCase().includes(term) ||
        (sub.applicant_seq_num && String(sub.applicant_seq_num).includes(term)) ||
        (sub.applicant_name || '').toLowerCase().includes(term) ||
        (sub.locale || '').toLowerCase().includes(term) ||
        JSON.stringify(sub.response || '').toLowerCase().includes(term) ||
        JSON.stringify(sub.status_data || '').toLowerCase().includes(term)
      );
    });
  }, [submissions, searchTerm]);

  // 2. Per-column filter & sort engine
  const allFilterableColumnIds = useMemo(
    () => ['_processed', '_archived', '_test', ...columns.map((c) => c.id)],
    [columns]
  );

  const getCellValue = useCallback(
    (sub: any, colId: string) =>
      getSubmissionFilterValue(sub, colId, statusConfig.fields),
    [statusConfig.fields]
  );

  const {
    filteredRows: filteredSubmissions,
    optionsByColumn,
    columnFilters,
    sortConfig,
    activeFilterCount,
    setColumnFilter,
    setSortConfig,
    clearAllFilters,
  } = useAdminTableFilters({
    rows: searchFilteredSubmissions,
    columnIds: allFilterableColumnIds,
    getCellValue,
  });

  const hasTestData = submissions.some((sub) => sub.is_test);

  const toggleColumnVisibility = (colId: string) => {
    setColumns((cols) =>
      cols.map((c) => (c.id === colId ? { ...c, visible: !c.visible } : c))
    );
  };

  const moveColumn = (index: number, direction: 'up' | 'down') => {
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === columns.length - 1) return;
    const next = [...columns];
    const target = direction === 'up' ? index - 1 : index + 1;
    [next[index], next[target]] = [next[target], next[index]];
    setColumns(next);
  };

  const handleSelectAll = (checked: boolean) => {
    setSelectedRows(checked ? filteredSubmissions.map((s) => s.id) : []);
  };

  const handleSelectRow = (id: string) => {
    setSelectedRows((prev) =>
      prev.includes(id) ? prev.filter((rowId) => rowId !== id) : [...prev, id]
    );
  };

  const toggleProcessed = async (sub: any) => {
    if (!permissions.canProcess) return;
    const nextStatus = !sub.is_processed;
    setSubmissions((subs) =>
      subs.map((s) =>
        s.id === sub.id ? { ...s, is_processed: nextStatus } : s
      )
    );
    try {
      await toggleSubmissionProcessedStatus(sub.id, sub.is_processed || false);
    } catch {
      setSubmissions((subs) =>
        subs.map((s) =>
          s.id === sub.id ? { ...s, is_processed: sub.is_processed } : s
        )
      );
      alert('Failed to update status in database.');
    }
  };

  const toggleArchived = async (sub: any) => {
    if (!permissions.canArchive) return;
    const nextStatus = !sub.is_archived;
    setSubmissions((subs) =>
      subs.map((s) =>
        s.id === sub.id ? { ...s, is_archived: nextStatus } : s
      )
    );
    try {
      await toggleSubmissionArchivedStatus(sub.id, sub.is_archived || false);
    } catch {
      setSubmissions((subs) =>
        subs.map((s) =>
          s.id === sub.id ? { ...s, is_archived: sub.is_archived } : s
        )
      );
      alert('Failed to update archive status in database.');
    }
  };

  const handleInlineStatusChange = async (
    sub: any,
    fieldKey: string,
    newValue: string
  ) => {
    if (!permissions.canProcess) return;
    const prevStatusData = sub.status_data || {};
    const nextStatusData = { ...prevStatusData };
    if (!newValue) delete nextStatusData[fieldKey];
    else nextStatusData[fieldKey] = newValue;

    setSubmissions((subs) =>
      subs.map((s) =>
        s.id === sub.id ? { ...s, status_data: nextStatusData } : s
      )
    );

    try {
      await updateSubmissionStatusField(sub.id, fieldKey, newValue || null);
    } catch {
      setSubmissions((subs) =>
        subs.map((s) =>
          s.id === sub.id ? { ...s, status_data: prevStatusData } : s
        )
      );
      alert('Failed to update status field.');
    }
  };

  const handleBulkStatusApply = async () => {
    const activeKey = bulkFieldKey || selectStatusFields[0]?.key;
    if (!permissions.canProcess || selectedRows.length === 0 || !activeKey)
      return;
    setIsBulkUpdatingStatus(true);
    try {
      await bulkUpdateSubmissionStatusField(
        selectedRows,
        activeKey,
        bulkOptionValue || null
      );
      setSubmissions((subs) =>
        subs.map((s) => {
          if (!selectedRows.includes(s.id)) return s;
          const nextData = { ...(s.status_data || {}) };
          if (!bulkOptionValue) delete nextData[activeKey];
          else nextData[activeKey] = bulkOptionValue;
          return { ...s, status_data: nextData };
        })
      );
      triggerToast(`Updated status for ${selectedRows.length} submissions!`);
    } catch {
      alert('Failed to bulk update status.');
    } finally {
      setIsBulkUpdatingStatus(false);
    }
  };

  const handleSaveStatusConfig = async (newConfig: FormStatusConfig) => {
    const res = await saveFormStatusConfig(form_id, newConfig);
    if (res.success) {
      setStatusConfig(res.status_config);
      setColumns(buildSubmissionColumns(formConfig, res.status_config));
      const firstSelect = res.status_config.fields.find(
        (f) => (f.type || 'select') === 'select'
      );
      if (firstSelect && !bulkFieldKey) setBulkFieldKey(firstSelect.key);
      triggerToast('Status Inquiry configuration saved!');
    }
  };

  const handleExportCSV = async () => {
    if (selectedRows.length === 0) return;

    downloadSubmissionsCSV({
      formConfig,
      statusConfig,
      columns,
      submissions,
      selectedIds: selectedRows,
    });

    try {
      if (permissions.canProcess) {
        await bulkMarkAsProcessed(selectedRows);
        setSubmissions((subs) =>
          subs.map((sub) =>
            selectedRows.includes(sub.id)
              ? { ...sub, is_processed: true }
              : sub
          )
        );
      }
      setSelectedRows([]);
      triggerToast('CSV Exported & records marked as processed!');
    } catch {
      alert(
        'Export successful, but failed to flag records as processed in the database.'
      );
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-gray-50 p-8 h-full font-sans relative">
      {toastMessage && (
        <div className="fixed top-8 left-1/2 -translate-x-1/2 bg-gray-900 text-white px-6 py-3 rounded-lg shadow-xl flex items-center space-x-3 z-50 animate-in fade-in slide-in-from-top-4">
          <Check className="w-5 h-5 text-emerald-400" />
          <span className="text-sm font-medium">{toastMessage}</span>
        </div>
      )}

      <AdminPageHeader
        title={`Submissions: ${formConfig?.title || 'Untitled Form'}`}
        backHref="/admin/forms"
        backLabel="Back to Forms"
      >
        <span className="text-sm text-gray-500 font-medium mr-2">
          {selectedRows.length} selected
        </span>

        {permissions.canProcess && !formConfig?.is_followup && (
          <button
            type="button"
            onClick={() => setShowStatusModal(true)}
            className="inline-flex items-center px-4 py-2.5 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-sm font-semibold rounded-lg shadow-2xs transition-colors cursor-pointer"
          >
            <ClipboardCheck className="w-4 h-4 mr-2 text-indigo-600" />
            <span>Status Inquiry Config</span>
            {statusConfig.enabled && (
              <span className="ml-2 px-1.5 py-0.5 text-[10px] font-bold bg-emerald-100 text-emerald-700 rounded-full">
                LIVE
              </span>
            )}
          </button>
        )}

        {permissions.canExport && (
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={selectedRows.length === 0}
            className={`inline-flex items-center px-4 py-2.5 text-white text-sm font-semibold rounded-lg shadow-xs transition-colors focus:outline-none ${
              selectedRows.length > 0
                ? 'bg-emerald-600 hover:bg-emerald-700 focus:ring-2 focus:ring-emerald-500 cursor-pointer'
                : 'bg-emerald-300 cursor-not-allowed'
            }`}
          >
            <Download className="w-4 h-4 mr-2" /> Export Selected CSV
          </button>
        )}
      </AdminPageHeader>

      {permissions.canProcess && (
        <BulkStatusBar
          selectedCount={selectedRows.length}
          selectFields={selectStatusFields}
          bulkFieldKey={bulkFieldKey}
          bulkOptionValue={bulkOptionValue}
          isApplying={isBulkUpdatingStatus}
          onChangeFieldKey={setBulkFieldKey}
          onChangeOptionValue={setBulkOptionValue}
          onApply={handleBulkStatusApply}
        />
      )}

      <AdminTableToolbar
        search={searchTerm}
        onSearchChange={setSearchTerm}
        searchPlaceholder="Search data, names, codes, or status..."
      >
        <AdminFilterResetButton
          activeFilterCount={activeFilterCount}
          onReset={clearAllFilters}
        />

        <ColumnManagerPopover
          columns={columns}
          isOpen={showColManager}
          onToggleOpen={() => setShowColManager((v) => !v)}
          onMoveColumn={moveColumn}
          onToggleVisibility={toggleColumnVisibility}
        />
      </AdminTableToolbar>

      <AdminTableCard
        isLoading={isLoading}
        loadingText="Loading submissions..."
        isEmpty={submissions.length === 0}
        emptyTitle="No submissions found"
        emptyDescription={
          fetchError || 'No responses have been submitted to this form yet.'
        }
      >
        <SubmissionsTable
          formConfig={formConfig}
          statusConfig={statusConfig}
          columns={columns}
          submissions={filteredSubmissions}
          selectedRows={selectedRows}
          hasTestData={hasTestData}
          permissions={permissions}
          optionsByColumn={optionsByColumn}
          columnFilters={columnFilters}
          sortConfig={sortConfig}
          onChangeFilter={setColumnFilter}
          onChangeSort={setSortConfig}
          onSelectAll={handleSelectAll}
          onSelectRow={handleSelectRow}
          onToggleProcessed={toggleProcessed}
          onToggleArchived={toggleArchived}
          onInlineStatusChange={handleInlineStatusChange}
        />
      </AdminTableCard>

      <StatusConfigModal
        isOpen={showStatusModal}
        onClose={() => setShowStatusModal(false)}
        initialConfig={statusConfig}
        formSlug={formConfig?.slug}
        formFields={formConfig?.schema?.fields || []}
        onSave={handleSaveStatusConfig}
      />
    </div>
  );
}