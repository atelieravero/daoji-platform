'use client';

import React from 'react';
import { Settings2, ShieldCheck, Trash2 } from 'lucide-react';
import { FormInput, FormSelect } from '@/components/ui/FormControls';
import MarkdownEditor from '@/components/shared/MarkdownEditor';
import type { FormField, FieldType } from './QuestionCanvasItem';
import ChoicesConfigurator, { FieldOption } from './ChoicesConfigurator';
import ConditionalLogicInspector, {
  LogicRule,
} from './ConditionalLogicInspector';
import DateRulesInspector from './DateRulesInspector';

interface FieldInspectorProps {
  activeField: FormField;
  allFields: FormField[];
  isFollowUp: boolean;
  isReadOnly: boolean;
  onUpdateField: (updates: Partial<FormField>) => void;
  onToggleIdentityAnchor: (anchorType: 'name' | 'phone') => void;
  onDeleteField: () => void;
}

export default function FieldInspector({
  activeField,
  allFields,
  isFollowUp,
  isReadOnly,
  onUpdateField,
  onToggleIdentityAnchor,
  onDeleteField,
}: FieldInspectorProps) {
  const activeFieldIndex = allFields.findIndex((f) => f.id === activeField.id);
  const previousFields = allFields
    .slice(0, activeFieldIndex > -1 ? activeFieldIndex : 0)
    .filter((f) => f.type !== 'info');

  const otherDateFields = allFields.filter(
    (f) => f.type === 'date' && f.id !== activeField.id && Boolean(f.dataKey)
  );

  const isAnchorLocked =
    !isFollowUp &&
    Boolean(activeField.is_identity_name || activeField.is_identity_phone);

  const hasOptions =
    activeField.type === 'select' ||
    activeField.type === 'radio' ||
    activeField.type === 'checkbox';

  // Option Helpers
  const handleAddOption = () => {
    if (isReadOnly) return;
    onUpdateField({
      options: [
        ...(activeField.options || []),
        {
          value: `opt_${(activeField.options?.length || 0) + 1}`,
          labelEn: 'Option',
          labelZh: '選項',
        },
      ],
    });
  };

  const handleUpdateOption = (
    index: number,
    key: keyof FieldOption,
    value: string
  ) => {
    if (isReadOnly || !activeField.options) return;
    const newOpts = [...activeField.options];
    newOpts[index] = { ...newOpts[index], [key]: value };
    onUpdateField({ options: newOpts });
  };

  const handleRemoveOption = (index: number) => {
    if (isReadOnly || !activeField.options) return;
    onUpdateField({
      options: activeField.options.filter((_, i) => i !== index),
    });
  };

  const handleMoveOption = (index: number, direction: 'up' | 'down') => {
    if (isReadOnly || !activeField.options) return;
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === activeField.options.length - 1) return;
    const newOpts = [...activeField.options];
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    [newOpts[index], newOpts[targetIndex]] = [
      newOpts[targetIndex],
      newOpts[index],
    ];
    onUpdateField({ options: newOpts });
  };

  // Conditional Logic Helpers
  const handleToggleCondition = () => {
    if (isReadOnly) return;
    if (activeField.condition) {
      onUpdateField({ condition: undefined });
    } else {
      onUpdateField({
        condition: {
          match: 'AND',
          rules: [
            {
              id: `rule_${Date.now()}`,
              dependsOn: '',
              operator: 'equals',
              value: '',
            },
          ],
        },
      });
    }
  };

  const handleAddRule = () => {
    if (isReadOnly) return;
    onUpdateField({
      condition: {
        match: activeField.condition?.match || 'AND',
        rules: [
          ...(activeField.condition?.rules || []),
          {
            id: `rule_${Date.now()}`,
            dependsOn: '',
            operator: 'equals',
            value: '',
          },
        ],
      },
    });
  };

  const handleUpdateRule = (ruleId: string, updates: Partial<LogicRule>) => {
    if (isReadOnly || !activeField.condition) return;
    onUpdateField({
      condition: {
        ...activeField.condition,
        rules: activeField.condition.rules.map((r) =>
          r.id === ruleId ? { ...r, ...updates } : r
        ),
      },
    });
  };

  const handleRemoveRule = (ruleId: string) => {
    if (isReadOnly || !activeField.condition) return;
    const rem = activeField.condition.rules.filter((r) => r.id !== ruleId);
    onUpdateField({
      condition: rem.length
        ? { ...activeField.condition, rules: rem }
        : undefined,
    });
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-300">
      {activeField.type !== 'info' && (
        <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
          <FormInput
            label="Data Key (Database Column)"
            value={activeField.dataKey}
            disabled={isReadOnly}
            onChange={(e) => onUpdateField({ dataKey: e.target.value })}
            required
            className="font-mono"
            helperText="This is the exact key your CSV export and database will use."
          />
        </div>
      )}

      <div className="space-y-4">
        <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider">
          {activeField.type === 'info' ? 'Block Content' : 'Question Content'}
        </h3>
        <FormInput
          label="Title (English)"
          value={activeField.labelEn}
          disabled={isReadOnly}
          onChange={(e) => onUpdateField({ labelEn: e.target.value })}
        />
        <FormInput
          label="Title (Chinese)"
          value={activeField.labelZh}
          disabled={isReadOnly}
          onChange={(e) => onUpdateField({ labelZh: e.target.value })}
        />
        <div className="pt-2">
          <label className="block text-sm font-semibold text-gray-950 mb-1.5">
            Description / Hint (English)
          </label>
          <MarkdownEditor
            rows={2}
            value={activeField.descriptionEn || ''}
            onChange={(val) =>
              !isReadOnly && onUpdateField({ descriptionEn: val })
            }
            placeholder="Optional. Use !!text!! for red warning."
          />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-950 mb-1.5">
            Description / Hint (Chinese)
          </label>
          <MarkdownEditor
            rows={2}
            value={activeField.descriptionZh || ''}
            onChange={(val) =>
              !isReadOnly && onUpdateField({ descriptionZh: val })
            }
            placeholder="選填。"
          />
        </div>
      </div>

      <hr className="border-gray-100" />

      <div className="space-y-4">
        <div className="space-y-1.5">
          <FormSelect
            label="Field Format"
            value={activeField.type}
            disabled={isReadOnly || isAnchorLocked}
            onChange={(e) => {
              const newType = e.target.value as FieldType;
              onUpdateField({
                type: newType,
                dataKey:
                  newType === 'info'
                    ? ''
                    : activeField.dataKey || `question_${allFields.length + 1}`,
                decimals: newType === 'number' ? 2 : undefined,
                options:
                  ['select', 'radio', 'checkbox'].includes(newType) &&
                  !activeField.options
                    ? [
                        {
                          value: 'opt_1',
                          labelEn: 'Option 1',
                          labelZh: '選項 1',
                        },
                      ]
                    : activeField.options,
              });
            }}
            icon={Settings2}
          >
            <optgroup label="Text & Numbers">
              <option value="text">Short Text</option>
              <option value="number">Number / Amount (數字 / 金額)</option>
              <option value="textarea">Long Paragraph</option>
              <option value="email">Email Address</option>
              <option value="mobile">Mobile Number</option>
            </optgroup>
            <optgroup label="Choices">
              <option value="select">Dropdown Menu</option>
              <option value="radio">Single Choice (Radio)</option>
              <option value="checkbox">Multiple Choice (Checkboxes)</option>
            </optgroup>
            <optgroup label="Verification">
              <option value="applicant_token">Applicant Token (Verify)</option>
            </optgroup>
            <optgroup label="Other">
              <option value="date">Date Picker</option>
              <option value="time">Time</option>
              <option value="file">File Upload</option>
            </optgroup>
            <optgroup label="Layout">
              <option value="info">Informational Text Block</option>
            </optgroup>
          </FormSelect>

          {isAnchorLocked && (
            <p className="text-[11px] text-amber-800 bg-amber-50/80 border border-amber-200/60 p-2 rounded-lg font-medium leading-relaxed">
              Field format is locked while designated as an Identity Anchor.
              Uncheck the anchor toggle below to modify format.
            </p>
          )}
        </div>

        {/* NUMBER SETTINGS */}
        {activeField.type === 'number' && (
          <div className="p-4 bg-blue-50/60 border border-blue-200/80 rounded-xl space-y-3">
            <span className="text-xs font-bold text-blue-950 uppercase tracking-wider block">
              Number Settings
            </span>
            <div className="grid grid-cols-3 gap-2">
              <FormInput
                label="Decimals"
                type="number"
                min={0}
                max={6}
                disabled={isReadOnly}
                placeholder="e.g. 2"
                value={
                  activeField.decimals !== undefined
                    ? String(activeField.decimals)
                    : '2'
                }
                onChange={(e) => {
                  const val =
                    e.target.value === ''
                      ? undefined
                      : parseInt(e.target.value, 10);
                  onUpdateField({
                    decimals: isNaN(val as number) ? undefined : val,
                  });
                }}
                helperText="0 = Integer, 2 = $0.00"
              />
              <FormInput
                label="Min Value"
                type="number"
                disabled={isReadOnly}
                placeholder="No min"
                value={
                  activeField.min !== undefined ? String(activeField.min) : ''
                }
                onChange={(e) => {
                  const val =
                    e.target.value === ''
                      ? undefined
                      : parseFloat(e.target.value);
                  onUpdateField({
                    min: isNaN(val as number) ? undefined : val,
                  });
                }}
              />
              <FormInput
                label="Max Value"
                type="number"
                disabled={isReadOnly}
                placeholder="No max"
                value={
                  activeField.max !== undefined ? String(activeField.max) : ''
                }
                onChange={(e) => {
                  const val =
                    e.target.value === ''
                      ? undefined
                      : parseFloat(e.target.value);
                  onUpdateField({
                    max: isNaN(val as number) ? undefined : val,
                  });
                }}
              />
            </div>
          </div>
        )}

        {/* TWO-TIER DATE AVAILABILITY & PARAMETER VALIDATION */}
        {activeField.type === 'date' && (
          <DateRulesInspector
            availability={activeField.dateAvailability}
            validation={activeField.dateValidation || activeField.dateRules}
            otherDateFields={otherDateFields}
            disabled={isReadOnly}
            onChangeAvailability={(next) =>
              onUpdateField({ dateAvailability: next })
            }
            onChangeValidation={(next) =>
              onUpdateField({ dateValidation: next, dateRules: undefined })
            }
          />
        )}

        {hasOptions && (
          <ChoicesConfigurator
            options={activeField.options}
            onAddOption={handleAddOption}
            onUpdateOption={handleUpdateOption}
            onRemoveOption={handleRemoveOption}
            onMoveOption={handleMoveOption}
          />
        )}

        {activeField.type !== 'info' && (
          <div className="flex items-center justify-between py-3 border-y border-gray-100">
            <div>
              <span className="text-sm font-medium text-gray-900">
                Required Field
              </span>
              <p className="text-xs text-gray-500">
                Must be filled out to submit.
              </p>
            </div>
            <button
              type="button"
              disabled={isReadOnly}
              onClick={() => onUpdateField({ required: !activeField.required })}
              className={`relative inline-flex h-5 w-9 rounded-full transition-colors ${
                isReadOnly ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
              } ${activeField.required ? 'bg-indigo-600' : 'bg-gray-200'}`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                  activeField.required ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        )}

        {/* IDENTITY ANCHOR: FULL NAME */}
        {!isFollowUp && activeField.type === 'text' && (
          <div className="flex items-center justify-between py-3 border-b border-gray-100">
            <div className="pr-4">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0" />
                <span className="text-sm font-medium text-gray-900">
                  Identity Anchor: Full Name
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                Designates this field for applicant self-service token recovery.
                Only one question can serve as the name anchor.
              </p>
            </div>
            <button
              type="button"
              disabled={isReadOnly}
              onClick={() => onToggleIdentityAnchor('name')}
              className={`relative inline-flex h-5 w-9 rounded-full transition-colors shrink-0 ${
                isReadOnly ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
              } ${activeField.is_identity_name ? 'bg-indigo-600' : 'bg-gray-200'}`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                  activeField.is_identity_name
                    ? 'translate-x-4'
                    : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        )}

        {/* IDENTITY ANCHOR: MOBILE NUMBER */}
        {!isFollowUp && activeField.type === 'mobile' && (
          <div className="flex items-center justify-between py-3 border-b border-gray-100">
            <div className="pr-4">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0" />
                <span className="text-sm font-medium text-gray-900">
                  Identity Anchor: Mobile Number
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                Designates this field for token recovery (matches rightmost 8
                digits). Only one question can serve as the mobile anchor.
              </p>
            </div>
            <button
              type="button"
              disabled={isReadOnly}
              onClick={() => onToggleIdentityAnchor('phone')}
              className={`relative inline-flex h-5 w-9 rounded-full transition-colors shrink-0 ${
                isReadOnly ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
              } ${activeField.is_identity_phone ? 'bg-indigo-600' : 'bg-gray-200'}`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                  activeField.is_identity_phone
                    ? 'translate-x-4'
                    : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        )}
      </div>

      <ConditionalLogicInspector
        condition={activeField.condition}
        previousFields={previousFields}
        onToggleCondition={handleToggleCondition}
        onChangeMatch={(match) =>
          !isReadOnly &&
          onUpdateField({
            condition: { ...activeField.condition!, match },
          })
        }
        onAddRule={handleAddRule}
        onUpdateRule={handleUpdateRule}
        onRemoveRule={handleRemoveRule}
      />

      {!isReadOnly && (
        <div className="pt-8">
          <button
            type="button"
            onClick={onDeleteField}
            className="flex items-center text-sm font-medium text-red-600 hover:text-red-700 cursor-pointer"
          >
            <Trash2 className="w-4 h-4 mr-2" /> Delete Question
          </button>
        </div>
      )}
    </div>
  );
}