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
exports.R1PublishFrontendContribution = exports.R1PublishCommands = void 0;
const inversify_1 = require("@theia/core/shared/inversify");
const menu_1 = require("@theia/core/lib/common/menu");
const message_service_1 = require("@theia/core/lib/common/message-service");
const workspace_service_1 = require("@theia/workspace/lib/browser/workspace-service");
const file_service_1 = require("@theia/filesystem/lib/browser/file-service");
const r1_publish_protocol_1 = require("../common/r1-publish-protocol");
var R1PublishCommands;
(function (R1PublishCommands) {
    R1PublishCommands.PUBLISH = { id: 'r1.publish', label: 'R1: Publish to Firebase Hosting' };
})(R1PublishCommands || (exports.R1PublishCommands = R1PublishCommands = {}));
let R1PublishFrontendContribution = class R1PublishFrontendContribution {
    registerCommands(registry) {
        registry.registerCommand(R1PublishCommands.PUBLISH, {
            execute: async () => {
                var _a, _b, _c;
                const roots = this.workspaces.tryGetRoots();
                if (!roots.length) {
                    this.messages.warn('Open a folder first.');
                    return;
                }
                const uri = roots[0].resource.toString();
                const name = (_a = roots[0].resource.path.name) !== null && _a !== void 0 ? _a : 'r1-site';
                this.messages.info('Publishing to R1 / Firebase Hosting…');
                try {
                    const result = await this.publishService.publish(uri, name);
                    if (result.ok && result.url) {
                        this.messages.info(`Published ✓ ${result.url}`);
                        window.open(result.url, '_blank');
                    }
                    else {
                        this.messages.error(`Publish failed [${(_b = result.stage) !== null && _b !== void 0 ? _b : 'unknown'}]: ${(_c = result.error) !== null && _c !== void 0 ? _c : 'unknown error'}`);
                    }
                }
                catch (e) {
                    this.messages.error(`Publish failed: ${e instanceof Error ? e.message : String(e)}`);
                }
            }
        });
    }
    registerMenus(menus) {
        menus.registerMenuAction(menu_1.CommonMenus.FILE, {
            commandId: R1PublishCommands.PUBLISH.id,
            label: 'Publish…',
            order: 'z1'
        });
    }
};
exports.R1PublishFrontendContribution = R1PublishFrontendContribution;
__decorate([
    (0, inversify_1.inject)(r1_publish_protocol_1.R1PublishService),
    __metadata("design:type", typeof (_a = typeof r1_publish_protocol_1.R1PublishService !== "undefined" && r1_publish_protocol_1.R1PublishService) === "function" ? _a : Object)
], R1PublishFrontendContribution.prototype, "publishService", void 0);
__decorate([
    (0, inversify_1.inject)(message_service_1.MessageService),
    __metadata("design:type", message_service_1.MessageService)
], R1PublishFrontendContribution.prototype, "messages", void 0);
__decorate([
    (0, inversify_1.inject)(workspace_service_1.WorkspaceService),
    __metadata("design:type", workspace_service_1.WorkspaceService)
], R1PublishFrontendContribution.prototype, "workspaces", void 0);
__decorate([
    (0, inversify_1.inject)(file_service_1.FileService),
    __metadata("design:type", file_service_1.FileService)
], R1PublishFrontendContribution.prototype, "fileService", void 0);
exports.R1PublishFrontendContribution = R1PublishFrontendContribution = __decorate([
    (0, inversify_1.injectable)()
], R1PublishFrontendContribution);
//# sourceMappingURL=r1-publish-frontend-contribution.js.map