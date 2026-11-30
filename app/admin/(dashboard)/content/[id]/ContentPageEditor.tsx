// app/admin/(dashboard)/content/[id]/ContentPageEditor.tsx
'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Settings2,
  CalendarDays,
  Plus,
  X,
  ArrowUp,
  ArrowDown,
  Lock,
  AlertTriangle,
  Newspaper,
  BookOpen,
  Layout,
  Headphones,
  PlayCircle,
  Download,
  Loader2,
  Copy,
  Check,
  Clock,
} from 'lucide-react';
import MediaPicker from '@/components/admin/MediaPicker';
import { FormInput, FormToggle } from '@/components/ui/FormControls';
import { AssetRecord } from '@/app/admin/(dashboard)/assets/actions';
import { DEFAULT_TIMEZONE } from '@/lib/timezones';
import { toDateTimeLocalString, fromDateTimeLocalToUTC } from '@/lib/date';
import {
  saveContentPageAction,
  importWeChatUrlAction,
  ContentPageRecord,
  ContentType,
  ContentStatus,
  ContentPermissions,
  AttachedEventSummary,
  AttachedResourceSummary,
  ArticleResourceRelation,
} from '../actions';
import {
  getContentCanonicalPath,
  getContentPathPrefix,
  isReservedSlug,
} from '@/lib/slug';
import { formatSeconds, parseTimestampToSeconds } from '@/lib/media-utils';

import EditorLayout from '@/components/admin/editor/EditorLayout';
import EditorHeader from '@/components/admin/editor/EditorHeader';
import CoverBannerPicker from '@/components/admin/editor/CoverBannerPicker';
import UrlSlugInspector from '@/components/admin/editor/UrlSlugInspector';
import BilingualCanvas from '@/components/admin/editor/BilingualCanvas';
import EventPickerModal from '@/components/admin/forms/EventPickerModal';
import ResourcePickerModal from '@/components/admin/content/ResourcePickerModal';

export interface ContentPageEditorProps {
  initialItem?: Partial<ContentPageRecord>;
  initialEvents?: AttachedEventSummary[];
  initialResources?: AttachedResourceSummary[];
  isNew?: boolean;
  permissions?: ContentPermissions;
}

interface EditableLinkedResource extends AttachedResourceSummary {
  startInput: string;
}

const TYPE_OPTIONS: {
  value: ContentType;
  label: string;
  routeHint: string;
  placeholder: string;
  untitled: string;
  settingsHeading: string;
  icon: typeof Newspaper;
}[] = [
  {
    value: 'news',
    label: 'News',
    routeHint: '/news/...',
    placeholder: 'autumn-retreat-notice',
    untitled: 'Untitled News',
    settingsHeading: 'News Settings',
    icon: Newspaper,
  },
  {
    value: 'teaching',
    label: 'Teaching',
    routeHint: '/teaching/...',
    placeholder: 'satipatthana-discourse',
    untitled: 'Untitled Teaching',
    settingsHeading: 'Teaching Settings',
    icon: BookOpen,
  },
  {
    value: 'page',
    label: 'Static Page',
    routeHint: '/...',
    placeholder: 'about-us',
    untitled: 'Untitled Page',
    settingsHeading: 'Page Settings',
    icon: Layout,
  },
];

export default function ContentPageEditor({
  initialItem,
  initialEvents = [],
  initialResources = [],
  isNew = false,
  permissions = {
    canView: true,
    canCreate: true,
    canEdit: true,
    canDelete: true,
    canPublish: true,
  },
}: ContentPageEditorProps) {
  const router = useRouter();
  const isReadOnly = isNew ? !permissions.canCreate : !permissions.canEdit;

  const [isSaving, setIsSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Identity State
  const [itemId, setItemId] = useState<string | undefined>(initialItem?.id);
  const [shortId, setShortId] = useState<string | undefined>(initialItem?.short_id);

  // Canvas View Mode
  const [isSplitView, setIsSplitView] = useState(true);
  const [activeLang, setActiveLang] = useState<'zh' | 'en'>('zh');

  // Publication & Type State
  const [type, setType] = useState<ContentType>(initialItem?.type || 'news');
  const [status, setStatus] = useState<ContentStatus>(initialItem?.status || 'draft');
  const [publishedAt, setPublishedAt] = useState<string>(
    initialItem?.published_at
      ? toDateTimeLocalString(initialItem.published_at, DEFAULT_TIMEZONE)
      : ''
  );

  // Bilingual Content Fields
  const [titleZh, setTitleZh] = useState(initialItem?.title_zh || '');
  const [titleEn, setTitleEn] = useState(initialItem?.title_en || '');
  const [summaryZh, setSummaryZh] = useState(initialItem?.summary_zh || '');
  const [summaryEn, setSummaryEn] = useState(initialItem?.summary_en || '');
  const [bodyZh, setBodyZh] = useState(initialItem?.body_zh || '');
  const [bodyEn, setBodyEn] = useState(initialItem?.body_en || '');

  // URL & Display Controls
  const [slug, setSlug] = useState(initialItem?.slug || '');
  const [isPinnedInFeed, setIsPinnedInFeed] = useState<boolean>(
    initialItem?.is_pinned_in_feed || false
  );
  const [isStandalone, setIsStandalone] = useState<boolean>(
    initialItem?.is_standalone || false
  );

  // Cover Image & Original Master Retention
  const [coverAssetUrl, setCoverAssetUrl] = useState<string | null>(
    initialItem?.cover_asset?.file_url || null
  );
  const [coverAssetId, setCoverAssetId] = useState<string | null>(
    initialItem?.cover_asset_id || null
  );
  const [coverOriginalAssetUrl, setCoverOriginalAssetUrl] = useState<string | null>(
    initialItem?.cover_original_asset?.file_url ||
      initialItem?.cover_asset?.file_url ||
      null
  );
  const [coverOriginalAssetId, setCoverOriginalAssetId] = useState<string | null>(
    initialItem?.cover_original_asset_id || initialItem?.cover_asset_id || null
  );
  const [isMediaPickerOpen, setIsMediaPickerOpen] = useState(false);

  // Attached Events (event_articles — News only)
  const [linkedEvents, setLinkedEvents] =
    useState<AttachedEventSummary[]>(initialEvents);
  const [showEventPicker, setShowEventPicker] = useState(false);

  // Attached Recordings (article_resources — Teaching only)
  const [linkedResources, setLinkedResources] = useState<EditableLinkedResource[]>(
    () =>
      initialResources.map((r) => ({
        ...r,
        startInput:
          r.start_seconds && r.start_seconds > 0
            ? formatSeconds(r.start_seconds)
            : '',
      }))
  );
  const [showResourcePicker, setShowResourcePicker] = useState(false);

  // Inline {{play|MM:SS}} Token Helper
  const [playHelperTarget, setPlayHelperTarget] = useState<string>('all');
  const [playHelperTime, setPlayHelperTime] = useState<string>('');
  const [copiedToken, setCopiedToken] = useState(false);

  // WeChat URL Importer
  const [wechatUrl, setWechatUrl] = useState('');
  const [isImportingWeChat, setIsImportingWeChat] = useState(false);
  const [wechatNote, setWechatNote] = useState<string | null>(null);

  const activeTypeOption =
    TYPE_OPTIONS.find((opt) => opt.value === type) || TYPE_OPTIONS[0];

  const handleStatusChange = (nextStatus: ContentStatus) => {
    setStatus(nextStatus);
    if (nextStatus === 'published' && !publishedAt) {
      setPublishedAt(
        toDateTimeLocalString(new Date().toISOString(), DEFAULT_TIMEZONE)
      );
    }
  };

  const handleMediaSelect = (asset: AssetRecord) => {
    setCoverAssetUrl(asset.file_url);
    setCoverAssetId(asset.id);
    setCoverOriginalAssetUrl(asset.file_url);
    setCoverOriginalAssetId(asset.id);
  };

  const moveLinkedEvent = (index: number, direction: 'up' | 'down') => {
    if (isReadOnly) return;
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === linkedEvents.length - 1) return;
    const next = [...linkedEvents];
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    [next[index], next[targetIdx]] = [next[targetIdx], next[index]];
    setLinkedEvents(next);
  };

  const moveLinkedResource = (index: number, direction: 'up' | 'down') => {
    if (isReadOnly) return;
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === linkedResources.length - 1) return;
    const next = [...linkedResources];
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    [next[index], next[targetIdx]] = [next[targetIdx], next[index]];
    setLinkedResources(next);
  };

  const buildPlayToken = () => {
    const base =
      playHelperTarget === 'all' ? 'play' : `play:${playHelperTarget}`;
    const trimmedTime = playHelperTime.trim();
    if (!trimmedTime) return `{{${base}}}`;
    return `{{${base}|${trimmedTime}}}`;
  };

  const handleCopyPlayToken = () => {
    const token = buildPlayToken();
    navigator.clipboard.writeText(token);
    setCopiedToken(true);
    setTimeout(() => setCopiedToken(false), 1800);
  };

  const handleAppendPlayToken = () => {
    if (isReadOnly) return;
    const token = buildPlayToken();
    setBodyZh((prev) => (prev.trim() ? `${prev.trimEnd()}\n\n${token}\n` : `${token}\n`));
  };

  const handleWeChatImport = async () => {
    if (isReadOnly || !wechatUrl.trim()) return;
    if (
      bodyZh.trim() &&
      !confirm('Replace the current Chinese title and Markdown body with the imported WeChat article?')
    ) {
      return;
    }

    setIsImportingWeChat(true);
    setErrorMessage(null);
    setWechatNote(null);

    try {
      const res = await importWeChatUrlAction(wechatUrl.trim());
      if (!res.success || !res.data) {
        setErrorMessage(res.error || 'Failed to import WeChat article.');
        return;
      }

      setType('teaching');
      setTitleZh(res.data.titleZh);
      setBodyZh(res.data.bodyZh);
      if (res.data.publishedAt && !publishedAt) {
        setPublishedAt(
          toDateTimeLocalString(res.data.publishedAt, DEFAULT_TIMEZONE)
        );
      }

      const hintsText = res.data.embeddedAudioHints.length
        ? ` Audio hints: ${res.data.embeddedAudioHints.join(', ')}`
        : '';
      const footerText = res.data.footerStrippedAt
        ? `Footer stripped at "${res.data.footerStrippedAt}".`
        : 'No standard footer matched — spot-check the bottom of the body.';
      setWechatNote(`Imported cleanly. ${footerText}${hintsText}`);
      setWechatUrl('');
    } catch (err: any) {
      setErrorMessage(err.message || 'Unexpected error during WeChat import.');
    } finally {
      setIsImportingWeChat(false);
    }
  };

  const handleSave = async () => {
    if (isReadOnly) return;

    if (!titleZh.trim()) {
      setErrorMessage('Chinese title (中文標題) is required.');
      return;
    }

    if (slug && isReservedSlug(slug)) {
      setErrorMessage(
        `"${slug}" is a system-reserved path and cannot be used as a URL slug.`
      );
      return;
    }

    // Validate start_seconds inputs before saving
    const serializedResources =
      type === 'teaching'
        ? linkedResources.map((r) => {
            const raw = r.startInput.trim();
            if (!raw) {
              return {
                resource_id: r.id,
                relation_type: r.relation_type,
                start_seconds: null,
              };
            }
            const sec = parseTimestampToSeconds(raw);
            if (sec === null) {
              throw new Error(
                `Invalid start time "${raw}" on "${r.title_zh}". Use MM:SS or HH:MM:SS.`
              );
            }
            return {
              resource_id: r.id,
              relation_type: r.relation_type,
              start_seconds: sec,
            };
          })
        : [];

    setIsSaving(true);
    setErrorMessage(null);

    const formattedPublishedAt = publishedAt
      ? fromDateTimeLocalToUTC(publishedAt, DEFAULT_TIMEZONE)
      : status === 'published'
        ? new Date().toISOString()
        : null;

    const payload: Partial<ContentPageRecord> = {
      ...(itemId ? { id: itemId } : {}),
      type,
      status,
      published_at: formattedPublishedAt,
      title_zh: titleZh.trim(),
      title_en: titleEn.trim() || null,
      summary_zh: summaryZh.trim() || null,
      summary_en: summaryEn.trim() || null,
      body_zh: bodyZh,
      body_en: bodyEn || null,
      cover_asset_id: coverAssetId,
      cover_original_asset_id: coverOriginalAssetId || coverAssetId,
      is_pinned_in_feed: type === 'news' ? isPinnedInFeed : false,
      is_standalone: isStandalone,
      slug: slug.trim() || null,
    };

    const linkedEventIds = type === 'news' ? linkedEvents.map((e) => e.id) : [];

    try {
      const res = await saveContentPageAction(
        payload,
        linkedEventIds,
        serializedResources
      );
      if (res.success && res.data) {
        if (!itemId) {
          setItemId(res.data.id);
          window.history.replaceState(null, '', `/admin/content/${res.data.id}`);
        }
        if (res.data.short_id) {
          setShortId(res.data.short_id);
        }
        if (res.data.published_at) {
          setPublishedAt(
            toDateTimeLocalString(res.data.published_at, DEFAULT_TIMEZONE)
          );
        }
        setJustSaved(true);
        setTimeout(() => setJustSaved(false), 2500);
        router.refresh();
      } else {
        setErrorMessage(res.error || 'Failed to save content.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'An unexpected error occurred while saving.');
    } finally {
      setIsSaving(false);
    }
  };

  const identifier = slug || shortId;
  const previewUrl = identifier
    ? getContentCanonicalPath('zh', {
        type,
        slug: slug || null,
        short_id: shortId || '',
      })
    : undefined;

  return (
    <>
      <EditorLayout
        errorMessage={errorMessage}
        onDismissError={() => setErrorMessage(null)}
        header={
          <EditorHeader
            backHref="/admin/content"
            title={titleZh || titleEn || activeTypeOption.untitled}
            codeBadge={type.toUpperCase()}
            isSplitView={isSplitView}
            onToggleSplitView={setIsSplitView}
            previewUrl={previewUrl}
            onSave={() => {
              try {
                handleSave();
              } catch (err: any) {
                setErrorMessage(err.message);
              }
            }}
            disabled={isReadOnly}
            isSaving={isSaving}
            saveLabel={
              isReadOnly
                ? 'View Only'
                : isSaving
                  ? 'Saving...'
                  : justSaved
                    ? 'Saved!'
                    : 'Save Changes'
            }
          />
        }
        canvas={
          <div className="flex-1 flex flex-col overflow-hidden">
            {isReadOnly && (
              <div className="mx-8 mt-6 p-3.5 bg-amber-50 border border-amber-200/80 rounded-2xl flex items-center gap-3 text-amber-900 shadow-xs shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                <div className="text-xs leading-relaxed">
                  <span className="font-bold block">Read-Only Mode</span>
                  You have view-only access to this content item. Editing requires
                  the Content Editor or Event Coordinator role.
                </div>
              </div>
            )}

            <div className="flex-1 flex overflow-hidden">
              <BilingualCanvas
                isSplitView={isSplitView}
                activeLang={activeLang}
                onSelectLang={setActiveLang}
                titleZh={titleZh}
                onTitleZhChange={setTitleZh}
                titleEn={titleEn}
                onTitleEnChange={setTitleEn}
                summaryZh={summaryZh}
                onSummaryZhChange={setSummaryZh}
                summaryEn={summaryEn}
                onSummaryEnChange={setSummaryEn}
                bodyZh={bodyZh}
                onBodyZhChange={setBodyZh}
                bodyEn={bodyEn}
                onBodyEnChange={setBodyEn}
                bodyRows={15}
                disabled={isReadOnly}
              />
            </div>
          </div>
        }
        inspector={
          <>
            {/* INSPECTOR TOP BAR */}
            <div className="h-14 border-b border-gray-100 flex items-center justify-between px-6 bg-gray-50/50 shrink-0">
              <div className="flex items-center">
                <Settings2 className="w-4 h-4 text-gray-500 mr-2" />
                <span className="text-sm font-semibold text-gray-700 uppercase tracking-wider">
                  {activeTypeOption.settingsHeading}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {isReadOnly && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-100/70 border border-amber-200 px-2 py-0.5 rounded-md">
                    <Lock className="w-3 h-3" /> Read Only
                  </span>
                )}
                <select
                  value={status}
                  disabled={isReadOnly || !permissions.canPublish}
                  onChange={(e) =>
                    handleStatusChange(e.target.value as ContentStatus)
                  }
                  className="text-xs font-semibold rounded-lg px-2.5 py-1.5 bg-white text-gray-950 border border-gray-300 shadow-xs focus:ring-2 focus:ring-indigo-500 disabled:bg-gray-100 disabled:text-gray-500"
                >
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                  <option value="unlisted">Unlisted</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
            </div>

            {/* INSPECTOR SCROLLABLE BODY */}
            <div className="flex-1 overflow-y-auto p-6 space-y-8">
              {/* 1. CONTENT TYPE & PUBLICATION DATE */}
              <div className="space-y-4">
                <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider">
                  Classification & Date
                </h3>

                <div className="grid grid-cols-3 gap-2">
                  {TYPE_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const isSelected = type === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={isReadOnly}
                        onClick={() => setType(opt.value)}
                        className={`p-2.5 rounded-xl border text-left transition-all flex flex-col gap-1.5 cursor-pointer disabled:cursor-not-allowed ${
                          isSelected
                            ? 'bg-indigo-50/80 border-indigo-300 text-indigo-950 ring-2 ring-indigo-500/20'
                            : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'
                        }`}
                      >
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isSelected ? 'text-indigo-600' : 'text-gray-400'
                          }`}
                        />
                        <div>
                          <span className="text-xs font-bold block leading-tight">
                            {opt.label}
                          </span>
                          <span className="text-[10px] text-gray-500 block mt-0.5 font-mono truncate">
                            {opt.routeHint}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <FormInput
                  label="Publication Date & Time (HKT)"
                  type="datetime-local"
                  value={publishedAt}
                  disabled={isReadOnly}
                  onChange={(e) => setPublishedAt(e.target.value)}
                  helperText="Auto-populated on first publish if left blank."
                />
              </div>

              <hr className="border-gray-100" />

              {/* 2. WECHAT ARTICLE IMPORTER (TEACHING OR NEW) */}
              {!isReadOnly && (type === 'teaching' || isNew) && (
                <>
                  <div className="space-y-2.5 p-4 rounded-xl bg-indigo-50/40 border border-indigo-200/70">
                    <div className="flex items-center gap-2 text-xs font-bold text-indigo-950">
                      <Download className="w-4 h-4 text-indigo-600 shrink-0" />
                      <span>Import from WeChat URL</span>
                    </div>
                    <p className="text-[11px] text-gray-600 leading-relaxed">
                      Fetches HTML, strips promo/images/footer into pure Markdown, and converts via <code className="font-mono">s2hk-glossary.json</code>.
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="url"
                        value={wechatUrl}
                        onChange={(e) => setWechatUrl(e.target.value)}
                        placeholder="https://mp.weixin.qq.com/s/..."
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white text-xs text-gray-900"
                      />
                      <button
                        type="button"
                        disabled={isImportingWeChat || !wechatUrl.trim()}
                        onClick={handleWeChatImport}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        {isImportingWeChat && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        )}
                        <span>Import</span>
                      </button>
                    </div>
                    {wechatNote && (
                      <p className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-2">
                        {wechatNote}
                      </p>
                    )}
                  </div>

                  <hr className="border-gray-100" />
                </>
              )}

              {/* 3. COVER BANNER (1.91:1 WITH MASTER RETENTION) */}
              <CoverBannerPicker
                label="Cover Banner Image"
                bannerUrl={coverAssetUrl}
                originalBannerUrl={coverOriginalAssetUrl || coverAssetUrl}
                disabled={isReadOnly}
                onOpenPicker={() => setIsMediaPickerOpen(true)}
                onRemoveBanner={() => {
                  setCoverAssetUrl(null);
                  setCoverAssetId(null);
                  setCoverOriginalAssetUrl(null);
                  setCoverOriginalAssetId(null);
                }}
                onCropSuccess={(croppedAsset) => {
                  setCoverAssetUrl(croppedAsset.file_url);
                  setCoverAssetId(croppedAsset.id);
                }}
              />

              <hr className="border-gray-100" />

              {/* 4A. RELATED EVENTS (NEWS ONLY) */}
              {type === 'news' && (
                <>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider">
                          Related Events
                        </h3>
                        <p className="text-[11px] text-gray-500 mt-0.5">
                          Surfaces this news item on the event page and displays the
                          event card alongside this article.
                        </p>
                      </div>
                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() => setShowEventPicker(true)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors cursor-pointer shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Attach</span>
                        </button>
                      )}
                    </div>

                    {linkedEvents.length === 0 ? (
                      <div className="p-4 bg-gray-50 rounded-xl border border-dashed border-gray-200 text-center text-xs text-gray-400">
                        No operational events attached to this news post.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {linkedEvents.map((evt, idx) => (
                          <div
                            key={evt.id}
                            className="p-3 bg-indigo-50/40 rounded-xl border border-indigo-200/70 flex items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <CalendarDays className="w-4 h-4 text-indigo-600 shrink-0" />
                              <div className="truncate">
                                <div className="flex items-center gap-1.5">
                                  {evt.code && (
                                    <span className="font-mono text-[10px] font-bold px-1.5 py-0.2 bg-white text-indigo-700 border border-indigo-200 rounded">
                                      [{evt.code}]
                                    </span>
                                  )}
                                  <Link
                                    href={`/admin/events/${evt.id}`}
                                    className="text-xs font-bold text-gray-900 hover:text-indigo-600 truncate"
                                  >
                                    {evt.title_zh}
                                  </Link>
                                </div>
                                {evt.title_en && (
                                  <p className="text-[11px] text-gray-500 truncate">
                                    {evt.title_en}
                                  </p>
                                )}
                              </div>
                            </div>

                            {!isReadOnly && (
                              <div className="flex items-center gap-0.5 shrink-0">
                                {linkedEvents.length > 1 && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={idx === 0}
                                      onClick={() => moveLinkedEvent(idx, 'up')}
                                      className="p-1 text-gray-400 hover:text-gray-700 disabled:opacity-30 cursor-pointer"
                                      title="Move Up"
                                    >
                                      <ArrowUp className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={idx === linkedEvents.length - 1}
                                      onClick={() => moveLinkedEvent(idx, 'down')}
                                      className="p-1 text-gray-400 hover:text-gray-700 disabled:opacity-30 cursor-pointer"
                                      title="Move Down"
                                    >
                                      <ArrowDown className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLinkedEvents(
                                      linkedEvents.filter((e) => e.id !== evt.id)
                                    )
                                  }
                                  className="p-1 text-gray-400 hover:text-red-600 rounded cursor-pointer"
                                  title="Detach Event"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <hr className="border-gray-100" />
                </>
              )}

              {/* 4B. SOURCE RECORDINGS & INLINE {{play|MM:SS}} HELPER (TEACHING ONLY) */}
              {type === 'teaching' && (
                <>
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider">
                          Source Recordings
                        </h3>
                        <p className="text-[11px] text-gray-500 mt-0.5">
                          Pair R2 audio & YouTube recordings (<code className="font-mono">article_resources</code>) with optional start offset.
                        </p>
                      </div>
                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() => setShowResourcePicker(true)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors cursor-pointer shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Attach</span>
                        </button>
                      )}
                    </div>

                    {linkedResources.length === 0 ? (
                      <div className="p-4 bg-gray-50 rounded-xl border border-dashed border-gray-200 text-center text-xs text-gray-400">
                        No source recordings attached to this teaching yet.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {linkedResources.map((res, idx) => {
                          const isVideo = res.source_type === 'youtube';
                          return (
                            <div
                              key={res.id}
                              className="p-3 bg-indigo-50/40 rounded-xl border border-indigo-200/70 space-y-2.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-start gap-2 min-w-0">
                                  {isVideo ? (
                                    <PlayCircle className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                                  ) : (
                                    <Headphones className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                  )}
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold text-gray-900 line-clamp-2">
                                      {res.title_zh}
                                    </p>
                                    <p className="text-[10px] font-mono text-gray-500">
                                      {res.short_id}
                                      {res.duration_seconds
                                        ? ` · ${formatSeconds(res.duration_seconds)}`
                                        : ''}
                                    </p>
                                  </div>
                                </div>

                                {!isReadOnly && (
                                  <div className="flex items-center gap-0.5 shrink-0">
                                    {linkedResources.length > 1 && (
                                      <>
                                        <button
                                          type="button"
                                          disabled={idx === 0}
                                          onClick={() =>
                                            moveLinkedResource(idx, 'up')
                                          }
                                          className="p-1 text-gray-400 hover:text-gray-700 disabled:opacity-30 cursor-pointer"
                                        >
                                          <ArrowUp className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          disabled={
                                            idx === linkedResources.length - 1
                                          }
                                          onClick={() =>
                                            moveLinkedResource(idx, 'down')
                                          }
                                          className="p-1 text-gray-400 hover:text-gray-700 disabled:opacity-30 cursor-pointer"
                                        >
                                          <ArrowDown className="w-3.5 h-3.5" />
                                        </button>
                                      </>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setLinkedResources((prev) =>
                                          prev.filter((r) => r.id !== res.id)
                                        )
                                      }
                                      className="p-1 text-gray-400 hover:text-red-600 cursor-pointer"
                                    >
                                      <X className="w-4 h-4" />
                                    </button>
                                  </div>
                                )}
                              </div>

                              <div className="grid grid-cols-2 gap-2">
                                <select
                                  disabled={isReadOnly}
                                  value={res.relation_type}
                                  onChange={(e) =>
                                    setLinkedResources((prev) =>
                                      prev.map((item) =>
                                        item.id === res.id
                                          ? {
                                              ...item,
                                              relation_type: e.target
                                                .value as ArticleResourceRelation,
                                            }
                                          : item
                                      )
                                    )
                                  }
                                  className="px-2 py-1 rounded-lg border border-gray-300 bg-white text-[11px] font-semibold text-gray-800 disabled:bg-gray-100"
                                >
                                  <option value="source_audio">Source Audio</option>
                                  <option value="source_video">Source Video</option>
                                  <option value="related">Related</option>
                                </select>

                                <div className="relative">
                                  <Clock className="w-3 h-3 text-gray-400 absolute left-2 top-1/2 -translate-y-1/2" />
                                  <input
                                    type="text"
                                    disabled={isReadOnly}
                                    value={res.startInput}
                                    onChange={(e) =>
                                      setLinkedResources((prev) =>
                                        prev.map((item) =>
                                          item.id === res.id
                                            ? { ...item, startInput: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    placeholder="Start MM:SS"
                                    className="w-full pl-6 pr-2 py-1 rounded-lg border border-gray-300 bg-white text-[11px] font-mono text-gray-900 disabled:bg-gray-100"
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Inline {{play|MM:SS}} Helper */}
                    {linkedResources.length > 0 && (
                      <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200 space-y-2.5">
                        <div className="text-[11px] font-bold text-gray-700 uppercase tracking-wider">
                          Inline Timestamp Token Helper
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <select
                            value={playHelperTarget}
                            onChange={(e) => setPlayHelperTarget(e.target.value)}
                            className="px-2 py-1.5 rounded-lg border border-gray-300 bg-white text-[11px] text-gray-800"
                          >
                            <option value="all">Audio + Video</option>
                            <option value="audio">Audio Only</option>
                            <option value="video">Video Only</option>
                            {linkedResources.map((r) => (
                              <option key={r.id} value={r.short_id}>
                                {r.short_id} ({r.source_type === 'youtube' ? 'YT' : 'MP3'})
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={playHelperTime}
                            onChange={(e) => setPlayHelperTime(e.target.value)}
                            placeholder="10:24 (blank = 0:00)"
                            className="px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white text-[11px] font-mono text-gray-900"
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <code className="px-2 py-1 rounded bg-white border border-gray-200 text-[11px] font-mono text-indigo-700 truncate">
                            {buildPlayToken()}
                          </code>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={handleCopyPlayToken}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-gray-300 hover:bg-gray-100 text-[11px] font-semibold text-gray-700 cursor-pointer"
                            >
                              {copiedToken ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedToken ? 'Copied' : 'Copy'}</span>
                            </button>
                            {!isReadOnly && (
                              <button
                                type="button"
                                onClick={handleAppendPlayToken}
                                className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-[11px] font-semibold text-white cursor-pointer"
                              >
                                Append
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <hr className="border-gray-100" />
                </>
              )}

              {/* 5. URL SLUG, PINNING & STANDALONE PRESENTATION */}
              <div className="space-y-4">
                <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider">
                  URL & Presentation
                </h3>

                {shortId && (
                  <div className="flex items-center justify-between text-xs bg-gray-50 px-3 py-2 rounded-xl border border-gray-200">
                    <span className="text-gray-500 font-medium">
                      Immutable Short ID
                    </span>
                    <code className="font-mono font-bold text-indigo-700">
                      {shortId}
                    </code>
                  </div>
                )}

                <UrlSlugInspector
                  slug={slug}
                  disabled={isReadOnly}
                  onChange={setSlug}
                  pathPrefix={getContentPathPrefix(type)}
                  placeholder={activeTypeOption.placeholder}
                />

                {type === 'news' && (
                  <FormToggle
                    label="Pin to Top of News Feed"
                    helperText="Highlights this article at the top of the public /news bulletin feed."
                    checked={isPinnedInFeed}
                    onChange={(val) => !isReadOnly && setIsPinnedInFeed(val)}
                  />
                )}

                <FormToggle
                  label="Standalone Mode"
                  helperText="Strictly hides the website header, navigation bar, and footer on the public view."
                  checked={isStandalone}
                  onChange={(val) => !isReadOnly && setIsStandalone(val)}
                />
              </div>
            </div>
          </>
        }
      />

      {/* MEDIA POOL PICKER */}
      <MediaPicker
        isOpen={isMediaPickerOpen && !isReadOnly}
        onClose={() => setIsMediaPickerOpen(false)}
        onSelect={handleMediaSelect}
        allowedCategory="image"
        title="Select Cover Banner from Media Pool"
      />

      {/* MULTI-EVENT PICKER MODAL */}
      <EventPickerModal
        isOpen={showEventPicker && !isReadOnly}
        onClose={() => setShowEventPicker(false)}
        multiSelect
        selectedEventIds={linkedEvents.map((e) => e.id)}
        onToggleEvent={(evt) => {
          setLinkedEvents((prev) => {
            if (prev.some((e) => e.id === evt.id)) {
              return prev.filter((e) => e.id !== evt.id);
            }
            return [
              ...prev,
              {
                id: evt.id,
                short_id: evt.short_id,
                slug: null,
                code: evt.code,
                title_zh: evt.title_zh,
                title_en: evt.title_en,
                status: evt.status,
              },
            ];
          });
        }}
      />

      {/* SOURCE RECORDINGS PICKER MODAL */}
      <ResourcePickerModal
        isOpen={showResourcePicker && !isReadOnly}
        onClose={() => setShowResourcePicker(false)}
        selectedResourceIds={linkedResources.map((r) => r.id)}
        onToggleResource={(res) => {
          setLinkedResources((prev) => {
            if (prev.some((r) => r.id === res.id)) {
              return prev.filter((r) => r.id !== res.id);
            }
            return [
              ...prev,
              {
                ...res,
                relation_type:
                  res.source_type === 'youtube' ? 'source_video' : 'source_audio',
                start_seconds: null,
                startInput: '',
              },
            ];
          });
        }}
      />
    </>
  );
}