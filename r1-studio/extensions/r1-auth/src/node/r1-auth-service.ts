import { injectable } from '@theia/core/shared/inversify';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { R1AuthServiceAPI, R1User } from '../common/r1-auth-protocol';

/**
 * Backend auth service — verifies the Supabase session forwarded via
 * Authorization header or cookie (when Theia is proxied same-origin).
 * Uses existing R1 University Supabase project; never creates a second auth.
 */
@injectable()
export class R1AuthServiceImpl implements R1AuthServiceAPI {

    private supabase(): SupabaseClient | null {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
        const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
        if (!url || !key) return null;
        return createClient(url, key, { auth: { persistSession: false } });
    }

    async getCurrentUser(): Promise<R1User | null> {
        const client = this.supabase();
        if (!client) return null;
        // In web mode, Theia backend receives the request with the user's cookie
        // via the Next.js proxy (src/app/api/studio/theia-proxy). For direct browser
        // access, fall back to anon (no user) — the frontend will redirect to login.
        try {
            const { data: { user } } = await client.auth.getUser();
            if (!user) return null;
            let roles: string[] | null = null;
            try { const r = await client.rpc('get_my_roles'); roles = r.data as string[] | null; } catch { roles = []; }
            let profile: { display_name?: string; avatar_url?: string } | null = null;
            try { const p = await client.from('profiles').select('display_name, avatar_url').eq('id', user.id).maybeSingle(); profile = p.data as { display_name?: string; avatar_url?: string } | null; } catch { profile = null; }
            return {
                id: user.id,
                email: user.email ?? null,
                displayName: (profile as { display_name?: string } | null)?.display_name ?? user.email ?? null,
                avatarUrl: (profile as { avatar_url?: string } | null)?.avatar_url ?? null,
                roles: Array.isArray(roles) ? roles.map(String) : []
            };
        } catch {
            return null;
        }
    }

    async getAccessToken(): Promise<string | null> {
        const client = this.supabase();
        if (!client) return null;
        try {
            const { data } = await client.auth.getSession();
            return data.session?.access_token ?? null;
        } catch {
            return null;
        }
    }

    onUserChanged(callback: (user: R1User | null) => void): { dispose(): void } {
        // Polling fallback — Supabase Realtime would be overkill for this service.
        let disposed = false;
        const interval = setInterval(async () => {
            if (disposed) return;
            const user = await this.getCurrentUser().catch(() => null);
            callback(user);
        }, 30_000);
        return { dispose: () => { disposed = true; clearInterval(interval); } };
    }
}
