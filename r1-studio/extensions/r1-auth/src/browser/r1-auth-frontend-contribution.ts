import { injectable, inject } from '@theia/core/shared/inversify';
import { FrontendApplicationContribution, CommonMenus } from '@theia/core/lib/browser';
import { MenuModelRegistry } from '@theia/core/lib/common/menu';
import { Command, CommandRegistry } from '@theia/core/lib/common/command';
import { MessageService } from '@theia/core/lib/common/message-service';
import { R1AuthService } from '../common/r1-auth-protocol';

export namespace R1AuthCommands {
    export const SIGN_OUT: Command = { id: 'r1.auth.signOut', label: 'R1: Sign Out' };
    export const OPEN_PROFILE: Command = { id: 'r1.auth.openProfile', label: 'R1: Open Profile' };
}

/**
 * R1 Auth frontend: reads Supabase session forwarded by the backend via cookie
 * (same origin when proxied) and exposes user to the workbench. No duplicate login UI.
 */
@injectable()
export class R1AuthFrontendContribution implements FrontendApplicationContribution {

    @inject(R1AuthService) protected readonly auth!: R1AuthService;
    @inject(MessageService) protected readonly messages!: MessageService;

    async onStart(): Promise<void> {
        const user = await this.auth.getCurrentUser().catch(() => null);
        if (!user) {
            // Not authenticated — redirect back to R1 University login (preserve return)
            const next = encodeURIComponent('/studio');
            window.location.href = `/auth/login?next=${next}`;
            return;
        }
        console.info('[r1-auth] authenticated as', user.email);
    }

    registerCommands(registry: CommandRegistry): void {
        registry.registerCommand(R1AuthCommands.SIGN_OUT, {
            execute: () => { window.location.href = '/auth/login'; }
        });
        registry.registerCommand(R1AuthCommands.OPEN_PROFILE, {
            execute: () => { window.open('/profile', '_blank'); }
        });
    }

    registerMenus(menus: MenuModelRegistry): void {
        menus.registerMenuAction(CommonMenus.FILE, {
            commandId: R1AuthCommands.OPEN_PROFILE.id,
            label: 'R1 Profile',
            order: 'z2'
        });
        menus.registerMenuAction(CommonMenus.FILE, {
            commandId: R1AuthCommands.SIGN_OUT.id,
            label: 'Sign Out',
            order: 'z3'
        });
    }
}
