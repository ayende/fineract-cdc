// Type definitions for pg-logical-replication
declare module 'pg-logical-replication' {
    export class LogicalReplicationService {
        constructor(
            config: { connectionString: string },
            options?: {
                acknowledge?: {
                    auto?: boolean;
                    timeoutSeconds?: number;
                };
            }
        );
        
        on(event: 'data', listener: (lsn: string, log: any) => void): this;
        on(event: 'error', listener: (err: Error) => void): this;
        on(event: string, listener: (...args: any[]) => void): this;
        
        subscribe(plugin: PgoutputPlugin, slotName: string): Promise<void>;
        acknowledge(lsn: string): void;
    }
    
    export class PgoutputPlugin {
        constructor(options: {
            protoVersion: number;
            publicationNames: string[];
        });
    }
}
