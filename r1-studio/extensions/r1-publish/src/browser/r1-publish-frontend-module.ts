import { ContainerModule } from '@theia/core/shared/inversify';
import { CommandContribution } from '@theia/core/lib/common/command';
import { MenuContribution } from '@theia/core/lib/common/menu';
import { R1PublishFrontendContribution } from './r1-publish-frontend-contribution';
import { R1PublishService, R1PublishServicePath } from '../common/r1-publish-protocol';
import { WebSocketConnectionProvider } from '@theia/core/lib/browser/messaging/ws-connection-provider';

export default new ContainerModule(bind => {
    bind(R1PublishService).toDynamicValue(ctx => {
        const provider = ctx.container.get(WebSocketConnectionProvider);
        return provider.createProxy<R1PublishService>(R1PublishServicePath);
    }).inSingletonScope();
    bind(R1PublishFrontendContribution).toSelf().inSingletonScope();
    bind(CommandContribution).toService(R1PublishFrontendContribution);
    bind(MenuContribution).toService(R1PublishFrontendContribution);
});
