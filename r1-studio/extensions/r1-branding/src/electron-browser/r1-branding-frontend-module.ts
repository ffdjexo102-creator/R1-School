import { ContainerModule } from '@theia/core/shared/inversify';
import { FrontendApplicationContribution } from '@theia/core/lib/browser';
import { R1BrandingContribution } from '../browser/r1-branding-contribution';

export default new ContainerModule(bind => {
    bind(R1BrandingContribution).toSelf().inSingletonScope();
    bind(FrontendApplicationContribution).toService(R1BrandingContribution);
});
