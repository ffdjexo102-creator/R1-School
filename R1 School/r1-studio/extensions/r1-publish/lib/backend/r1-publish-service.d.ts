import { R1PublishServiceAPI, PublishResult } from '../common/r1-publish-protocol';
/**
 * Publish backend — delegates to the existing R1 University /api/studio/publish
 * so there is no duplicate hosting logic. Theia backend simply forwards the
 * workspace files to that API using the user's forwarded auth token.
 */
export declare class R1PublishServiceImpl implements R1PublishServiceAPI {
    publish(workspaceUri: string, projectName: string): Promise<PublishResult>;
    private collectFiles;
}
