/**
 * R1 Projects — protocol shared between browser and node.
 * Project source remains compatible with the legacy IndexedDB store (r1-studio DB)
 * so existing user projects import seamlessly into Theia.
 */
export declare const R1ProjectsServicePath = "/services/r1-projects";
export declare const R1ProjectsService: unique symbol;
export interface R1ProjectMeta {
    id: string;
    name: string;
    type: 'web';
    description?: string;
    createdAt: number;
    updatedAt: number;
}
export interface R1ProjectsServiceAPI {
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
