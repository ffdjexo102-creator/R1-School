/**
 * R1 Projects — protocol shared between browser and node.
 * Project source remains compatible with the legacy IndexedDB store (r1-studio DB)
 * so existing user projects import seamlessly into Theia.
 */

export const R1ProjectsServicePath = '/services/r1-projects';
export const R1ProjectsService = Symbol('R1ProjectsService');
export interface R1ProjectsService extends R1ProjectsServiceAPI {}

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
    importFromIndexedDB(projectId: string): Promise<{ files: number; workspaceUri: string }>;
    exportToIndexedDB(projectId: string): Promise<{ files: number }>;
}
