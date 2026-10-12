import { R1ProjectsServiceAPI, R1ProjectMeta } from '../common/r1-projects-protocol';
/**
 * Backend service: maps R1 projects to Theia workspaces on disk.
 * Workspace root is configurable via R1_WORKSPACE_ROOT (default /home/theia/workspace).
 * In browser (non-container) deployments, this may be ephemeral - the frontend
 * IndexedDB sync ensures durability.
 */
export declare class R1ProjectsServiceImpl implements R1ProjectsServiceAPI {
    private workspaceRoot;
    private metaPath;
    listProjects(): Promise<R1ProjectMeta[]>;
    getActiveProjectId(): Promise<string | null>;
    setActiveProjectId(id: string): Promise<void>;
    importFromIndexedDB(projectId: string): Promise<{
        files: number;
        workspaceUri: string;
    }>;
    exportToIndexedDB(projectId: string): Promise<{
        files: number;
    }>;
}
