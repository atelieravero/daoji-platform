'use client';

import React, { useId } from 'react';
import { Play, Pause, PlayCircle, X } from 'lucide-react';
import {
  PlayableResourceRef,
  extractYouTubeId,
  formatSeconds,
  isAudioResource,
  parsePlaySpec,
  resourceToAudioTrack,
} from '@/lib/media-utils';
import { useOptionalAudioPlayer } from './AudioPlayerProvider';
import { useOptionalTeachingMedia } from './TeachingMediaContext';

interface InlineMediaTriggerProps {
  spec: string;
  linkedResources: PlayableResourceRef[];
  locale: string;
  articlePath?: string | null;
}

export default function InlineMediaTrigger({
  spec,
  linkedResources,
  locale,
  articlePath,
}: InlineMediaTriggerProps) {
  const isZh = locale !== 'en';
  const instanceId = useId();
  const audioPlayer = useOptionalAudioPlayer();
  const teachingMedia = useOptionalTeachingMedia();

  const parsed = parsePlaySpec(spec);
  if (!parsed || !linkedResources || linkedResources.length === 0) return null;

  const { target, startSeconds, rawTime } = parsed;
  const timeBadge = rawTime ? formatSeconds(startSeconds) : null;

  // Resolve matching audio and/or video resources
  const matchingAudio = linkedResources.filter((r) => {
    if (!isAudioResource(r)) return false;
    if (target === 'all' || target === 'audio') return true;
    return r.short_id === target;
  });

  const matchingVideo = linkedResources.filter((r) => {
    if (r.source_type !== 'youtube') return false;
    if (!extractYouTubeId(r.external_url, r.media_meta)) return false;
    if (target === 'all' || target === 'video') return true;
    return r.short_id === target;
  });

  // For generic `{{play|MM:SS}}`, pick the primary (first) audio and/or video
  const audioRes = matchingAudio[0] || null;
  const videoRes = matchingVideo[0] || null;
  if (!audioRes && !videoRes) return null;

  const audioTrack = audioRes ? resourceToAudioTrack(audioRes, articlePath) : null;
  const videoId = videoRes
    ? extractYouTubeId(videoRes.external_url, videoRes.media_meta)
    : null;
  const videoKey = videoRes ? `inline-${instanceId}-${videoRes.id}` : null;
  const isVideoOpen = Boolean(videoKey && teachingMedia?.activeVideoKey === videoKey);

  const isThisAudioPlaying = Boolean(
    audioTrack &&
      audioPlayer?.currentTrack?.id === audioTrack.id &&
      audioPlayer?.isPlaying &&
      Math.abs((audioPlayer.currentTime || 0) - startSeconds) < 3
  );

  return (
    <span className="inline-flex flex-wrap items-center gap-2 my-1 align-middle">
      {audioTrack && audioPlayer && (
        <button
          type="button"
          onClick={() => {
            teachingMedia?.closeVideo();
            audioPlayer.playAt(audioTrack, startSeconds);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-primary-soft text-primary border border-primary-border hover:bg-primary hover:text-white transition-colors cursor-pointer"
        >
          {isThisAudioPlaying ? (
            <Pause className="w-3.5 h-3.5 fill-current" />
          ) : (
            <Play className="w-3.5 h-3.5 fill-current" />
          )}
          <span>{isZh ? '錄音' : 'Audio'}</span>
          {timeBadge && <span className="font-mono opacity-90">{timeBadge}</span>}
        </button>
      )}

      {videoRes && videoId && (
        <button
          type="button"
          onClick={() => {
            if (videoKey && teachingMedia) {
              teachingMedia.openVideo(videoKey);
            } else {
              audioPlayer?.pause();
              window.open(
                `https://www.youtube.com/watch?v=${videoId}&t=${startSeconds}s`,
                '_blank',
                'noopener,noreferrer'
              );
            }
          }}
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
            isVideoOpen
              ? 'bg-link text-white border-link'
              : 'bg-link-highlight/70 text-link border-link-underline/40 hover:bg-link hover:text-white'
          }`}
        >
          {isVideoOpen ? (
            <X className="w-3.5 h-3.5" />
          ) : (
            <PlayCircle className="w-3.5 h-3.5"/>
          )}
          <span>{isZh ? '影片' : 'Video'}</span>
          {timeBadge && <span className="font-mono opacity-90">{timeBadge}</span>}
        </button>
      )}

      {isVideoOpen && videoId && (
        <span className="block basis-full w-full mt-2 mb-3">
          <span className="block relative w-full aspect-video rounded-2xl overflow-hidden bg-black border border-surface-dark shadow-sm">
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${videoId}?start=${startSeconds}&autoplay=1&rel=0`}
              title={videoRes?.title_zh || 'YouTube'}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="absolute inset-0 w-full h-full border-0"
            />
          </span>
        </span>
      )}
    </span>
  );
}