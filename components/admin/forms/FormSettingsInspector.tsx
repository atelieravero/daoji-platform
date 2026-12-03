'use client';

import React from 'react';
import { CalendarDays } from 'lucide-react';
import type { FormEventOption } from '@/app/admin/(dashboard)/forms/builder/actions';
import CoverBannerPicker from '@/components/admin/editor/CoverBannerPicker';
import UrlSlugInspector from '@/components/admin/editor/UrlSlugInspector';
import { FormInput } from '@/components/ui/FormControls';
import MarkdownEditor from '@/components/shared/MarkdownEditor';

export interface FormBuilderConfig {
  internalName: string;
  slug: string;
  titleEn: string;
  titleZh: string;
  subtitleEn: string;
  subtitleZh: string;
  eventId: string;
  isFollowUp: boolean;
  status: string;
  interimEventCode: string;
  isStandalone: boolean;
  bannerImageUrl: string;
  bannerOriginalImageUrl: string;
  successTitleEn: string;
  successTitleZh: string;
  successMessageEn: string;
  successMessageZh: string;
}

interface FormSettingsInspectorProps {
  formConfig: FormBuilderConfig;
  selectedEvent?: FormEventOption;
  isReadOnly: boolean;
  hideFollowUpToggle?: boolean;
  onUpdateConfig: (updates: Partial<FormBuilderConfig>) => void;
  onToggleFollowUp: () => void;
  onOpenMediaPicker: () => void;
  onOpenEventPicker: () => void;
}

export default function FormSettingsInspector({
  formConfig,
  selectedEvent,
  isReadOnly,
  hideFollowUpToggle = false,
  onUpdateConfig,
  onToggleFollowUp,
  onOpenMediaPicker,
  onOpenEventPicker,
}: FormSettingsInspectorProps) {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
      <CoverBannerPicker
        bannerUrl={formConfig.bannerImageUrl || null}
        originalBannerUrl={
          formConfig.bannerOriginalImageUrl || formConfig.bannerImageUrl || null
        }
        disabled={isReadOnly}
        onOpenPicker={onOpenMediaPicker}
        onRemoveBanner={() =>
          onUpdateConfig({ bannerImageUrl: '', bannerOriginalImageUrl: '' })
        }
        onCropSuccess={(croppedAsset) => {
          onUpdateConfig({ bannerImageUrl: croppedAsset.file_url });
        }}
      />

      <hr className="border-gray-100" />

      <div className="space-y-4">
        <FormInput
          label="Internal Reference Name"
          helperText="Only visible to your admin team in the dashboard."
          value={formConfig.internalName}
          disabled={isReadOnly}
          onChange={(e) => onUpdateConfig({ internalName: e.target.value })}
        />

        <UrlSlugInspector
          slug={formConfig.slug}
          disabled={isReadOnly}
          onChange={(cleanSlug) => onUpdateConfig({ slug: cleanSlug })}
          pathPrefix="/form/"
          helperText="Legitimate characters: letters, numbers, -, _, ., +, %, ~"
          required
        />

        {/* MANDATORY EVENT SELECTOR */}
        <div className="space-y-2">
          <label className="block text-sm font-semibold text-gray-950">
            Linked Event *
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isReadOnly}
              onClick={onOpenEventPicker}
              className={`flex-1 px-3.5 py-2.5 bg-white text-left text-xs font-semibold text-gray-800 border rounded-xl transition-colors flex items-center justify-between cursor-pointer disabled:cursor-not-allowed ${
                formConfig.eventId
                  ? 'border-indigo-300 bg-indigo-50/20'
                  : 'border-gray-300 hover:border-indigo-400'
              }`}
            >
              <span className="truncate">
                {selectedEvent
                  ? `${selectedEvent.title_zh} [${selectedEvent.code || 'NO-CODE'}]`
                  : '-- Select an event from database --'}
              </span>
              <CalendarDays className="w-4 h-4 text-gray-400 shrink-0 ml-2" />
            </button>
          </div>

          {selectedEvent && (
            <div className="p-3 bg-indigo-50/70 rounded-xl border border-indigo-100 flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-gray-900 block">
                  Event Code Namespace
                </span>
                <span className="text-[11px] text-gray-500">
                  Tokens:{' '}
                  <code className="font-bold text-indigo-700 font-mono">
                    [{selectedEvent.code || 'MMC'}]-XXXX-XXXX
                  </code>
                </span>
              </div>
              <span className="px-2 py-1 bg-white font-mono font-bold text-indigo-600 rounded-md border border-indigo-200 text-xs shadow-2xs">
                {selectedEvent.code || 'None'}
              </span>
            </div>
          )}
        </div>

        {!hideFollowUpToggle && (
          <div className="flex items-center justify-between py-3 border-y border-gray-100 mt-4">
            <div>
              <span className="text-sm font-bold text-gray-900">
                Follow-up Form
              </span>
              <p className="text-[11px] text-gray-500 leading-tight mt-1">
                Requires an existing applicant
                <br />
                magic token via URL to access.
              </p>
            </div>
            <button
              type="button"
              disabled={isReadOnly}
              onClick={onToggleFollowUp}
              className={`relative inline-flex h-5 w-9 rounded-full transition-colors ${
                isReadOnly ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
              } ${formConfig.isFollowUp ? 'bg-indigo-600' : 'bg-gray-200'}`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                  formConfig.isFollowUp ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        )}

        <div className="flex items-center justify-between py-3 border-b border-gray-100">
          <div>
            <span className="text-sm font-bold text-gray-900">
              Standalone Form
            </span>
            <p className="text-[11px] text-gray-500 leading-tight mt-1">
              Hides the website navigation &amp; footer
              <br />
              for a focused landing page.
            </p>
          </div>
          <button
            type="button"
            disabled={isReadOnly}
            onClick={() =>
              onUpdateConfig({ isStandalone: !formConfig.isStandalone })
            }
            className={`relative inline-flex h-5 w-9 rounded-full transition-colors ${
              isReadOnly ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
            } ${formConfig.isStandalone ? 'bg-indigo-600' : 'bg-gray-200'}`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                formConfig.isStandalone ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>

      <div className="space-y-4 pt-2">
        <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider">
          Public Presentation
        </h3>
        <FormInput
          label="Public Title (English)"
          value={formConfig.titleEn}
          disabled={isReadOnly}
          onChange={(e) => onUpdateConfig({ titleEn: e.target.value })}
        />
        <FormInput
          label="Public Title (Chinese)"
          value={formConfig.titleZh}
          disabled={isReadOnly}
          onChange={(e) => onUpdateConfig({ titleZh: e.target.value })}
        />
        <div>
          <label className="block text-sm font-semibold text-gray-950 mb-1.5">
            Description (English)
          </label>
          <MarkdownEditor
            value={formConfig.subtitleEn}
            onChange={(val) =>
              !isReadOnly && onUpdateConfig({ subtitleEn: val })
            }
          />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-950 mb-1.5">
            Description (Chinese)
          </label>
          <MarkdownEditor
            value={formConfig.subtitleZh}
            onChange={(val) =>
              !isReadOnly && onUpdateConfig({ subtitleZh: val })
            }
          />
        </div>
      </div>
    </div>
  );
}