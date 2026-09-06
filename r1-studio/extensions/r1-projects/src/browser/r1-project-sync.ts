import { injectable, inject } from '@theia/core/shared/inversify';
import { R1ProjectsService } from '../common/r1-projects-protocol';

/**
 * Bridges Theia workspace <-> R1 University IndexedDB.
 * The legacy studio stored projects in IndexedDB (r1-studio DB, idb).
 * This service can hydrate a Theia workspace from that store and export back,
 * so users do not lose existing projects when migrating to Theia.
 */
@injectable()
export class R1ProjectSyncService {

    @inject(R1ProjectsService) protected readonly projects!: R1ProjectsService;

    /**
     * Called on workbench startup: if there is an active R1 project but no
     * Theia workspace open, import it.
     */
    async syncOnStartup(): Promise<void> {
        try {
            const activeId = await this.projects.getActiveProjectId().catch(() => null);
            if (!activeId) return;
            // Check if we are already inside a workspace that corresponds to this project
            // (the backend ensures workspace dir is /home/theia/workspace/<projectId>)
            const wsUri = (window as unknown as { theiaWorkspaceUri?: string }).theiaWorkspaceUri;
            if (wsUri && wsUri.includes(activeId)) return;
            await this.projects.importFromIndexedDB(activeId);
            console.info('[r1-projects] imported IndexedDB project', activeId);
        } catch (e) {
            console.warn('[r1-projects] syncOnStartup failed', e);
        }
    }

    /**
     * Reads r1-studio IndexedDB directly from the browser (same origin as R1 University).
     * Used when the backend import is unavailable (e.g. browser-only Theia).
     */
    async readIndexedDBProjects(): Promise<Array<{ id: string; name: string }>> {
        try {
            const { openDB } = await import('idb');
            const db = await openDB('r1-studio', 1);
            if (!db.objectStoreNames.contains('projects')) return [];
            const projects = await db.getAll('projects');
            return projects.map(p => ({ id: p.id, name: p.name })) as Array<{ id: string; name: string }>;
        } catch {
            return [];
        }
    }
}
