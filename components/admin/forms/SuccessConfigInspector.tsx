'use client';

import React from 'react';
import { FormInput } from '@/components/ui/FormControls';
import MarkdownEditor from '@/components/shared/MarkdownEditor';
import { SUPPORTED_SUCCESS_VARIABLE_TYPES } from '@/lib/form-engine-utils';
import type { FormField } from './QuestionCanvasItem';
import type { FormBuilderConfig } from './FormSettingsInspector';

interface SuccessConfigInspectorProps {
  formConfig: FormBuilderConfig;
  fields: FormField[];
  isReadOnly: boolean;
  onUpdateConfig: (updates: Partial<FormBuilderConfig>) => void;
}

export default function SuccessConfigInspector({
  formConfig,
  fields,
  isReadOnly,
  onUpdateConfig,
}: SuccessConfigInspectorProps) {
  const availableVariableFields = fields.filter(
    (f) => f.dataKey && SUPPORTED_SUCCESS_VARIABLE_TYPES.has(f.type)
  );

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
      <div className="space-y-4">
        <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider">
          Success Titles
        </h3>
        <FormInput
          label="Title (English)"
          value={formConfig.successTitleEn}
          disabled={isReadOnly}
          onChange={(e) => onUpdateConfig({ successTitleEn: e.target.value })}
        />
        <FormInput
          label="Title (Chinese)"
          value={formConfig.successTitleZh}
          disabled={isReadOnly}
          onChange={(e) => onUpdateConfig({ successTitleZh: e.target.value })}
        />
      </div>

      <hr className="border-gray-100" />

      <div className="space-y-4">
        <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider">
          Success Content
        </h3>
        <div className="bg-amber-50 p-3 rounded-lg border border-amber-200 space-y-2">
          <p className="text-xs text-amber-800 font-medium leading-relaxed">
            Use{' '}
            <code className="bg-white px-1 py-0.5 rounded font-bold">
              {'{{TOKEN_BOX}}'}
            </code>{' '}
            to place the Applicant Token card, or{' '}
            <code className="bg-white px-1 py-0.5 rounded font-bold">
              {'{{dataKey}}'}
            </code>{' '}
            in the title or message to display a submitted answer inline.
          </p>
          {availableVariableFields.length > 0 && (
            <div className="pt-1 border-t border-amber-200/70">
              <span className="text-[10px] font-bold text-amber-900 uppercase tracking-wider block mb-1">
                Available Field Variables (Click to Copy):
              </span>
              <div className="flex flex-wrap gap-1">
                {availableVariableFields.map((f) => {
                  const tokenStr = `{{${f.dataKey}}}`;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => navigator.clipboard.writeText(tokenStr)}
                      className="px-1.5 py-0.5 bg-white hover:bg-indigo-50 text-amber-900 hover:text-indigo-700 border border-amber-300 hover:border-indigo-300 rounded text-[11px] font-mono transition-colors cursor-pointer"
                      title={`${f.labelZh || f.labelEn} — Click to copy ${tokenStr}`}
                    >
                      {tokenStr}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div>
          <label className="block text-sm font-semibold text-gray-950 mb-1.5">
            Message (English)
          </label>
          <MarkdownEditor
            value={formConfig.successMessageEn}
            onChange={(val) =>
              !isReadOnly && onUpdateConfig({ successMessageEn: val })
            }
            rows={6}
          />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-950 mb-1.5">
            Message (Chinese)
          </label>
          <MarkdownEditor
            value={formConfig.successMessageZh}
            onChange={(val) =>
              !isReadOnly && onUpdateConfig({ successMessageZh: val })
            }
            rows={6}
          />
        </div>
      </div>
    </div>
  );
}