// app/admin/(dashboard)/lodge/page.tsx
import React from 'react';
import { requirePermission } from '@/lib/auth-guards';
import { hasPermission, type Role } from '@/lib/permissions';
import LodgeWorkspaceClient from '@/components/admin/lodge/LodgeWorkspaceClient';

export default async function AdminLodgePage() {
  const { profile } = await requirePermission('lodge:read');
  const roles = (profile.roles || []) as Role[];

  const permissions = {
    canRead: hasPermission(roles, 'lodge:read'),
    canProcess: hasPermission(roles, 'lodge:process'),
    canArchive: hasPermission(roles, 'lodge:archive'),
    canManage: hasPermission(roles, 'lodge:manage'),
  };

  return <LodgeWorkspaceClient permissions={permissions} />;
}