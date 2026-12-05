// components/admin/lodge/LodgeSettingsTab.tsx
'use client';

import React, { useEffect, useState } from 'react';
import {
  ClipboardCheck,
  Copy,
  Check,
  ExternalLink,
  Loader2,
  QrCode,
  Save,
  SlidersHorizontal,
  FileEdit,
} from 'lucide-react';
import type { LodgeConfig } from '@/lib/lodge';
import type { FormStatusConfig } from '@/lib/status-inquiry';
import BuilderClient from '@/app/admin/(dashboard)/forms/builder/BuilderClient';
import ShareQrModal from '@/components/admin/shared/ShareQrModal';

interface LodgeSettingsTabProps {
  form: any;
  statusConfig: FormStatusConfig;
  lodgeConfig: LodgeConfig;
  canManage: boolean;
  onUpdateFormStatus: (
    nextStatus: 'draft' | 'open' | 'closed'
  ) => Promise<void>;
  onOpenStatusConfig: () => void;
  onSaveLodgeConfig: (nextConfig: LodgeConfig) => Promise<void>;
  onFormSchemaSaved: () => Promise<void>;
}

export default function LodgeSettingsTab({
  form,
  statusConfig,
  lodgeConfig,
  canManage,
  onUpdateFormStatus,
  onOpenStatusConfig,
  onSaveLodgeConfig,
  onFormSchemaSaved,
}: LodgeSettingsTabProps) {
  const [draftConfig, setDraftConfig] = useState<LodgeConfig>(lodgeConfig);
  const [isSavingMapping, setIsSavingMapping] = useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showBuilder, setShowBuilder] = useState(false);
  const [linkLocale, setLinkLocale] = useState<'zh' | 'en'>('zh');
  const [qrTarget, setQrTarget] = useState<{
    title: string;
    url: string;
    filename: string;
  } | null>(null);

  useEffect(() => {
    setDraftConfig(lodgeConfig);
  }, [lodgeConfig]);

  const selectStatusFields = statusConfig.fields.filter(
    (f) => (f.type || 'select') === 'select'
  );
  const dateStatusFields = statusConfig.fields.filter((f) => f.type === 'date');
  const activeStatusField = selectStatusFields.find(
    (f) => f.key === draftConfig.statusKey
  );

  const choiceFormFields: any[] = (form?.schema?.fields || []).filter(
    (f: any) =>
      (f.type === 'radio' || f.type === 'select') && Boolean(f.dataKey)
  );
  const activeSexField = choiceFormFields.find(
    (f: any) => f.dataKey === draftConfig.sexResponseKey
  );

  const origin =
    typeof window !== 'undefined'
      ? window.location.origin
      : process.env.NEXT_PUBLIC_SITE_URL || '';

  const formPublicUrl = form?.slug
    ? `${origin}/${linkLocale}/form/${form.slug}`
    : '';
  const statusPublicUrl = form?.slug
    ? `${origin}/${linkLocale}/form/${form.slug}/status`
    : '';

  const copyText = (key: string, text: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const toggleStatusBucket = (
    bucket: 'countedStatuses' | 'pendingStatuses',
    optionValue: string
  ) => {
    setDraftConfig((prev) => {
      const otherBucket =
        bucket === 'countedStatuses' ? 'pendingStatuses' : 'countedStatuses';
      const exists = prev[bucket].includes(optionValue);
      return {
        ...prev,
        [bucket]: exists
          ? prev[bucket].filter((v) => v !== optionValue)
          : [...prev[bucket], optionValue],
        [otherBucket]: prev[otherBucket].filter((v) => v !== optionValue),
      };
    });
  };

  const handleSaveMapping = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingMapping(true);
    try {
      await onSaveLodgeConfig(draftConfig);
    } finally {
      setIsSavingMapping(false);
    }
  };

  const handleStatusChange = async (next: 'draft' | 'open' | 'closed') => {
    setIsUpdatingStatus(true);
    try {
      await onUpdateFormStatus(next);
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* CARD 1: FORM LIFECYCLE, PUBLIC LINKS & STATUS INQUIRY */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-xs p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-gray-100">
          <div>
            <h2 className="text-base font-bold text-gray-900">
              Designated Lodge Intake Form: {form.title}
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Event Namespace:{' '}
              <span className="font-mono font-bold text-indigo-700">
                {form.events?.code || form.schema?.interimEventCode || 'STAY'}
              </span>{' '}
              · Timezone:{' '}
              <span className="font-mono">
                {form.events?.timezone || 'Asia/Hong_Kong'}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-gray-600">
                Form State:
              </span>
              <select
                disabled={!canManage || isUpdatingStatus}
                value={form.status || 'draft'}
                onChange={(e) =>
                  void handleStatusChange(
                    e.target.value as 'draft' | 'open' | 'closed'
                  )
                }
                className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase border outline-none cursor-pointer ${
                  form.status === 'open'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : form.status === 'closed'
                      ? 'bg-red-50 text-red-700 border-red-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                <option value="draft">Draft (Schema Editable)</option>
                <option value="open">Open (Accepting Stays)</option>
                <option value="closed">Closed</option>
              </select>
            </div>

            <button
              type="button"
              onClick={onOpenStatusConfig}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 transition-colors cursor-pointer"
            >
              <ClipboardCheck className="w-4 h-4" />
              <span>Status Inquiry Config</span>
              {statusConfig.enabled && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold bg-emerald-100 text-emerald-700 rounded-full">
                  LIVE
                </span>
              )}
            </button>
          </div>
        </div>

        {/* PUBLIC LINKS + QR TRIGGERS */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
              Public Links &amp; QR Codes
            </span>
            <div className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setLinkLocale('zh')}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  linkLocale === 'zh'
                    ? 'bg-white text-indigo-700 shadow-2xs'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                中文 (/zh)
              </button>
              <button
                type="button"
                onClick={() => setLinkLocale('en')}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  linkLocale === 'en'
                    ? 'bg-white text-indigo-700 shadow-2xs'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                English (/en)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* STAY APPLICATION FORM LINK */}
            <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200 space-y-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 block">
                Public Stay Application Form
              </span>
              <div className="flex items-center gap-1.5">
                <code className="flex-1 text-xs font-mono text-gray-800 bg-white px-2.5 py-1.5 rounded-lg border border-gray-200 truncate">
                  {formPublicUrl || '(Set a URL slug in Form Builder)'}
                </code>
                {formPublicUrl && (
                  <>
                    <button
                      type="button"
                      onClick={() => copyText('form', formPublicUrl)}
                      className="p-2 rounded-lg bg-white border border-gray-200 text-gray-600 hover:text-indigo-600 cursor-pointer"
                      title="Copy form link"
                    >
                      {copiedKey === 'form' ? (
                        <Check className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setQrTarget({
                          title: `${form.title} (${linkLocale.toUpperCase()})`,
                          url: formPublicUrl,
                          filename: `${form.slug || 'lodge'}-form-${linkLocale}`,
                        })
                      }
                      className="p-2 rounded-lg bg-white border border-gray-200 text-gray-600 hover:text-indigo-600 cursor-pointer"
                      title="Download QR Code"
                    >
                      <QrCode className="w-4 h-4" />
                    </button>
                    <a
                      href={`${formPublicUrl}?test=true`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-gray-200 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                      title="Open test mode preview"
                    >
                      <span>Test</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </>
                )}
              </div>
            </div>

            {/* STATUS INQUIRY PORTAL LINK */}
            <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200 space-y-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 block">
                Public Status Inquiry Portal (Last {statusConfig.historyLimit ?? 1}{' '}
                Stays)
              </span>
              <div className="flex items-center gap-1.5">
                <code className="flex-1 text-xs font-mono text-gray-800 bg-white px-2.5 py-1.5 rounded-lg border border-gray-200 truncate">
                  {statusPublicUrl || '(Set a URL slug in Form Builder)'}
                </code>
                {statusPublicUrl && (
                  <>
                    <button
                      type="button"
                      onClick={() => copyText('status', statusPublicUrl)}
                      className="p-2 rounded-lg bg-white border border-gray-200 text-gray-600 hover:text-indigo-600 cursor-pointer"
                      title="Copy status inquiry link"
                    >
                      {copiedKey === 'status' ? (
                        <Check className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setQrTarget({
                          title: `${form.title} — Status Inquiry (${linkLocale.toUpperCase()})`,
                          url: statusPublicUrl,
                          filename: `${form.slug || 'lodge'}-status-${linkLocale}`,
                        })
                      }
                      className="p-2 rounded-lg bg-white border border-gray-200 text-gray-600 hover:text-indigo-600 cursor-pointer"
                      title="Download Status Inquiry QR Code"
                    >
                      <QrCode className="w-4 h-4" />
                    </button>
                    <a
                      href={statusPublicUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-gray-200 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                    >
                      <span>Open</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* CARD 2: LODGE FIELD MAPPING & CAPACITIES */}
      <form
        onSubmit={handleSaveMapping}
        className="bg-white rounded-2xl border border-gray-200 shadow-xs p-6 space-y-5"
      >
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-gray-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-gray-900">
                Lodge Occupancy Mapping (`lodge_config`)
              </h2>
              <p className="text-xs text-gray-500">
                Maps stay-level `status_data` keys and guest-level anchor `sex` values for the Per Day occupancy calendar.
              </p>
            </div>
          </div>

          <button
            type="submit"
            disabled={!canManage || isSavingMapping}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 shadow-xs disabled:opacity-50 cursor-pointer"
          >
            {isSavingMapping ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>Save Mapping</span>
          </button>
        </div>

        {/* STAY-LEVEL STATUS_DATA MAPPINGS */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Approval Status Field (`status_data`)
            </label>
            <select
              value={draftConfig.statusKey}
              onChange={(e) =>
                setDraftConfig((prev) => ({
                  ...prev,
                  statusKey: e.target.value,
                  countedStatuses: [],
                  pendingStatuses: [],
                }))
              }
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
            >
              <option value="">-- Select Status Select Field --</option>
              {selectStatusFields.map((sf) => (
                <option key={sf.id} value={sf.key}>
                  {sf.key} ({sf.labelZh || sf.labelEn})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Actual Check-In Date (`status_data`)
            </label>
            <select
              value={draftConfig.checkInKey}
              onChange={(e) =>
                setDraftConfig((prev) => ({
                  ...prev,
                  checkInKey: e.target.value,
                }))
              }
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
            >
              <option value="">-- Select Date Status Field --</option>
              {dateStatusFields.map((sf) => (
                <option key={sf.id} value={sf.key}>
                  {sf.key} ({sf.labelZh || sf.labelEn})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Actual Check-Out Date (`status_data`)
            </label>
            <select
              value={draftConfig.checkOutKey}
              onChange={(e) =>
                setDraftConfig((prev) => ({
                  ...prev,
                  checkOutKey: e.target.value,
                }))
              }
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
            >
              <option value="">-- Select Date Status Field --</option>
              {dateStatusFields.map((sf) => (
                <option key={sf.id} value={sf.key}>
                  {sf.key} ({sf.labelZh || sf.labelEn})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* STATUS BUCKETS */}
        {activeStatusField && activeStatusField.options.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-xl bg-gray-50 border border-gray-200">
            <div className="space-y-2">
              <span className="text-xs font-bold text-gray-800 block">
                Counted in Confirmed Headcount
              </span>
              <div className="flex flex-wrap gap-1.5">
                {activeStatusField.options.map((opt) => {
                  const active = draftConfig.countedStatuses.includes(opt.value);
                  return (
                    <button
                      key={`cnt-${opt.value}`}
                      type="button"
                      onClick={() =>
                        toggleStatusBucket('countedStatuses', opt.value)
                      }
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono font-semibold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-gray-600 border-gray-300 hover:border-emerald-400'
                      }`}
                    >
                      {opt.value} ({opt.labelZh || opt.labelEn})
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-bold text-gray-800 block">
                Shown as Pending (+N) Demand Indicator
              </span>
              <div className="flex flex-wrap gap-1.5">
                {activeStatusField.options.map((opt) => {
                  const active = draftConfig.pendingStatuses.includes(opt.value);
                  return (
                    <button
                      key={`pend-${opt.value}`}
                      type="button"
                      onClick={() =>
                        toggleStatusBucket('pendingStatuses', opt.value)
                      }
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono font-semibold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-white text-gray-600 border-gray-300 hover:border-amber-400'
                      }`}
                    >
                      {opt.value} ({opt.labelZh || opt.labelEn})
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* GUEST ANCHOR SEX MAPPING + SOFT CAPACITIES */}
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4 pt-2 border-t border-gray-100">
          <div className="md:col-span-1">
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Guest Sex Question
            </label>
            <select
              value={draftConfig.sexResponseKey}
              onChange={(e) =>
                setDraftConfig((prev) => ({
                  ...prev,
                  sexResponseKey: e.target.value,
                }))
              }
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">-- Select Field --</option>
              {choiceFormFields.map((f: any) => (
                <option key={f.id} value={f.dataKey}>
                  {f.dataKey} ({f.labelZh || f.labelEn})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-1">
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Male Option Value
            </label>
            {activeSexField?.options?.length ? (
              <select
                value={draftConfig.maleOptionValue}
                onChange={(e) =>
                  setDraftConfig((prev) => ({
                    ...prev,
                    maleOptionValue: e.target.value,
                  }))
                }
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">-- Select --</option>
                {activeSexField.options.map((opt: any) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.value} ({opt.labelZh || opt.labelEn})
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={draftConfig.maleOptionValue}
                onChange={(e) =>
                  setDraftConfig((prev) => ({
                    ...prev,
                    maleOptionValue: e.target.value,
                  }))
                }
                placeholder="e.g. male"
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-indigo-500"
              />
            )}
          </div>

          <div className="md:col-span-1">
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Female Option Value
            </label>
            {activeSexField?.options?.length ? (
              <select
                value={draftConfig.femaleOptionValue}
                onChange={(e) =>
                  setDraftConfig((prev) => ({
                    ...prev,
                    femaleOptionValue: e.target.value,
                  }))
                }
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">-- Select --</option>
                {activeSexField.options.map((opt: any) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.value} ({opt.labelZh || opt.labelEn})
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={draftConfig.femaleOptionValue}
                onChange={(e) =>
                  setDraftConfig((prev) => ({
                    ...prev,
                    femaleOptionValue: e.target.value,
                  }))
                }
                placeholder="e.g. female"
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-indigo-500"
              />
            )}
          </div>

          <div className="md:col-span-1">
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Male Soft Cap (Opt.)
            </label>
            <input
              type="number"
              min={1}
              value={draftConfig.maleCapacity ?? ''}
              onChange={(e) =>
                setDraftConfig((prev) => ({
                  ...prev,
                  maleCapacity:
                    e.target.value === ''
                      ? undefined
                      : Math.max(1, parseInt(e.target.value, 10) || 1),
                }))
              }
              placeholder="No limit"
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="md:col-span-1">
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Female Soft Cap (Opt.)
            </label>
            <input
              type="number"
              min={1}
              value={draftConfig.femaleCapacity ?? ''}
              onChange={(e) =>
                setDraftConfig((prev) => ({
                  ...prev,
                  femaleCapacity:
                    e.target.value === ''
                      ? undefined
                      : Math.max(1, parseInt(e.target.value, 10) || 1),
                }))
              }
              placeholder="No limit"
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>
      </form>

      {/* CARD 3: EMBEDDED FORM SCHEMA BUILDER */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden">
        <div className="px-6 py-4 bg-gray-50 border-b border-gray-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <FileEdit className="w-4 h-4 text-indigo-600" />
            <div>
              <h2 className="text-sm font-bold text-gray-900">
                Lodge Intake Form Schema Builder
              </h2>
              <p className="text-xs text-gray-500">
                {form.status === 'draft'
                  ? 'Form is in Draft — questions, date rules, and success text are editable.'
                  : `Form is ${String(form.status).toUpperCase()} — schema is read-only. Switch Form State to Draft above to edit.`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowBuilder((v) => !v)}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 cursor-pointer"
          >
            {showBuilder ? 'Collapse Form Builder' : 'Open Form Builder'}
          </button>
        </div>

        {showBuilder && (
          <div className="h-[calc(100vh-12rem)] min-h-[680px] flex flex-col">
            <BuilderClient
              key={`${form.id}-${form.status}`}
              embeddedFormId={form.id}
              backHref="/admin/lodge"
              hideFollowUpToggle
              canEditPermission={canManage}
              onSaved={() => {
                void onFormSchemaSaved();
              }}
            />
          </div>
        )}
      </div>

      {/* SHARE QR MODAL */}
      {qrTarget && (
        <ShareQrModal
          isOpen={Boolean(qrTarget)}
          onClose={() => setQrTarget(null)}
          url={qrTarget.url}
          title={qrTarget.title}
          filename={qrTarget.filename}
        />
      )}
    </div>
  );
}