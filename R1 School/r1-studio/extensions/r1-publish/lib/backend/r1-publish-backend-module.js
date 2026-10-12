"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const inversify_1 = require("@theia/core/shared/inversify");
const handler_1 = require("@theia/core/lib/common/messaging/handler");
const r1_publish_protocol_1 = require("../common/r1-publish-protocol");
const r1_publish_service_1 = require("./r1-publish-service");
exports.default = new inversify_1.ContainerModule(bind => {
    bind(r1_publish_service_1.R1PublishServiceImpl).toSelf().inSingletonScope();
    bind(r1_publish_protocol_1.R1PublishService).toService(r1_publish_service_1.R1PublishServiceImpl);
    bind(handler_1.ConnectionHandler).toDynamicValue(ctx => new handler_1.RpcConnectionHandler(r1_publish_protocol_1.R1PublishServicePath, () => ctx.container.get(r1_publish_protocol_1.R1PublishService))).inSingletonScope();
});
//# sourceMappingURL=r1-publish-backend-module.js.map