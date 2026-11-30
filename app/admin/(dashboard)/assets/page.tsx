'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { UploadCloud, Loader2, Image as ImageIcon } from 'lucide-react';
import {
  listAssetsAction,
  getAssetPresignedUploadUrlAction,
  registerAssetAction,
  deleteAssetAction,
  getAssetPermissionsAction,
  AssetRecord,
  AssetCategory,
} from './actions';
import AdminStatusBanner from '@/components/admin/shared/AdminStatusBanner';
import AdminTableToolbar from '@/components/admin/shared/AdminTableToolbar';
import AssetCard from '@/components/admin/assets/AssetCard';
import AssetInspectorDrawer from '@/components/admin/assets/AssetInspectorDrawer';
import { usePreventWindowDrop } from '@/hooks/usePreventWindowDrop';

export default function AssetsPage() {
  usePreventWindowDrop(true);

  const [category, setCategory] = useState<AssetCategory>('all');
  const [search, setSearch] = useState('');
  const [assets, setAssets] = useState<AssetRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [selectedAsset, setSelectedAsset] = useState<AssetRecord | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [permissions, setPermissions] = useState<{
    canUpload: boolean;
    canDelete: boolean;
  }>({
    canUpload: false,
    canDelete: false,
  });
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);

  const fetchAssets = useCallback(async () => {
    setIsLoading(true);
    try {
      const [assetsRes, permsRes] = await Promise.all([
        listAssetsAction({ category, search, limit: 50 }),
        getAssetPermissionsAction(),
      ]);
      setAssets(assetsRes.data);
      setTotal(assetsRes.total);
      setPermissions(permsRes);
    } catch (err: any) {
      console.error('Error fetching assets:', err);
    } finally {
      setIsLoading(false);
    }
  }, [category, search]);

  useEffect(() => {
    fetchAssets();
  }, [fetchAssets]);

  const uploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0 || !permissions.canUpload) return;

    setIsUploading(true);
    setStatusMessage(null);
    let uploadedCount = 0;

    try {
      for (const file of files) {
        const {
          uploadUrl,
          s3Key,
          fileUrl,
          error: presignError,
        } = await getAssetPresignedUploadUrlAction({
          fileName: file.name,
          fileType: file.type || 'application/octet-stream',
          fileSize: file.size,
        });

        if (presignError || !uploadUrl || !s3Key || !fileUrl) {
          throw new Error(presignError || 'Failed to generate upload URL.');
        }

        const uploadRes = await fetch(uploadUrl, {
          method: 'PUT',
          body: file,
          headers: { 'Content-Type': file.type || 'application/octet-stream' },
        });

        if (!uploadRes.ok) {
          throw new Error(
            `Direct storage upload failed with status ${uploadRes.status}`
          );
        }

        const regRes = await registerAssetAction({
          fileUrl,
          s3Key,
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          fileSizeBytes: file.size,
        });

        if (!regRes.success) {
          throw new Error(regRes.error || 'Failed to register asset.');
        }
        uploadedCount++;
      }

      setStatusMessage({
        type: 'success',
        text:
          uploadedCount === 1
            ? `Uploaded ${files[0].name} successfully.`
            : `Uploaded ${uploadedCount} files successfully.`,
      });
      fetchAssets();
    } catch (err: any) {
      console.error('Asset upload exception:', err);
      setStatusMessage({
        type: 'error',
        text: err.message || 'Error occurred during asset upload.',
      });
      if (uploadedCount > 0) fetchAssets();
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) {
      await uploadFiles(e.target.files);
    }
  };

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!permissions.canUpload || isUploading) return;
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (!permissions.canUpload || isUploading) return;
    if (e.dataTransfer?.files?.length) {
      await uploadFiles(e.dataTransfer.files);
    }
  };

  const handleDelete = async (
    eOrAsset: React.MouseEvent | AssetRecord,
    maybeAsset?: AssetRecord
  ) => {
    const asset = maybeAsset || (eOrAsset as AssetRecord);
    if ('stopPropagation' in eOrAsset) {
      eOrAsset.stopPropagation();
    }

    if (!confirm(`Are you sure you want to delete "${asset.file_name}"?`)) return;

    try {
      const res = await deleteAssetAction(asset.id);
      if (res.success) {
        setStatusMessage({ type: 'success', text: 'Asset deleted successfully.' });
        if (selectedAsset?.id === asset.id) setSelectedAsset(null);
        fetchAssets();
      } else {
        setStatusMessage({
          type: 'error',
          text: res.error || 'Failed to delete asset.',
        });
      }
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err.message || 'Failed to delete asset.',
      });
    }
  };

  const handleCopyUrl = (
    eOrUrl: React.MouseEvent | string,
    urlOrId?: string,
    maybeId?: string
  ) => {
    let targetUrl: string;
    let targetId: string;

    if (typeof eOrUrl === 'string') {
      targetUrl = eOrUrl;
      targetId = urlOrId!;
    } else {
      eOrUrl.stopPropagation();
      targetUrl = urlOrId!;
      targetId = maybeId!;
    }

    navigator.clipboard.writeText(targetUrl);
    setCopiedId(targetId);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative flex-1 flex flex-col h-full bg-gray-50 overflow-hidden font-sans"
    >
      {/* DRAG OVERLAY */}
      {isDragging && permissions.canUpload && (
        <div className="absolute inset-0 z-40 bg-indigo-600/10 backdrop-blur-[1px] border-4 border-dashed border-indigo-500 m-3 rounded-2xl flex items-center justify-center pointer-events-none">
          <div className="bg-white px-6 py-4 rounded-2xl shadow-xl border border-indigo-200 flex items-center gap-3 text-indigo-700 font-bold text-sm">
            <UploadCloud className="w-6 h-6" />
            <span>Drop file(s) to upload to Media Pool</span>
          </div>
        </div>
      )}

      {/* HEADER */}
      <div className="h-16 bg-white border-b border-gray-200 flex items-center justify-between px-8 shrink-0 z-10">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Media Pool</h1>
          <p className="text-xs text-gray-500">
            Public CDN binary registry for banners, covers, audio, and docs. Drop files anywhere to upload.
          </p>
        </div>
        {permissions.canUpload && (
          <div className="flex items-center gap-3">
            <label className="inline-flex items-center px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-lg shadow-xs cursor-pointer transition-colors">
              {isUploading ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <UploadCloud className="w-4 h-4 mr-2" />
              )}
              <span>{isUploading ? 'Uploading...' : 'Upload Asset'}</span>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                onChange={handleUpload}
                disabled={isUploading}
                className="hidden"
              />
            </label>
          </div>
        )}
      </div>

      {/* FEEDBACK BANNER */}
      <AdminStatusBanner
        message={statusMessage}
        onDismiss={() => setStatusMessage(null)}
      />

      {/* MAIN CONTENT AREA */}
      <div className="flex-1 flex overflow-hidden">
        {/* ASSETS GRID VIEW */}
        <div className="flex-1 flex flex-col overflow-hidden p-8">
          <AdminTableToolbar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search assets by file name..."
            statusFilter={category}
            onStatusFilterChange={(val) => setCategory(val as AssetCategory)}
            filterOptions={[
              { value: 'all', label: 'All' },
              { value: 'image', label: 'Images' },
              { value: 'document', label: 'Documents' },
              { value: 'audio', label: 'Audio' },
              { value: 'video', label: 'Video' },
            ]}
          />

          {/* GRID */}
          <div className="flex-1 overflow-y-auto pr-1 bg-white border border-gray-200 rounded-b-xl p-6 shadow-xs">
            {isLoading ? (
              <div className="h-full flex items-center justify-center text-gray-400 text-sm py-20">
                <Loader2 className="w-6 h-6 animate-spin mr-2 text-indigo-600" />
                Loading media pool...
              </div>
            ) : assets.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-12 border-2 border-dashed border-gray-200 rounded-2xl bg-white/50">
                <ImageIcon className="w-12 h-12 text-gray-300 mb-3" />
                <h3 className="text-sm font-bold text-gray-900">No assets found</h3>
                <p className="text-xs text-gray-500 mt-1">
                  Drop or upload a file, or adjust your search filter.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
                {assets.map((asset) => (
                  <AssetCard
                    key={asset.id}
                    asset={asset}
                    isSelected={selectedAsset?.id === asset.id}
                    onSelect={setSelectedAsset}
                    onCopyUrl={handleCopyUrl}
                    onDelete={handleDelete}
                    copiedId={copiedId}
                    canDelete={permissions.canDelete}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="pt-4 text-xs text-gray-400 shrink-0">
            Total files: <span className="font-semibold text-gray-700">{total}</span>
          </div>
        </div>

        {/* ASSET DETAIL INSPECTOR SIDEBAR */}
        <AssetInspectorDrawer
          asset={selectedAsset}
          onClose={() => setSelectedAsset(null)}
          onDelete={handleDelete}
          onCopyUrl={(url, id) => handleCopyUrl(url, id)}
          copiedId={copiedId}
          canDelete={permissions.canDelete}
        />
      </div>
    </div>
  );
}