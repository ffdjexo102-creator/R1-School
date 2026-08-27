import { ContainerModule } from '@theia/core/shared/inversify';
import { FrontendApplicationContribution } from '@theia/core/lib/browser';
import { R1ProjectsFrontendContribution } from './r1-projects-frontend-contribution';
import { R1ProjectsService, R1ProjectsServicePath } from '../common/r1-projects-protocol';
import { WebSocketConnectionProvider } from '@theia/core/lib/browser/messaging/ws-connection-provider';
import { R1ProjectSyncService } from './r1-project-sync';

export default new ContainerModule(bind => {
    bind(R1ProjectsService).toDynamicValue(ctx => {
        const provider = ctx.container.get(WebSocketConnectionProvider);
        return provider.createProxy<R1ProjectsService>(R1ProjectsServicePath);
    }).inSingletonScope();

    bind(R1ProjectSyncService).toSelf().inSingletonScope();
    bind(R1ProjectsFrontendContribution).toSelf().inSingletonScope();
    bind(FrontendApplicationContribution).toService(R1ProjectsFrontendContribution);
});
