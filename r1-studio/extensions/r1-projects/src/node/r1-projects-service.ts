import { injectable, inject } from '@theia/core/shared/inversify';
import * as path from 'path';
import * as fs from 'fs/promises';
import { R1ProjectsServiceAPI, R1ProjectMeta } from '../common/r1-projects-protocol';
import { FileService } from '@theia/filesystem/lib/browser/file-service';

/**
 * Backend service: maps R1 projects to Theia workspaces on disk.
 * Workspace root is configurable via R1_WORKSPACE_ROOT (default /home/theia/workspace).
 * In browser (non-container) deployments, this may be ephemeral — the frontend
 * IndexedDB sync ensures durability.
 */
@injectable()
export class R1ProjectsServiceImpl implements R1ProjectsServiceAPI {

    @inject(FileService) protected readonly fileService: FileService;

    private workspaceRoot(): string {
        return process.env.R1_WORKSPACE_ROOT ?? '/home/theia/workspace';
    }

    private metaPath(): string {
        return path.join(this.workspaceRoot(), '.r1', 'projects.json');
    }

    async listProjects(): Promise<R1ProjectMeta[]> {
        try {
            const raw = await fs.readFile(this.metaPath(), 'utf-8');
            const arr = JSON.parse(raw) as R1ProjectMeta[];
            return Array.isArray(arr) ? arr : [];
        } catch {
            return [];
        }
    }

    async getActiveProjectId(): Promise<string | null> {
        try {
            const raw = await fs.readFile(path.join(this.workspaceRoot(), '.r1', 'active'), 'utf-8');
            return raw.trim() || null;
        } catch {
            return null;
        }
    }

    async setActiveProjectId(id: string): Promise<void> {
        await fs.mkdir(path.join(this.workspaceRoot(), '.r1'), { recursive: true });
        await fs.writeFile(path.join(this.workspaceRoot(), '.r1', 'active'), id, 'utf-8');
    }

    async importFromIndexedDB(projectId: string): Promise<{ files: number; workspaceUri: string }> {
        // The actual file contents arrive via a POST from the browser (which can read IndexedDB).
        // This backend stub ensures the workspace directory exists and records active project.
        const wsDir = path.join(this.workspaceRoot(), projectId);
        await fs.mkdir(wsDir, { recursive: true });
        await this.setActiveProjectId(projectId);
        // Count files already present
        let files = 0;
        try {
            const entries = await fs.readdir(wsDir, { recursive: true } as unknown as { recursive: boolean });
            files = (entries as unknown as string[]).length;
        } catch { /* empty */ }
        return { files, workspaceUri: `file://${wsDir}` };
    }

    async exportToIndexedDB(projectId: string): Promise<{ files: number }> {
        const wsDir = path.join(this.workspaceRoot(), projectId);
        let files = 0;
        try {
            const entries = await fs.readdir(wsDir, { recursive: true } as unknown as { recursive: boolean });
            files = (entries as unknown as string[]).length;
        } catch { /* empty */ }
        // Export is driven by the frontend reading the workspace files via FileService and writing to IndexedDB.
        return { files };
    }
}
