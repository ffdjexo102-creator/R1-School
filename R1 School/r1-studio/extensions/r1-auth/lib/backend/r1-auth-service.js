"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.R1AuthServiceImpl = void 0;
const inversify_1 = require("@theia/core/shared/inversify");
const supabase_js_1 = require("@supabase/supabase-js");
/**
 * Backend auth service — verifies the Supabase session forwarded via
 * Authorization header or cookie (when Theia is proxied same-origin).
 * Uses existing R1 University Supabase project; never creates a second auth.
 */
let R1AuthServiceImpl = class R1AuthServiceImpl {
    supabase() {
        var _a, _b;
        const url = (_a = process.env.NEXT_PUBLIC_SUPABASE_URL) !== null && _a !== void 0 ? _a : process.env.SUPABASE_URL;
        const key = (_b = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) !== null && _b !== void 0 ? _b : process.env.SUPABASE_ANON_KEY;
        if (!url || !key)
            return null;
        return (0, supabase_js_1.createClient)(url, key, { auth: { persistSession: false } });
    }
    async getCurrentUser() {
        var _a, _b, _c, _d;
        const client = this.supabase();
        if (!client)
            return null;
        // In web mode, Theia backend receives the request with the user's cookie
        // via the Next.js proxy (src/app/api/studio/theia-proxy). For direct browser
        // access, fall back to anon (no user) — the frontend will redirect to login.
        try {
            const { data: { user } } = await client.auth.getUser();
            if (!user)
                return null;
            const { data: roles } = await client.rpc('get_my_roles').catch(() => ({ data: [] }));
            const { data: profile } = await client.from('profiles').select('display_name, avatar_url').eq('id', user.id).maybeSingle().catch(() => ({ data: null }));
            return {
                id: user.id,
                email: (_a = user.email) !== null && _a !== void 0 ? _a : null,
                displayName: (_c = (_b = profile === null || profile === void 0 ? void 0 : profile.display_name) !== null && _b !== void 0 ? _b : user.email) !== null && _c !== void 0 ? _c : null,
                avatarUrl: (_d = profile === null || profile === void 0 ? void 0 : profile.avatar_url) !== null && _d !== void 0 ? _d : null,
                roles: Array.isArray(roles) ? roles.map(String) : []
            };
        }
        catch (_e) {
            return null;
        }
    }
    async getAccessToken() {
        var _a, _b;
        const client = this.supabase();
        if (!client)
            return null;
        try {
            const { data } = await client.auth.getSession();
            return (_b = (_a = data.session) === null || _a === void 0 ? void 0 : _a.access_token) !== null && _b !== void 0 ? _b : null;
        }
        catch (_c) {
            return null;
        }
    }
    onUserChanged(callback) {
        // Polling fallback — Supabase Realtime would be overkill for this service.
        let disposed = false;
        const interval = setInterval(async () => {
            if (disposed)
                return;
            const user = await this.getCurrentUser().catch(() => null);
            callback(user);
        }, 30000);
        return { dispose: () => { disposed = true; clearInterval(interval); } };
    }
};
exports.R1AuthServiceImpl = R1AuthServiceImpl;
exports.R1AuthServiceImpl = R1AuthServiceImpl = __decorate([
    (0, inversify_1.injectable)()
], R1AuthServiceImpl);
//# sourceMappingURL=r1-auth-service.js.map