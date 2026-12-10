// components/admin/lodge/LodgeWorkspaceClient.tsx
'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BedDouble,
  CalendarDays,
  Check,
  Download,
  Inbox,
  Loader2,
  Plus,
  Settings2,
  Users,
  Link2,
} from 'lucide-react';
import {
  bootstrapLodgeForm,
  getLodgeStayAuditLogs,
  getLodgeWorkspaceData,
  saveLodgeConfig,
  saveLodgeStatusConfig,
  toggleLodgeStayArchived,
  toggleLodgeStayProcessed,
  updateLodgeFormStatus,
  updateLodgeStayStatusField,
} from '@/app/admin/(dashboard)/lodge/actions';
import { getTodayIsoInTimeZone } from '@/lib/form-engine-utils';
import {
  hydrateLodgeStays,
  normalizeLodgeConfig,
  type HydratedLodgeStay,
  type LodgeConfig,
} from '@/lib/lodge';
import {
  normalizeStatusConfig,
  type FormStatusConfig,
} from '@/lib/status-inquiry';
import StatusConfigModal from '@/components/admin/forms/StatusConfigModal';
import {
  formatCsvDate,
  formatCsvDateTime,
} from '@/components/admin/forms/submissions/submission-table-utils';
import LodgeLatestTab from './LodgeLatestTab';
import LodgePerDayTab from './LodgePerDayTab';
import LodgePerGuestTab from './LodgePerGuestTab';
import LodgeSettingsTab from './LodgeSettingsTab';
import LodgeStayDrawer from './LodgeStayDrawer';

type LodgeTab = 'latest' | 'per_day' | 'per_guest' | 'settings';

interface LodgeWorkspaceClientProps {
  permissions: {
    canRead: boolean;
    canProcess: boolean;
    canArchive: boolean;
    canManage: boolean;
  };
}

function escapeCSV(val: unknown): string {
  if (val === null || val === undefined || val === '') return '""';
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function LodgeWorkspaceClient({
  permissions,
}: LodgeWorkspaceClientProps) {
  const [activeTab, setActiveTab] = useState<LodgeTab>('latest');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [form, setForm] = useState<any>(null);
  const [rawSubmissions, setRawSubmissions] = useState<any[]>([]);
  const [candidateForms, setCandidateForms] = useState<any[]>([]);
  const [availableEvents, setAvailableEvents] = useState<any[]>([]);

  const [showTest, setShowTest] = useState(false);
  const [activeStayId, setActiveStayId] = useState<string | null>(null);
  const [showStatusModal, setShowStatusModal] = useState(false);

  // Bootstrap Form State
  const [bootstrapMode, setBootstrapMode] = useState<'bind' | 'create'>('bind');
  const [bindFormId, setBindFormId] = useState('');
  const [createEventId, setCreateEventId] = useState('');
  const [createTitle, setCreateTitle] = useState('Lodge Stay Application');
  const [createSlug, setCreateSlug] = useState('stay-lodge');
  const [isBootstrapping, setIsBootstrapping] = useState(false);

  const triggerToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const loadWorkspace = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const data = await getLodgeWorkspaceData();
      setForm(data.form);
      setRawSubmissions(data.submissions || []);
      setCandidateForms(data.candidateForms || []);
      setAvailableEvents(data.availableEvents || []);
      if (!data.form) {
        if ((data.candidateForms || []).length > 0) {
          setBootstrapMode('bind');
          setBindFormId(data.candidateForms[0].id);
        } else {
          setBootstrapMode('create');
        }
        if ((data.availableEvents || []).length > 0) {
          setCreateEventId(data.availableEvents[0].id);
        }
      }
    } catch (err: any) {
      setLoadError(err.message || 'Failed to load Lodge workspace.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const statusConfig: FormStatusConfig = useMemo(
    () => normalizeStatusConfig(form?.status_config),
    [form?.status_config]
  );

  const lodgeConfig: LodgeConfig = useMemo(
    () => normalizeLodgeConfig(form?.lodge_config),
    [form?.lodge_config]
  );

  const eventTimezone = form?.events?.timezone || 'Asia/Hong_Kong';
  const todayIso = useMemo(
    () => getTodayIsoInTimeZone(eventTimezone),
    [eventTimezone]
  );

  const hydratedStays = useMemo(
    () =>
      hydrateLodgeStays({
        submissions: rawSubmissions,
        formSchema: form?.schema,
        statusConfig,
        lodgeConfig,
      }),
    [rawSubmissions, form?.schema, statusConfig, lodgeConfig]
  );

  const hasTestData = useMemo(
    () => rawSubmissions.some((s) => Boolean(s.is_test)),
    [rawSubmissions]
  );

  const activeStay = useMemo(
    () => hydratedStays.find((s) => s.id === activeStayId) || null,
    [hydratedStays, activeStayId]
  );

  // Optimistic Stay Mutations
  const handleInlineStatusChange = async (
    stay: HydratedLodgeStay,
    fieldKey: string,
    nextValue: string
  ) => {
    if (!permissions.canProcess) return;
    const prevRows = rawSubmissions;

    setRawSubmissions((rows) =>
      rows.map((r) => {
        if (r.id !== stay.id) return r;
        const nextData = { ...(r.status_data || {}) };
        if (!nextValue) delete nextData[fieldKey];
        else nextData[fieldKey] = nextValue;
        return { ...r, status_data: nextData };
      })
    );

    try {
      await updateLodgeStayStatusField(stay.id, fieldKey, nextValue || null);
      triggerToast(`Updated ${fieldKey}`);
    } catch (err: any) {
      setRawSubmissions(prevRows);
      alert(err.message || 'Failed to update stay field.');
    }
  };

  const handleToggleProcessed = async (stay: HydratedLodgeStay) => {
    if (!permissions.canProcess) return;
    const prevRows = rawSubmissions;
    setRawSubmissions((rows) =>
      rows.map((r) =>
        r.id === stay.id ? { ...r, is_processed: !stay.isProcessed } : r
      )
    );
    try {
      await toggleLodgeStayProcessed(stay.id, stay.isProcessed);
    } catch (err: any) {
      setRawSubmissions(prevRows);
      alert(err.message || 'Failed to update processed status.');
    }
  };

  const handleToggleArchived = async (stay: HydratedLodgeStay) => {
    if (!permissions.canArchive) return;
    const prevRows = rawSubmissions;
    setRawSubmissions((rows) =>
      rows.map((r) =>
        r.id === stay.id ? { ...r, is_archived: !stay.isArchived } : r
      )
    );
    try {
      await toggleLodgeStayArchived(stay.id, stay.isArchived);
      triggerToast(stay.isArchived ? 'Submission restored' : 'Submission archived');
    } catch (err: any) {
      setRawSubmissions(prevRows);
      alert(err.message || 'Failed to update archive flag.');
    }
  };

  const handleExportCSV = () => {
    const exportRows = hydratedStays.filter(
      (s) => (showTest || !s.isTest) && !s.isArchived
    );
    if (exportRows.length === 0) return;

    const headers = [
      'Submitted At',
      'Application Code',
      'Guest Name',
      'Mobile',
      'Sex',
      'Guest Type',
      'Status',
      'Actual Check-In',
      'Actual Check-Out',
      'Nights',
      'Requested Check-In',
      'Requested Check-Out',
      'Is Test',
    ].join(',');

    const lines = exportRows.map((s) =>
      [
        escapeCSV(formatCsvDateTime(s.createdAt, eventTimezone)),
        escapeCSV(s.applicantToken),
        escapeCSV(s.profile.displayName),
        escapeCSV(s.profile.mobile),
        escapeCSV(s.profile.sex),
        escapeCSV(s.guestType),
        escapeCSV(s.statusValue),
        escapeCSV(formatCsvDate(s.actualCheckIn, eventTimezone)),
        escapeCSV(formatCsvDate(s.actualCheckOut, eventTimezone)),
        escapeCSV(s.nights ?? ''),
        escapeCSV(formatCsvDate(s.requestedCheckIn, eventTimezone)),
        escapeCSV(formatCsvDate(s.requestedCheckOut, eventTimezone)),
        escapeCSV(s.isTest ? 'TRUE' : 'FALSE'),
      ].join(',')
    );

    const blob = new Blob(['\uFEFF' + [headers, ...lines].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Lodge_Stays_${todayIso}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    triggerToast(`Exported ${exportRows.length} stay records`);
  };

  const handleBootstrapSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsBootstrapping(true);
    try {
      if (bootstrapMode === 'bind') {
        if (!bindFormId) {
          alert('Please select a form to designate as the Lodge intake form.');
          return;
        }
        await bootstrapLodgeForm({ mode: 'bind', formId: bindFormId });
      } else {
        await bootstrapLodgeForm({
          mode: 'create',
          eventId: createEventId,
          title: createTitle,
          slug: createSlug,
        });
      }
      await loadWorkspace();
      setActiveTab('settings');
      triggerToast('Lodge form initialized!');
    } catch (err: any) {
      alert(err.message || 'Failed to initialize Lodge form.');
    } finally {
      setIsBootstrapping(false);
    }
  };

  const handleSaveStatusConfig = async (nextConfig: FormStatusConfig) => {
    if (!form) return;
    const res = await saveLodgeStatusConfig(form.id, nextConfig);
    if (res.success) {
      setForm((prev: any) => ({ ...prev, status_config: res.status_config }));
      triggerToast('Status Inquiry configuration saved!');
    }
  };

  const handleSaveLodgeConfig = async (nextConfig: LodgeConfig) => {
    if (!form) return;
    const res = await saveLodgeConfig(form.id, nextConfig);
    if (res.success) {
      setForm((prev: any) => ({ ...prev, lodge_config: res.lodge_config }));
      triggerToast('Lodge occupancy mapping saved!');
    }
  };

  const handleUpdateFormStatus = async (
    nextStatus: 'draft' | 'open' | 'closed'
  ) => {
    if (!form) return;
    const res = await updateLodgeFormStatus(form.id, nextStatus);
    if (res.success) {
      setForm((prev: any) => ({ ...prev, status: res.status }));
      triggerToast(`Form status set to ${res.status.toUpperCase()}`);
    }
  };

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center h-full bg-gray-50">
        <div className="flex items-center gap-2 text-sm text-gray-500 font-medium">
          <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
          <span>Loading Lodge workspace...</span>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex-1 p-8 bg-gray-50 h-full">
        <div className="max-w-xl mx-auto p-6 rounded-2xl bg-red-50 border border-red-200 text-sm text-red-800">
          {loadError}
        </div>
      </div>
    );
  }

  // ONE-TIME BOOTSTRAP SCREEN WHEN NO `module_scope = 'lodge'` FORM EXISTS
  if (!form) {
    return (
      <div className="flex-1 overflow-y-auto bg-gray-50 p-8 h-full font-sans">
        <div className="max-w-2xl mx-auto bg-white rounded-2xl border border-gray-200 shadow-xs p-8 space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
              <BedDouble className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-gray-900">
                Initialize Lodge Management Module
              </h1>
              <p className="text-xs text-gray-500 mt-0.5">
                Designate a single intake form (`module_scope = &apos;lodge&apos;`) to power stay applications, Male/Female occupancy tracking, and multi-stay status inquiry.
              </p>
            </div>
          </div>

          {!permissions.canManage ? (
            <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 text-sm text-gray-600">
              No Lodge intake form has been configured yet. Please contact a Lodge Admin (`lodge:manage`) to initialize this workspace.
            </div>
          ) : (
            <form onSubmit={handleBootstrapSubmit} className="space-y-5">
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-gray-100">
                <button
                  type="button"
                  onClick={() => setBootstrapMode('bind')}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    bootstrapMode === 'bind'
                      ? 'bg-white text-indigo-700 shadow-2xs'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Designate Existing Form</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBootstrapMode('create')}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    bootstrapMode === 'create'
                      ? 'bg-white text-indigo-700 shadow-2xs'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create New Lodge Form</span>
                </button>
              </div>

              {bootstrapMode === 'bind' ? (
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-gray-700">
                    Select Existing Form to Move into `/admin/lodge`
                  </label>
                  {candidateForms.length === 0 ? (
                    <p className="text-xs text-gray-500">
                      No eligible general non-followup forms found. Switch to &ldquo;Create New Lodge Form&rdquo;.
                    </p>
                  ) : (
                    <select
                      value={bindFormId}
                      onChange={(e) => setBindFormId(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm bg-white border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none"
                    >
                      {candidateForms.map((cf) => (
                        <option key={cf.id} value={cf.id}>
                          [{cf.events?.code || 'NO-CODE'}] {cf.title} (/form/
                          {cf.slug}) — {cf.status}
                        </option>
                      ))}
                    </select>
                  )}
                  <p className="text-xs text-gray-500 leading-relaxed">
                    Promoting an existing form keeps all existing submissions and its public URL intact, isolates it from `/admin/forms`, and unlocks Lodge occupancy controls.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Umbrella Event (Supplies Event Code &amp; Timezone) *
                    </label>
                    <select
                      required
                      value={createEventId}
                      onChange={(e) => setCreateEventId(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm bg-white border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none"
                    >
                      <option value="">-- Select Umbrella Event --</option>
                      {availableEvents.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          [{ev.code || 'NO-CODE'}] {ev.title_zh} ({ev.timezone})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Form Internal Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={createTitle}
                      onChange={(e) => setCreateTitle(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm bg-white border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Public URL Slug (`/form/...`) *
                    </label>
                    <input
                      type="text"
                      required
                      value={createSlug}
                      onChange={(e) => setCreateSlug(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm font-mono bg-white border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={
                  isBootstrapping ||
                  (bootstrapMode === 'bind' && !bindFormId) ||
                  (bootstrapMode === 'create' && !createEventId)
                }
                className="w-full py-2.5 px-4 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 shadow-xs disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
              >
                {isBootstrapping && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {bootstrapMode === 'bind'
                    ? 'Designate Selected Form as Lodge Form'
                    : 'Create & Initialize Lodge Form'}
                </span>
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto bg-gray-50 p-6 md:p-8 h-full font-sans relative">
      {toastMessage && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 bg-gray-900 text-white px-5 py-2.5 rounded-lg shadow-xl flex items-center gap-2.5 z-50 animate-in fade-in slide-in-from-top-4">
          <Check className="w-4 h-4 text-emerald-400" />
          <span className="text-xs font-semibold">{toastMessage}</span>
        </div>
      )}

      {/* TOP HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
            <BedDouble className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900 tracking-tight">
              Lodge Management
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              {form.title} · Code{' '}
              <span className="font-mono font-bold text-indigo-700">
                {form.events?.code || form.schema?.interimEventCode || 'STAY'}
              </span>{' '}
              · {hydratedStays.filter((s) => !s.isTest && !s.isArchived).length}{' '}
              active stays
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {permissions.canProcess && (
            <button
              type="button"
              onClick={handleExportCSV}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold rounded-lg shadow-2xs transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Export Stays CSV</span>
            </button>
          )}
        </div>
      </div>

      {/* 4-TAB NAVIGATION BAR */}
      <div className="border-b border-gray-200 mb-6 flex items-center gap-1 overflow-x-auto">
        {(
          [
            { id: 'latest', label: 'Latest Submissions', icon: Inbox, show: true },
            { id: 'per_day', label: 'Per Day', icon: CalendarDays, show: true },
            { id: 'per_guest', label: 'Per Guest', icon: Users, show: true },
            {
              id: 'settings',
              label: 'Settings & Form',
              icon: Settings2,
              show: permissions.canManage,
            },
          ] as const
        )
          .filter((t) => t.show)
          .map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'border-indigo-600 text-indigo-700'
                    : 'border-transparent text-gray-500 hover:text-gray-900 hover:border-gray-300'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
      </div>

      {/* ACTIVE TAB CONTENT */}
      {activeTab === 'latest' && (
        <LodgeLatestTab
          stays={hydratedStays}
          statusConfig={statusConfig}
          lodgeConfig={lodgeConfig}
          canProcess={permissions.canProcess}
          canArchive={permissions.canArchive}
          showTest={showTest}
          hasTestData={hasTestData}
          onToggleShowTest={() => setShowTest((v) => !v)}
          onInspectStay={(s) => setActiveStayId(s.id)}
          onInlineStatusChange={handleInlineStatusChange}
          onToggleArchived={handleToggleArchived}
        />
      )}

      {activeTab === 'per_day' && (
        <LodgePerDayTab
          stays={hydratedStays}
          statusConfig={statusConfig}
          lodgeConfig={lodgeConfig}
          todayIso={todayIso}
          eventTimezone={eventTimezone}
          canProcess={permissions.canProcess}
          canManage={permissions.canManage}
          showTest={showTest}
          hasTestData={hasTestData}
          onToggleShowTest={() => setShowTest((v) => !v)}
          onInspectStay={(s) => setActiveStayId(s.id)}
          onInlineStatusChange={handleInlineStatusChange}
          onJumpToSettings={() => setActiveTab('settings')}
        />
      )}

      {activeTab === 'per_guest' && (
        <LodgePerGuestTab
          stays={hydratedStays}
          formSchema={form.schema}
          statusConfig={statusConfig}
          lodgeConfig={lodgeConfig}
          todayIso={todayIso}
          canProcess={permissions.canProcess}
          showTest={showTest}
          hasTestData={hasTestData}
          onToggleShowTest={() => setShowTest((v) => !v)}
          onInspectStay={(s) => setActiveStayId(s.id)}
          onInlineStatusChange={handleInlineStatusChange}
        />
      )}

      {activeTab === 'settings' && permissions.canManage && (
        <LodgeSettingsTab
          form={form}
          statusConfig={statusConfig}
          lodgeConfig={lodgeConfig}
          canManage={permissions.canManage}
          onUpdateFormStatus={handleUpdateFormStatus}
          onOpenStatusConfig={() => setShowStatusModal(true)}
          onSaveLodgeConfig={handleSaveLodgeConfig}
          onFormSchemaSaved={loadWorkspace}
        />
      )}

      {/* SHARED STAY DETAIL SLIDE-OVER DRAWER */}
      <LodgeStayDrawer
        stay={activeStay}
        formSchema={form.schema}
        statusConfig={statusConfig}
        lodgeConfig={lodgeConfig}
        canProcess={permissions.canProcess}
        canArchive={permissions.canArchive}
        onClose={() => setActiveStayId(null)}
        onUpdateStatusField={handleInlineStatusChange}
        onToggleProcessed={handleToggleProcessed}
        onToggleArchived={handleToggleArchived}
        onLoadAuditLogs={getLodgeStayAuditLogs}
      />

      {/* SHARED STATUS CONFIG MODAL */}
      <StatusConfigModal
        isOpen={showStatusModal}
        onClose={() => setShowStatusModal(false)}
        initialConfig={statusConfig}
        formSlug={form?.slug}
        formFields={form?.schema?.fields || []}
        onSave={handleSaveStatusConfig}
      />
    </div>
  );
}