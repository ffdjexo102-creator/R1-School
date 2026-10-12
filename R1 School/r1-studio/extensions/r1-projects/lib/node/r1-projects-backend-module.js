"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const inversify_1 = require("@theia/core/shared/inversify");
const handler_1 = require("@theia/core/lib/common/messaging/handler");
const r1_projects_protocol_1 = require("../common/r1-projects-protocol");
const r1_projects_service_1 = require("./r1-projects-service");
exports.default = new inversify_1.ContainerModule(bind => {
    bind(r1_projects_service_1.R1ProjectsServiceImpl).toSelf().inSingletonScope();
    bind(r1_projects_protocol_1.R1ProjectsService).toService(r1_projects_service_1.R1ProjectsServiceImpl);
    bind(handler_1.ConnectionHandler).toDynamicValue(ctx => new handler_1.RpcConnectionHandler(r1_projects_protocol_1.R1ProjectsServicePath, () => ctx.container.get(r1_projects_protocol_1.R1ProjectsService))).inSingletonScope();
});
//# sourceMappingURL=r1-projects-backend-module.js.map