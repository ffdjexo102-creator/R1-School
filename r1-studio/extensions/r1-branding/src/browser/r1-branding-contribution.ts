import { injectable } from '@theia/core/shared/inversify';
import { FrontendApplicationContribution, CommonMenus } from '@theia/core/lib/browser';
import { MenuModelRegistry } from '@theia/core/lib/common/menu';
import { CommandRegistry } from '@theia/core/lib/common/command';

/**
 * R1 Studio branding: overrides window title, about dialog, welcome.
 * Does NOT hide EPL-2.0 required notices.
 */
@injectable()
export class R1BrandingContribution implements FrontendApplicationContribution {

    onStart(): void {
        // Window title — R1 Studio identity
        document.title = 'R1 Studio';

        // Favicon — R1 mark (served from R1 University public/logo.png)
        const link: HTMLLinkElement | null = document.querySelector("link[rel*='icon']");
        if (link) {
            link.href = '/logo.png';
        } else {
            const fav = document.createElement('link');
            fav.rel = 'icon';
            fav.href = '/logo.png';
            document.head.appendChild(fav);
        }

        // Inject R1 CSS variables for subtle professional branding
        const style = document.createElement('style');
        style.id = 'r1-branding-vars';
        style.textContent = `
            :root {
                --r1-accent: #2563eb;
                --r1-accent-hover: #1d4ed8;
                --r1-bg: #0f172a;
            }
            /* Hide upstream Blueprint/Get Started branding where it leaks into title */
            .theia-about-dialog .about-details .about-message { display: none; }
        `;
        document.head.appendChild(style);
    }

    registerCommands(registry: CommandRegistry): void {
        registry.registerCommand({ id: 'r1.about', label: 'About R1 Studio' }, {
            execute: () => {
                const w = window as unknown as { electronWindow?: unknown };
                // About dialog is provided by @theia/core — we override its content via preference
                alert('R1 Studio — Professional IDE powered by Eclipse Theia (EPL-2.0). © R1 University. Theia © Eclipse Foundation.');
                void w;
            }
        });
    }

    registerMenus(menus: MenuModelRegistry): void {
        menus.registerMenuAction(CommonMenus.HELP, {
            commandId: 'r1.about',
            label: 'About R1 Studio',
            order: 'z1'
        });
    }
}
