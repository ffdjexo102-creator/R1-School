import { injectable } from '@theia/core/shared/inversify';
import { FrontendApplicationContribution } from '@theia/core/lib/browser';

/**
 * R1 Studio theme tokens — subtle professional look, not an AI dashboard.
 * Two themes: r1-dark (default) and r1-light, both derived from Theia dark/light.
 */
@injectable()
export class R1ThemeContribution implements FrontendApplicationContribution {

    onStart(): void {
        const css = `
            /* R1 Studio — theme overrides */
            .theia-dark, :root[data-theme="r1-dark"] {
                --theia-ui-font-family: 'Inter', system-ui, -apple-system, sans-serif;
                --theia-content-font-family: 'JetBrains Mono', 'Cascadia Code', monospace;
                --theia-brand-color: #2563eb;
                --theia-accent-color1: #2563eb;
                --theia-accent-color2: #3b82f6;
                --theia-accent-color3: #1e293b;
                --theia-border-color1: #1e293b;
                --theia-layout-color0: #020617;
                --theia-layout-color1: #0f172a;
                --theia-layout-color2: #1e293b;
                --theia-layout-color3: #334155;
            }
            /* Status bar — R1 accent */
            #theia-statusBar { border-top: 1px solid var(--theia-border-color1); }
            /* Activity bar — tighten to professional IDE density */
            .p-TabBar.theia-app-sides { font-size: 11px; }
        `;
        const el = document.createElement('style');
        el.id = 'r1-theme-overrides';
        el.textContent = css;
        document.head.appendChild(el);
    }
}
