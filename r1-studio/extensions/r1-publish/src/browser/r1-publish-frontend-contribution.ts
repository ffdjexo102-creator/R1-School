import { injectable, inject } from '@theia/core/shared/inversify';
import { FrontendApplicationContribution } from '@theia/core/lib/browser';
import { Command, CommandContribution, CommandRegistry } from '@theia/core/lib/common/command';
import { MenuContribution, MenuModelRegistry, CommonMenus } from '@theia/core/lib/common/menu';
import { MessageService } from '@theia/core/lib/common/message-service';
import { WorkspaceService } from '@theia/workspace/lib/browser/workspace-service';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { R1PublishService } from '../common/r1-publish-protocol';

export namespace R1PublishCommands {
    export const PUBLISH: Command = { id: 'r1.publish', label: 'R1: Publish to Firebase Hosting' };
}

@injectable()
export class R1PublishFrontendContribution implements FrontendApplicationContribution, CommandContribution, MenuContribution {

    @inject(R1PublishService) protected readonly publishService: R1PublishService;
    @inject(MessageService) protected readonly messages: MessageService;
    @inject(WorkspaceService) protected readonly workspaces: WorkspaceService;
    @inject(FileService) protected readonly fileService: FileService;

    registerCommands(registry: CommandRegistry): void {
        registry.registerCommand(R1PublishCommands.PUBLISH, {
            execute: async () => {
                const roots = this.workspaces.tryGetRoots();
                if (!roots.length) {
                    this.messages.warn('Open a folder first.');
                    return;
                }
                const uri = roots[0].resource.toString();
                const name = roots[0].resource.path.name ?? 'r1-site';
                this.messages.info('Publishing to R1 / Firebase Hosting…');
                try {
                    const result = await this.publishService.publish(uri, name);
                    if (result.ok && result.url) {
                        this.messages.info(`Published ✓ ${result.url}`);
                        window.open(result.url, '_blank');
                    } else {
                        this.messages.error(`Publish failed [${result.stage ?? 'unknown'}]: ${result.error ?? 'unknown error'}`);
                    }
                } catch (e) {
                    this.messages.error(`Publish failed: ${e instanceof Error ? e.message : String(e)}`);
                }
            }
        });
    }

    registerMenus(menus: MenuModelRegistry): void {
        menus.registerMenuAction(CommonMenus.FILE, {
            commandId: R1PublishCommands.PUBLISH.id,
            label: 'Publish…',
            order: 'z1'
        });
    }
}
