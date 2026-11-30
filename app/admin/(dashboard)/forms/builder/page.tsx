// app/admin/(dashboard)/forms/builder/page.tsx
import { notFound, redirect } from 'next/navigation';
import { requirePermission, resolveFormModuleScope } from '@/lib/auth-guards';
import { hasPermission } from '@/lib/permissions';
import { getFormBuilderPermissionsAction } from './actions';
import BuilderClient from './BuilderClient';

interface BuilderPageProps {
  searchParams: Promise<{ id?: string }> | { id?: string };
}

export default async function FormBuilderPage({ searchParams }: BuilderPageProps) {
  const sp = await Promise.resolve(searchParams);
  const { profile } = await requirePermission('forms:view_schema');

  if (sp?.id && sp.id !== 'new') {
    const scope = await resolveFormModuleScope(sp.id);
    if (scope === 'lodge') {
      if (hasPermission(profile.roles, 'lodge:read')) {
        redirect('/admin/lodge?tab=settings');
      }
      notFound();
    }
  }

  const permissions = await getFormBuilderPermissionsAction();
  return <BuilderClient canEditPermission={permissions.canEdit} />;
}