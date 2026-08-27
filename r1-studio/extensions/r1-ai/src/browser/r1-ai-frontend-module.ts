import { ContainerModule } from '@theia/core/shared/inversify';
import { FrontendApplicationContribution } from '@theia/core/lib/browser';
import { R1AiContribution } from './r1-ai-contribution';
import { R1AiChatViewContribution } from './r1-ai-chat-view';

export default new ContainerModule(bind => {
    bind(R1AiContribution).toSelf().inSingletonScope();
    bind(FrontendApplicationContribution).toService(R1AiContribution);
    bind(R1AiChatViewContribution).toSelf().inSingletonScope();
    bind(FrontendApplicationContribution).toService(R1AiChatViewContribution);
});
