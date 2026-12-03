// app/admin/(dashboard)/forms/builder/BuilderClient.tsx
'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Settings2, Loader2, Lock } from 'lucide-react';
import {
  saveFormSchema,
  getFormSchema,
  getEventsForFormBuilder,
  FormEventOption,
} from './actions';
import MediaPicker from '@/components/admin/MediaPicker';
import { AssetRecord } from '@/app/admin/(dashboard)/assets/actions';
import EditorLayout from '@/components/admin/editor/EditorLayout';
import EditorHeader from '@/components/admin/editor/EditorHeader';
import EventPickerModal from '@/components/admin/forms/EventPickerModal';

import type { FormField } from '@/components/admin/forms/QuestionCanvasItem';
import FormBuilderCanvas from '@/components/admin/forms/FormBuilderCanvas';
import FormSettingsInspector, {
  FormBuilderConfig,
} from '@/components/admin/forms/FormSettingsInspector';
import SuccessConfigInspector from '@/components/admin/forms/SuccessConfigInspector';
import FieldInspector from '@/components/admin/forms/FieldInspector';

export interface BuilderClientProps {
  canEditPermission?: boolean;
  embeddedFormId?: string;
  backHref?: string;
  hideFollowUpToggle?: boolean;
  onSaved?: (savedId: string) => void;
}

const DEFAULT_FORM_CONFIG: FormBuilderConfig = {
  internalName: 'Untitled Form',
  slug: '',
  titleEn: 'New Form',
  titleZh: '新表單',
  subtitleEn: '',
  subtitleZh: '',
  eventId: '',
  isFollowUp: false,
  status: 'draft',
  interimEventCode: '',
  isStandalone: false,
  bannerImageUrl: '',
  bannerOriginalImageUrl: '',
  successTitleEn: 'Submission Successful',
  successTitleZh: '提交成功',
  successMessageEn:
    'Thank you. Your submission has been securely received.\n\n{{TOKEN_BOX}}',
  successMessageZh:
    '感謝您。我們已安全收到您的提交。\n\n{{TOKEN_BOX}}',
};

export default function FormBuilderPage(props: BuilderClientProps) {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center h-full bg-gray-50">
          <div className="flex items-center space-x-2 text-gray-500 text-sm font-medium">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
            <span>Loading form builder...</span>
          </div>
        </div>
      }
    >
      <FormBuilderContent {...props} />
    </Suspense>
  );
}

function FormBuilderContent({
  canEditPermission = false,
  embeddedFormId,
  backHref = '/admin/forms',
  hideFollowUpToggle = false,
  onSaved,
}: BuilderClientProps) {
  const searchParams = useSearchParams();
  const formIdParam = embeddedFormId ?? searchParams.get('id');

  const [currentFormId, setCurrentFormId] = useState<string | null>(
    formIdParam && formIdParam !== 'new' ? formIdParam : null
  );
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [invalidFieldIds, setInvalidFieldIds] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<'form' | 'success'>('form');
  const [isMediaPickerOpen, setIsMediaPickerOpen] = useState(false);

  const [availableEvents, setAvailableEvents] = useState<FormEventOption[]>([]);
  const [showEventPicker, setShowEventPicker] = useState(false);

  const [formConfig, setFormConfig] =
    useState<FormBuilderConfig>(DEFAULT_FORM_CONFIG);
  const [fields, setFields] = useState<FormField[]>([]);
  const [activeFieldId, setActiveFieldId] = useState<string | null>(null);

  const isReadOnly = !canEditPermission || formConfig.status !== 'draft';

  useEffect(() => {
    getEventsForFormBuilder().then(setAvailableEvents);
  }, []);

  useEffect(() => {
    if (!formIdParam || formIdParam === 'new') return;
    let isMounted = true;
    setIsLoading(true);

    getFormSchema(formIdParam)
      .then((record) => {
        if (!isMounted || !record) return;
        setCurrentFormId(record.id);

        const schema =
          record.schema &&
          typeof record.schema === 'object' &&
          !Array.isArray(record.schema)
            ? (record.schema as Record<string, any>)
            : {};

        setFormConfig({
          internalName: record.title || '',
          slug: record.slug || '',
          eventId: record.event_id || '',
          isFollowUp: record.is_followup || false,
          titleEn: schema.titleEn ?? '',
          titleZh: schema.titleZh ?? '',
          subtitleEn: schema.subtitleEn ?? '',
          subtitleZh: schema.subtitleZh ?? '',
          status: record.status || schema.status || 'draft',
          interimEventCode: schema.interimEventCode ?? schema.eventCode ?? '',
          isStandalone: schema.isStandalone ?? false,
          bannerImageUrl: schema.bannerImageUrl ?? '',
          bannerOriginalImageUrl:
            schema.bannerOriginalImageUrl ?? schema.bannerImageUrl ?? '',
          successTitleEn: schema.successTitleEn ?? 'Submission Successful',
          successTitleZh: schema.successTitleZh ?? '提交成功',
          successMessageEn:
            schema.successMessageEn ??
            'Thank you. Your submission has been securely received.\n\n{{TOKEN_BOX}}',
          successMessageZh:
            schema.successMessageZh ??
            '感謝您。我們已安全收到您的提交。\n\n{{TOKEN_BOX}}',
        });
        if (schema.fields && Array.isArray(schema.fields)) {
          setFields(schema.fields);
        }
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [formIdParam]);

  const selectedEvent = availableEvents.find((e) => e.id === formConfig.eventId);
  const effectiveEventCode =
    selectedEvent?.code || formConfig.interimEventCode || '';
  const activeField = fields.find((f) => f.id === activeFieldId);

  const updateFormConfig = (updates: Partial<FormBuilderConfig>) => {
    if (isReadOnly) return;
    setFormConfig((prev) => ({ ...prev, ...updates }));
  };

  const updateActiveField = (updates: Partial<FormField>) => {
    if (isReadOnly) return;
    setFields((prev) =>
      prev.map((f) => (f.id === activeFieldId ? { ...f, ...updates } : f))
    );
  };

  const handleToggleFollowUp = () => {
    if (isReadOnly) return;
    const nextFollowUp = !formConfig.isFollowUp;
    setFormConfig((prev) => ({ ...prev, isFollowUp: nextFollowUp }));
    if (nextFollowUp) {
      setFields((prev) =>
        prev.map((f) => ({
          ...f,
          is_identity_name: false,
          is_identity_phone: false,
        }))
      );
    }
  };

  const handleToggleIdentityAnchor = (anchorType: 'name' | 'phone') => {
    if (isReadOnly || !activeField) return;
    const prop =
      anchorType === 'name' ? 'is_identity_name' : 'is_identity_phone';
    const nextVal = !activeField[prop];
    setFields((prev) =>
      prev.map((f) => {
        if (f.id === activeFieldId) return { ...f, [prop]: nextVal };
        return nextVal ? { ...f, [prop]: false } : f;
      })
    );
  };

  const moveField = (index: number, direction: 'up' | 'down') => {
    if (isReadOnly) return;
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === fields.length - 1) return;
    const newFields = [...fields];
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    [newFields[index], newFields[targetIndex]] = [
      newFields[targetIndex],
      newFields[index],
    ];
    setFields(newFields);
  };

  const handleAddQuestion = () => {
    if (isReadOnly) return;
    const newId = `field_${Date.now()}`;
    setFields((prev) => [
      ...prev,
      {
        id: newId,
        dataKey: `question_${prev.length + 1}`,
        type: 'text',
        labelEn: 'New Question',
        labelZh: '新問題',
        required: false,
      },
    ]);
    setActiveFieldId(newId);
  };

  const handleSave = async () => {
    if (isReadOnly) {
      alert('Action blocked: Form schema is in read-only mode.');
      return;
    }

    if (!formConfig.slug || formConfig.slug.trim() === '') {
      alert('Validation Error: URL Slug is required.');
      return;
    }

    if (!formConfig.eventId) {
      alert('Validation Error: Please select an event to link to this form.');
      return;
    }

    const cleanSlug = formConfig.slug
      .replace(/\s+/g, '-')
      .replace(/[^a-zA-Z0-9\-_.~+%]/g, '')
      .replace(/^-|-$/g, '');

    const invalidIds: string[] = [];
    for (const f of fields) {
      if (f.type !== 'info' && (!f.dataKey || f.dataKey.trim() === '')) {
        invalidIds.push(f.id);
      }
      if (f.options) {
        for (const opt of f.options) {
          if (!opt.value || opt.value.trim() === '') {
            if (!invalidIds.includes(f.id)) invalidIds.push(f.id);
          }
        }
      }
    }

    if (invalidIds.length > 0) {
      setInvalidFieldIds(invalidIds);
      alert('Validation Error: Missing Data Keys or Option Values.');
      return;
    }

    setInvalidFieldIds([]);
    setIsSaving(true);

    try {
      const eventCodeToSave =
        selectedEvent?.code ||
        formConfig.interimEventCode.toUpperCase().replace(/[^A-Z0-9]/g, '');

      const sanitizedFields = fields.map((f) => {
        if (formConfig.isFollowUp) {
          const { is_identity_name, is_identity_phone, ...rest } = f;
          return rest;
        }
        return f;
      });

      const payload = {
        event_id: formConfig.eventId,
        slug: cleanSlug,
        title: formConfig.internalName,
        is_followup: formConfig.isFollowUp,
        schema: {
          titleEn: formConfig.titleEn,
          titleZh: formConfig.titleZh,
          subtitleEn: formConfig.subtitleEn,
          subtitleZh: formConfig.subtitleZh,
          status: formConfig.status,
          interimEventCode: eventCodeToSave,
          eventCode: eventCodeToSave,
          isStandalone: formConfig.isStandalone,
          bannerImageUrl: formConfig.bannerImageUrl,
          bannerOriginalImageUrl:
            formConfig.bannerOriginalImageUrl || formConfig.bannerImageUrl,
          successTitleEn: formConfig.successTitleEn,
          successTitleZh: formConfig.successTitleZh,
          successMessageEn: formConfig.successMessageEn,
          successMessageZh: formConfig.successMessageZh,
          fields: sanitizedFields,
        },
      };

      const savedId = await saveFormSchema(payload, currentFormId);
      if (savedId && !currentFormId) {
        setCurrentFormId(savedId);
        if (!embeddedFormId) {
          window.history.replaceState(null, '', `?id=${savedId}`);
        }
      }
      if (savedId && onSaved) onSaved(savedId);
      alert('Form Schema saved successfully!');
    } catch (error: any) {
      if (
        error.message.includes('duplicate key value violates unique constraint')
      ) {
        alert('Validation Error: This URL Slug is already taken by another form.');
      } else {
        alert(error.message || 'Failed to save Form Schema.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center h-full bg-gray-50">
        <div className="flex items-center space-x-2 text-gray-500 text-sm font-medium">
          <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
          <span>Loading form schema...</span>
        </div>
      </div>
    );
  }

  return (
    <>
      <EditorLayout
        header={
          <EditorHeader
            backHref={backHref}
            title={formConfig.internalName}
            codeBadge={effectiveEventCode || undefined}
            previewUrl={
              formConfig.slug ? `/en/form/${formConfig.slug}?test=true` : undefined
            }
            onSave={handleSave}
            disabled={isReadOnly}
            isSaving={isSaving}
            saveLabel={
              isReadOnly
                ? formConfig.status !== 'draft'
                  ? `Locked (${formConfig.status.toUpperCase()})`
                  : 'View Only'
                : 'Save Schema'
            }
          />
        }
        canvas={
          <FormBuilderCanvas
            formConfig={formConfig}
            fields={fields}
            viewMode={viewMode}
            activeFieldId={activeFieldId}
            invalidFieldIds={invalidFieldIds}
            isReadOnly={isReadOnly}
            onChangeViewMode={setViewMode}
            onSelectField={setActiveFieldId}
            onMoveField={moveField}
            onAddQuestion={handleAddQuestion}
            onRemoveBanner={() =>
              updateFormConfig({
                bannerImageUrl: '',
                bannerOriginalImageUrl: '',
              })
            }
          />
        }
        inspector={
          <>
            <div className="h-14 border-b border-gray-100 flex items-center justify-between px-6 bg-gray-50/50 shrink-0">
              <div className="flex items-center">
                <Settings2 className="w-4 h-4 text-gray-500 mr-2" />
                <span className="text-sm font-semibold text-gray-700 uppercase tracking-wider">
                  {viewMode === 'success'
                    ? 'Success Config'
                    : activeField
                      ? 'Field Inspector'
                      : 'Form Settings'}
                </span>
              </div>
              {isReadOnly && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-100/70 border border-amber-200 px-2 py-0.5 rounded-md">
                  <Lock className="w-3 h-3" /> Read Only
                </span>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {viewMode === 'success' ? (
                <SuccessConfigInspector
                  formConfig={formConfig}
                  fields={fields}
                  isReadOnly={isReadOnly}
                  onUpdateConfig={updateFormConfig}
                />
              ) : !activeField ? (
                <FormSettingsInspector
                  formConfig={formConfig}
                  selectedEvent={selectedEvent}
                  isReadOnly={isReadOnly}
                  hideFollowUpToggle={hideFollowUpToggle}
                  onUpdateConfig={updateFormConfig}
                  onToggleFollowUp={handleToggleFollowUp}
                  onOpenMediaPicker={() => setIsMediaPickerOpen(true)}
                  onOpenEventPicker={() => setShowEventPicker(true)}
                />
              ) : (
                <FieldInspector
                  activeField={activeField}
                  allFields={fields}
                  isFollowUp={formConfig.isFollowUp}
                  isReadOnly={isReadOnly}
                  onUpdateField={updateActiveField}
                  onToggleIdentityAnchor={handleToggleIdentityAnchor}
                  onDeleteField={() => {
                    setFields((prev) =>
                      prev.filter((f) => f.id !== activeFieldId)
                    );
                    setActiveFieldId(null);
                  }}
                />
              )}
            </div>
          </>
        }
      />

      <MediaPicker
        isOpen={isMediaPickerOpen && !isReadOnly}
        onClose={() => setIsMediaPickerOpen(false)}
        onSelect={(asset: AssetRecord) =>
          updateFormConfig({
            bannerImageUrl: asset.file_url,
            bannerOriginalImageUrl: asset.file_url,
          })
        }
        allowedCategory="image"
        title="Select Cover Banner from Media Pool"
      />

      <EventPickerModal
        isOpen={showEventPicker && !isReadOnly}
        onClose={() => setShowEventPicker(false)}
        selectedEventId={formConfig.eventId}
        onSelectEvent={(evt) => {
          updateFormConfig({
            eventId: evt.id,
            interimEventCode: evt.code || '',
          });
        }}
      />
    </>
  );
}