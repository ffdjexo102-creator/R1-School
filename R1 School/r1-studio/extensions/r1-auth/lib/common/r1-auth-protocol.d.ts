/**
 * R1 Studio — Auth protocol (shared frontend/backend).
 * Uses existing R1 University Supabase auth; never duplicates it.
 */
export declare const R1AuthServicePath = "/services/r1-auth";
export declare const R1AuthService: unique symbol;
export interface R1User {
    id: string;
    email: string | null;
    displayName: string | null;
    avatarUrl: string | null;
    roles: string[];
}
export interface R1AuthServiceAPI {
    getCurrentUser(): Promise<R1User | null>;
    getAccessToken(): Promise<string | null>;
    onUserChanged(callback: (user: R1User | null) => void): {
        dispose(): void;
    };
}
