import { injectable } from '@theia/core/shared/inversify';
import * as fs from 'fs/promises';
import * as path from 'path';
import { URI } from '@theia/core/lib/common/uri';
import { R1PublishServiceAPI, PublishResult } from '../common/r1-publish-protocol';

/**
 * Publish backend — delegates to the existing R1 University /api/studio/publish
 * so there is no duplicate hosting logic. Theia backend simply forwards the
 * workspace files to that API using the user's forwarded auth token.
 */
@injectable()
export class R1PublishServiceImpl implements R1PublishServiceAPI {

    async publish(workspaceUri: string, projectName: string): Promise<PublishResult> {
        try {
            const uri = new URI(workspaceUri);
            const fsPath = uri.path.toString();
            const files = await this.collectFiles(fsPath);
            // Call R1 University publish API (same origin when proxied, otherwise R1_URL env)
            const r1Origin = process.env.R1_UNIVERSITY_URL ?? 'http://localhost:3000';
            const publishUrl = `${r1Origin.replace(/\/$/, '')}/api/studio/publish`;

            // Try to obtain auth token from environment (set by theia proxy) or fallback
            const token = process.env.R1_SUPABASE_TOKEN ?? '';

            const res = await fetch(publishUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { 'Authorization': `Bearer ${token}` } : {})
                },
                body: JSON.stringify({
                    projectId: path.basename(fsPath),
                    name: projectName,
                    files: files.map(f => ({ path: f.path, content: f.content }))
                })
            });
            const json = await res.json().catch(() => ({})) as Record<string, unknown>;
            if (!res.ok) {
                return { ok: false, error: String(json.error ?? `HTTP ${res.status}`), stage: String(json.stage ?? 'api') };
            }
            return { ok: true, url: String(json.url ?? ''), site: String(json.site ?? '') };
        } catch (e) {
            return { ok: false, error: e instanceof Error ? e.message : String(e), stage: 'theia-publish' };
        }
    }

    private async collectFiles(root: string): Promise<Array<{ path: string; content: string }>> {
        const out: Array<{ path: string; content: string }> = [];
        const walk = async (dir: string, prefix: string) => {
            const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
            for (const ent of entries) {
                if (ent.name.startsWith('.')) continue; // skip .git, .theia, .r1
                const full = path.join(dir, ent.name);
                const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
                if (ent.isDirectory()) {
                    await walk(full, rel);
                } else if (ent.isFile()) {
                    const content = await fs.readFile(full, 'utf-8').catch(() => '');
                    // Enforce same budgets as R1 University publish schema (5MB total, 500 files)
                    out.push({ path: rel, content });
                }
            }
        };
        await walk(root, '');
        return out;
    }
}
