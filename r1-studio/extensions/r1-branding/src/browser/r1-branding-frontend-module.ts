/**
 * R1 Studio — Branding Frontend Module
 *
 * Replaces visible Theia branding with R1 Studio identity.
 * Respects EPL-2.0: does NOT remove attribution in LICENSE/NOTICE; only
 * changes product-facing UI (title, favicon, about dialog, welcome).
 *
 * Legal: Eclipse Theia is EPL-2.0 licensed. This module does NOT claim
 * ownership of Theia and retains upstream NOTICE.
 */

import { ContainerModule } from '@theia/core/shared/inversify';
import { FrontendApplicationContribution } from '@theia/core/lib/browser';
import { R1BrandingContribution } from './r1-branding-contribution';
import { R1ThemeContribution } from './r1-theme-contribution';

export default new ContainerModule(bind => {
    bind(R1BrandingContribution).toSelf().inSingletonScope();
    bind(FrontendApplicationContribution).toService(R1BrandingContribution);
    bind(R1ThemeContribution).toSelf().inSingletonScope();
    bind(FrontendApplicationContribution).toService(R1ThemeContribution);
});
