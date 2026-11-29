// lib/media-utils.ts

export interface AudioTrack {
  id: string;
  shortId: string;
  titleZh: string;
  titleEn?: string | null;
  speakerZh?: string | null;
  speakerEn?: string | null;
  audioUrl: string;
  durationSeconds?: number | null;
  recordedAt?: string | null;
  coverUrl?: string | null;
  /** Relative path without locale prefix, e.g. "/teaching/abc12345" */
  linkedArticlePath?: string | null;
}

export interface PlayableResourceRef {
  id: string;
  short_id: string;
  slug?: string | null;
  relation_type?: 'source_audio' | 'source_video' | 'related';
  source_type: 'asset' | 'youtube' | 'article' | 'external_link';
  external_url?: string | null;
  title_zh: string;
  title_en?: string | null;
  author_speaker_zh?: string | null;
  author_speaker_en?: string | null;
  duration_seconds?: number | null;
  recorded_at?: string | null;
  start_seconds?: number | null;
  media_meta?: Record<string, any> | null;
  target_asset?: {
    file_url: string;
    mime_type: string;
    file_size_bytes?: number | null;
  } | null;
  cover_asset?: {
    file_url: string;
  } | null;
}

export interface ParsedPlayToken {
  /** 'all' | 'audio' | 'video' | specific resource short_id */
  target: string;
  startSeconds: number;
  rawTime: string | null;
}

/**
 * Parses "MM:SS", "HH:MM:SS", or integer seconds into non-negative integer seconds.
 */
export function parseTimestampToSeconds(input?: string | null): number | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (/^\d+$/.test(trimmed)) {
    return Math.max(0, parseInt(trimmed, 10));
  }

  const parts = trimmed.split(':').map((p) => p.trim());
  if (parts.length === 2 && parts.every((p) => /^\d+$/.test(p))) {
    const mins = parseInt(parts[0], 10);
    const secs = parseInt(parts[1], 10);
    if (secs >= 60) return null;
    return mins * 60 + secs;
  }

  if (parts.length === 3 && parts.every((p) => /^\d+$/.test(p))) {
    const hrs = parseInt(parts[0], 10);
    const mins = parseInt(parts[1], 10);
    const secs = parseInt(parts[2], 10);
    if (mins >= 60 || secs >= 60) return null;
    return hrs * 3600 + mins * 60 + secs;
  }

  return null;
}

/**
 * Formats seconds into "M:SS" or "H:MM:SS".
 */
export function formatSeconds(seconds?: number | null): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return '0:00';
  }
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function extractYouTubeId(
  url?: string | null,
  mediaMeta?: Record<string, any> | null
): string | null {
  if (mediaMeta?.youtube_id && typeof mediaMeta.youtube_id === 'string') {
    return mediaMeta.youtube_id;
  }
  if (!url) return null;
  const match = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/
  );
  return match ? match[1] : null;
}

export function isAudioResource(res: PlayableResourceRef): boolean {
  if (res.source_type !== 'asset' || !res.target_asset?.file_url) return false;
  const mime = (res.target_asset.mime_type || '').toLowerCase();
  const fmt = String(res.media_meta?.format || '').toLowerCase();
  return (
    mime.startsWith('audio/') ||
    ['mp3', 'm4a', 'wav', 'flac', 'aac', 'ogg'].includes(fmt)
  );
}

export function isPdfResource(res: PlayableResourceRef): boolean {
  if (res.source_type !== 'asset') return false;
  const mime = (res.target_asset?.mime_type || '').toLowerCase();
  return mime === 'application/pdf' || Boolean(res.media_meta?.formats?.pdf?.url);
}

export function resourceToAudioTrack(
  res: PlayableResourceRef,
  linkedArticlePath?: string | null
): AudioTrack | null {
  if (!isAudioResource(res) || !res.target_asset?.file_url) return null;
  return {
    id: res.id,
    shortId: res.short_id,
    titleZh: res.title_zh,
    titleEn: res.title_en,
    speakerZh: res.author_speaker_zh,
    speakerEn: res.author_speaker_en,
    audioUrl: res.target_asset.file_url,
    durationSeconds: res.duration_seconds,
    recordedAt: res.recorded_at,
    coverUrl: res.cover_asset?.file_url || null,
    linkedArticlePath: linkedArticlePath || null,
  };
}

/**
 * Parses the inner body of a `{{play...}}` token.
 * Supported forms:
 * - `{{play}}` -> target: 'all', startSeconds: 0
 * - `{{play|10:24}}` -> target: 'all', startSeconds: 624
 * - `{{play:audio|10:24}}` -> target: 'audio', startSeconds: 624
 * - `{{play:video|1:02:15}}` -> target: 'video', startSeconds: 3735
 * - `{{play:mQMvLsd0|10:24}}` -> target: 'mQMvLsd0', startSeconds: 624
 */
export function parsePlaySpec(spec: string): ParsedPlayToken | null {
  const cleaned = spec.trim();
  const match = cleaned.match(
    /^play(?::([A-Za-z0-9_-]+))?(?:\|([0-9:]+))?$/i
  );
  if (!match) return null;

  const rawTarget = match[1]?.trim() || 'all';
  const normalizedTarget =
    rawTarget.toLowerCase() === 'audio' || rawTarget.toLowerCase() === 'video'
      ? rawTarget.toLowerCase()
      : rawTarget;

  const rawTime = match[2]?.trim() || null;
  let startSeconds = 0;
  if (rawTime) {
    const parsed = parseTimestampToSeconds(rawTime);
    if (parsed === null) return null;
    startSeconds = parsed;
  }

  return {
    target: normalizedTarget,
    startSeconds,
    rawTime,
  };
}

export interface ResolvedEbookFormats {
  pdfUrl: string | null;
  pdfSizeBytes: number | null;
  epubUrl: string | null;
  epubSizeBytes: number | null;
  readmooUrl: string | null;
}

export function resolveEbookFormats(res: PlayableResourceRef): ResolvedEbookFormats {
  const formats = res.media_meta?.formats || {};
  const pdfUrl =
    formats.pdf?.url ||
    (res.target_asset?.mime_type === 'application/pdf'
      ? res.target_asset.file_url
      : null);
  const pdfSizeBytes =
    formats.pdf?.size_bytes ?? res.target_asset?.file_size_bytes ?? null;
  const epubUrl = formats.epub?.url || null;
  const epubSizeBytes = formats.epub?.size_bytes ?? null;
  const readmooUrl =
    typeof res.media_meta?.readmoo_url === 'string' &&
    res.media_meta.readmoo_url.trim()
      ? res.media_meta.readmoo_url.trim()
      : null;

  return { pdfUrl, pdfSizeBytes, epubUrl, epubSizeBytes, readmooUrl };
}

export function formatFileSize(bytes?: number | null): string | null {
  if (!bytes || bytes <= 0) return null;
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}