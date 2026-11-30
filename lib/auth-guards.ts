// lib/auth-guards.ts
import { createClient, getSupabaseAdmin } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { hasPermission, SystemAction, Role } from './permissions';

export type FormModuleScope = 'general' | 'lodge';

export interface ActiveStaffContext {
  user: { id: string; email?: string | null };
  profile: {
    roles: Role[];
    status: string;
    display_name: string | null;
    email: string;
  };
}

/**
 * Resolves the authenticated active staff member for Server Actions (throws on failure).
 */
export async function getActiveStaffContext(): Promise<ActiveStaffContext> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error('Unauthorized: You must be logged in.');
  }

  const adminDb = getSupabaseAdmin();
  const { data: profile } = await adminDb
    .from('team_members')
    .select('roles, status, display_name, email')
    .eq('id', user.id)
    .single();

  if (!profile || profile.status !== 'active') {
    throw new Error('Unauthorized: Account is inactive or suspended.');
  }

  return {
    user: { id: user.id, email: user.email },
    profile: {
      roles: (profile.roles || []) as Role[],
      status: profile.status,
      display_name: profile.display_name || null,
      email: profile.email || user.email || 'system@internal',
    },
  };
}

/**
 * Resolves a form's module_scope ('general' | 'lodge'). Returns null if not found.
 */
export async function resolveFormModuleScope(
  formId: string
): Promise<FormModuleScope | null> {
  if (!formId) return null;
  const adminDb = getSupabaseAdmin();
  const { data } = await adminDb
    .from('forms')
    .select('module_scope')
    .eq('id', formId)
    .maybeSingle();

  if (!data) return null;
  return data.module_scope === 'lodge' ? 'lodge' : 'general';
}

/**
 * Strict module-isolation guard for form/submission Server Actions:
 * - If target form is module_scope === 'lodge', checks ONLY `lodgePerm` (rejects general forms:* / submissions:*).
 * - If target form is module_scope === 'general', checks ONLY `generalPerm`.
 */
export async function assertFormPermission(
  formId: string,
  generalPerm: SystemAction,
  lodgePerm: SystemAction
): Promise<ActiveStaffContext & { moduleScope: FormModuleScope }> {
  const ctx = await getActiveStaffContext();
  const moduleScope = await resolveFormModuleScope(formId);

  if (!moduleScope) {
    throw new Error('Form not found.');
  }

  const requiredPerm = moduleScope === 'lodge' ? lodgePerm : generalPerm;
  if (!hasPermission(ctx.profile.roles, requiredPerm)) {
    throw new Error(`Forbidden: Missing required permission "${requiredPerm}".`);
  }

  return { ...ctx, moduleScope };
}

/**
 * 1. PAGE GUARD (For Server Components)
 */
export async function requirePermission(action: SystemAction) {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    redirect('/admin/login');
  }

  const adminDb = getSupabaseAdmin();
  const { data: profile } = await adminDb
    .from('team_members')
    .select('roles, status, display_name, email')
    .eq('id', user.id)
    .single();

  if (!profile || profile.status !== 'active') {
    await supabase.auth.signOut();
    redirect('/admin/login?error=account_suspended');
  }

  const userRoles = (profile.roles || []) as Role[];
  if (!hasPermission(userRoles, action)) {
    redirect('/admin/login?error=unauthorized');
  }

  return { user, profile };
}

/**
 * 2. ACTION GUARD (Higher-Order Function for Server Actions)
 */
export function withPermission<T extends any[], R>(
  action: SystemAction,
  serverAction: (...args: T) => Promise<R>
) {
  return async (...args: T): Promise<R> => {
    const { profile } = await getActiveStaffContext();
    if (!hasPermission(profile.roles, action)) {
      throw new Error(`Forbidden: You do not have permission to perform action: ${action}`);
    }
    return serverAction(...args);
  };
}