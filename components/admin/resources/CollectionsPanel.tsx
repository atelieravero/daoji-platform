'use client';

import React, { useEffect, useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  ArrowUp,
  ArrowDown,
  X,
  Save,
  Search,
  Layers,
  ListMusic,
  PlayCircle,
  BookOpen,
} from 'lucide-react';
import {
  AdminCollectionRecord,
  AdminPillarTag,
  AdminResourceRecord,
  CollectionType,
  PickerArticleOption,
  ResourcePermissions,
  ResourceStatus,
  deleteCollectionAction,
  saveCollectionAction,
  searchTeachingsForCollectionAction,
} from '@/app/admin/(dashboard)/resources/actions';
import { isAudioResource } from '@/lib/media-utils';

interface CollectionsPanelProps {
  collections: AdminCollectionRecord[];
  resources: AdminResourceRecord[];
  pillarTags: AdminPillarTag[];
  permissions: ResourcePermissions;
  onChanged: () => void;
}

export default function CollectionsPanel({
  collections,
  resources,
  pillarTags,
  permissions,
  onChanged,
}: CollectionsPanelProps) {
  const [editing, setEditing] = useState<AdminCollectionRecord | 'new' | null>(null);
  const [colType, setColType] = useState<CollectionType>('audio_playlist');
  const [titleZh, setTitleZh] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [descZh, setDescZh] = useState('');
  const [slug, setSlug] = useState('');
  const [status, setStatus] = useState<ResourceStatus>('published');
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [orderedItems, setOrderedItems] = useState<
    { id: string; title_zh: string; subtitle?: string | null }[]
  >([]);

  const [itemSearch, setItemSearch] = useState('');
  const [teachingResults, setTeachingResults] = useState<PickerArticleOption[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openNew = () => {
    setEditing('new');
    setColType('audio_playlist');
    setTitleZh('');
    setTitleEn('');
    setDescZh('');
    setSlug('');
    setStatus(permissions.canPublish ? 'published' : 'draft');
    setTagIds([]);
    setOrderedItems([]);
    setItemSearch('');
    setError(null);
  };

  const openEdit = (col: AdminCollectionRecord) => {
    setEditing(col);
    setColType(col.collection_type);
    setTitleZh(col.title_zh);
    setTitleEn(col.title_en || '');
    setDescZh(col.description_zh || '');
    setSlug(col.slug || '');
    setStatus(col.status);
    setTagIds(col.tag_ids || []);
    setOrderedItems(
      col.items.map((it) => ({
        id: (col.collection_type === 'article_series' ? it.article_id : it.resource_id) || '',
        title_zh: it.title_zh,
        subtitle: it.subtitle,
      }))
    );
    setItemSearch('');
    setError(null);
  };

  useEffect(() => {
    if (!editing || colType !== 'article_series') return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const results = await searchTeachingsForCollectionAction(itemSearch);
      if (!cancelled) setTeachingResults(results);
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [editing, colType, itemSearch]);

  const candidateOptions = (() => {
    const existingIds = new Set(orderedItems.map((i) => i.id));
    const q = itemSearch.trim().toLowerCase();

    if (colType === 'article_series') {
      return teachingResults
        .filter((a) => !existingIds.has(a.id))
        .map((a) => ({
          id: a.id,
          title_zh: a.title_zh,
          subtitle: a.published_at ? a.published_at.slice(0, 10) : a.short_id,
        }));
    }

    return resources
      .filter((r) => {
        if (existingIds.has(r.id)) return false;
        if (colType === 'audio_playlist' && !isAudioResource(r)) return false;
        if (colType === 'video_playlist' && r.source_type !== 'youtube') return false;
        if (q) {
          return (
            r.title_zh.toLowerCase().includes(q) ||
            (r.title_en || '').toLowerCase().includes(q) ||
            r.short_id.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .slice(0, 25)
      .map((r) => ({
        id: r.id,
        title_zh: r.title_zh,
        subtitle: r.recorded_at ? String(r.recorded_at).slice(0, 10) : r.short_id,
      }));
  })();

  const moveItem = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= orderedItems.length) return;
    const next = [...orderedItems];
    [next[idx], next[nextIdx]] = [next[nextIdx], next[idx]];
    setOrderedItems(next);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titleZh.trim()) {
      setError('Chinese title is required.');
      return;
    }
    setSaving(true);
    setError(null);
    const res = await saveCollectionAction({
      id: editing && editing !== 'new' ? editing.id : undefined,
      collection_type: colType,
      title_zh: titleZh,
      title_en: titleEn,
      description_zh: descZh,
      slug,
      status,
      tag_ids: tagIds,
      ordered_target_ids: orderedItems.map((i) => i.id),
    });
    setSaving(false);
    if (!res.success) {
      setError(res.error || 'Failed to save collection.');
      return;
    }
    setEditing(null);
    onChanged();
  };

  const handleDelete = async (col: AdminCollectionRecord) => {
    if (!confirm(`Delete collection "${col.title_zh}"? Items themselves will NOT be deleted.`)) {
      return;
    }
    await deleteCollectionAction(col.id);
    onChanged();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-gray-500">
          Flat curated audio playlists, video playlists, and article reading series.
        </p>
        {permissions.canCreate && (
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Collection</span>
          </button>
        )}
      </div>

      {collections.length === 0 ? (
        <div className="bg-white p-10 rounded-xl border border-gray-200 text-center text-sm text-gray-400">
          No collections yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {collections.map((col) => {
            const Icon =
              col.collection_type === 'audio_playlist'
                ? ListMusic
                : col.collection_type === 'video_playlist'
                  ? PlayCircle
                  : BookOpen;
            return (
              <div
                key={col.id}
                className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[11px] font-bold">
                      <Icon className="w-3 h-3" />
                      {col.collection_type.replace('_', ' ')}
                    </span>
                    <span className="text-[11px] font-mono text-gray-400 uppercase">
                      {col.status}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-gray-900">{col.title_zh}</h3>
                  <p className="text-xs text-gray-500 font-mono">
                    {col.items.length} item(s) · {col.short_id}
                  </p>
                </div>

                <div className="flex items-center justify-end gap-1.5 pt-3 border-t border-gray-100">
                  {permissions.canEdit && (
                    <button
                      type="button"
                      onClick={() => openEdit(col)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Manage</span>
                    </button>
                  )}
                  {permissions.canDelete && (
                    <button
                      type="button"
                      onClick={() => handleDelete(col)}
                      className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Collection Editor Modal */}
      {editing && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setEditing(null)}
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-gray-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 bg-gray-50 border-b border-gray-200 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-gray-900">
                  {editing === 'new' ? 'Create Collection' : 'Manage Collection'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto flex-1 text-sm">
              {error && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Type
                  </label>
                  <select
                    value={colType}
                    disabled={editing !== 'new'}
                    onChange={(e) => {
                      setColType(e.target.value as CollectionType);
                      setOrderedItems([]);
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 disabled:bg-gray-100"
                  >
                    <option value="audio_playlist">Audio Playlist</option>
                    <option value="video_playlist">Video Playlist</option>
                    <option value="article_series">Article Series</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Status
                  </label>
                  <select
                    value={status}
                    disabled={!permissions.canPublish}
                    onChange={(e) => setStatus(e.target.value as ResourceStatus)}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 disabled:bg-gray-100"
                  >
                    <option value="draft">Draft</option>
                    <option value="published">Published</option>
                    <option value="unlisted">Unlisted</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Slug (Optional)
                  </label>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm font-mono text-gray-900"
                  />
                </div>
              </div>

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

              {/* Pillar Tags */}
              <div className="flex flex-wrap gap-2">
                {pillarTags.map((tag) => {
                  const active = tagIds.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() =>
                        setTagIds((prev) =>
                          prev.includes(tag.id)
                            ? prev.filter((id) => id !== tag.id)
                            : [...prev, tag.id]
                        )
                      }
                      className={`px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer ${
                        active
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-gray-700 border-gray-300'
                      }`}
                    >
                      {tag.name_zh}
                    </button>
                  );
                })}
              </div>

              {/* Ordered Items + Picker */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-gray-100">
                <div className="space-y-2">
                  <span className="text-xs font-bold text-gray-700 block">
                    Included Items ({orderedItems.length})
                  </span>
                  <div className="border border-gray-200 rounded-xl divide-y divide-gray-100 max-h-64 overflow-y-auto bg-gray-50/40">
                    {orderedItems.length === 0 ? (
                      <p className="p-4 text-xs text-gray-400 text-center">
                        Add items from the right panel.
                      </p>
                    ) : (
                      orderedItems.map((it, idx) => (
                        <div
                          key={it.id}
                          className="p-2.5 flex items-center justify-between gap-2 bg-white text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <span className="font-mono text-gray-400 mr-1.5">
                              {idx + 1}.
                            </span>
                            <span className="font-semibold text-gray-900 truncate">
                              {it.title_zh}
                            </span>
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveItem(idx, -1)}
                              className="p-1 text-gray-400 hover:text-gray-700 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === orderedItems.length - 1}
                              onClick={() => moveItem(idx, 1)}
                              className="p-1 text-gray-400 hover:text-gray-700 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setOrderedItems((prev) =>
                                  prev.filter((x) => x.id !== it.id)
                                )
                              }
                              className="p-1 text-gray-400 hover:text-red-600 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-xs font-bold text-gray-700 block">
                    Add Items
                  </span>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={itemSearch}
                      onChange={(e) => setItemSearch(e.target.value)}
                      placeholder="Search to add..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-gray-300 text-xs text-gray-900"
                    />
                  </div>
                  <div className="border border-gray-200 rounded-xl divide-y divide-gray-100 max-h-56 overflow-y-auto">
                    {candidateOptions.length === 0 ? (
                      <p className="p-4 text-xs text-gray-400 text-center">
                        No matching items.
                      </p>
                    ) : (
                      candidateOptions.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setOrderedItems((prev) => [...prev, opt])}
                          className="w-full p-2.5 text-left hover:bg-indigo-50/60 flex items-center justify-between gap-2 text-xs cursor-pointer"
                        >
                          <span className="font-medium text-gray-800 truncate">
                            {opt.title_zh}
                          </span>
                          <span className="text-[10px] font-mono text-indigo-600 shrink-0">
                            + Add
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="px-6 py-3.5 bg-gray-50 border-t border-gray-200 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setEditing(null)}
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
                <span>{saving ? 'Saving...' : 'Save Collection'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}