'use client';

import React from 'react';
import {
  AlertTriangle,
  LayoutTemplate,
  PlusCircle,
  Trash2,
} from 'lucide-react';
import MarkdownRenderer from '@/components/shared/MarkdownRenderer';
import QuestionCanvasItem, { FormField } from './QuestionCanvasItem';
import SuccessScreenPreview from './SuccessScreenPreview';
import type { FormBuilderConfig } from './FormSettingsInspector';

interface FormBuilderCanvasProps {
  formConfig: FormBuilderConfig;
  fields: FormField[];
  viewMode: 'form' | 'success';
  activeFieldId: string | null;
  invalidFieldIds: string[];
  isReadOnly: boolean;
  onChangeViewMode: (mode: 'form' | 'success') => void;
  onSelectField: (id: string | null) => void;
  onMoveField: (index: number, direction: 'up' | 'down') => void;
  onAddQuestion: () => void;
  onRemoveBanner: () => void;
}

export default function FormBuilderCanvas({
  formConfig,
  fields,
  viewMode,
  activeFieldId,
  invalidFieldIds,
  isReadOnly,
  onChangeViewMode,
  onSelectField,
  onMoveField,
  onAddQuestion,
  onRemoveBanner,
}: FormBuilderCanvasProps) {
  return (
    <div
      className="flex-1 overflow-y-auto p-8 flex flex-col items-center bg-gray-50/80 cursor-pointer"
      onClick={() => {
        onSelectField(null);
        onChangeViewMode('form');
      }}
    >
      {/* READ-ONLY BANNER NOTICE */}
      {isReadOnly && (
        <div className="w-full max-w-2xl mb-5 p-3.5 bg-amber-50 border border-amber-200/80 rounded-2xl flex items-center gap-3 text-amber-900 shadow-xs animate-in fade-in">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
          <div className="text-xs leading-relaxed">
            <span className="font-bold block">
              Read-Only Mode{' '}
              {formConfig.status !== 'draft'
                ? `(${formConfig.status.toUpperCase()})`
                : '(Viewing Schema)'}
            </span>
            {formConfig.status !== 'draft'
              ? 'Modifications are locked to protect live submission schema. Revert the form status to Draft to make changes.'
              : 'You have read-only access to view this schema. Saving changes requires edit permission.'}
          </div>
        </div>
      )}

      {/* VIEW MODE TABS */}
      <div
        className="bg-white rounded-full p-1 border border-gray-200 shadow-xs flex mb-6 relative z-10"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => {
            onChangeViewMode('form');
            onSelectField(null);
          }}
          className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
            viewMode === 'form'
              ? 'bg-indigo-50 text-indigo-600'
              : 'text-gray-500 hover:text-gray-900'
          }`}
        >
          Form Questions
        </button>
        <button
          type="button"
          onClick={() => {
            onChangeViewMode('success');
            onSelectField(null);
          }}
          className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
            viewMode === 'success'
              ? 'bg-emerald-50 text-emerald-600'
              : 'text-gray-500 hover:text-gray-900'
          }`}
        >
          Success Screen
        </button>
      </div>

      <div
        className="w-full max-w-2xl pb-32"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-white rounded-2xl shadow-xs border border-gray-200 overflow-hidden">
          {formConfig.bannerImageUrl && (
            <div className="w-full relative group">
              <img
                src={formConfig.bannerImageUrl}
                alt="Banner"
                className="w-full h-auto max-h-64 object-contain bg-stone-50"
              />
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={onRemoveBanner}
                  className="absolute top-4 right-4 p-2 bg-white/80 backdrop-blur-xs rounded-full text-gray-500 hover:text-red-600 opacity-0 group-hover:opacity-100 transition-opacity shadow-xs cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          {viewMode === 'form' ? (
            <>
              <div
                onClick={() => onSelectField(null)}
                className={`p-8 border-b border-gray-100 cursor-pointer transition-colors ${
                  activeFieldId === null
                    ? 'bg-indigo-50/50 border-indigo-100'
                    : 'bg-white hover:bg-gray-50'
                }`}
              >
                <div className="mb-4">
                  <h2 className="text-2xl font-bold text-gray-900">
                    {formConfig.titleEn || 'New Form'}
                  </h2>
                  <h3 className="text-lg font-medium text-gray-600 mt-1">
                    {formConfig.titleZh}
                  </h3>
                </div>
                {(formConfig.subtitleEn || formConfig.subtitleZh) && (
                  <div className="p-4 bg-gray-50 rounded-lg border border-gray-100">
                    <MarkdownRenderer
                      content={formConfig.subtitleEn}
                      baseHeadingLevel={3}
                      className="text-sm text-gray-600"
                    />
                    <MarkdownRenderer
                      content={formConfig.subtitleZh}
                      baseHeadingLevel={3}
                      className="text-sm text-gray-600 mt-2"
                    />
                  </div>
                )}
              </div>

              <div className="p-8 space-y-6">
                {fields.length === 0 && (
                  <div className="text-center py-12 px-4 border-2 border-dashed border-gray-200 rounded-xl bg-gray-50">
                    <LayoutTemplate className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                    <h3 className="text-sm font-medium text-gray-900 mb-1">
                      Your form is empty
                    </h3>
                    <p className="text-xs text-gray-500">
                      {isReadOnly
                        ? 'No questions in this form.'
                        : 'Click the button below to add your first question.'}
                    </p>
                  </div>
                )}

                {fields.map((field, idx) => (
                  <QuestionCanvasItem
                    key={field.id}
                    field={field}
                    index={idx}
                    totalFields={fields.length}
                    isActive={activeFieldId === field.id}
                    isInvalid={invalidFieldIds.includes(field.id)}
                    onSelect={() => onSelectField(field.id)}
                    onMove={onMoveField}
                  />
                ))}

                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={onAddQuestion}
                    className="w-full py-4 mt-4 border-2 border-dashed border-gray-300 rounded-xl text-gray-500 font-semibold text-sm hover:border-indigo-400 hover:text-indigo-600 hover:bg-indigo-50/50 transition-colors flex items-center justify-center cursor-pointer"
                  >
                    <PlusCircle className="w-5 h-5 mr-2" /> Add Question
                  </button>
                )}
              </div>
            </>
          ) : (
            <SuccessScreenPreview
              titleEn={formConfig.successTitleEn}
              titleZh={formConfig.successTitleZh}
              messageEn={formConfig.successMessageEn}
              messageZh={formConfig.successMessageZh}
              fields={fields}
            />
          )}
        </div>
      </div>
    </div>
  );
}