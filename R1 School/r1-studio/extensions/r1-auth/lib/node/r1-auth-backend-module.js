"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const inversify_1 = require("@theia/core/shared/inversify");
const handler_1 = require("@theia/core/lib/common/messaging/handler");
const r1_auth_protocol_1 = require("../common/r1-auth-protocol");
const r1_auth_service_1 = require("./r1-auth-service");
exports.default = new inversify_1.ContainerModule(bind => {
    bind(r1_auth_service_1.R1AuthServiceImpl).toSelf().inSingletonScope();
    bind(r1_auth_protocol_1.R1AuthService).toService(r1_auth_service_1.R1AuthServiceImpl);
    bind(handler_1.ConnectionHandler).toDynamicValue(ctx => new handler_1.RpcConnectionHandler(r1_auth_protocol_1.R1AuthServicePath, () => ctx.container.get(r1_auth_protocol_1.R1AuthService))).inSingletonScope();
});
//# sourceMappingURL=r1-auth-backend-module.js.map