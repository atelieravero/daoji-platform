'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import {
  Headphones,
  Play,
  Pause,
  PlayCircle,
  ListPlus,
  ListMusic,
  BookOpen,
  FileText,
  BookMarked,
  Search,
  X,
  Check,
  ExternalLink,
  Download,
  Calendar,
  ArrowLeft,
  Layers,
  Film,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type {
  PublicDhammaLibraryData,
  LibraryResourceItem,
  LibraryTeachingItem,
  LibraryCollectionItem,
} from '@/lib/dhamma-library';
import {
  AudioTrack,
  extractYouTubeId,
  formatFileSize,
  formatSeconds,
  resolveEbookFormats,
  resourceToAudioTrack,
} from '@/lib/media-utils';
import { resolveBilingualText } from '@/lib/seo';
import { useAudioPlayer } from '@/components/public/audio/AudioPlayerProvider';

type FormatTab = 'all' | 'audio' | 'video' | 'articles' | 'ebooks';

const VALID_TABS: FormatTab[] = ['all', 'audio', 'video', 'articles', 'ebooks'];
const PAGE_SIZE = 24;

interface DhammaLibraryClientProps {
  data: PublicDhammaLibraryData;
  locale: string;
}

function formatDateShort(dateStr: string | null | undefined, isZh: boolean): string | null {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(isZh ? 'zh-HK' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function getLinkedArticlePath(res: LibraryResourceItem): string | null {
  const first = res.linked_articles?.[0];
  if (!first) return null;
  return `/teaching/${first.slug || first.short_id}`;
}

export default function DhammaLibraryClient({
  data,
  locale,
}: DhammaLibraryClientProps) {
  const isZh = locale !== 'en';
  const tFeed = useTranslations('Feed');
  const tLib = useTranslations('Library');
  const tTeaching = useTranslations('TeachingDetail');
  const tPlayer = useTranslations('Player');

  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const audioPlayer = useAudioPlayer();

  // Derive active filters from URL search params
  const rawTab = searchParams.get('tab') as FormatTab | null;
  const activeTab: FormatTab =
    rawTab && VALID_TABS.includes(rawTab) ? rawTab : 'all';
  const activeTag = searchParams.get('tag') || null;
  const activeCollectionKey = searchParams.get('collection') || null;

  const [searchQuery, setSearchQuery] = useState(searchParams.get('q') || '');
  const [activeInlineVideoId, setActiveInlineVideoId] = useState<string | null>(null);
  const [playlistVideoId, setPlaylistVideoId] = useState<string | null>(null);
  const [articlesVisible, setArticlesVisible] = useState(PAGE_SIZE);
  const [audioVisible, setAudioVisible] = useState(PAGE_SIZE);
  const [flashMessage, setFlashMessage] = useState<string | null>(null);

  const showFlash = (msg: string) => {
    setFlashMessage(msg);
    setTimeout(() => {
      setFlashMessage((prev) => (prev === msg ? null : prev));
    }, 2200);
  };

  const updateParams = (updates: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (!v || v === 'all') next.delete(k);
      else next.set(k, v);
    }
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  // Lookup maps for collection hydration
  const resourceById = useMemo(
    () => new Map(data.resources.map((r) => [r.id, r])),
    [data.resources]
  );
  const teachingById = useMemo(
    () => new Map(data.teachings.map((a) => [a.id, a])),
    [data.teachings]
  );

  // Resolve active collection (if ?collection=... is set)
  const activeCollection = useMemo<LibraryCollectionItem | null>(() => {
    if (!activeCollectionKey) return null;
    return (
      data.collections.find(
        (c) => c.slug === activeCollectionKey || c.short_id === activeCollectionKey
      ) || null
    );
  }, [data.collections, activeCollectionKey]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchesSearch = (parts: Array<string | null | undefined>) => {
    if (!normalizedQuery) return true;
    return parts.some((p) => p && p.toLowerCase().includes(normalizedQuery));
  };

  const matchesTag = (tagSlugs: string[]) => {
    if (!activeTag) return true;
    return tagSlugs.includes(activeTag);
  };

  // Filtered datasets
  const filteredAudio = useMemo(
    () =>
      data.resources.filter(
        (r) =>
          r.kind === 'audio' &&
          matchesTag(r.tag_slugs) &&
          matchesSearch([
            r.title_zh,
            r.title_en,
            r.author_speaker_zh,
            r.author_speaker_en,
            r.recorded_at,
          ])
      ),
    [data.resources, activeTag, normalizedQuery]
  );

  const filteredVideos = useMemo(
    () =>
      data.resources.filter(
        (r) =>
          r.kind === 'video' &&
          matchesTag(r.tag_slugs) &&
          matchesSearch([
            r.title_zh,
            r.title_en,
            r.author_speaker_zh,
            r.author_speaker_en,
            r.recorded_at,
          ])
      ),
    [data.resources, activeTag, normalizedQuery]
  );

  const filteredEbooks = useMemo(
    () =>
      data.resources.filter(
        (r) =>
          r.kind === 'ebook' &&
          matchesTag(r.tag_slugs) &&
          matchesSearch([
            r.title_zh,
            r.title_en,
            r.description_zh,
            r.description_en,
            r.author_speaker_zh,
            r.author_speaker_en,
          ])
      ),
    [data.resources, activeTag, normalizedQuery]
  );

  const filteredTeachings = useMemo(
    () =>
      data.teachings.filter(
        (p) =>
          matchesTag(p.tag_slugs) &&
          matchesSearch([p.title_zh, p.title_en, p.excerpt, p.published_at])
      ),
    [data.teachings, activeTag, normalizedQuery]
  );

  const filteredCollections = useMemo(
    () =>
      data.collections.filter((col) => {
        if (activeTab === 'audio' && col.collection_type !== 'audio_playlist') {
          return false;
        }
        if (activeTab === 'video' && col.collection_type !== 'video_playlist') {
          return false;
        }
        if (activeTab === 'articles' && col.collection_type !== 'article_series') {
          return false;
        }
        if (activeTab === 'ebooks') return false;
        if (!matchesTag(col.tag_slugs)) return false;
        return matchesSearch([
          col.title_zh,
          col.title_en,
          col.description_zh,
          col.description_en,
        ]);
      }),
    [data.collections, activeTab, activeTag, normalizedQuery]
  );

  // Audio helpers
  const buildPlaylistTracks = (col: LibraryCollectionItem): AudioTrack[] => {
    const tracks: AudioTrack[] = [];
    for (const entry of col.items) {
      if (!entry.resource_id) continue;
      const res = resourceById.get(entry.resource_id);
      if (!res) continue;
      const track = resourceToAudioTrack(res, getLinkedArticlePath(res));
      if (track) tracks.push(track);
    }
    return tracks;
  };

  const handlePlayAudioResource = (res: LibraryResourceItem) => {
    const track = resourceToAudioTrack(res, getLinkedArticlePath(res));
    if (!track) return;
    setActiveInlineVideoId(null);
    setPlaylistVideoId(null);

    if (audioPlayer.currentTrack?.id === track.id) {
      audioPlayer.togglePlayPause();
    } else {
      audioPlayer.playNow(track);
    }
  };

  const handleQueueAudioResource = (res: LibraryResourceItem) => {
    const track = resourceToAudioTrack(res, getLinkedArticlePath(res));
    if (!track) return;
    const { added } = audioPlayer.addToQueue(track);
    showFlash(added ? tLib('addedToQueue') : tPlayer('inQueue'));
  };

  const handleOpenVideo = (resId: string, inPlaylist = false) => {
    audioPlayer.pause();
    if (inPlaylist) {
      setActiveInlineVideoId(null);
      setPlaylistVideoId(resId);
    } else {
      setPlaylistVideoId(null);
      setActiveInlineVideoId((prev) => (prev === resId ? null : resId));
    }
  };

  // --- REUSABLE SUB-RENDERERS ---

  const renderAudioRow = (res: LibraryResourceItem, index?: number) => {
    const title = resolveBilingualText(locale, res.title_zh, res.title_en);
    const speaker = resolveBilingualText(
      locale,
      res.author_speaker_zh,
      res.author_speaker_en
    );
    const dateLabel = formatDateShort(res.recorded_at, isZh);
    const isActive = audioPlayer.currentTrack?.id === res.id;
    const isPlayingThis = isActive && audioPlayer.isPlaying;
    const isQueued = audioPlayer.queue.some((q) => q.id === res.id);

    return (
      <div
        key={res.id}
        className={`p-4 rounded-2xl border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          isActive
            ? 'bg-primary-soft/60 border-primary-border'
            : 'bg-surface-card border-surface-dark hover:border-primary-border/70'
        }`}
      >
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => handlePlayAudioResource(res)}
            aria-label={isPlayingThis ? tPlayer('pause') : tPlayer('play')}
            className={`mt-0.5 w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              isActive
                ? 'bg-primary text-white shadow-xs'
                : 'bg-surface-cream text-primary hover:bg-primary hover:text-white'
            }`}
          >
            {isPlayingThis ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 min-w-0">
              {typeof index === 'number' && (
                <span className="text-xs font-mono text-ink-muted shrink-0">
                  {String(index + 1).padStart(2, '0')}
                </span>
              )}
              <h3 className="text-sm sm:text-[15px] font-bold text-ink-primary leading-snug">
                {title}
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-muted">
              {speaker && <span>{speaker}</span>}
              {dateLabel && (
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  {dateLabel}
                </span>
              )}
              {res.duration_seconds ? (
                <span className="font-mono">
                  {formatSeconds(res.duration_seconds)}
                </span>
              ) : null}
              {isActive && (
                <span className="px-2 py-0.5 rounded-full bg-primary text-white text-[10px] font-bold">
                  {tLib('nowPlaying')}
                </span>
              )}
            </div>

            {res.linked_articles.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {res.linked_articles.map((art) => (
                  <Link
                    key={art.id}
                    href={`/${locale}/teaching/${art.slug || art.short_id}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-link hover:text-link-hover bg-link-highlight/60 hover:bg-link-highlight px-2.5 py-0.5 rounded-full transition-colors"
                  >
                    <BookOpen className="w-3 h-3 shrink-0" />
                    <span className="truncate max-w-[260px]">
                      {res.linked_articles.length > 1
                        ? resolveBilingualText(locale, art.title_zh, art.title_en)
                        : tTeaching('readEditedArticle')}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 sm:pl-2">
          <button
            type="button"
            onClick={() => handleQueueAudioResource(res)}
            disabled={isQueued}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-surface-cream hover:bg-surface-dark text-ink-body disabled:opacity-60 transition-colors cursor-pointer disabled:cursor-default"
          >
            {isQueued ? (
              <Check className="w-3.5 h-3.5 text-status-success" />
            ) : (
              <ListPlus className="w-3.5 h-3.5" />
            )}
            <span>{isQueued ? tPlayer('inQueue') : tLib('addToQueue')}</span>
          </button>
        </div>
      </div>
    );
  };

  const renderVideoCard = (res: LibraryResourceItem) => {
    const title = resolveBilingualText(locale, res.title_zh, res.title_en);
    const speaker = resolveBilingualText(
      locale,
      res.author_speaker_zh,
      res.author_speaker_en
    );
    const dateLabel = formatDateShort(res.recorded_at, isZh);
    const ytId = extractYouTubeId(res.external_url, res.media_meta);
    const thumbUrl =
      res.cover_asset?.file_url ||
      res.media_meta?.thumbnail_url ||
      (ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : null);
    const isPlayingInline = activeInlineVideoId === res.id;

    return (
      <article
        key={res.id}
        className="bg-surface-card rounded-2xl border border-surface-dark overflow-hidden flex flex-col shadow-xs hover:border-primary-border transition-colors"
      >
        <div className="relative aspect-video bg-ink-primary overflow-hidden">
          {isPlayingInline && ytId ? (
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1&rel=0`}
              title={title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="absolute inset-0 w-full h-full border-0"
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                if (ytId) handleOpenVideo(res.id, false);
                else if (res.external_url) {
                  audioPlayer.pause();
                  window.open(res.external_url, '_blank', 'noopener,noreferrer');
                }
              }}
              className="group relative w-full h-full block text-left cursor-pointer"
            >
              {thumbUrl ? (
                <img
                  src={thumbUrl}
                  alt={title}
                  loading="lazy"
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-surface-cream text-ink-muted">
                  <Film className="w-10 h-10" />
                </div>
              )}
              <div className="absolute inset-0 bg-black/20 group-hover:bg-black/35 transition-colors flex items-center justify-center">
                <span className="w-12 h-12 rounded-full bg-primary/95 group-hover:bg-primary text-white flex items-center justify-center shadow-lg transition-transform group-hover:scale-105">
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                </span>
              </div>
              {res.duration_seconds ? (
                <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/75 text-white font-mono text-[11px] font-semibold">
                  {formatSeconds(res.duration_seconds)}
                </span>
              ) : null}
            </button>
          )}
        </div>

        <div className="p-4 flex-1 flex flex-col justify-between gap-3">
          <div className="space-y-1.5">
            <h3 className="text-sm font-bold text-ink-primary leading-snug line-clamp-2">
              {title}
            </h3>
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              {speaker && <span>{speaker}</span>}
              {dateLabel && (
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  {dateLabel}
                </span>
              )}
            </div>
          </div>

          {res.linked_articles.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-2 border-t border-surface-dark/60">
              {res.linked_articles.map((art) => (
                <Link
                  key={art.id}
                  href={`/${locale}/teaching/${art.slug || art.short_id}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-link hover:text-link-hover bg-link-highlight/60 hover:bg-link-highlight px-2.5 py-1 rounded-full transition-colors"
                >
                  <BookOpen className="w-3 h-3 shrink-0" />
                  <span className="truncate max-w-[220px]">
                    {res.linked_articles.length > 1
                      ? resolveBilingualText(locale, art.title_zh, art.title_en)
                      : tTeaching('readEditedArticle')}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </article>
    );
  };

  const renderTeachingCard = (art: LibraryTeachingItem) => {
    const title = resolveBilingualText(locale, art.title_zh, art.title_en);
    const dateLabel = formatDateShort(art.published_at, isZh);
    return (
      <Link
        key={art.id}
        href={`/${locale}/teaching/${art.slug || art.short_id}`}
        className="group bg-surface-card p-5 rounded-2xl border border-surface-dark hover:border-primary-border transition-colors flex flex-col justify-between gap-3 shadow-xs"
      >
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
            {dateLabel ? (
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3 h-3 text-primary" />
                {dateLabel}
              </span>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-1.5">
              {art.has_audio && (
                <span
                  title={tLib('audioAvailable')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary-soft text-primary text-[11px] font-semibold"
                >
                  <Headphones className="w-3 h-3" />
                  {tLib('tabAudio')}
                </span>
              )}
              {art.has_video && (
                <span
                  title={tLib('videoAvailable')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-link-highlight text-link text-[11px] font-semibold"
                >
                  <PlayCircle className="w-3 h-3" />
                  {tLib('tabVideo')}
                </span>
              )}
            </div>
          </div>

          <h3 className="text-base font-bold text-ink-primary group-hover:text-primary transition-colors leading-snug">
            {title}
          </h3>

          {art.excerpt && (
            <p className="text-sm text-ink-muted leading-relaxed line-clamp-2">
              {art.excerpt}
            </p>
          )}
        </div>
      </Link>
    );
  };

  const renderEbookCard = (res: LibraryResourceItem) => {
    const title = resolveBilingualText(locale, res.title_zh, res.title_en);
    const author = resolveBilingualText(
      locale,
      res.author_speaker_zh,
      res.author_speaker_en
    );
    const desc = resolveBilingualText(
      locale,
      res.description_zh,
      res.description_en
    );
    const formats = resolveEbookFormats(res);
    const pdfSize = formatFileSize(formats.pdfSizeBytes);
    const epubSize = formatFileSize(formats.epubSizeBytes);

    return (
      <article
        key={res.id}
        className="bg-surface-card rounded-2xl border border-surface-dark overflow-hidden flex flex-col shadow-xs hover:border-primary-border transition-colors"
      >
        <a
          href={formats.pdfUrl || formats.readmooUrl || '#'}
          target="_blank"
          rel="noopener noreferrer"
          className="block aspect-[3/4] bg-surface-cream overflow-hidden border-b border-surface-dark/60"
        >
          {res.cover_asset?.file_url ? (
            <img
              src={res.cover_asset.file_url}
              alt={title}
              loading="lazy"
              className="w-full h-full object-cover hover:scale-[1.02] transition-transform duration-300"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-ink-muted gap-2">
              <BookMarked className="w-10 h-10 text-primary/60" />
              <span className="text-sm font-bold text-ink-primary">{title}</span>
            </div>
          )}
        </a>

        <div className="p-4 flex-1 flex flex-col justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-sm sm:text-base font-bold text-ink-primary leading-snug">
              {title}
            </h3>
            {author && <p className="text-xs text-ink-muted">{author}</p>}
            {desc && (
              <p className="text-xs text-ink-muted line-clamp-2 pt-1">{desc}</p>
            )}
          </div>

          <div className="flex flex-wrap gap-2 pt-2 border-t border-surface-dark/60">
            {formats.pdfUrl && (
              <a
                href={formats.pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-primary hover:bg-primary-hover text-white transition-colors"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>PDF</span>
                {pdfSize && <span className="opacity-85 font-mono">({pdfSize})</span>}
              </a>
            )}

            {formats.epubUrl && (
              <a
                href={formats.epubUrl}
                download
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-surface-cream hover:bg-surface-dark text-ink-primary transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>EPUB</span>
                {epubSize && <span className="opacity-75 font-mono">({epubSize})</span>}
              </a>
            )}

            {formats.readmooUrl && (
              <a
                href={formats.readmooUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-link-highlight/70 hover:bg-link-highlight text-link transition-colors"
              >
                <span>Readmoo</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>
      </article>
    );
  };

  // --- ACTIVE COLLECTION DETAIL VIEW ---
  const renderActiveCollectionDetail = (col: LibraryCollectionItem) => {
    const colTitle = resolveBilingualText(locale, col.title_zh, col.title_en);
    const colDesc = resolveBilingualText(
      locale,
      col.description_zh,
      col.description_en
    );

    const colResources = col.items
      .map((it) => (it.resource_id ? resourceById.get(it.resource_id) : null))
      .filter((r): r is LibraryResourceItem => Boolean(r));

    const colArticles = col.items
      .map((it) => (it.article_id ? teachingById.get(it.article_id) : null))
      .filter((a): a is LibraryTeachingItem => Boolean(a));

    const typeBadge =
      col.collection_type === 'audio_playlist'
        ? tLib('audioPlaylist')
        : col.collection_type === 'video_playlist'
          ? tLib('videoPlaylist')
          : tLib('articleSeries');

    const activePlaylistVideo =
      col.collection_type === 'video_playlist'
        ? colResources.find((r) => r.id === playlistVideoId) || colResources[0] || null
        : null;
    const activePlaylistYtId = activePlaylistVideo
      ? extractYouTubeId(
          activePlaylistVideo.external_url,
          activePlaylistVideo.media_meta
        )
      : null;

    return (
      <section className="space-y-6">
        <button
          type="button"
          onClick={() => {
            setPlaylistVideoId(null);
            updateParams({ collection: null });
          }}
          className="group inline-flex items-center gap-1.5 text-sm font-semibold text-ink-muted hover:text-primary transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" />
          <span>{tLib('backToLibrary')}</span>
        </button>

        {/* Collection Header */}
        <div className="bg-surface-card p-6 md:p-8 rounded-3xl border border-surface-dark shadow-xs space-y-4">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-soft border border-primary-border text-xs font-bold text-primary">
                <Layers className="w-3.5 h-3.5" />
                {typeBadge}
              </span>
              <h2 className="text-2xl md:text-3xl font-extrabold text-ink-primary tracking-tight">
                {colTitle}
              </h2>
              {colDesc && (
                <p className="text-sm text-ink-muted max-w-2xl leading-relaxed">
                  {colDesc}
                </p>
              )}
              <p className="text-xs font-mono text-ink-muted">
                {col.collection_type === 'article_series'
                  ? tLib('articlesCount', { count: colArticles.length })
                  : col.collection_type === 'video_playlist'
                    ? tLib('videosCount', { count: colResources.length })
                    : tLib('tracksCount', { count: colResources.length })}
              </p>
            </div>

            {col.collection_type === 'audio_playlist' && colResources.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const tracks = buildPlaylistTracks(col);
                    audioPlayer.playPlaylist(tracks, 0);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-primary hover:bg-primary-hover text-white shadow-xs transition-colors cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>{tLib('playAll')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const tracks = buildPlaylistTracks(col);
                    const { addedCount } = audioPlayer.addPlaylistToQueue(tracks);
                    showFlash(
                      addedCount > 0
                        ? tLib('addedTracksToQueue', { count: addedCount })
                        : tPlayer('inQueue')
                    );
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-surface-cream hover:bg-surface-dark text-ink-primary transition-colors cursor-pointer"
                >
                  <ListPlus className="w-4 h-4" />
                  <span>{tLib('addPlaylistToQueue')}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Audio Playlist Track List */}
        {col.collection_type === 'audio_playlist' && (
          <div className="space-y-2.5">
            {colResources.map((res, idx) => renderAudioRow(res, idx))}
          </div>
        )}

        {/* Video Playlist Stage + Track List */}
        {col.collection_type === 'video_playlist' && (
          <div className="space-y-5">
            {activePlaylistVideo && activePlaylistYtId && (
              <div className="bg-surface-card rounded-3xl border border-surface-dark overflow-hidden shadow-xs">
                <div className="relative aspect-video bg-black">
                  <iframe
                    key={activePlaylistYtId}
                    src={`https://www.youtube-nocookie.com/embed/${activePlaylistYtId}?rel=0${
                      playlistVideoId ? '&autoplay=1' : ''
                    }`}
                    title={resolveBilingualText(
                      locale,
                      activePlaylistVideo.title_zh,
                      activePlaylistVideo.title_en
                    )}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="absolute inset-0 w-full h-full border-0"
                  />
                </div>
                <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <h3 className="text-base font-bold text-ink-primary">
                      {resolveBilingualText(
                        locale,
                        activePlaylistVideo.title_zh,
                        activePlaylistVideo.title_en
                      )}
                    </h3>
                    <div className="flex items-center gap-2 text-xs text-ink-muted">
                      {formatDateShort(activePlaylistVideo.recorded_at, isZh) && (
                        <span>
                          {formatDateShort(activePlaylistVideo.recorded_at, isZh)}
                        </span>
                      )}
                      {activePlaylistVideo.duration_seconds ? (
                        <span className="font-mono">
                          {formatSeconds(activePlaylistVideo.duration_seconds)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  {activePlaylistVideo.linked_articles.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {activePlaylistVideo.linked_articles.map((art) => (
                        <Link
                          key={art.id}
                          href={`/${locale}/teaching/${art.slug || art.short_id}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-link-highlight text-link hover:text-link-hover"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>{tTeaching('readEditedArticle')}</span>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="space-y-2">
              {colResources.map((res, idx) => {
                const isSelected = activePlaylistVideo?.id === res.id;
                const title = resolveBilingualText(
                  locale,
                  res.title_zh,
                  res.title_en
                );
                return (
                  <div
                    key={res.id}
                    className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 transition-colors ${
                      isSelected
                        ? 'bg-primary-soft/70 border-primary-border'
                        : 'bg-surface-card border-surface-dark hover:border-primary-border/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleOpenVideo(res.id, true)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <span
                        className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-mono font-bold shrink-0 ${
                          isSelected
                            ? 'bg-primary text-white'
                            : 'bg-surface-cream text-ink-muted'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-sm font-bold truncate ${
                            isSelected ? 'text-primary' : 'text-ink-primary'
                          }`}
                        >
                          {title}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-ink-muted">
                          {formatDateShort(res.recorded_at, isZh) && (
                            <span>{formatDateShort(res.recorded_at, isZh)}</span>
                          )}
                          {res.duration_seconds ? (
                            <span className="font-mono">
                              {formatSeconds(res.duration_seconds)}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </button>

                    {res.linked_articles.length > 0 && (
                      <Link
                        href={`/${locale}/teaching/${
                          res.linked_articles[0].slug ||
                          res.linked_articles[0].short_id
                        }`}
                        className="hidden sm:inline-flex items-center gap-1 text-xs font-semibold text-link hover:text-link-hover px-2.5 py-1 rounded-full bg-link-highlight/60 shrink-0"
                      >
                        <BookOpen className="w-3 h-3" />
                        <span>{tTeaching('readEditedArticle')}</span>
                      </Link>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Article Series List */}
        {col.collection_type === 'article_series' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {colArticles.map((art) => renderTeachingCard(art))}
          </div>
        )}
      </section>
    );
  };

  // --- MAIN LIBRARY RENDER ---
  const showAudio = activeTab === 'all' || activeTab === 'audio';
  const showVideo = activeTab === 'all' || activeTab === 'video';
  const showArticles = activeTab === 'all' || activeTab === 'articles';
  const showEbooks = activeTab === 'all' || activeTab === 'ebooks';

  const hasAnyResults =
    filteredCollections.length > 0 ||
    (showAudio && filteredAudio.length > 0) ||
    (showVideo && filteredVideos.length > 0) ||
    (showArticles && filteredTeachings.length > 0) ||
    (showEbooks && filteredEbooks.length > 0);

  return (
    <div className="min-h-screen bg-surface-base py-10 px-4 sm:px-6 lg:px-8 font-sans text-ink-body">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Toast feedback for queue actions */}
        {flashMessage && (
          <div className="fixed top-24 right-4 sm:right-8 z-50 px-4 py-2.5 rounded-xl bg-ink-primary text-surface-base text-xs font-semibold shadow-lg flex items-center gap-2 animate-in fade-in slide-in-from-top-2 duration-150">
            <Check className="w-4 h-4 text-emerald-400" />
            <span>{flashMessage}</span>
          </div>
        )}

        {/* HERO HEADER */}
        <header className="space-y-3">
          <h1 className="text-3xl md:text-4xl font-extrabold text-ink-primary tracking-tight">
            {tFeed('resourcesTitle')}
          </h1>
          <p className="text-base text-ink-muted max-w-2xl leading-relaxed">
            {tFeed('resourcesSubtitle')}
          </p>
        </header>

        {activeCollection ? (
          renderActiveCollectionDetail(activeCollection)
        ) : (
          <>
            {/* 3D FILTER BAR: FORMAT TABS + SEARCH + 6 PILLAR TAGS */}
            <div className="bg-surface-card p-4 sm:p-5 rounded-3xl border border-surface-dark shadow-xs space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                {/* Format Tabs */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { key: 'all', label: tLib('tabAll'), icon: Layers },
                      { key: 'audio', label: tLib('tabAudio'), icon: Headphones },
                      { key: 'video', label: tLib('tabVideo'), icon: PlayCircle },
                      { key: 'articles', label: tLib('tabArticles'), icon: BookOpen },
                      { key: 'ebooks', label: tLib('tabEbooks'), icon: BookMarked },
                    ] as const
                  ).map(({ key, label, icon: Icon }) => {
                    const isActive = activeTab === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => updateParams({ tab: key })}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-bold transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-primary text-white shadow-xs'
                            : 'bg-surface-cream/70 text-ink-body hover:bg-surface-dark/70'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Search Input */}
                <div className="relative w-full md:w-72">
                  <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={tLib('searchPlaceholder')}
                    className="w-full pl-9 pr-8 py-2 rounded-xl bg-surface-base border border-surface-dark text-sm text-ink-primary placeholder:text-ink-muted focus:outline-none focus:border-primary"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* 6 Pillar Tag Pills */}
              {data.pillarTags.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-surface-dark/60">
                  <button
                    type="button"
                    onClick={() => updateParams({ tag: null })}
                    className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                      !activeTag
                        ? 'bg-ink-primary text-surface-base border-ink-primary'
                        : 'bg-surface-base text-ink-muted border-surface-dark hover:border-primary-border hover:text-ink-primary'
                    }`}
                  >
                    {tLib('allCategories')}
                  </button>
                  {data.pillarTags.map((tag) => {
                    const isSelected = activeTag === tag.slug;
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        onClick={() =>
                          updateParams({ tag: isSelected ? null : tag.slug })
                        }
                        className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-primary-soft text-primary border-primary font-bold'
                            : 'bg-surface-base text-ink-body border-surface-dark hover:border-primary-border hover:text-primary'
                        }`}
                      >
                        {resolveBilingualText(locale, tag.name_zh, tag.name_en)}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {!hasAnyResults ? (
              <div className="bg-surface-card p-12 rounded-3xl border border-surface-dark text-center space-y-3">
                <p className="text-base font-semibold text-ink-primary">
                  {tLib('noResults')}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    updateParams({ tab: null, tag: null, collection: null });
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-primary-soft text-primary hover:bg-primary hover:text-white transition-colors cursor-pointer"
                >
                  {tLib('clearFilters')}
                </button>
              </div>
            ) : (
              <div className="space-y-12">
                {/* CURATED COLLECTIONS SHELF */}
                {filteredCollections.length > 0 && (
                  <section className="space-y-4">
                    <h2 className="text-lg font-extrabold text-ink-primary flex items-center gap-2 border-l-[3px] border-primary pl-3">
                      <span>{tLib('collectionsTitle')}</span>
                    </h2>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {filteredCollections.map((col) => {
                        const colTitle = resolveBilingualText(
                          locale,
                          col.title_zh,
                          col.title_en
                        );
                        const typeLabel =
                          col.collection_type === 'audio_playlist'
                            ? tLib('audioPlaylist')
                            : col.collection_type === 'video_playlist'
                              ? tLib('videoPlaylist')
                              : tLib('articleSeries');
                        const countLabel =
                          col.collection_type === 'article_series'
                            ? tLib('articlesCount', { count: col.items.length })
                            : col.collection_type === 'video_playlist'
                              ? tLib('videosCount', { count: col.items.length })
                              : tLib('tracksCount', { count: col.items.length });

                        return (
                          <div
                            key={col.id}
                            className="bg-surface-card p-5 rounded-2xl border border-surface-dark hover:border-primary-border transition-colors flex flex-col justify-between gap-4 shadow-xs"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                updateParams({
                                  collection: col.slug || col.short_id,
                                })
                              }
                              className="text-left space-y-2 cursor-pointer group"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-surface-cream text-primary text-[11px] font-bold">
                                  {col.collection_type === 'audio_playlist' ? (
                                    <ListMusic className="w-3 h-3" />
                                  ) : col.collection_type === 'video_playlist' ? (
                                    <PlayCircle className="w-3 h-3" />
                                  ) : (
                                    <BookOpen className="w-3 h-3" />
                                  )}
                                  {typeLabel}
                                </span>
                                <span className="text-xs font-mono text-ink-muted">
                                  {countLabel}
                                </span>
                              </div>
                              <h3 className="text-base font-bold text-ink-primary group-hover:text-primary transition-colors">
                                {colTitle}
                              </h3>
                            </button>

                            {col.collection_type === 'audio_playlist' && (
                              <div className="flex items-center gap-2 pt-2 border-t border-surface-dark/60">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const tracks = buildPlaylistTracks(col);
                                    audioPlayer.playPlaylist(tracks, 0);
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-primary hover:bg-primary-hover text-white transition-colors cursor-pointer"
                                >
                                  <Play className="w-3.5 h-3.5 fill-current" />
                                  <span>{tLib('playAll')}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const tracks = buildPlaylistTracks(col);
                                    const { addedCount } =
                                      audioPlayer.addPlaylistToQueue(tracks);
                                    showFlash(
                                      addedCount > 0
                                        ? tLib('addedTracksToQueue', {
                                            count: addedCount,
                                          })
                                        : tPlayer('inQueue')
                                    );
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-surface-cream hover:bg-surface-dark text-ink-body transition-colors cursor-pointer"
                                >
                                  <ListPlus className="w-3.5 h-3.5" />
                                  <span>{tLib('addPlaylistToQueue')}</span>
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* AUDIO SECTION */}
                {showAudio && filteredAudio.length > 0 && (
                  <section className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="text-lg font-extrabold text-ink-primary border-l-[3px] border-primary pl-3">
                        {tLib('tabAudio')}
                        <span className="ml-2 text-xs font-mono font-normal text-ink-muted">
                          ({filteredAudio.length})
                        </span>
                      </h2>
                      {activeTab === 'all' && filteredAudio.length > 6 && (
                        <button
                          type="button"
                          onClick={() => updateParams({ tab: 'audio' })}
                          className="text-xs font-bold text-primary hover:underline cursor-pointer"
                        >
                          {tLib('viewAll')}
                        </button>
                      )}
                    </div>

                    <div className="space-y-2.5">
                      {(activeTab === 'all'
                        ? filteredAudio.slice(0, 6)
                        : filteredAudio.slice(0, audioVisible)
                      ).map((res) => renderAudioRow(res))}
                    </div>

                    {activeTab === 'audio' && filteredAudio.length > audioVisible && (
                      <div className="text-center pt-2">
                        <button
                          type="button"
                          onClick={() => setAudioVisible((n) => n + PAGE_SIZE)}
                          className="px-5 py-2.5 rounded-xl text-xs font-bold bg-surface-card border border-surface-dark hover:border-primary-border text-ink-primary transition-colors cursor-pointer"
                        >
                          {tLib('loadMore')}
                        </button>
                      </div>
                    )}
                  </section>
                )}

                {/* VIDEO SECTION */}
                {showVideo && filteredVideos.length > 0 && (
                  <section className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="text-lg font-extrabold text-ink-primary border-l-[3px] border-primary pl-3">
                        {tLib('tabVideo')}
                        <span className="ml-2 text-xs font-mono font-normal text-ink-muted">
                          ({filteredVideos.length})
                        </span>
                      </h2>
                      {activeTab === 'all' && filteredVideos.length > 6 && (
                        <button
                          type="button"
                          onClick={() => updateParams({ tab: 'video' })}
                          className="text-xs font-bold text-primary hover:underline cursor-pointer"
                        >
                          {tLib('viewAll')}
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                      {(activeTab === 'all'
                        ? filteredVideos.slice(0, 6)
                        : filteredVideos
                      ).map((res) => renderVideoCard(res))}
                    </div>
                  </section>
                )}

                {/* EBOOKS SECTION */}
                {showEbooks && filteredEbooks.length > 0 && (
                  <section className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="text-lg font-extrabold text-ink-primary border-l-[3px] border-primary pl-3">
                        {tLib('tabEbooks')}
                        <span className="ml-2 text-xs font-mono font-normal text-ink-muted">
                          ({filteredEbooks.length})
                        </span>
                      </h2>
                      {activeTab === 'all' && filteredEbooks.length > 8 && (
                        <button
                          type="button"
                          onClick={() => updateParams({ tab: 'ebooks' })}
                          className="text-xs font-bold text-primary hover:underline cursor-pointer"
                        >
                          {tLib('viewAll')}
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
                      {(activeTab === 'all'
                        ? filteredEbooks.slice(0, 8)
                        : filteredEbooks
                      ).map((res) => renderEbookCard(res))}
                    </div>
                  </section>
                )}

                {/* ARTICLES SECTION */}
                {showArticles && filteredTeachings.length > 0 && (
                  <section className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="text-lg font-extrabold text-ink-primary border-l-[3px] border-primary pl-3">
                        {tLib('tabArticles')}
                        <span className="ml-2 text-xs font-mono font-normal text-ink-muted">
                          ({filteredTeachings.length})
                        </span>
                      </h2>
                      {activeTab === 'all' && filteredTeachings.length > 8 && (
                        <button
                          type="button"
                          onClick={() => updateParams({ tab: 'articles' })}
                          className="text-xs font-bold text-primary hover:underline cursor-pointer"
                        >
                          {tLib('viewAll')}
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {(activeTab === 'all'
                        ? filteredTeachings.slice(0, 8)
                        : filteredTeachings.slice(0, articlesVisible)
                      ).map((art) => renderTeachingCard(art))}
                    </div>

                    {activeTab === 'articles' &&
                      filteredTeachings.length > articlesVisible && (
                        <div className="text-center pt-2">
                          <button
                            type="button"
                            onClick={() =>
                              setArticlesVisible((n) => n + PAGE_SIZE)
                            }
                            className="px-5 py-2.5 rounded-xl text-xs font-bold bg-surface-card border border-surface-dark hover:border-primary-border text-ink-primary transition-colors cursor-pointer"
                          >
                            {tLib('loadMore')}
                          </button>
                        </div>
                      )}
                  </section>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}