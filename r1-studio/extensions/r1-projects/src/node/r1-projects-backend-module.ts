import { ContainerModule } from '@theia/core/shared/inversify';
import { ConnectionHandler } from '@theia/core/lib/common/messaging/handler';
import { RpcConnectionHandler } from '@theia/core/lib/common/messaging/proxy-factory';
import { R1ProjectsService, R1ProjectsServicePath } from '../common/r1-projects-protocol';
import { R1ProjectsServiceImpl } from './r1-projects-service';

export default new ContainerModule(bind => {
    bind(R1ProjectsServiceImpl).toSelf().inSingletonScope();
    bind(R1ProjectsService).toService(R1ProjectsServiceImpl);
    bind(ConnectionHandler).toDynamicValue(ctx =>
        new RpcConnectionHandler(R1ProjectsServicePath, () => ctx.container.get(R1ProjectsService))
    ).inSingletonScope();
});
