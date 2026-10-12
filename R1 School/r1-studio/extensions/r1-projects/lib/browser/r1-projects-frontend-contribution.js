"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.R1ProjectsFrontendContribution = exports.R1ProjectCommands = void 0;
const inversify_1 = require("@theia/core/shared/inversify");
const menu_1 = require("@theia/core/lib/common/menu");
const message_service_1 = require("@theia/core/lib/common/message-service");
const r1_project_sync_1 = require("./r1-project-sync");
const r1_projects_protocol_1 = require("../common/r1-projects-protocol");
var R1ProjectCommands;
(function (R1ProjectCommands) {
    R1ProjectCommands.IMPORT_FROM_R1 = { id: 'r1.projects.importFromIndexedDB', label: 'R1: Import Project from R1 University' };
    R1ProjectCommands.EXPORT_TO_R1 = { id: 'r1.projects.exportToIndexedDB', label: 'R1: Export Workspace to R1 University' };
    R1ProjectCommands.OPEN_R1_DASHBOARD = { id: 'r1.projects.openDashboard', label: 'R1: Back to R1 University' };
})(R1ProjectCommands || (exports.R1ProjectCommands = R1ProjectCommands = {}));
let R1ProjectsFrontendContribution = class R1ProjectsFrontendContribution {
    async onStart() {
        await this.sync.syncOnStartup();
    }
    registerCommands(registry) {
        registry.registerCommand(R1ProjectCommands.IMPORT_FROM_R1, {
            execute: async () => {
                const available = await this.sync.readIndexedDBProjects();
                if (available.length === 0) {
                    this.messages.info('No R1 University projects found in local storage.');
                    return;
                }
                // For now import the most recent; a QuickPick could be added later
                const latest = available[0];
                const result = await this.projects.importFromIndexedDB(latest.id);
                this.messages.info(`Imported "${latest.name}" — ${result.files} files to ${result.workspaceUri}`);
            }
        });
        registry.registerCommand(R1ProjectCommands.EXPORT_TO_R1, {
            execute: async () => {
                const id = await this.projects.getActiveProjectId();
                if (!id) {
                    this.messages.warn('No active R1 project.');
                    return;
                }
                const r = await this.projects.exportToIndexedDB(id);
                this.messages.info(`Exported ${r.files} files to R1 University local storage.`);
            }
        });
        registry.registerCommand(R1ProjectCommands.OPEN_R1_DASHBOARD, {
            execute: () => { window.location.href = '/dashboard'; }
        });
    }
    registerMenus(menus) {
        menus.registerMenuAction(menu_1.CommonMenus.FILE, { commandId: R1ProjectCommands.IMPORT_FROM_R1.id, label: 'Import from R1 University', order: 'a1' });
        menus.registerMenuAction(menu_1.CommonMenus.FILE, { commandId: R1ProjectCommands.EXPORT_TO_R1.id, label: 'Export to R1 University', order: 'a2' });
        menus.registerMenuAction(menu_1.CommonMenus.FILE, { commandId: R1ProjectCommands.OPEN_R1_DASHBOARD.id, label: 'Back to R1 University', order: 'z9' });
    }
};
exports.R1ProjectsFrontendContribution = R1ProjectsFrontendContribution;
__decorate([
    (0, inversify_1.inject)(r1_project_sync_1.R1ProjectSyncService),
    __metadata("design:type", r1_project_sync_1.R1ProjectSyncService)
], R1ProjectsFrontendContribution.prototype, "sync", void 0);
__decorate([
    (0, inversify_1.inject)(r1_projects_protocol_1.R1ProjectsService),
    __metadata("design:type", typeof (_a = typeof r1_projects_protocol_1.R1ProjectsService !== "undefined" && r1_projects_protocol_1.R1ProjectsService) === "function" ? _a : Object)
], R1ProjectsFrontendContribution.prototype, "projects", void 0);
__decorate([
    (0, inversify_1.inject)(message_service_1.MessageService),
    __metadata("design:type", message_service_1.MessageService)
], R1ProjectsFrontendContribution.prototype, "messages", void 0);
exports.R1ProjectsFrontendContribution = R1ProjectsFrontendContribution = __decorate([
    (0, inversify_1.injectable)()
], R1ProjectsFrontendContribution);
//# sourceMappingURL=r1-projects-frontend-contribution.js.map