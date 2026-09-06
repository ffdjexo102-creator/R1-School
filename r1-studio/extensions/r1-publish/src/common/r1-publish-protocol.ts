export const R1PublishServicePath = '/services/r1-publish';
export const R1PublishService = Symbol('R1PublishService');
export interface R1PublishService extends R1PublishServiceAPI {}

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
