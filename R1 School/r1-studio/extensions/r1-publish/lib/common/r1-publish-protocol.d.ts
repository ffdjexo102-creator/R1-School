export declare const R1PublishServicePath = "/services/r1-publish";
export declare const R1PublishService: unique symbol;
export interface PublishResult {
    ok: boolean;
    url?: string;
    site?: string;
    error?: string;
    stage?: string;
}
export interface R1PublishServiceAPI {
    publish(workspaceUri: string, projectName: string): Promise<PublishResult>;
}
