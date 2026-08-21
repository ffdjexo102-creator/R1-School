/**
 * R1 Studio — deployment metadata (Supabase).
 *
 * Only DEPLOYMENT METADATA lives in the cloud (never project source code):
 * which site a user published, when, with what status. Rows are protected
 * by RLS (owner-only select/insert); the server client derives identity
 * from the authenticated session, never from request payloads.
 *
 * Graceful degradation: if the migration has not been applied yet, history
 * reads return an empty list and recording failures never break the deploy
 * result itself.
 */

import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { DeploymentRecord } from '@/features/studio/types';

interface DeploymentRow {
  id: string;
  user_id: string;
  project_id: string;
  project_name: string | null;
  site: string | null;
  url: string | null;
  status: 'success' | 'failed';
  file_count: number | null;
  total_bytes: number | null;
  error: string | null;
  created_at: string;
}

function toRecord(row: DeploymentRow): DeploymentRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    projectName: row.project_name,
    site: row.site,
    url: row.url,
    status: row.status,
    fileCount: row.file_count,
    totalBytes: row.total_bytes,
    error: row.error,
    createdAt: row.created_at,
  };
}

export async function recordDeployment(input: {
  userId: string;
  projectId: string;
  projectName: string;
  site: string | null;
  url: string | null;
  status: 'success' | 'failed';
  fileCount: number | null;
  totalBytes: number | null;
  error: string | null;
}): Promise<boolean> {
  try {
    const { error } = await createServerSupabaseClient()
      .from('studio_deployments')
      .insert({
        user_id: input.userId,
        project_id: input.projectId,
        project_name: input.projectName.slice(0, 80),
        site: input.site,
        url: input.url,
        status: input.status,
        file_count: input.fileCount,
        total_bytes: input.totalBytes,
        error: input.error ? input.error.slice(0, 500) : null,
      });
    if (error) {
      console.error('[studio-deployments] insert failed:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[studio-deployments] insert threw:', err instanceof Error ? err.message : String(err));
    return false;
  }
}

export async function listMyDeployments(userId: string, projectId: string, limit = 10): Promise<DeploymentRecord[]> {
  try {
    const { data, error } = await createServerSupabaseClient()
      .from('studio_deployments')
      .select('*')
      .eq('user_id', userId)
      .eq('project_id', projectId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error || !data) return [];
    return (data as DeploymentRow[]).map(toRecord);
  } catch {
    return [];
  }
}
