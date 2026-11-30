'use client';

import React, { useEffect, useState } from 'react';
import { X, Search, Headphones, PlayCircle, Check, Loader2 } from 'lucide-react';
import {
  AttachedResourceSummary,
  searchResourcesForArticleAction,
} from '@/app/admin/(dashboard)/content/actions';
import { formatSeconds } from '@/lib/media-utils';

interface ResourcePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedResourceIds: string[];
  onToggleResource: (
    res: Omit<AttachedResourceSummary, 'relation_type' | 'start_seconds'>
  ) => void;
}

export default function ResourcePickerModal({
  isOpen,
  onClose,
  selectedResourceIds,
  onToggleResource,
}: ResourcePickerModalProps) {
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<
    Omit<AttachedResourceSummary, 'relation_type' | 'start_seconds'>[]
  >([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      const data = await searchResourcesForArticleAction(search);
      if (!cancelled) {
        setResults(data);
        setLoading(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, search]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl border border-gray-200 shadow-2xl w-full max-w-xl max-h-[80vh] flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 bg-gray-50 border-b border-gray-200 flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-sm font-bold text-gray-900">
              Attach Source Audio / Video
            </h3>
            <p className="text-[11px] text-gray-500">
              Link recordings to surface in the teaching dock and enable inline{' '}
              <code className="font-mono">{'{{play|MM:SS}}'}</code> buttons.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-200/70 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 border-b border-gray-100 shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by title, date (e.g. 2026-01-10), or short_id..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-300 text-xs text-gray-900 focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-gray-100">
          {loading ? (
            <div className="p-8 flex items-center justify-center text-xs text-gray-400 gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
              <span>Searching resources...</span>
            </div>
          ) : results.length === 0 ? (
            <div className="p-8 text-center text-xs text-gray-400">
              No audio or YouTube resources found.
            </div>
          ) : (
            results.map((res) => {
              const isSelected = selectedResourceIds.includes(res.id);
              const isVideo = res.source_type === 'youtube';
              return (
                <button
                  key={res.id}
                  type="button"
                  onClick={() => onToggleResource(res)}
                  className={`w-full px-5 py-3 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    isSelected ? 'bg-indigo-50/70' : 'hover:bg-gray-50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        isVideo
                          ? 'bg-sky-50 text-sky-600'
                          : 'bg-amber-50 text-amber-600'
                      }`}
                    >
                      {isVideo ? (
                        <PlayCircle className="w-4 h-4" />
                      ) : (
                        <Headphones className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-gray-900 truncate">
                        {res.title_zh}
                      </p>
                      <p className="text-[11px] text-gray-400 font-mono">
                        {res.short_id}
                        {res.recorded_at
                          ? ` · ${String(res.recorded_at).slice(0, 10)}`
                          : ''}
                        {res.duration_seconds
                          ? ` · ${formatSeconds(res.duration_seconds)}`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <div
                    className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                      isSelected
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'border-gray-300 bg-white'
                    }`}
                  >
                    {isSelected && <Check className="w-3.5 h-3.5" />}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-5 py-3 bg-gray-50 border-t border-gray-200 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}