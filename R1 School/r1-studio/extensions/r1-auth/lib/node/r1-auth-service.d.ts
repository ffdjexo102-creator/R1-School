import { R1AuthServiceAPI, R1User } from '../common/r1-auth-protocol';
/**
 * Backend auth service — verifies the Supabase session forwarded via
 * Authorization header or cookie (when Theia is proxied same-origin).
 * Uses existing R1 University Supabase project; never creates a second auth.
 */
export declare class R1AuthServiceImpl implements R1AuthServiceAPI {
    private supabase;
    getCurrentUser(): Promise<R1User | null>;
    getAccessToken(): Promise<string | null>;
    onUserChanged(callback: (user: R1User | null) => void): {
        dispose(): void;
    };
}
