import { ContainerModule } from '@theia/core/shared/inversify';
import { FrontendApplicationContribution, CommonMenus } from '@theia/core/lib/browser';
import { R1AuthFrontendContribution } from './r1-auth-frontend-contribution';
import { R1AuthService, R1AuthServicePath } from '../common/r1-auth-protocol';
import { WebSocketConnectionProvider } from '@theia/core/lib/browser/messaging/ws-connection-provider';
import { R1AuthStatusContribution } from './r1-auth-status';

export default new ContainerModule(bind => {
    bind(R1AuthService).toDynamicValue(ctx => {
        const provider = ctx.container.get(WebSocketConnectionProvider);
        return provider.createProxy<R1AuthService>(R1AuthServicePath);
    }).inSingletonScope();

    bind(R1AuthFrontendContribution).toSelf().inSingletonScope();
    bind(FrontendApplicationContribution).toService(R1AuthFrontendContribution);

    bind(R1AuthStatusContribution).toSelf().inSingletonScope();
    bind(FrontendApplicationContribution).toService(R1AuthStatusContribution);
});
