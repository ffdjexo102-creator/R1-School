"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const inversify_1 = require("@theia/core/shared/inversify");
const browser_1 = require("@theia/core/lib/browser");
const r1_auth_frontend_contribution_1 = require("./r1-auth-frontend-contribution");
const r1_auth_protocol_1 = require("../common/r1-auth-protocol");
const ws_connection_provider_1 = require("@theia/core/lib/browser/messaging/ws-connection-provider");
const r1_auth_status_1 = require("./r1-auth-status");
exports.default = new inversify_1.ContainerModule(bind => {
    bind(r1_auth_protocol_1.R1AuthService).toDynamicValue(ctx => {
        const provider = ctx.container.get(ws_connection_provider_1.WebSocketConnectionProvider);
        return provider.createProxy(r1_auth_protocol_1.R1AuthServicePath);
    }).inSingletonScope();
    bind(r1_auth_frontend_contribution_1.R1AuthFrontendContribution).toSelf().inSingletonScope();
    bind(browser_1.FrontendApplicationContribution).toService(r1_auth_frontend_contribution_1.R1AuthFrontendContribution);
    bind(r1_auth_status_1.R1AuthStatusContribution).toSelf().inSingletonScope();
    bind(browser_1.FrontendApplicationContribution).toService(r1_auth_status_1.R1AuthStatusContribution);
});
//# sourceMappingURL=r1-auth-frontend-module.js.map