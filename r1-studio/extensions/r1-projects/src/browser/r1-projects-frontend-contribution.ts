import { injectable, inject } from '@theia/core/shared/inversify';
import { FrontendApplicationContribution } from '@theia/core/lib/browser';
import { CommandRegistry, Command } from '@theia/core/lib/common/command';
import { MenuModelRegistry } from '@theia/core/lib/common/menu';
import { CommonMenus } from '@theia/core/lib/browser/common-frontend-contribution';
import { MessageService } from '@theia/core/lib/common/message-service';
import { R1ProjectSyncService } from './r1-project-sync';
import { R1ProjectsService } from '../common/r1-projects-protocol';

export namespace R1ProjectCommands {
    export const IMPORT_FROM_R1: Command = { id: 'r1.projects.importFromIndexedDB', label: 'R1: Import Project from R1 University' };
    export const EXPORT_TO_R1: Command = { id: 'r1.projects.exportToIndexedDB', label: 'R1: Export Workspace to R1 University' };
    export const OPEN_R1_DASHBOARD: Command = { id: 'r1.projects.openDashboard', label: 'R1: Back to R1 University' };
}

@injectable()
export class R1ProjectsFrontendContribution implements FrontendApplicationContribution {

    @inject(R1ProjectSyncService) protected readonly sync!: R1ProjectSyncService;
    @inject(R1ProjectsService) protected readonly projects!: R1ProjectsService;
    @inject(MessageService) protected readonly messages!: MessageService;

    async onStart(): Promise<void> {
        await this.sync.syncOnStartup();
    }

    registerCommands(registry: CommandRegistry): void {
        registry.registerCommand(R1ProjectCommands.IMPORT_FROM_R1, {
            execute: async () => {
                const available = await this.sync.readIndexedDBProjects();
                if (available.length === 0) {
                    this.messages.info('No R1 University projects found in local storage.');
                    return;
                }
                // For now import the most recent; a QuickPick could be added later
                const latest = available[0];
                const result = await this.projects.importFromIndexedDB(latest.id);
                this.messages.info(`Imported "${latest.name}" — ${result.files} files to ${result.workspaceUri}`);
            }
        });
        registry.registerCommand(R1ProjectCommands.EXPORT_TO_R1, {
            execute: async () => {
                const id = await this.projects.getActiveProjectId();
                if (!id) { this.messages.warn('No active R1 project.'); return; }
                const r = await this.projects.exportToIndexedDB(id);
                this.messages.info(`Exported ${r.files} files to R1 University local storage.`);
            }
        });
        registry.registerCommand(R1ProjectCommands.OPEN_R1_DASHBOARD, {
            execute: () => { window.location.href = '/dashboard'; }
        });
    }

    registerMenus(menus: MenuModelRegistry): void {
        menus.registerMenuAction(CommonMenus.FILE, { commandId: R1ProjectCommands.IMPORT_FROM_R1.id, label: 'Import from R1 University', order: 'a1' });
        menus.registerMenuAction(CommonMenus.FILE, { commandId: R1ProjectCommands.EXPORT_TO_R1.id, label: 'Export to R1 University', order: 'a2' });
        menus.registerMenuAction(CommonMenus.FILE, { commandId: R1ProjectCommands.OPEN_R1_DASHBOARD.id, label: 'Back to R1 University', order: 'z9' });
    }
}
