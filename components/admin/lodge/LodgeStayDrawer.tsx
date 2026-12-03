// components/admin/lodge/LodgeStayDrawer.tsx
'use client';

import React, { useEffect, useState } from 'react';
import {
  X,
  Calendar,
  User,
  Phone,
  Trash2,
  History,
  ChevronDown,
  ChevronRight,
  AlertTriangle,
  FileText,
  ExternalLink,
  Loader2,
  CheckCircle2,
  Circle,
} from 'lucide-react';
import type {
  HydratedLodgeStay,
  LodgeAuditLogItem,
  LodgeConfig,
} from '@/lib/lodge';
import type { FormStatusConfig } from '@/lib/status-inquiry';
import SubmissionStatusCell from '@/components/admin/forms/submissions/SubmissionStatusCell';

interface LodgeStayDrawerProps {
  stay: HydratedLodgeStay | null;
  formSchema: any;
  statusConfig: FormStatusConfig;
  lodgeConfig: LodgeConfig;
  canProcess: boolean;
  canArchive: boolean;
  onClose: () => void;
  onUpdateStatusField: (
    stay: HydratedLodgeStay,
    fieldKey: string,
    nextValue: string
  ) => Promise<void>;
  onToggleProcessed: (stay: HydratedLodgeStay) => Promise<void>;
  onToggleArchived: (stay: HydratedLodgeStay) => Promise<void>;
  onLoadAuditLogs: (submissionId: string) => Promise<LodgeAuditLogItem[]>;
}

function renderAnswerValue(
  rawVal: any,
  field: any
): React.ReactNode {
  if (rawVal === undefined || rawVal === null || rawVal === '') {
    return <span className="text-gray-400">—</span>;
  }

  if (
    field?.type === 'file' &&
    typeof rawVal === 'string' &&
    rawVal.startsWith('submissions/')
  ) {
    const baseUrl =
      process.env.NEXT_PUBLIC_SITE_URL ||
      (typeof window !== 'undefined' ? window.location.origin : '');
    const fileUrl = `${baseUrl}/admin/file?path=${encodeURIComponent(rawVal)}`;
    return (
      <a
        href={fileUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-800 hover:underline font-medium break-all"
      >
        <span>{rawVal.split('/').pop()}</span>
        <ExternalLink className="w-3 h-3 shrink-0" />
      </a>
    );
  }

  if (Array.isArray(rawVal)) {
    return rawVal.join(', ');
  }

  if (field?.options && Array.isArray(field.options)) {
    const opt = field.options.find((o: any) => o.value === String(rawVal));
    if (opt) {
      return `${opt.labelZh || opt.labelEn || opt.value} (${opt.value})`;
    }
  }

  return String(rawVal);
}

export default function LodgeStayDrawer({
  stay,
  formSchema,
  statusConfig,
  lodgeConfig,
  canProcess,
  canArchive,
  onClose,
  onUpdateStatusField,
  onToggleProcessed,
  onToggleArchived,
  onLoadAuditLogs,
}: LodgeStayDrawerProps) {
  const [anchorExpanded, setAnchorExpanded] = useState(true);
  const [auditLogs, setAuditLogs] = useState<LodgeAuditLogItem[]>([]);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);

  useEffect(() => {
    if (!stay) return;
    let isMounted = true;
    setIsLoadingLogs(true);
    onLoadAuditLogs(stay.id)
      .then((logs) => {
        if (isMounted) setAuditLogs(logs);
      })
      .catch(() => {
        if (isMounted) setAuditLogs([]);
      })
      .finally(() => {
        if (isMounted) setIsLoadingLogs(false);
      });
    return () => {
      isMounted = false;
    };
  }, [stay?.id, stay?.statusData, stay?.isArchived, onLoadAuditLogs]);

  useEffect(() => {
    if (!stay) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [stay, onClose]);

  if (!stay) return null;

  const schemaFields: any[] = Array.isArray(formSchema?.fields)
    ? formSchema.fields.filter(
        (f: any) => f.type !== 'info' && Boolean(f.dataKey)
      )
    : [];

  const getFieldLabel = (dataKey: string) => {
    const f = schemaFields.find((item) => item.dataKey === dataKey);
    if (!f) return dataKey;
    return f.labelZh || f.labelEn || dataKey;
  };

  const getFieldDef = (dataKey: string) =>
    schemaFields.find((item) => item.dataKey === dataKey);

  const sexBadgeClass =
    stay.profile.sex === 'male'
      ? 'bg-sky-50 text-sky-700 border-sky-200'
      : stay.profile.sex === 'female'
        ? 'bg-rose-50 text-rose-700 border-rose-200'
        : 'bg-gray-100 text-gray-600 border-gray-200';

  const sexLabel =
    stay.profile.sex === 'male'
      ? 'Male'
      : stay.profile.sex === 'female'
        ? 'Female'
        : 'Unknown';

  const handleArchiveClick = async () => {
    if (!canArchive) return;
    if (
      !stay.isArchived &&
      stay.isAnchorRow &&
      stay.activeReturningStayCount > 0
    ) {
      const confirmed = window.confirm(
        `Warning: This is the active anchor submission for ${stay.applicantToken}, which has ${stay.activeReturningStayCount} active returning stay(s).\n\nArchiving it will remove hydrated guest profile details (name, mobile, sex) from those returning stays and disable Name+Mobile lookup for this token.\n\nProceed anyway?`
      );
      if (!confirmed) return;
    }
    await onToggleArchived(stay);
  };

  // Show only keys actually present on this stay's response (in schema order)
  const stayResponseEntries = schemaFields
    .filter((f) => stay.response[f.dataKey] !== undefined && stay.response[f.dataKey] !== '')
    .map((f) => ({ field: f, value: stay.response[f.dataKey] }));

  // Anchor profile fields (for returning stays, shows original personal info)
  const anchorResponseEntries = schemaFields
    .filter(
      (f) =>
        stay.profile.anchorResponse[f.dataKey] !== undefined &&
        stay.profile.anchorResponse[f.dataKey] !== ''
    )
    .map((f) => ({ field: f, value: stay.profile.anchorResponse[f.dataKey] }));

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-gray-900/50 backdrop-blur-xs">
      <div
        className="flex-1"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="w-full max-w-xl bg-white h-full shadow-2xl border-l border-gray-200 flex flex-col overflow-hidden animate-in slide-in-from-right duration-200">
        {/* DRAWER HEADER */}
        <div className="px-6 py-4 bg-gray-50 border-b border-gray-200 flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-bold text-gray-900 truncate">
                {stay.profile.displayName}
              </h2>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${sexBadgeClass}`}
              >
                {sexLabel}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                  stay.guestType === 'new'
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    : 'bg-gray-100 text-gray-700 border-gray-200'
                }`}
              >
                {stay.guestType === 'new' ? 'First-time Anchor' : 'Returning Stay'}
              </span>
              {stay.isArchived && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                  Archived
                </span>
              )}
            </div>

            <div className="flex items-center gap-3 text-xs text-gray-500 font-mono flex-wrap">
              <span className="font-bold text-indigo-700">
                {stay.applicantToken}
              </span>
              {stay.applicantSeqNum && (
                <span>#{String(stay.applicantSeqNum).padStart(3, '0')}</span>
              )}
              <span>·</span>
              <span>Submitted {new Date(stay.createdAt).toLocaleString()}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* DRAWER BODY */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {stay.profile.hasDuplicateAnchors && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-xs text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold block">Duplicate Active Anchor Detected</span>
                <span>
                  More than one active initial submission shares this guest&apos;s identity. Archive the redundant anchor row to restore Name + Mobile lookup.
                </span>
              </div>
            </div>
          )}

          {/* SECTION 1: EDITABLE OPERATIONAL STATUS & STAY DATES */}
          <section className="p-4 rounded-xl bg-indigo-50/40 border border-indigo-200/80 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-indigo-600" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-950">
                  Operational Stay Controls (status_data)
                </h3>
              </div>

              <div className="flex items-center gap-2">
                {canProcess && (
                  <button
                    type="button"
                    onClick={() => onToggleProcessed(stay)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      stay.isProcessed
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    {stay.isProcessed ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <Circle className="w-3.5 h-3.5" />
                    )}
                    <span>{stay.isProcessed ? 'Processed' : 'Mark Processed'}</span>
                  </button>
                )}

                {canArchive && (
                  <button
                    type="button"
                    onClick={handleArchiveClick}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      stay.isArchived
                        ? 'bg-amber-100 text-amber-800 border-amber-300 hover:bg-amber-200'
                        : 'bg-white text-gray-600 border-gray-200 hover:text-red-600 hover:border-red-200'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{stay.isArchived ? 'Restore' : 'Archive'}</span>
                  </button>
                )}
              </div>
            </div>

            {statusConfig.fields.length === 0 ? (
              <p className="text-xs text-gray-500">
                No status fields configured yet. Configure them in the Settings &amp; Form tab.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {statusConfig.fields.map((sf) => {
                  const explicitVal = stay.statusData?.[sf.key] || '';
                  const isCheckIn = sf.key === lodgeConfig.checkInKey;
                  const isCheckOut = sf.key === lodgeConfig.checkOutKey;
                  const originalRequested = isCheckIn
                    ? stay.requestedCheckIn
                    : isCheckOut
                      ? stay.requestedCheckOut
                      : null;
                  const isAdjusted =
                    (isCheckIn && stay.isCheckInAdjusted) ||
                    (isCheckOut && stay.isCheckOutAdjusted);

                  return (
                    <div
                      key={sf.id}
                      className="p-3 bg-white rounded-xl border border-indigo-100 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-bold text-gray-700">
                          {sf.labelZh || sf.labelEn || sf.key}
                        </label>
                        {isAdjusted && originalRequested && (
                          <span
                            className="text-[11px] font-mono text-gray-400 line-through"
                            title="Original date requested by guest"
                          >
                            {originalRequested}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <SubmissionStatusCell
                          submissionId={stay.id}
                          field={sf}
                          value={
                            explicitVal ||
                            (isCheckIn ? stay.actualCheckIn || '' : '') ||
                            (isCheckOut ? stay.actualCheckOut || '' : '')
                          }
                          disabled={!canProcess}
                          showOptionLabels
                          onChange={(nextVal) => {
                            void onUpdateStatusField(stay, sf.key, nextVal);
                          }}
                        />
                      </div>

                      {!isAdjusted && originalRequested && (
                        <p className="text-[10px] text-gray-400 font-mono">
                          Requested: {originalRequested}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {stay.nights !== null && (
              <div className="text-xs text-indigo-900 font-medium flex items-center justify-between pt-2 border-t border-indigo-200/60">
                <span>Confirmed Stay Duration</span>
                <span className="font-mono font-bold">
                  {stay.actualCheckIn} → {stay.actualCheckOut} ({stay.nights}{' '}
                  night{stay.nights === 1 ? '' : 's'})
                </span>
              </div>
            )}
          </section>

          {/* SECTION 2: COLLAPSIBLE GUEST ANCHOR PROFILE */}
          <section className="rounded-xl border border-gray-200 overflow-hidden">
            <button
              type="button"
              onClick={() => setAnchorExpanded((v) => !v)}
              className="w-full px-4 py-3 bg-gray-50 flex items-center justify-between text-left hover:bg-gray-100/80 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <User className="w-4 h-4 text-gray-500" />
                <span className="text-xs font-bold uppercase tracking-wider text-gray-700">
                  Guest Profile (Anchor Submission)
                </span>
              </div>
              {anchorExpanded ? (
                <ChevronDown className="w-4 h-4 text-gray-400" />
              ) : (
                <ChevronRight className="w-4 h-4 text-gray-400" />
              )}
            </button>

            {anchorExpanded && (
              <div className="p-4 space-y-3 bg-white">
                <div className="flex flex-wrap items-center gap-4 text-xs pb-3 border-b border-gray-100">
                  <div className="flex items-center gap-1.5 text-gray-700">
                    <User className="w-3.5 h-3.5 text-gray-400" />
                    <span className="font-semibold">{stay.profile.displayName}</span>
                  </div>
                  {stay.profile.mobile && (
                    <div className="flex items-center gap-1.5 text-gray-700 font-mono">
                      <Phone className="w-3.5 h-3.5 text-gray-400" />
                      <span>{stay.profile.mobile}</span>
                    </div>
                  )}
                </div>

                {!stay.profile.anchorSubmissionId ? (
                  <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                    No active anchor submission found for this Application Code (it may have been archived).
                  </p>
                ) : (
                  <dl className="divide-y divide-gray-100 text-xs">
                    {anchorResponseEntries.map(({ field, value }) => (
                      <div
                        key={`anchor-${field.dataKey}`}
                        className="py-2 grid grid-cols-12 gap-2"
                      >
                        <dt className="col-span-5 text-gray-500 font-medium">
                          {getFieldLabel(field.dataKey)}
                        </dt>
                        <dd className="col-span-7 text-gray-900 whitespace-pre-wrap break-words">
                          {renderAnswerValue(value, field)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            )}
          </section>

          {/* SECTION 3: THIS STAY'S SUBMITTED RESPONSE (FOR RETURNING STAYS) */}
          {!stay.isAnchorRow && (
            <section className="rounded-xl border border-gray-200 overflow-hidden">
              <div className="px-4 py-3 bg-gray-50 border-b border-gray-200 flex items-center gap-2">
                <FileText className="w-4 h-4 text-gray-500" />
                <span className="text-xs font-bold uppercase tracking-wider text-gray-700">
                  This Stay&apos;s Submitted Answers (Immutable)
                </span>
              </div>
              <dl className="p-4 divide-y divide-gray-100 text-xs bg-white">
                {stayResponseEntries.map(({ field, value }) => (
                  <div
                    key={`stay-${field.dataKey}`}
                    className="py-2 grid grid-cols-12 gap-2"
                  >
                    <dt className="col-span-5 text-gray-500 font-medium">
                      {getFieldLabel(field.dataKey)}
                    </dt>
                    <dd className="col-span-7 text-gray-900 whitespace-pre-wrap break-words">
                      {renderAnswerValue(value, getFieldDef(field.dataKey))}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {/* SECTION 4: PER-STAY CHANGE HISTORY TIMELINE (ZERO-PII AUDIT LOGS) */}
          <section className="rounded-xl border border-gray-200 overflow-hidden">
            <div className="px-4 py-3 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-gray-500" />
                <span className="text-xs font-bold uppercase tracking-wider text-gray-700">
                  Change History
                </span>
              </div>
              {isLoadingLogs && (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
              )}
            </div>

            <div className="p-4 bg-white">
              {auditLogs.length === 0 ? (
                <p className="text-xs text-gray-400 italic">
                  {isLoadingLogs
                    ? 'Loading history...'
                    : 'No operational changes recorded yet.'}
                </p>
              ) : (
                <ol className="space-y-3 border-l-2 border-indigo-100 pl-4">
                  {auditLogs.map((log) => {
                    const oldObj = log.old_values || {};
                    const newObj = log.new_values || {};
                    const diffKeys = Array.from(
                      new Set([...Object.keys(oldObj), ...Object.keys(newObj)])
                    ).filter(
                      (k) => k !== 'form_id' && k !== 'applicant_token'
                    );

                    return (
                      <li key={log.id} className="relative text-xs space-y-1">
                        <span className="w-2 h-2 rounded-full bg-indigo-500 absolute -left-[21px] top-1.5" />
                        <div className="flex items-center justify-between gap-2 text-gray-500">
                          <span className="font-semibold text-gray-800">
                            {log.actor_name || log.actor_email}
                          </span>
                          <span className="font-mono text-[11px]">
                            {new Date(log.created_at).toLocaleString()}
                          </span>
                        </div>
                        <div className="space-y-1">
                          {diffKeys.map((k) => (
                            <div
                              key={k}
                              className="flex items-center gap-1.5 font-mono text-[11px] flex-wrap"
                            >
                              <span className="font-semibold text-gray-600">
                                {k}:
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-red-50 text-red-700 line-through">
                                {oldObj[k] === undefined || oldObj[k] === null
                                  ? '—'
                                  : String(oldObj[k])}
                              </span>
                              <span className="text-gray-400">→</span>
                              <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold">
                                {newObj[k] === undefined || newObj[k] === null
                                  ? '—'
                                  : String(newObj[k])}
                              </span>
                            </div>
                          ))}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
}