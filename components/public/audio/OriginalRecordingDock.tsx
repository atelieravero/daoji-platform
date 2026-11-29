'use client';

import React, { useState } from 'react';
import {
  Headphones,
  Play,
  Pause,
  ListPlus,
  Check,
  PlayCircle,
  ExternalLink,
  ChevronDown,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  PlayableResourceRef,
  extractYouTubeId,
  formatSeconds,
  isAudioResource,
  resourceToAudioTrack,
} from '@/lib/media-utils';
import { resolveBilingualText } from '@/lib/seo';
import { useAudioPlayer } from './AudioPlayerProvider';
import { useOptionalTeachingMedia } from './TeachingMediaContext';

interface OriginalRecordingDockProps {
  resources: PlayableResourceRef[];
  locale: string;
  articlePath: string;
}

export default function OriginalRecordingDock({
  resources,
  locale,
  articlePath,
}: OriginalRecordingDockProps) {
  const t = useTranslations('TeachingDetail');
  const tLib = useTranslations('Library');
  const tPlayer = useTranslations('Player');
  const audioPlayer = useAudioPlayer();
  const teachingMedia = useOptionalTeachingMedia();
  const [queuedFlashId, setQueuedFlashId] = useState<string | null>(null);

  if (!resources || resources.length === 0) return null;

  const handleQueue = (res: PlayableResourceRef) => {
    const track = resourceToAudioTrack(res, articlePath);
    if (!track) return;
    audioPlayer.addToQueue(track);
    setQueuedFlashId(res.id);
    setTimeout(() => setQueuedFlashId((prev) => (prev === res.id ? null : prev)), 1800);
  };

  return (
    <section className="bg-surface-cream/70 p-5 md:p-6 rounded-3xl border border-surface-dark space-y-4">
      <h2 className="text-xs font-bold uppercase tracking-wider text-ink-muted flex items-center gap-2">
        <Headphones className="w-4 h-4 text-primary" />
        <span>{t('originalRecording')}</span>
      </h2>

      <div className="space-y-3">
        {resources.map((res) => {
          const resTitle = resolveBilingualText(locale, res.title_zh, res.title_en);
          const duration = res.duration_seconds ? formatSeconds(res.duration_seconds) : null;
          const startSec = res.start_seconds && res.start_seconds > 0 ? res.start_seconds : 0;

          if (isAudioResource(res)) {
            const track = resourceToAudioTrack(res, articlePath);
            if (!track) return null;
            const isActive = audioPlayer.currentTrack?.id === track.id;
            const isPlayingThis = isActive && audioPlayer.isPlaying;
            const isAlreadyQueued = audioPlayer.queue.some((q) => q.id === track.id);

            return (
              <div
                key={res.id}
                className="bg-surface-card p-4 rounded-2xl border border-surface-dark flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="text-sm font-bold text-ink-primary">{resTitle}</div>
                  <div className="flex items-center gap-2 text-xs text-ink-muted">
                    {duration && <span className="font-mono">{duration}</span>}
                    {startSec > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-primary-soft text-primary font-mono font-semibold text-[11px]">
                        {tPlayer('startsAt', { time: formatSeconds(startSec) })}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      teachingMedia?.closeVideo();
                      if (isPlayingThis) {
                        audioPlayer.pause();
                      } else if (isActive && startSec === 0) {
                        audioPlayer.togglePlayPause();
                      } else {
                        audioPlayer.playAt(track, startSec);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-primary hover:bg-primary-hover text-white transition-colors cursor-pointer"
                  >
                    {isPlayingThis ? (
                      <Pause className="w-3.5 h-3.5 fill-current" />
                    ) : (
                      <Play className="w-3.5 h-3.5 fill-current" />
                    )}
                    <span>
                      {isPlayingThis
                        ? tPlayer('pause')
                        : startSec > 0
                          ? `${tPlayer('play')} ${formatSeconds(startSec)}`
                          : tPlayer('play')}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleQueue(res)}
                    disabled={isAlreadyQueued && queuedFlashId !== res.id}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-surface-cream hover:bg-surface-dark text-ink-body disabled:opacity-60 transition-colors cursor-pointer disabled:cursor-default"
                  >
                    {queuedFlashId === res.id || isAlreadyQueued ? (
                      <Check className="w-3.5 h-3.5 text-status-success" />
                    ) : (
                      <ListPlus className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isAlreadyQueued ? tPlayer('inQueue') : tLib('addToQueue')}
                    </span>
                  </button>
                </div>
              </div>
            );
          }

          if (res.source_type === 'youtube') {
            const ytId = extractYouTubeId(res.external_url, res.media_meta);
            const videoKey = `dock-${res.id}`;
            const isOpen = teachingMedia?.activeVideoKey === videoKey;

            return (
              <div
                key={res.id}
                className="bg-surface-card rounded-2xl border border-surface-dark overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (ytId && teachingMedia) {
                      teachingMedia.openVideo(videoKey);
                    } else if (res.external_url) {
                      audioPlayer.pause();
                      window.open(res.external_url, '_blank', 'noopener,noreferrer');
                    }
                  }}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-surface-cream/40 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <PlayCircle className="w-4 h-4 text-primary shrink-0"/>
                    <span className="text-sm font-bold text-ink-primary truncate">
                      {resTitle}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-xs text-ink-muted">
                    {startSec > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-primary-soft text-primary font-mono font-semibold text-[11px]">
                        {formatSeconds(startSec)}
                      </span>
                    )}
                    {duration && <span className="font-mono">{duration}</span>}
                    <span className="font-semibold text-primary">YouTube</span>
                    {ytId ? (
                      <ChevronDown
                        className={`w-4 h-4 text-ink-muted transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    ) : (
                      <ExternalLink className="w-3.5 h-3.5 text-ink-muted" />
                    )}
                  </div>
                </button>

                {isOpen && ytId && (
                  <div className="p-4 pt-0">
                    <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-black">
                      <iframe
                        src={`https://www.youtube-nocookie.com/embed/${ytId}?start=${startSec}&autoplay=1&rel=0`}
                        title={resTitle}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                        className="absolute inset-0 w-full h-full border-0"
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          }

          return null;
        })}
      </div>
    </section>
  );
}