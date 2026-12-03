// components/public/audio/GlobalAudioBar.tsx
'use client';

import React, { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  ListMusic,
  X,
  ChevronUp,
  ChevronDown,
  Trash2,
  BookOpen,
  Loader2,
  Headphones,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useAudioPlayer } from './AudioPlayerProvider';
import { formatSeconds } from '@/lib/media-utils';
import { resolveBilingualText } from '@/lib/seo';

interface GlobalAudioBarProps {
  locale: string;
}

function GlobalAudioBarInner({ locale }: GlobalAudioBarProps) {
  const searchParams = useSearchParams();
  const t = useTranslations('Player');
  const {
    queue,
    currentIndex,
    currentTrack,
    isPlaying,
    isBuffering,
    currentTime,
    duration,
    playbackRate,
    isQueueOpen,
    setQueueOpen,
    togglePlayPause,
    seekTo,
    seekRelative,
    cyclePlaybackRate,
    jumpToIndex,
    removeFromQueue,
    moveInQueue,
    clearQueue,
  } = useAudioPlayer();

  if (searchParams.get('standalone') === 'true' || !currentTrack) {
    return null;
  }

  const title = resolveBilingualText(
    locale,
    currentTrack.titleZh,
    currentTrack.titleEn
  );
  const speaker = resolveBilingualText(
    locale,
    currentTrack.speakerZh,
    currentTrack.speakerEn
  );
  const safeDuration =
    duration > 0 ? duration : currentTrack.durationSeconds || 0;
  const progressPct =
    safeDuration > 0 ? Math.min(100, (currentTime / safeDuration) * 100) : 0;

  return (
    <div
      data-global-audio-bar="true"
      role="region"
      aria-label={t('audioPlayer')}
      className="fixed bottom-0 inset-x-0 z-50 pointer-events-none"
    >
      <div className="max-w-5xl mx-auto px-3 sm:px-6 pb-3 pointer-events-auto">
        {/* EXPANDABLE QUEUE DRAWER */}
        {isQueueOpen && (
          <div className="mb-2 bg-surface-card border border-surface-dark rounded-2xl shadow-2xl overflow-hidden animate-in fade-in slide-in-from-bottom-3 duration-150">
            <div className="flex items-center justify-between px-4 py-3 bg-surface-cream/80 border-b border-surface-dark">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-ink-primary">
                <ListMusic className="w-4 h-4 text-primary" />
                <span>
                  {t('queueTitle')} ({queue.length})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={clearQueue}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-status-danger hover:bg-red-50 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t('clearQueue')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setQueueOpen(false)}
                  aria-label={t('closeQueue')}
                  className="p-1 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-surface-dark/50 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="max-h-72 overflow-y-auto divide-y divide-surface-dark/60">
              {queue.map((item, idx) => {
                const isActive = idx === currentIndex;
                const itemTitle = resolveBilingualText(
                  locale,
                  item.titleZh,
                  item.titleEn
                );
                return (
                  <div
                    key={`${item.id}-${idx}`}
                    className={`flex items-center gap-2 px-4 py-2.5 text-sm transition-colors ${
                      isActive
                        ? 'bg-primary-soft/70'
                        : 'hover:bg-surface-cream/50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => jumpToIndex(idx)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                          isActive
                            ? 'bg-primary text-white'
                            : 'bg-surface-cream text-ink-muted'
                        }`}
                      >
                        {isActive && isPlaying ? (
                          <Headphones className="w-3.5 h-3.5" />
                        ) : (
                          idx + 1
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div
                          className={`truncate font-semibold ${
                            isActive ? 'text-primary' : 'text-ink-primary'
                          }`}
                        >
                          {itemTitle}
                        </div>
                        {item.durationSeconds ? (
                          <div className="text-[11px] font-mono text-ink-muted">
                            {formatSeconds(item.durationSeconds)}
                          </div>
                        ) : null}
                      </div>
                    </button>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveInQueue(idx, idx - 1)}
                        aria-label={t('moveUp')}
                        className="p-1 text-ink-muted hover:text-ink-primary disabled:opacity-25 cursor-pointer disabled:cursor-default"
                      >
                        <ChevronUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === queue.length - 1}
                        onClick={() => moveInQueue(idx, idx + 1)}
                        aria-label={t('moveDown')}
                        className="p-1 text-ink-muted hover:text-ink-primary disabled:opacity-25 cursor-pointer disabled:cursor-default"
                      >
                        <ChevronDown className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeFromQueue(idx)}
                        aria-label={t('removeTrack')}
                        className="p-1 text-ink-muted hover:text-status-danger cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* COMPACT PERSISTENT PLAYER BAR */}
        <div className="bg-surface-card/95 backdrop-blur-md border border-primary-border rounded-2xl shadow-xl overflow-hidden">
          {/* Scrub Bar */}
          <div className="relative h-1.5 bg-surface-cream group">
            <div
              className="absolute inset-y-0 left-0 bg-primary transition-[width] duration-150"
              style={{ width: `${progressPct}%` }}
            />
            <input
              type="range"
              min={0}
              max={safeDuration || 100}
              step={1}
              value={Math.min(currentTime, safeDuration || 100)}
              onChange={(e) => seekTo(Number(e.target.value))}
              aria-label={t('seekPosition')}
              className="absolute inset-0 w-full h-4 -top-1.5 opacity-0 cursor-pointer"
            />
          </div>

          <div className="px-3 sm:px-4 py-2.5 flex items-center gap-3">
            {/* Play / Pause + Skip Controls */}
            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => seekRelative(-15)}
                title="-15s"
                aria-label={t('rewind15')}
                className="p-1.5 rounded-full text-ink-muted hover:text-primary hover:bg-primary-soft transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={togglePlayPause}
                aria-label={isPlaying ? t('pause') : t('play')}
                className="w-10 h-10 rounded-full bg-primary hover:bg-primary-hover text-white flex items-center justify-center shadow-sm transition-colors cursor-pointer"
              >
                {isBuffering ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => seekRelative(30)}
                title="+30s"
                aria-label={t('forward30')}
                className="p-1.5 rounded-full text-ink-muted hover:text-primary hover:bg-primary-soft transition-colors cursor-pointer"
              >
                <RotateCw className="w-4 h-4" />
              </button>
            </div>

            {/* Track Info */}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 min-w-0">
                <p className="text-sm font-bold text-ink-primary truncate">
                  {title}
                </p>
                {currentTrack.linkedArticlePath && (
                  <Link
                    href={`/${locale}${currentTrack.linkedArticlePath}`}
                    title={t('openArticle')}
                    className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold text-link hover:text-link-hover shrink-0"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                  </Link>
                )}
              </div>
              <div className="flex items-center gap-2 text-[11px] text-ink-muted">
                {speaker && <span className="truncate">{speaker}</span>}
                {speaker && <span>·</span>}
                <span className="font-mono shrink-0">
                  {formatSeconds(currentTime)} / {formatSeconds(safeDuration)}
                </span>
              </div>
            </div>

            {/* Right Controls: Speed, Queue Drawer, Close */}
            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              <button
                type="button"
                onClick={cyclePlaybackRate}
                title={t('playbackSpeed')}
                className="px-2 py-1 rounded-lg text-xs font-mono font-bold text-ink-body bg-surface-cream hover:bg-surface-dark transition-colors cursor-pointer"
              >
                {playbackRate}x
              </button>

              <button
                type="button"
                onClick={() => setQueueOpen(!isQueueOpen)}
                aria-label={t('queueTitle')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  isQueueOpen
                    ? 'bg-primary text-white'
                    : 'text-ink-body bg-surface-cream hover:bg-surface-dark'
                }`}
              >
                <ListMusic className="w-4 h-4" />
                <span className="font-mono">{queue.length}</span>
              </button>

              <button
                type="button"
                onClick={clearQueue}
                aria-label={t('closePlayer')}
                title={t('closePlayer')}
                className="p-1.5 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-surface-cream transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function GlobalAudioBar(props: GlobalAudioBarProps) {
  return (
    <Suspense fallback={null}>
      <GlobalAudioBarInner {...props} />
    </Suspense>
  );
}