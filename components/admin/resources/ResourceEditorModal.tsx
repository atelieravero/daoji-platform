'use client';

import React, { useState } from 'react';
import { X, Save, FolderOpen, Trash2 } from 'lucide-react';
import {
  saveResourceAction,
  AdminPillarTag,
  AdminResourceRecord,
  ResourceSourceType,
  ResourceStatus,
} from '@/app/admin/(dashboard)/resources/actions';
import { AssetRecord } from '@/app/admin/(dashboard)/assets/actions';
import MediaPicker from '@/components/admin/MediaPicker';
import { formatSeconds, parseTimestampToSeconds } from '@/lib/media-utils';

interface ResourceEditorModalProps {
  initial?: AdminResourceRecord | null;
  pillarTags: AdminPillarTag[];
  canPublish: boolean;
  onClose: () => void;
  onSaved: () => void;
}

export default function ResourceEditorModal({
  initial,
  pillarTags,
  canPublish,
  onClose,
  onSaved,
}: ResourceEditorModalProps) {
  const isEdit = Boolean(initial?.id);

  const [sourceType, setSourceType] = useState<ResourceSourceType>(
    initial?.source_type || 'youtube'
  );
  const [status, setStatus] = useState<ResourceStatus>(
    initial?.status || (canPublish ? 'published' : 'draft')
  );
  const [titleZh, setTitleZh] = useState(initial?.title_zh || '');
  const [titleEn, setTitleEn] = useState(initial?.title_en || '');
  const [speakerZh, setSpeakerZh] = useState(initial?.author_speaker_zh || '阿贊耀');
  const [speakerEn, setSpeakerEn] = useState(initial?.author_speaker_en || 'Ajahn Yiu');
  const [descriptionZh, setDescriptionZh] = useState(initial?.description_zh || '');
  const [descriptionEn, setDescriptionEn] = useState(initial?.description_en || '');
  const [externalUrl, setExternalUrl] = useState(initial?.external_url || '');
  const [recordedAt, setRecordedAt] = useState(
    initial?.recorded_at ? String(initial.recorded_at).slice(0, 10) : ''
  );
  const [durationInput, setDurationInput] = useState(
    initial?.duration_seconds ? formatSeconds(initial.duration_seconds) : ''
  );
  const [slug, setSlug] = useState(initial?.slug || '');
  const [readmooUrl, setReadmooUrl] = useState(
    String(initial?.media_meta?.readmoo_url || '')
  );
  const [epubUrl, setEpubUrl] = useState(
    String(initial?.media_meta?.formats?.epub?.url || '')
  );
  const [language, setLanguage] = useState(
    String(initial?.media_meta?.language || '')
  );
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>(
    initial?.tag_ids || []
  );

  const [targetAssetId, setTargetAssetId] = useState<string | null>(
    initial?.target_asset_id || null
  );
  const [targetAssetLabel, setTargetAssetLabel] = useState<string>(
    initial?.target_asset?.file_name || ''
  );
  const [targetAssetUrl, setTargetAssetUrl] = useState<string | null>(
    initial?.target_asset?.file_url || null
  );
  const [targetAssetMime, setTargetAssetMime] = useState<string>(
    initial?.target_asset?.mime_type || ''
  );
  const [targetAssetSize, setTargetAssetSize] = useState<number | null>(
    initial?.target_asset?.file_size_bytes ?? null
  );

  const [coverAssetId, setCoverAssetId] = useState<string | null>(
    initial?.cover_asset_id || null
  );
  const [coverAssetUrl, setCoverAssetUrl] = useState<string | null>(
    initial?.cover_asset?.file_url || null
  );

  const [pickerMode, setPickerMode] = useState<'target' | 'cover' | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleTag = (tagId: string) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titleZh.trim()) {
      setError('Chinese title (中文標題) is required.');
      return;
    }

    setSaving(true);
    setError(null);

    const parsedDuration = durationInput.trim()
      ? parseTimestampToSeconds(durationInput)
      : null;

    const nextMediaMeta: Record<string, any> = {
      ...(initial?.media_meta || {}),
    };

    if (language.trim()) nextMediaMeta.language = language.trim();
    else delete nextMediaMeta.language;

    if (readmooUrl.trim()) nextMediaMeta.readmoo_url = readmooUrl.trim();
    else delete nextMediaMeta.readmoo_url;

    const formats: Record<string, any> = { ...(nextMediaMeta.formats || {}) };
    if (sourceType === 'asset' && targetAssetMime === 'application/pdf' && targetAssetUrl) {
      formats.pdf = {
        asset_id: targetAssetId,
        url: targetAssetUrl,
        size_bytes: targetAssetSize,
      };
    }
    if (epubUrl.trim()) {
      formats.epub = {
        ...(formats.epub || {}),
        url: epubUrl.trim(),
      };
    } else {
      delete formats.epub;
    }
    if (Object.keys(formats).length > 0) nextMediaMeta.formats = formats;
    else delete nextMediaMeta.formats;

    const res = await saveResourceAction({
      id: initial?.id,
      source_type: sourceType,
      target_asset_id: targetAssetId,
      external_url: externalUrl,
      title_zh: titleZh,
      title_en: titleEn,
      description_zh: descriptionZh,
      description_en: descriptionEn,
      author_speaker_zh: speakerZh,
      author_speaker_en: speakerEn,
      cover_asset_id: coverAssetId,
      duration_seconds: parsedDuration,
      recorded_at: recordedAt || null,
      media_meta: nextMediaMeta,
      slug,
      status,
      tag_ids: selectedTagIds,
    });

    setSaving(false);
    if (!res.success) {
      setError(res.error || 'Failed to save resource.');
      return;
    }
    onSaved();
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
        onClick={onClose}
      >
        <form
          onSubmit={handleSave}
          onClick={(e) => e.stopPropagation()}
          className="bg-white rounded-2xl border border-gray-200 shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]"
        >
          {/* Header */}
          <div className="px-6 py-4 bg-gray-50 border-b border-gray-200 flex items-center justify-between shrink-0">
            <h3 className="text-sm font-bold text-gray-900">
              {isEdit ? 'Edit Resource' : 'Create Resource'}
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-200/70 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="p-6 space-y-5 overflow-y-auto flex-1 text-sm">
            {error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                {error}
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Source Type
                </label>
                <select
                  value={sourceType}
                  onChange={(e) => setSourceType(e.target.value as ResourceSourceType)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900"
                >
                  <option value="youtube">YouTube Video</option>
                  <option value="asset">R2 File Asset (MP3 / PDF)</option>
                  <option value="external_link">External Link</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Status
                </label>
                <select
                  value={status}
                  disabled={!canPublish}
                  onChange={(e) => setStatus(e.target.value as ResourceStatus)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 disabled:bg-gray-100"
                >
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                  <option value="unlisted">Unlisted</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
            </div>

            {sourceType === 'asset' ? (
              <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-gray-700">
                    Target R2 File (Audio / PDF)
                  </span>
                  <button
                    type="button"
                    onClick={() => setPickerMode('target')}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100 cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>Pick from Media Pool</span>
                  </button>
                </div>
                {targetAssetLabel ? (
                  <div className="flex items-center justify-between text-xs bg-white px-3 py-2 rounded-lg border border-gray-200">
                    <span className="font-mono text-gray-800 truncate">
                      {targetAssetLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setTargetAssetId(null);
                        setTargetAssetLabel('');
                        setTargetAssetUrl(null);
                        setTargetAssetMime('');
                      }}
                      className="text-gray-400 hover:text-red-600 ml-2 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-gray-400">No file selected yet.</p>
                )}
              </div>
            ) : (
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  {sourceType === 'youtube' ? 'YouTube URL' : 'External URL'}
                </label>
                <input
                  type="url"
                  value={externalUrl}
                  onChange={(e) => setExternalUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm text-gray-900"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Title (中文標題) *
                </label>
                <input
                  required
                  type="text"
                  value={titleZh}
                  onChange={(e) => setTitleZh(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm text-gray-900"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Title (English)
                </label>
                <input
                  type="text"
                  value={titleEn}
                  onChange={(e) => setTitleEn(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm text-gray-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Speaker / Author (中文)
                </label>
                <input
                  type="text"
                  value={speakerZh}
                  onChange={(e) => setSpeakerZh(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm text-gray-900"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Speaker / Author (EN)
                </label>
                <input
                  type="text"
                  value={speakerEn}
                  onChange={(e) => setSpeakerEn(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm text-gray-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Recorded Date
                </label>
                <input
                  type="date"
                  value={recordedAt}
                  onChange={(e) => setRecordedAt(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm text-gray-900"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Duration (MM:SS)
                </label>
                <input
                  type="text"
                  value={durationInput}
                  onChange={(e) => setDurationInput(e.target.value)}
                  placeholder="24:15"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm font-mono text-gray-900"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Language
                </label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900"
                >
                  <option value="">Unspecified</option>
                  <option value="mandarin">Mandarin (普通話)</option>
                  <option value="cantonese">Cantonese (粵語)</option>
                  <option value="english">English</option>
                </select>
              </div>
            </div>

            {/* Pillar Tags */}
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1.5">
                Pillar Tags
              </label>
              <div className="flex flex-wrap gap-2">
                {pillarTags.map((tag) => {
                  const active = selectedTagIds.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => toggleTag(tag.id)}
                      className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-gray-700 border-gray-300 hover:border-indigo-400'
                      }`}
                    >
                      {tag.name_zh}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Cover Thumbnail */}
            <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {coverAssetUrl && (
                  <img
                    src={coverAssetUrl}
                    alt=""
                    className="w-12 h-12 rounded-lg object-cover border border-gray-200 shrink-0"
                  />
                )}
                <div>
                  <span className="text-xs font-bold text-gray-700 block">
                    Cover / Thumbnail (Optional)
                  </span>
                  <span className="text-[11px] text-gray-500">
                    Used for ebook covers or custom video thumbnails.
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setPickerMode('cover')}
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-gray-300 text-xs font-semibold text-gray-700 hover:bg-gray-100 cursor-pointer"
                >
                  Select Image
                </button>
                {coverAssetId && (
                  <button
                    type="button"
                    onClick={() => {
                      setCoverAssetId(null);
                      setCoverAssetUrl(null);
                    }}
                    className="p-1.5 text-gray-400 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Ebook Extra Formats */}
            {sourceType === 'asset' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-gray-100">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Readmoo URL (Ebook Optional)
                  </label>
                  <input
                    type="url"
                    value={readmooUrl}
                    onChange={(e) => setReadmooUrl(e.target.value)}
                    placeholder="https://readmoo.com/book/..."
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm text-gray-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    EPUB CDN URL (Optional)
                  </label>
                  <input
                    type="url"
                    value={epubUrl}
                    onChange={(e) => setEpubUrl(e.target.value)}
                    placeholder="https://cdn.ajahnyiu.org/books/..."
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm text-gray-900"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Description (中文, Optional)
                </label>
                <textarea
                  rows={2}
                  value={descriptionZh}
                  onChange={(e) => setDescriptionZh(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm text-gray-900"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Slug (Optional ASCII)
                </label>
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="my-resource-slug"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm font-mono text-gray-900"
                />
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="px-6 py-3.5 bg-gray-50 border-t border-gray-200 flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-semibold text-gray-600 hover:bg-gray-200/70 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Resource'}</span>
            </button>
          </div>
        </form>
      </div>

      <MediaPicker
        isOpen={pickerMode !== null}
        onClose={() => setPickerMode(null)}
        allowedCategory={pickerMode === 'cover' ? 'image' : 'all'}
        title={pickerMode === 'cover' ? 'Select Cover Image' : 'Select Audio or PDF Asset'}
        onSelect={(asset: AssetRecord) => {
          if (pickerMode === 'cover') {
            setCoverAssetId(asset.id);
            setCoverAssetUrl(asset.file_url);
          } else {
            setTargetAssetId(asset.id);
            setTargetAssetLabel(asset.file_name);
            setTargetAssetUrl(asset.file_url);
            setTargetAssetMime(asset.mime_type);
            setTargetAssetSize(asset.file_size_bytes);
          }
          setPickerMode(null);
        }}
      />
    </>
  );
}