'use client';

import React from 'react';
import Link from 'next/link';
import {
  X,
  Headphones,
  PlayCircle,
  BookMarked,
  ExternalLink,
  FileText,
  Download,
  BookOpen,
  Calendar,
} from 'lucide-react';
import type { AdminResourceRecord } from '@/app/admin/(dashboard)/resources/actions';
import {
  extractYouTubeId,
  formatFileSize,
  formatSeconds,
  isAudioResource,
  isPdfResource,
  resolveEbookFormats,
} from '@/lib/media-utils';

interface ResourcePreviewModalProps {
  resource: AdminResourceRecord | null;
  onClose: () => void;
}

export default function ResourcePreviewModal({
  resource,
  onClose,
}: ResourcePreviewModalProps) {
  if (!resource) return null;

  const isAudio = isAudioResource(resource);
  const isYoutube = resource.source_type === 'youtube';
  const isEbook = isPdfResource(resource);
  const ytId = isYoutube
    ? extractYouTubeId(resource.external_url, resource.media_meta)
    : null;
  const formats = isEbook ? resolveEbookFormats(resource) : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-gray-200 shadow-2xl w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-gray-50 border-b border-gray-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {isAudio ? (
              <Headphones className="w-5 h-5 text-indigo-600 shrink-0" />
            ) : isYoutube ? (
              <PlayCircle className="w-5 h-5 text-indigo-600 shrink-0" />
            ) : (
              <BookMarked className="w-5 h-5 text-indigo-600 shrink-0" />
            )}
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-gray-900 truncate">
                {resource.title_zh}
              </h3>
              <div className="flex items-center gap-2 text-[11px] text-gray-500 font-mono">
                <span>{resource.short_id}</span>
                {resource.recorded_at && (
                  <span className="inline-flex items-center gap-1">
                    · <Calendar className="w-3 h-3" />{' '}
                    {String(resource.recorded_at).slice(0, 10)}
                  </span>
                )}
                {resource.duration_seconds ? (
                  <span>· {formatSeconds(resource.duration_seconds)}</span>
                ) : null}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-200/70 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          {isAudio && resource.target_asset?.file_url && (
            <div className="p-4 bg-indigo-50/50 rounded-xl border border-indigo-100 space-y-3">
              <audio
                controls
                autoPlay={false}
                preload="metadata"
                src={resource.target_asset.file_url}
                className="w-full h-10"
              />
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span className="truncate font-mono">
                  {resource.target_asset.file_name}
                </span>
                <a
                  href={resource.target_asset.file_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-indigo-600 font-semibold hover:underline shrink-0 ml-2"
                >
                  <span>Open CDN</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          )}

          {isYoutube && ytId && (
            <div className="relative aspect-video rounded-xl overflow-hidden bg-black border border-gray-200">
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${ytId}?rel=0`}
                title={resource.title_zh}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="absolute inset-0 w-full h-full border-0"
              />
            </div>
          )}

          {isEbook && formats && (
            <div className="flex flex-col sm:flex-row gap-5 items-start">
              {resource.cover_asset?.file_url && (
                <img
                  src={resource.cover_asset.file_url}
                  alt={resource.title_zh}
                  className="w-32 rounded-xl border border-gray-200 shadow-xs shrink-0"
                />
              )}
              <div className="space-y-3 flex-1">
                {resource.author_speaker_zh && (
                  <p className="text-xs font-semibold text-gray-600">
                    Author: {resource.author_speaker_zh}
                  </p>
                )}
                {resource.description_zh && (
                  <p className="text-xs text-gray-600 leading-relaxed">
                    {resource.description_zh}
                  </p>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  {formats.pdfUrl && (
                    <a
                      href={formats.pdfUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>
                        Open PDF{' '}
                        {formatFileSize(formats.pdfSizeBytes)
                          ? `(${formatFileSize(formats.pdfSizeBytes)})`
                          : ''}
                      </span>
                    </a>
                  )}
                  {formats.epubUrl && (
                    <a
                      href={formats.epubUrl}
                      download
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-gray-100 text-gray-800 hover:bg-gray-200"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download EPUB</span>
                    </a>
                  )}
                  {formats.readmooUrl && (
                    <a
                      href={formats.readmooUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
                    >
                      <span>Readmoo</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Linked Teaching Articles */}
          {resource.linked_articles.length > 0 && (
            <div className="space-y-2 pt-3 border-t border-gray-100">
              <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                Linked Teaching Articles ({resource.linked_articles.length})
              </span>
              <div className="space-y-1.5">
                {resource.linked_articles.map((art) => (
                  <div
                    key={art.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-gray-50 border border-gray-200 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <BookOpen className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <Link
                        href={`/admin/content/${art.id}`}
                        className="font-semibold text-gray-900 hover:text-indigo-600 truncate"
                      >
                        {art.title_zh}
                      </Link>
                      {art.start_seconds ? (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-mono text-[10px]">
                          @{formatSeconds(art.start_seconds)}
                        </span>
                      ) : null}
                    </div>
                    <Link
                      href={`/zh/teaching/${art.slug || art.short_id}`}
                      target="_blank"
                      className="text-indigo-600 hover:underline shrink-0 inline-flex items-center gap-1"
                    >
                      <span>View</span>
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}