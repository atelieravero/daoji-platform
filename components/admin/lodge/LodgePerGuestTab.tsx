// components/admin/lodge/LodgePerGuestTab.tsx
'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Beaker,
  ChevronDown,
  ChevronRight,
  Eye,
  Trash2,
  User,
} from 'lucide-react';
import AdminTableToolbar from '@/components/admin/shared/AdminTableToolbar';
import AdminTableCard from '@/components/admin/shared/AdminTableCard';
import SubmissionStatusCell from '@/components/admin/forms/submissions/SubmissionStatusCell';
import {
  buildLodgeGuestDirectory,
  formatShortCalendarDate,
  type HydratedLodgeStay,
  type LodgeConfig,
} from '@/lib/lodge';
import type { FormStatusConfig } from '@/lib/status-inquiry';

interface LodgePerGuestTabProps {
  stays: HydratedLodgeStay[];
  formSchema: any;
  statusConfig: FormStatusConfig;
  lodgeConfig: LodgeConfig;
  todayIso: string;
  canProcess: boolean;
  showTest: boolean;
  hasTestData: boolean;
  onToggleShowTest: () => void;
  onInspectStay: (stay: HydratedLodgeStay) => void;
  onInlineStatusChange: (
    stay: HydratedLodgeStay,
    fieldKey: string,
    nextValue: string
  ) => Promise<void>;
}

export default function LodgePerGuestTab({
  stays,
  formSchema,
  statusConfig,
  lodgeConfig,
  todayIso,
  canProcess,
  showTest,
  hasTestData,
  onToggleShowTest,
  onInspectStay,
  onInlineStatusChange,
}: LodgePerGuestTabProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [expandedToken, setExpandedToken] = useState<string | null>(null);

  const statusField = statusConfig.fields.find(
    (f) => f.key === lodgeConfig.statusKey
  );

  const guests = useMemo(
    () =>
      buildLodgeGuestDirectory({
        stays,
        todayIso,
        includeTest: showTest,
        includeArchived,
      }),
    [stays, todayIso, showTest, includeArchived]
  );

  const filteredGuests = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return guests;
    return guests.filter(
      (g) =>
        g.profile.displayName.toLowerCase().includes(term) ||
        g.applicantToken.toLowerCase().includes(term) ||
        g.profile.mobile.toLowerCase().includes(term)
    );
  }, [guests, searchTerm]);

  const schemaFields: any[] = Array.isArray(formSchema?.fields)
    ? formSchema.fields.filter(
        (f: any) => f.type !== 'info' && f.type !== 'file' && Boolean(f.dataKey)
      )
    : [];

  return (
    <div className="space-y-4">
      <AdminTableToolbar
        search={searchTerm}
        onSearchChange={setSearchTerm}
        searchPlaceholder="Search guest by name, phone, or application code..."
      >
        <button
          type="button"
          onClick={() => setIncludeArchived((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
            includeArchived
              ? 'bg-amber-50 text-amber-800 border-amber-300'
              : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'
          }`}
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>{includeArchived ? 'Including Archived' : 'Include Archived'}</span>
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
        isEmpty={filteredGuests.length === 0}
        emptyTitle="No guests found"
        emptyDescription="Guests appear here grouped by their Application Code."
      >
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50/80">
            <tr>
              <th className="w-10 px-3 py-3" />
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700">
                Guest Name
              </th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500">
                Application Code
              </th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500">
                Mobile
              </th>
              <th className="px-3 py-3 text-center text-xs font-semibold text-gray-500">
                Sex
              </th>
              <th className="px-3 py-3 text-center text-xs font-semibold text-gray-500">
                Stays
              </th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700">
                Next / Latest Stay
              </th>
            </tr>
          </thead>

          <tbody className="bg-white divide-y divide-gray-100">
            {filteredGuests.map((guest) => {
              const isExpanded = expandedToken === guest.applicantToken;
              const highlightStay = guest.nextOrLatestStay;

              const anchorFields = schemaFields
                .filter(
                  (f) =>
                    guest.profile.anchorResponse[f.dataKey] !== undefined &&
                    guest.profile.anchorResponse[f.dataKey] !== ''
                )
                .slice(0, 8);

              return (
                <React.Fragment key={guest.applicantToken}>
                  <tr
                    onClick={() =>
                      setExpandedToken(isExpanded ? null : guest.applicantToken)
                    }
                    className={`transition-colors cursor-pointer ${
                      isExpanded ? 'bg-indigo-50/50' : 'hover:bg-gray-50/80'
                    }`}
                  >
                    <td className="px-3 py-3.5 text-center text-gray-400">
                      {isExpanded ? (
                        <ChevronDown className="w-4 h-4 mx-auto text-indigo-600" />
                      ) : (
                        <ChevronRight className="w-4 h-4 mx-auto" />
                      )}
                    </td>

                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-gray-900">
                          {guest.profile.displayName}
                        </span>
                        {guest.profile.hasDuplicateAnchors && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                            <AlertTriangle className="w-3 h-3" />
                            Duplicate Profile
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 whitespace-nowrap text-xs font-mono font-bold text-indigo-700">
                      {guest.applicantToken}
                    </td>

                    <td className="px-4 py-3.5 whitespace-nowrap text-xs font-mono text-gray-600">
                      {guest.profile.mobile || '—'}
                    </td>

                    <td className="px-3 py-3.5 whitespace-nowrap text-center">
                      <span
                        className={`inline-flex items-center justify-center w-7 h-6 rounded-md text-xs font-bold border ${
                          guest.profile.sex === 'male'
                            ? 'bg-sky-50 text-sky-700 border-sky-200'
                            : guest.profile.sex === 'female'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-gray-100 text-gray-500 border-gray-200'
                        }`}
                      >
                        {guest.profile.sex === 'male'
                          ? 'M'
                          : guest.profile.sex === 'female'
                            ? 'F'
                            : '?'}
                      </span>
                    </td>

                    <td className="px-3 py-3.5 whitespace-nowrap text-center">
                      <span className="px-2 py-0.5 rounded-full text-xs font-mono font-bold bg-gray-100 text-gray-700">
                        {guest.activeStays}
                      </span>
                    </td>

                    <td className="px-4 py-3.5 whitespace-nowrap text-xs">
                      {highlightStay ? (
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono font-semibold text-gray-900">
                            {formatShortCalendarDate(highlightStay.actualCheckIn)}{' '}
                            →{' '}
                            {formatShortCalendarDate(
                              highlightStay.actualCheckOut
                            )}
                          </span>
                          {highlightStay.statusValue && (
                            <span className="px-2 py-0.5 rounded-md bg-gray-100 text-gray-700 font-mono text-[11px] font-semibold">
                              {highlightStay.statusValue}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </td>
                  </tr>

                  {isExpanded && (
                    <tr className="bg-gray-50/70">
                      <td colSpan={7} className="px-6 py-5">
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                          {/* ANCHOR PERSONAL INFO (READ-ONLY) */}
                          <div className="lg:col-span-5 bg-white rounded-xl border border-gray-200 p-4 space-y-3">
                            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-500 pb-2 border-b border-gray-100">
                              <User className="w-3.5 h-3.5 text-indigo-600" />
                              <span>Anchor Profile (Read-Only)</span>
                            </div>

                            {!guest.profile.anchorSubmissionId ? (
                              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                                Active anchor row missing or archived.
                              </p>
                            ) : (
                              <dl className="space-y-1.5 text-xs">
                                {anchorFields.map((f) => {
                                  const val =
                                    guest.profile.anchorResponse[f.dataKey];
                                  return (
                                    <div
                                      key={f.dataKey}
                                      className="grid grid-cols-12 gap-2"
                                    >
                                      <dt className="col-span-5 text-gray-500 truncate">
                                        {f.labelZh || f.labelEn || f.dataKey}
                                      </dt>
                                      <dd className="col-span-7 text-gray-900 font-medium break-words">
                                        {Array.isArray(val)
                                          ? val.join(', ')
                                          : String(val)}
                                      </dd>
                                    </div>
                                  );
                                })}
                              </dl>
                            )}
                          </div>

                          {/* CHRONOLOGICAL STAY HISTORY */}
                          <div className="lg:col-span-7 bg-white rounded-xl border border-gray-200 overflow-hidden">
                            <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-200 text-xs font-bold uppercase tracking-wider text-gray-500">
                              Stay History ({guest.stays.length})
                            </div>
                            <div className="divide-y divide-gray-100">
                              {guest.stays.map((stay) => {
                                const isAdjusted =
                                  stay.isCheckInAdjusted ||
                                  stay.isCheckOutAdjusted;
                                return (
                                  <div
                                    key={stay.id}
                                    onClick={() => onInspectStay(stay)}
                                    className={`px-4 py-3 flex items-center justify-between gap-3 hover:bg-indigo-50/30 transition-colors cursor-pointer ${
                                      stay.isArchived ? 'bg-amber-50/40' : ''
                                    }`}
                                  >
                                    <div className="space-y-0.5 text-xs">
                                      <div className="flex items-center gap-2 font-mono font-semibold text-gray-900">
                                        <span>
                                          {stay.actualCheckIn || '—'} →{' '}
                                          {stay.actualCheckOut || '—'}
                                        </span>
                                        {stay.nights !== null && (
                                          <span className="px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 text-[10px]">
                                            {stay.nights}n
                                          </span>
                                        )}
                                        {stay.isAnchorRow && (
                                          <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-sans font-bold">
                                            Anchor
                                          </span>
                                        )}
                                        {stay.isArchived && (
                                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-sans font-bold">
                                            Archived
                                          </span>
                                        )}
                                      </div>

                                      <div className="text-[11px] text-gray-500 font-mono">
                                        Submitted{' '}
                                        {new Date(
                                          stay.createdAt
                                        ).toLocaleDateString()}
                                        {isAdjusted && (
                                          <span className="ml-2 text-gray-400 line-through">
                                            Req: {stay.requestedCheckIn || '—'}{' '}
                                            → {stay.requestedCheckOut || '—'}
                                          </span>
                                        )}
                                      </div>
                                    </div>

                                    <div
                                      className="flex items-center gap-2 shrink-0"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      {statusField && (
                                        <SubmissionStatusCell
                                          submissionId={stay.id}
                                          field={statusField}
                                          value={
                                            stay.statusData?.[
                                              statusField.key
                                            ] || ''
                                          }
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
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => onInspectStay(stay)}
                                        className="p-1.5 rounded-lg text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                                        title="Open stay details"
                                      >
                                        <Eye className="w-4 h-4" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </AdminTableCard>
    </div>
  );
}