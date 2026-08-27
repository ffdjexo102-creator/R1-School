import { ContainerModule } from '@theia/core/shared/inversify';
import { ConnectionHandler, RpcConnectionHandler } from '@theia/core/lib/common/messaging/handler';
import { R1PublishService, R1PublishServicePath } from '../common/r1-publish-protocol';
import { R1PublishServiceImpl } from './r1-publish-service';

export default new ContainerModule(bind => {
    bind(R1PublishServiceImpl).toSelf().inSingletonScope();
    bind(R1PublishService).toService(R1PublishServiceImpl);
    bind(ConnectionHandler).toDynamicValue(ctx =>
        new RpcConnectionHandler(R1PublishServicePath, () => ctx.container.get(R1PublishService))
    ).inSingletonScope();
});
