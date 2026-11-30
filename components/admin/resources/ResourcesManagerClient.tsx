'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Plus,
  Search,
  Headphones,
  PlayCircle,
  BookMarked,
  Link as LinkIcon,
  Pencil,
  Trash2,
  Eye,
  Layers,
  UploadCloud,
  BookOpen,
} from 'lucide-react';
import {
  AdminCollectionRecord,
  AdminPillarTag,
  AdminResourceRecord,
  ResourcePermissions,
  ResourceStatus,
  deleteResourceAction,
  updateResourceStatusAction,
} from '@/app/admin/(dashboard)/resources/actions';
import {
  formatSeconds,
  isAudioResource,
  isPdfResource,
} from '@/lib/media-utils';
import ResourcePreviewModal from './ResourcePreviewModal';
import ResourceEditorModal from './ResourceEditorModal';
import CollectionsPanel from './CollectionsPanel';
import BatchAudioDropzone from './BatchAudioDropzone';

interface ResourcesManagerClientProps {
  initialResources: AdminResourceRecord[];
  initialCollections: AdminCollectionRecord[];
  pillarTags: AdminPillarTag[];
  permissions: ResourcePermissions;
  defaultTab?: 'resources' | 'collections' | 'batch-audio';
}

export default function ResourcesManagerClient({
  initialResources,
  initialCollections,
  pillarTags,
  permissions,
  defaultTab = 'resources',
}: ResourcesManagerClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'resources' | 'collections' | 'batch-audio'>(
    defaultTab
  );
  const [kindFilter, setKindFilter] = useState<'all' | 'audio' | 'video' | 'ebook'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ResourceStatus>('all');
  const [search, setSearch] = useState('');

  const [previewTarget, setPreviewTarget] = useState<AdminResourceRecord | null>(null);
  const [editorTarget, setEditorTarget] = useState<AdminResourceRecord | 'new' | null>(null);

  const tagById = useMemo(
    () => new Map(pillarTags.map((t) => [t.id, t])),
    [pillarTags]
  );

  const filteredResources = useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialResources.filter((r) => {
      const isAudio = isAudioResource(r);
      const isVideo = r.source_type === 'youtube';
      const isEbook = isPdfResource(r);

      if (kindFilter === 'audio' && !isAudio) return false;
      if (kindFilter === 'video' && !isVideo) return false;
      if (kindFilter === 'ebook' && !isEbook) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;

      if (q) {
        return (
          r.title_zh.toLowerCase().includes(q) ||
          (r.title_en || '').toLowerCase().includes(q) ||
          r.short_id.toLowerCase().includes(q) ||
          (r.slug || '').toLowerCase().includes(q) ||
          (r.recorded_at || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [initialResources, kindFilter, statusFilter, search]);

  const audioPlaylists = useMemo(
    () => initialCollections.filter((c) => c.collection_type === 'audio_playlist'),
    [initialCollections]
  );

  const handleStatusChange = async (id: string, nextStatus: ResourceStatus) => {
    await updateResourceStatusAction(id, nextStatus);
    router.refresh();
  };

  const handleDelete = async (res: AdminResourceRecord) => {
    if (!confirm(`Delete resource "${res.title_zh}"?`)) return;
    await deleteResourceAction(res.id);
    router.refresh();
  };

  return (
    <div className="flex-1 overflow-y-auto bg-gray-50 p-6 md:p-8 h-full space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight">
            Knowledge Hub
          </h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Manage audio recordings, YouTube talks, ebooks, and curated playlists/series.
          </p>
        </div>

        {permissions.canCreate && activeTab === 'resources' && (
          <button
            type="button"
            onClick={() => setEditorTarget('new')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Resource</span>
          </button>
        )}
      </div>

      {/* Top Mode Tabs */}
      <div className="flex items-center gap-2 border-b border-gray-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('resources')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            activeTab === 'resources'
              ? 'bg-indigo-600 text-white'
              : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
          }`}
        >
          <Headphones className="w-3.5 h-3.5" />
          <span>Resources ({initialResources.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('collections')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            activeTab === 'collections'
              ? 'bg-indigo-600 text-white'
              : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Collections ({initialCollections.length})</span>
        </button>

        {permissions.canCreate && permissions.canUploadAssets && (
          <button
            type="button"
            onClick={() => setActiveTab('batch-audio')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'batch-audio'
                ? 'bg-indigo-600 text-white'
                : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
            }`}
          >
            <UploadCloud className="w-3.5 h-3.5" />
            <span>Batch Audio Upload</span>
          </button>
        )}
      </div>

      {/* TAB 1: RESOURCES TABLE */}
      {activeTab === 'resources' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl border border-gray-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'audio', 'video', 'ebook'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKindFilter(k)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                    kindFilter === k
                      ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                      : 'text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  {k}
                </button>
              ))}
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="ml-2 px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-700 bg-white"
              >
                <option value="all">All Statuses</option>
                <option value="published">Published</option>
                <option value="draft">Draft</option>
                <option value="unlisted">Unlisted</option>
                <option value="archived">Archived</option>
              </select>
            </div>

            <div className="relative w-full md:w-72">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, date, short_id..."
                className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-gray-300 text-xs text-gray-900 bg-gray-50 focus:bg-white"
              />
            </div>
          </div>

          <div className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200 text-xs">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-5 py-3 text-left font-bold text-gray-500 uppercase tracking-wider">
                      Resource
                    </th>
                    <th className="px-4 py-3 text-left font-bold text-gray-500 uppercase tracking-wider">
                      Date / Duration
                    </th>
                    <th className="px-4 py-3 text-left font-bold text-gray-500 uppercase tracking-wider">
                      Tags & Links
                    </th>
                    <th className="px-4 py-3 text-left font-bold text-gray-500 uppercase tracking-wider">
                      Status
                    </th>
                    <th className="px-5 py-3 text-right font-bold text-gray-500 uppercase tracking-wider">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredResources.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-6 py-10 text-center text-gray-400">
                        No resources match your filters.
                      </td>
                    </tr>
                  ) : (
                    filteredResources.map((res) => {
                      const isAudio = isAudioResource(res);
                      const isVideo = res.source_type === 'youtube';
                      const isEbook = isPdfResource(res);
                      const Icon = isAudio
                        ? Headphones
                        : isVideo
                          ? PlayCircle
                          : isEbook
                            ? BookMarked
                            : LinkIcon;

                      return (
                        <tr
                          key={res.id}
                          className="hover:bg-gray-50/70 transition-colors"
                        >
                          <td className="px-5 py-3.5 max-w-md">
                            <div className="flex items-center gap-3">
                              {res.cover_asset?.file_url ? (
                                <img
                                  src={res.cover_asset.file_url}
                                  alt=""
                                  className="w-10 h-10 rounded-lg object-cover border border-gray-200 shrink-0"
                                />
                              ) : (
                                <div className="w-10 h-10 rounded-lg bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0">
                                  <Icon className="w-4 h-4 text-indigo-600" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() => setPreviewTarget(res)}
                                  className="font-bold text-gray-900 hover:text-indigo-600 text-left line-clamp-1 cursor-pointer"
                                >
                                  {res.title_zh}
                                </button>
                                <div className="text-[11px] text-gray-400 font-mono">
                                  {res.short_id}
                                  {res.author_speaker_zh ? ` · ${res.author_speaker_zh}` : ''}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="px-4 py-3.5 whitespace-nowrap text-gray-600 font-mono">
                            <div>
                              {res.recorded_at ? String(res.recorded_at).slice(0, 10) : '—'}
                            </div>
                            {res.duration_seconds ? (
                              <div className="text-[11px] text-gray-400">
                                {formatSeconds(res.duration_seconds)}
                              </div>
                            ) : null}
                          </td>

                          <td className="px-4 py-3.5">
                            <div className="flex flex-wrap gap-1">
                              {res.tag_ids.map((tid) => {
                                const tag = tagById.get(tid);
                                if (!tag) return null;
                                return (
                                  <span
                                    key={tid}
                                    className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 text-[10px] font-semibold"
                                  >
                                    {tag.name_zh}
                                  </span>
                                );
                              })}
                              {res.linked_articles.length > 0 && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-semibold">
                                  <BookOpen className="w-3 h-3" />
                                  {res.linked_articles.length} article
                                  {res.linked_articles.length > 1 ? 's' : ''}
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <select
                              value={res.status}
                              disabled={!permissions.canPublish}
                              onChange={(e) =>
                                handleStatusChange(
                                  res.id,
                                  e.target.value as ResourceStatus
                                )
                              }
                              className="px-2 py-1 rounded-lg border border-gray-200 bg-white text-[11px] font-semibold text-gray-800 disabled:bg-gray-100"
                            >
                              <option value="published">Published</option>
                              <option value="draft">Draft</option>
                              <option value="unlisted">Unlisted</option>
                              <option value="archived">Archived</option>
                            </select>
                          </td>

                          <td className="px-5 py-3.5 whitespace-nowrap text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setPreviewTarget(res)}
                                title="Play / Preview"
                                className="p-1.5 rounded-lg text-gray-500 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              {permissions.canEdit && (
                                <button
                                  type="button"
                                  onClick={() => setEditorTarget(res)}
                                  title="Edit Metadata"
                                  className="p-1.5 rounded-lg text-gray-500 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                              )}
                              {permissions.canDelete && (
                                <button
                                  type="button"
                                  onClick={() => handleDelete(res)}
                                  title="Delete"
                                  className="p-1.5 rounded-lg text-gray-500 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: COLLECTIONS */}
      {activeTab === 'collections' && (
        <CollectionsPanel
          collections={initialCollections}
          resources={initialResources}
          pillarTags={pillarTags}
          permissions={permissions}
          onChanged={() => router.refresh()}
        />
      )}

      {/* TAB 3: BATCH AUDIO UPLOAD */}
      {activeTab === 'batch-audio' && permissions.canCreate && permissions.canUploadAssets && (
        <BatchAudioDropzone
          pillarTags={pillarTags}
          audioPlaylists={audioPlaylists}
          canPublish={permissions.canPublish}
          onCommitted={() => router.refresh()}
        />
      )}

      {/* PREVIEW MODAL */}
      <ResourcePreviewModal
        resource={previewTarget}
        onClose={() => setPreviewTarget(null)}
      />

      {/* CREATE/EDIT MODAL */}
      {editorTarget && (
        <ResourceEditorModal
          initial={editorTarget === 'new' ? null : editorTarget}
          pillarTags={pillarTags}
          canPublish={permissions.canPublish}
          onClose={() => setEditorTarget(null)}
          onSaved={() => {
            setEditorTarget(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}