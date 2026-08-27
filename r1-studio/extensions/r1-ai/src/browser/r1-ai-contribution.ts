import { injectable, inject } from '@theia/core/shared/inversify';
import { FrontendApplicationContribution } from '@theia/core/lib/browser';
import { Command, CommandRegistry } from '@theia/core/lib/common/command';
import { MenuModelRegistry, CommonMenus } from '@theia/core/lib/common/menu';
import { EditorManager } from '@theia/editor/lib/browser/editor-manager';

export namespace R1AiCommands {
    export const EXPLAIN_SELECTION: Command = { id: 'r1.ai.explainSelection', label: 'R1 AI: Explain Selection' };
    export const FIX_SELECTION: Command = { id: 'r1.ai.fixSelection', label: 'R1 AI: Fix Selection' };
    export const OPEN_CHAT: Command = { id: 'r1.ai.openChat', label: 'R1 AI: Open Chat' };
}

/**
 * AI contribution — extension point for future R1 AI coding features.
 * First rebuild: stable IDE first, AI as proper extension (not a hack in editor UI).
 * Delegates to existing R1 University /api/studio/ai/chat (no new AI system invented).
 */
@injectable()
export class R1AiContribution implements FrontendApplicationContribution {

    @inject(EditorManager) protected readonly editors: EditorManager;

    registerCommands(registry: CommandRegistry): void {
        registry.registerCommand(R1AiCommands.EXPLAIN_SELECTION, {
            execute: async () => {
                const editor = this.editors.activeEditor;
                const selection = editor?.editor.document.getText(editor.editor.selection) ?? '';
                if (!selection.trim()) return;
                window.dispatchEvent(new CustomEvent('r1:ai-explain', { detail: { code: selection } }));
            }
        });
        registry.registerCommand(R1AiCommands.FIX_SELECTION, {
            execute: async () => {
                const editor = this.editors.activeEditor;
                const selection = editor?.editor.document.getText(editor.editor.selection) ?? '';
                if (!selection.trim()) return;
                window.dispatchEvent(new CustomEvent('r1:ai-fix', { detail: { code: selection } }));
            }
        });
        registry.registerCommand(R1AiCommands.OPEN_CHAT, {
            execute: () => window.dispatchEvent(new CustomEvent('r1:ai-open-chat'))
        });
    }

    registerMenus(menus: MenuModelRegistry): void {
        menus.registerMenuAction(CommonMenus.EDIT, { commandId: R1AiCommands.EXPLAIN_SELECTION.id, label: 'R1 AI: Explain', order: 'a1' });
        menus.registerMenuAction(CommonMenus.EDIT, { commandId: R1AiCommands.FIX_SELECTION.id, label: 'R1 AI: Fix', order: 'a2' });
        menus.registerMenuAction(CommonMenus.VIEW, { commandId: R1AiCommands.OPEN_CHAT.id, label: 'R1 AI Chat', order: 'a3' });
    }
}
