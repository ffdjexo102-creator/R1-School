"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const inversify_1 = require("@theia/core/shared/inversify");
const browser_1 = require("@theia/core/lib/browser");
const r1_publish_frontend_contribution_1 = require("./r1-publish-frontend-contribution");
const r1_publish_protocol_1 = require("../common/r1-publish-protocol");
const ws_connection_provider_1 = require("@theia/core/lib/browser/messaging/ws-connection-provider");
exports.default = new inversify_1.ContainerModule(bind => {
    bind(r1_publish_protocol_1.R1PublishService).toDynamicValue(ctx => {
        const provider = ctx.container.get(ws_connection_provider_1.WebSocketConnectionProvider);
        return provider.createProxy(r1_publish_protocol_1.R1PublishServicePath);
    }).inSingletonScope();
    bind(r1_publish_frontend_contribution_1.R1PublishFrontendContribution).toSelf().inSingletonScope();
    bind(browser_1.FrontendApplicationContribution).toService(r1_publish_frontend_contribution_1.R1PublishFrontendContribution);
});
//# sourceMappingURL=r1-publish-frontend-module.js.map