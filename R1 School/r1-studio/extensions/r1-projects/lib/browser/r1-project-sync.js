"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.R1ProjectSyncService = void 0;
const inversify_1 = require("@theia/core/shared/inversify");
const r1_projects_protocol_1 = require("../common/r1-projects-protocol");
/**
 * Bridges Theia workspace <-> R1 University IndexedDB.
 * The legacy studio stored projects in IndexedDB (r1-studio DB, idb).
 * This service can hydrate a Theia workspace from that store and export back,
 * so users do not lose existing projects when migrating to Theia.
 */
let R1ProjectSyncService = class R1ProjectSyncService {
    /**
     * Called on workbench startup: if there is an active R1 project but no
     * Theia workspace open, import it.
     */
    async syncOnStartup() {
        try {
            const activeId = await this.projects.getActiveProjectId().catch(() => null);
            if (!activeId)
                return;
            // Check if we are already inside a workspace that corresponds to this project
            // (the backend ensures workspace dir is /home/theia/workspace/<projectId>)
            const wsUri = window.theiaWorkspaceUri;
            if (wsUri && wsUri.includes(activeId))
                return;
            await this.projects.importFromIndexedDB(activeId);
            console.info('[r1-projects] imported IndexedDB project', activeId);
        }
        catch (e) {
            console.warn('[r1-projects] syncOnStartup failed', e);
        }
    }
    /**
     * Reads r1-studio IndexedDB directly from the browser (same origin as R1 University).
     * Used when the backend import is unavailable (e.g. browser-only Theia).
     */
    async readIndexedDBProjects() {
        try {
            const { openDB } = await Promise.resolve().then(() => __importStar(require('idb')));
            const db = await openDB('r1-studio', 1);
            if (!db.objectStoreNames.contains('projects'))
                return [];
            const projects = await db.getAll('projects');
            return projects.map(p => ({ id: p.id, name: p.name }));
        }
        catch (_a) {
            return [];
        }
    }
};
exports.R1ProjectSyncService = R1ProjectSyncService;
__decorate([
    (0, inversify_1.inject)(r1_projects_protocol_1.R1ProjectsService),
    __metadata("design:type", typeof (_a = typeof r1_projects_protocol_1.R1ProjectsService !== "undefined" && r1_projects_protocol_1.R1ProjectsService) === "function" ? _a : Object)
], R1ProjectSyncService.prototype, "projects", void 0);
exports.R1ProjectSyncService = R1ProjectSyncService = __decorate([
    (0, inversify_1.injectable)()
], R1ProjectSyncService);
//# sourceMappingURL=r1-project-sync.js.map