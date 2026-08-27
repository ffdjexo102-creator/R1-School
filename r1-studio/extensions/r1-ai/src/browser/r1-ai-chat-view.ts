import { injectable } from '@theia/core/shared/inversify';
import { FrontendApplicationContribution, AbstractViewContribution, Widget } from '@theia/core/lib/browser';
import { MessageService } from '@theia/core/lib/common/message-service';
import { inject } from '@theia/core/shared/inversify';

/**
 * Minimal AI Chat view — embedded in Theia's side panel.
 * Calls R1 University /api/studio/ai/chat with the user's Supabase token
 * forwarded by the hosting page (no duplicate auth).
 */
@injectable()
export class R1AiChatViewContribution extends AbstractViewContribution<Widget> implements FrontendApplicationContribution {

    @inject(MessageService) protected readonly messages: MessageService;

    constructor() {
        super({
            widgetId: 'r1-ai-chat',
            widgetName: 'R1 AI Chat',
            defaultWidgetOptions: { area: 'right', rank: 400 },
            toggleCommandId: 'r1.ai.openChat',
            toggleMenuPath: ['view', 'r1-ai-chat']
        });
    }

    async openView(): Promise<Widget> {
        const widget = await super.openView({ activate: true, reveal: true });
        return widget;
    }

    protected createViewWidget(): Widget {
        const widget = new Widget();
        widget.id = 'r1-ai-chat';
        widget.title.label = 'R1 AI Chat';
        widget.title.iconClass = 'codicon codicon-comment-discussion';
        widget.node.innerHTML = `
            <div style="display:flex;flex-direction:column;height:100%;padding:8px;gap:8px;">
                <div id="r1-ai-messages" style="flex:1;overflow:auto;font-size:12px;color:var(--theia-ui-font-color1)"></div>
                <div style="display:flex;gap:6px;">
                    <input id="r1-ai-input" placeholder="Ask R1 AI… (uses your R1 University AI key)" style="flex:1;padding:6px 8px;border:1px solid var(--theia-border-color1);border-radius:6px;background:var(--theia-layout-color2);color:var(--theia-ui-font-color1)"/>
                    <button id="r1-ai-send" style="padding:6px 12px;border-radius:6px;background:var(--theia-accent-color1);color:white;border:none;cursor:pointer">Send</button>
                </div>
                <div style="font-size:10px;color:var(--theia-ui-font-color2)">Powered by your R1 University Gemini key. No new AI system created — delegates to /api/studio/ai/chat.</div>
            </div>
        `;
        const input = widget.node.querySelector('#r1-ai-input') as HTMLInputElement;
        const btn = widget.node.querySelector('#r1-ai-send') as HTMLButtonElement;
        const log = widget.node.querySelector('#r1-ai-messages') as HTMLDivElement;

        const send = async () => {
            const text = input.value.trim();
            if (!text) return;
            input.value = '';
            log.innerHTML += `<div style="margin:6px 0;padding:6px 8px;background:var(--theia-layout-color1);border-radius:6px"><b>You:</b> ${escapeHtml(text)}</div>`;
            log.scrollTop = log.scrollHeight;
            try {
                const res = await fetch('/api/studio/ai/chat', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ messages: [{ role: 'user', content: text }] })
                });
                const json = await res.json().catch(() => ({})) as Record<string, unknown>;
                const reply = String(json.reply ?? json.content ?? json.error ?? 'No reply');
                log.innerHTML += `<div style="margin:6px 0;padding:6px 8px;background:var(--theia-layout-color2);border-radius:6px"><b>R1 AI:</b> ${escapeHtml(reply)}</div>`;
            } catch (e) {
                log.innerHTML += `<div style="color:var(--theia-error-color1)">Error: ${escapeHtml(e instanceof Error ? e.message : String(e))}</div>`;
            }
            log.scrollTop = log.scrollHeight;
        };
        btn.addEventListener('click', () => void send());
        input.addEventListener('keydown', e => { if (e.key === 'Enter') void send(); });
        return widget;
    }
}

function escapeHtml(s: string): string {
    return s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
}
