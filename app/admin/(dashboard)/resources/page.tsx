// app/admin/(dashboard)/resources/page.tsx
import React from 'react';
import {
  getAdminResourcesWorkspaceDataAction,
  getResourcePermissionsAction,
} from './actions';
import ResourcesManagerClient from '@/components/admin/resources/ResourcesManagerClient';

export const dynamic = 'force-dynamic';

export default async function AdminResourcesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const sp = await searchParams;
  const [permissions, data] = await Promise.all([
    getResourcePermissionsAction(),
    getAdminResourcesWorkspaceDataAction(),
  ]);

  if (!permissions.canView) {
    return (
      <div className="p-8 text-sm text-gray-500">
        You do not have permission to view Dhamma Library resources.
      </div>
    );
  }

  const defaultTab =
    sp?.tab === 'collections'
      ? 'collections'
      : sp?.tab === 'batch-audio'
        ? 'batch-audio'
        : 'resources';

  return (
    <ResourcesManagerClient
      initialResources={data.resources}
      initialCollections={data.collections}
      pillarTags={data.pillarTags}
      permissions={permissions}
      defaultTab={defaultTab}
    />
  );
}