import { injectable, inject } from '@theia/core/shared/inversify';
import { FrontendApplicationContribution, StatusBar, StatusBarAlignment } from '@theia/core/lib/browser';
import { R1AuthService } from '../common/r1-auth-protocol';

@injectable()
export class R1AuthStatusContribution implements FrontendApplicationContribution {
    @inject(R1AuthService) protected readonly auth!: R1AuthService;
    @inject(StatusBar) protected readonly statusBar!: StatusBar;

    async onStart(): Promise<void> {
        const user = await this.auth.getCurrentUser().catch(() => null);
        if (!user) return;
        this.statusBar.setElement('r1-auth-status', {
            alignment: StatusBarAlignment.RIGHT,
            priority: 100,
            text: `$(account) ${user.displayName ?? user.email ?? 'R1 User'}`,
            tooltip: 'R1 University account — click to open profile',
            command: 'r1.auth.openProfile'
        });
    }
}
