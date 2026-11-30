'use client';

import React, { useRef, useState } from 'react';
import {
  UploadCloud,
  Music,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trash2,
} from 'lucide-react';
import {
  AdminCollectionRecord,
  AdminPillarTag,
  ResourceStatus,
  commitBatchAudioItemAction,
  parseAudioFilenamesS2HKAction,
} from '@/app/admin/(dashboard)/resources/actions';
import { getAssetPresignedUploadUrlAction } from '@/app/admin/(dashboard)/assets/actions';
import { formatFileSize, formatSeconds } from '@/lib/media-utils';
import { usePreventWindowDrop } from '@/hooks/usePreventWindowDrop';

interface StagedAudioRow {
  localId: string;
  file: File;
  titleZh: string;
  speakerZh: string;
  speakerEn: string;
  recordedAt: string;
  durationSeconds: number | null;
  language: string;
  tagId: string;
  state: 'ready' | 'uploading' | 'done' | 'error';
  errorMsg?: string;
}

interface BatchAudioDropzoneProps {
  pillarTags: AdminPillarTag[];
  audioPlaylists: AdminCollectionRecord[];
  canPublish: boolean;
  onCommitted: () => void;
}

function probeBrowserAudioDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = 'metadata';
    const cleanup = () => URL.revokeObjectURL(url);
    audio.onloadedmetadata = () => {
      const dur = Number.isFinite(audio.duration) ? Math.round(audio.duration) : null;
      cleanup();
      resolve(dur);
    };
    audio.onerror = () => {
      cleanup();
      resolve(null);
    };
    audio.src = url;
  });
}

export default function BatchAudioDropzone({
  pillarTags,
  audioPlaylists,
  canPublish,
  onCommitted,
}: BatchAudioDropzoneProps) {
  usePreventWindowDrop(true);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [rows, setRows] = useState<StagedAudioRow[]>([]);
  const [targetCollectionId, setTargetCollectionId] = useState<string>('');
  const [targetStatus, setTargetStatus] = useState<ResourceStatus>(
    canPublish ? 'published' : 'draft'
  );
  const [isUploading, setIsUploading] = useState(false);

  const tagIdBySlug = new Map(pillarTags.map((t) => [t.slug, t.id]));

  const stageFiles = async (fileList: FileList | File[]) => {
    const audioFiles = Array.from(fileList).filter(
      (f) =>
        f.type.startsWith('audio/') ||
        /\.(mp3|m4a|wav|aac|ogg)$/i.test(f.name)
    );
    if (audioFiles.length === 0) return;

    const [parsedNames, durations] = await Promise.all([
      parseAudioFilenamesS2HKAction(audioFiles.map((f) => f.name)),
      Promise.all(audioFiles.map(probeBrowserAudioDuration)),
    ]);

    const newRows: StagedAudioRow[] = audioFiles.map((file, idx) => {
      const meta = parsedNames[idx];
      return {
        localId: `${file.name}-${file.size}-${Date.now()}-${idx}`,
        file,
        titleZh: meta?.titleZh || file.name.replace(/\.[^.]+$/, ''),
        speakerZh: meta?.speakerZh || '阿贊耀',
        speakerEn: meta?.speakerEn || 'Ajahn Yiu',
        recordedAt: meta?.recordedAt || '',
        durationSeconds: durations[idx] ?? null,
        language: meta?.language || 'mandarin',
        tagId:
          tagIdBySlug.get(meta?.suggestedTagSlug || 'dhamma-discourse') ||
          pillarTags[0]?.id ||
          '',
        state: 'ready',
      };
    });

    setRows((prev) => [...prev, ...newRows]);
  };

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer?.files?.length) {
      stageFiles(e.dataTransfer.files);
    }
  };

  const updateRow = (localId: string, patch: Partial<StagedAudioRow>) => {
    setRows((prev) =>
      prev.map((r) => (r.localId === localId ? { ...r, ...patch } : r))
    );
  };

  const handleUploadAll = async () => {
    const pending = rows.filter((r) => r.state === 'ready' || r.state === 'error');
    if (pending.length === 0) return;

    setIsUploading(true);
    let anySucceeded = false;

    for (const row of pending) {
      updateRow(row.localId, { state: 'uploading', errorMsg: undefined });
      try {
        const presign = await getAssetPresignedUploadUrlAction({
          fileName: row.file.name,
          fileType: row.file.type || 'audio/mpeg',
          fileSize: row.file.size,
          folder: 'audio/uploads',
        });

        if (presign.error || !presign.uploadUrl || !presign.s3Key || !presign.fileUrl) {
          throw new Error(presign.error || 'Failed to get presigned upload URL.');
        }

        const putRes = await fetch(presign.uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': row.file.type || 'audio/mpeg' },
          body: row.file,
        });
        if (!putRes.ok) {
          throw new Error(`R2 upload failed (HTTP ${putRes.status})`);
        }

        const commit = await commitBatchAudioItemAction({
          fileUrl: presign.fileUrl,
          s3Key: presign.s3Key,
          fileName: row.file.name,
          mimeType: row.file.type || 'audio/mpeg',
          fileSizeBytes: row.file.size,
          titleZh: row.titleZh,
          speakerZh: row.speakerZh,
          speakerEn: row.speakerEn,
          recordedAt: row.recordedAt || null,
          durationSeconds: row.durationSeconds,
          language: row.language || null,
          tagId: row.tagId || null,
          collectionId: targetCollectionId || null,
          status: targetStatus,
        });

        if (!commit.success) {
          throw new Error(commit.error || 'Database commit failed.');
        }

        updateRow(row.localId, { state: 'done' });
        anySucceeded = true;
      } catch (err: any) {
        updateRow(row.localId, {
          state: 'error',
          errorMsg: err.message || 'Upload failed',
        });
      }
    }

    setIsUploading(false);
    if (anySucceeded) onCommitted();
  };

  const pendingCount = rows.filter(
    (r) => r.state === 'ready' || r.state === 'error'
  ).length;

  return (
    <div className="space-y-5">
      {/* Dropzone */}
      <div
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={`p-10 rounded-2xl border-2 border-dashed text-center transition-colors cursor-pointer ${
          isDragging
            ? 'border-indigo-500 bg-indigo-50/70'
            : 'border-gray-300 bg-white hover:border-indigo-400 hover:bg-gray-50/60'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*,.mp3,.m4a"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) stageFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <UploadCloud className="w-10 h-10 text-indigo-500 mx-auto mb-3" />
        <p className="text-sm font-bold text-gray-900">
          Drop MP3 audio files here, or click to select
        </p>
        <p className="text-xs text-gray-500 mt-1">
          Auto-parses <code className="font-mono">YYYY年MM月DD日+阿赞耀+禅修课-开示.mp3</code> with shared s2hk + glossary and probes duration in browser.
        </p>
      </div>

      {rows.length > 0 && (
        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-xs">
          {/* Batch Controls */}
          <div className="px-5 py-3.5 bg-gray-50 border-b border-gray-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-bold text-gray-600">Target Playlist:</span>
                <select
                  value={targetCollectionId}
                  onChange={(e) => setTargetCollectionId(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white text-xs text-gray-900"
                >
                  <option value="">None (Standalone Audio)</option>
                  {audioPlaylists.map((pl) => (
                    <option key={pl.id} value={pl.id}>
                      {pl.title_zh}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span className="font-bold text-gray-600">Status:</span>
                <select
                  value={targetStatus}
                  disabled={!canPublish}
                  onChange={(e) => setTargetStatus(e.target.value as ResourceStatus)}
                  className="px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white text-xs text-gray-900 disabled:bg-gray-100"
                >
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                  <option value="unlisted">Unlisted</option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isUploading}
                onClick={() => setRows([])}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-gray-500 hover:bg-gray-200/70 disabled:opacity-40 cursor-pointer"
              >
                Clear List
              </button>
              <button
                type="button"
                disabled={isUploading || pendingCount === 0}
                onClick={handleUploadAll}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50 cursor-pointer"
              >
                {isUploading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  Upload & Publish ({pendingCount})
                </span>
              </button>
            </div>
          </div>

          {/* Staged Rows */}
          <div className="divide-y divide-gray-100">
            {rows.map((row) => (
              <div
                key={row.localId}
                className="p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-center text-xs"
              >
                <div className="md:col-span-4 flex items-center gap-2.5 min-w-0">
                  {row.state === 'done' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : row.state === 'uploading' ? (
                    <Loader2 className="w-4 h-4 text-indigo-600 animate-spin shrink-0" />
                  ) : row.state === 'error' ? (
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                  ) : (
                    <Music className="w-4 h-4 text-amber-500 shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <input
                      type="text"
                      disabled={row.state === 'done' || row.state === 'uploading'}
                      value={row.titleZh}
                      onChange={(e) =>
                        updateRow(row.localId, { titleZh: e.target.value })
                      }
                      className="w-full px-2 py-1 rounded border border-gray-300 text-xs font-semibold text-gray-900 disabled:bg-gray-50"
                    />
                    <div className="text-[11px] text-gray-400 mt-0.5 truncate">
                      {formatFileSize(row.file.size)} ·{' '}
                      {row.durationSeconds ? formatSeconds(row.durationSeconds) : 'n/a'}
                      {row.errorMsg && (
                        <span className="text-red-600 ml-2">{row.errorMsg}</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="md:col-span-2">
                  <input
                    type="date"
                    disabled={row.state === 'done' || row.state === 'uploading'}
                    value={row.recordedAt}
                    onChange={(e) =>
                      updateRow(row.localId, { recordedAt: e.target.value })
                    }
                    className="w-full px-2 py-1 rounded border border-gray-300 text-xs text-gray-900 disabled:bg-gray-50"
                  />
                </div>

                <div className="md:col-span-2">
                  <input
                    type="text"
                    disabled={row.state === 'done' || row.state === 'uploading'}
                    value={row.speakerZh}
                    onChange={(e) =>
                      updateRow(row.localId, { speakerZh: e.target.value })
                    }
                    className="w-full px-2 py-1 rounded border border-gray-300 text-xs text-gray-900 disabled:bg-gray-50"
                  />
                </div>

                <div className="md:col-span-3">
                  <select
                    disabled={row.state === 'done' || row.state === 'uploading'}
                    value={row.tagId}
                    onChange={(e) =>
                      updateRow(row.localId, { tagId: e.target.value })
                    }
                    className="w-full px-2 py-1 rounded border border-gray-300 bg-white text-xs text-gray-900 disabled:bg-gray-50"
                  >
                    {pillarTags.map((tag) => (
                      <option key={tag.id} value={tag.id}>
                        {tag.name_zh}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-1 flex justify-end">
                  {row.state !== 'uploading' && (
                    <button
                      type="button"
                      onClick={() =>
                        setRows((prev) =>
                          prev.filter((r) => r.localId !== row.localId)
                        )
                      }
                      className="p-1.5 text-gray-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}