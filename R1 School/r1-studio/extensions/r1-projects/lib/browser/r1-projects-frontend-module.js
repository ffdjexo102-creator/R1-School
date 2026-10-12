"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const inversify_1 = require("@theia/core/shared/inversify");
const browser_1 = require("@theia/core/lib/browser");
const r1_projects_frontend_contribution_1 = require("./r1-projects-frontend-contribution");
const r1_projects_protocol_1 = require("../common/r1-projects-protocol");
const ws_connection_provider_1 = require("@theia/core/lib/browser/messaging/ws-connection-provider");
const r1_project_sync_1 = require("./r1-project-sync");
exports.default = new inversify_1.ContainerModule(bind => {
    bind(r1_projects_protocol_1.R1ProjectsService).toDynamicValue(ctx => {
        const provider = ctx.container.get(ws_connection_provider_1.WebSocketConnectionProvider);
        return provider.createProxy(r1_projects_protocol_1.R1ProjectsServicePath);
    }).inSingletonScope();
    bind(r1_project_sync_1.R1ProjectSyncService).toSelf().inSingletonScope();
    bind(r1_projects_frontend_contribution_1.R1ProjectsFrontendContribution).toSelf().inSingletonScope();
    bind(browser_1.FrontendApplicationContribution).toService(r1_projects_frontend_contribution_1.R1ProjectsFrontendContribution);
});
//# sourceMappingURL=r1-projects-frontend-module.js.map