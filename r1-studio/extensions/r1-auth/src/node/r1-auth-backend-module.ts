import { ContainerModule } from '@theia/core/shared/inversify';
import { ConnectionHandler } from '@theia/core/lib/common/messaging/handler';
import { RpcConnectionHandler } from '@theia/core/lib/common/messaging/proxy-factory';
import { R1AuthService, R1AuthServicePath } from '../common/r1-auth-protocol';
import { R1AuthServiceImpl } from './r1-auth-service';

export default new ContainerModule(bind => {
    bind(R1AuthServiceImpl).toSelf().inSingletonScope();
    bind(R1AuthService).toService(R1AuthServiceImpl);
    bind(ConnectionHandler).toDynamicValue(ctx =>
        new RpcConnectionHandler(R1AuthServicePath, () => ctx.container.get(R1AuthService))
    ).inSingletonScope();
});
