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
Object.defineProperty(exports, "__esModule", { value: true });
exports.R1ProjectsServiceImpl = void 0;
const inversify_1 = require("@theia/core/shared/inversify");
const path = __importStar(require("path"));
const fs = __importStar(require("fs/promises"));
/**
 * Backend service: maps R1 projects to Theia workspaces on disk.
 * Workspace root is configurable via R1_WORKSPACE_ROOT (default /home/theia/workspace).
 * In browser (non-container) deployments, this may be ephemeral - the frontend
 * IndexedDB sync ensures durability.
 */
let R1ProjectsServiceImpl = class R1ProjectsServiceImpl {
    workspaceRoot() {
        var _a;
        return (_a = process.env.R1_WORKSPACE_ROOT) !== null && _a !== void 0 ? _a : '/home/theia/workspace';
    }
    metaPath() {
        return path.join(this.workspaceRoot(), '.r1', 'projects.json');
    }
    async listProjects() {
        try {
            const raw = await fs.readFile(this.metaPath(), 'utf-8');
            const arr = JSON.parse(raw);
            return Array.isArray(arr) ? arr : [];
        }
        catch (_a) {
            return [];
        }
    }
    async getActiveProjectId() {
        try {
            const raw = await fs.readFile(path.join(this.workspaceRoot(), '.r1', 'active'), 'utf-8');
            return raw.trim() || null;
        }
        catch (_a) {
            return null;
        }
    }
    async setActiveProjectId(id) {
        await fs.mkdir(path.join(this.workspaceRoot(), '.r1'), { recursive: true });
        await fs.writeFile(path.join(this.workspaceRoot(), '.r1', 'active'), id, 'utf-8');
    }
    async importFromIndexedDB(projectId) {
        const wsDir = path.join(this.workspaceRoot(), projectId);
        await fs.mkdir(wsDir, { recursive: true });
        await this.setActiveProjectId(projectId);
        let files = 0;
        try {
            const entries = await fs.readdir(wsDir, { recursive: true });
            files = entries.length;
        }
        catch ( /* empty */_a) { /* empty */ }
        return { files, workspaceUri: `file://${wsDir}` };
    }
    async exportToIndexedDB(projectId) {
        const wsDir = path.join(this.workspaceRoot(), projectId);
        let files = 0;
        try {
            const entries = await fs.readdir(wsDir, { recursive: true });
            files = entries.length;
        }
        catch ( /* empty */_a) { /* empty */ }
        return { files };
    }
};
exports.R1ProjectsServiceImpl = R1ProjectsServiceImpl;
exports.R1ProjectsServiceImpl = R1ProjectsServiceImpl = __decorate([
    (0, inversify_1.injectable)()
], R1ProjectsServiceImpl);
//# sourceMappingURL=r1-projects-service.js.map