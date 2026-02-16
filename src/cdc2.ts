import { Client } from 'pg';
import { DocumentStore, IDocumentSession } from 'ravendb';
import { LogicalReplicationService, PgoutputPlugin } from 'pg-logical-replication';

export interface TableConfig<TRow = any> {
    collection: string;
    getId: (row: TRow) => string;
    getDefault?: () => any;
    merge?: (existing: any, newData: TRow) => any;
    onUpsert?: (id: string, doc: any, session: IDocumentSession, row: TRow) => Promise<void>;
    onDelete?: (id: string, doc: any, session: IDocumentSession, row: TRow) => Promise<void>;
}

export interface ReplicatorConfig {
    pgConnectionString: string;
    ravenDbUrl: string;
    ravenDbDatabase: string;
    publicationName?: string;
    slotName?: string;
    batchSize?: number;
    configDocId?: string;
    tables: Map<string, TableConfig>;
}

interface TableState {
    name: string;
    lastKeyValues: string[];
    initialLoadCompleted: boolean;
}

interface CdcConfig {
    lastLsn: string;
    tables: TableState[];
    "@metadata"?: {
        "@collection": string;
        [key: string]: any;
    };
}

interface ChangeRecord {
    id: string;
    data: any;
    tableName: string;
    isDelete: boolean;
}

interface RelationInfo {
    schema: string;
    name: string;
    columns: Array<{ name: string; flags?: number }>;
}

interface LogEntry {
    tag: string;
    relation?: RelationInfo;
    new?: any[];
    old?: any[];
    key?: any[];
}

export class PostgresToRavenReplicator {
    private readonly pgConnectionString: string;
    private readonly ravenDbUrl: string;
    private readonly ravenDbDatabase: string;
    private readonly publicationName: string;
    private readonly slotName: string;
    private readonly batchSize: number;
    private readonly configDocId: string;
    private readonly tables: Map<string, TableConfig>;
    private readonly store: DocumentStore;

    constructor(config: ReplicatorConfig) {
        this.pgConnectionString = config.pgConnectionString;
        this.ravenDbUrl = config.ravenDbUrl;
        this.ravenDbDatabase = config.ravenDbDatabase;
        this.publicationName = config.publicationName || 'ravendb_cdc';
        this.slotName = config.slotName || 'ravendb_slot';
        this.batchSize = config.batchSize || 2048;
        this.configDocId = config.configDocId || 'config/cdc';
        this.tables = config.tables;

        this.store = new DocumentStore([this.ravenDbUrl], this.ravenDbDatabase);
        this.store.initialize();
    }

    async run(): Promise<void> {
        await this.ensureReplicationSetup();
        await this.handleInitialLoad();
        await this.startListening();
    }

    private async ensureReplicationSetup(): Promise<void> {
        const client = new Client({ connectionString: this.pgConnectionString });
        await client.connect();

        try {
            // Check if publication exists
            const pubResult = await client.query(
                'SELECT 1 FROM pg_publication WHERE pubname = $1',
                [this.publicationName]
            );

            if (pubResult.rows.length === 0) {
                const tableNames = Array.from(this.tables.keys()).join(', ');
                await client.query(
                    `CREATE PUBLICATION ${this.publicationName} FOR TABLE ${tableNames}`
                );
                console.log(`Created publication: ${this.publicationName}`);
            }

            // Try to create replication slot
            try {
                await client.query(
                    `SELECT pg_create_logical_replication_slot($1, 'pgoutput')`,
                    [this.slotName]
                );
                console.log(`Created replication slot: ${this.slotName}`);
            } catch (err: any) {
                if (err.code === '42710') {
                    // Slot already exists, ignore
                    console.log(`Replication slot already exists: ${this.slotName}`);
                } else {
                    throw err;
                }
            }
        } finally {
            await client.end();
        }
    }

    private async handleInitialLoad(): Promise<void> {
        const session = this.store.openSession();
        let config = await session.load<CdcConfig>(this.configDocId);

        if (!config) {
            const tables: TableState[] = Array.from(this.tables.keys()).map(name => ({
                name,
                lastKeyValues: [],
                initialLoadCompleted: false
            }));
            config = {
                lastLsn: '0/0',
                tables,
                "@metadata": {
                    "@collection": "Configs"
                }
            };
            await session.store(config, this.configDocId);
            await session.saveChanges();
        }

        const allCompleted = config.tables.every(t => t.initialLoadCompleted);
        if (allCompleted) {
            console.log('Initial load already completed for all tables');
            return;
        }

        for (const tableConfig of config.tables) {
            if (tableConfig.initialLoadCompleted) continue;

            console.log(`Starting initial load for table: ${tableConfig.name}`);
            config = await this.processTableInitialLoad(tableConfig, config);
        }

        console.log('Initial load completed for all tables.');
    }

    private async processTableInitialLoad(tableConfig: TableState, config: CdcConfig): Promise<CdcConfig> {
        const client = new Client({ connectionString: this.pgConnectionString });
        await client.connect();

        try {
            const keyColumns = await this.getTableKeyColumns(tableConfig.name, client);
            const tableHandler = this.tables.get(tableConfig.name);
            if (!tableHandler) {
                throw new Error(`No handler configured for table: ${tableConfig.name}`);
            }

            let batch: ChangeRecord[] = [];
            let hasMore = true;
            let currentKeyValues = tableConfig.lastKeyValues;

            while (hasMore) {
                let query = `SELECT * FROM ${tableConfig.name}`;
                const params: any[] = [];

                if (currentKeyValues.length > 0) {
                    const whereConditions: string[] = [];
                    for (let i = 0; i < keyColumns.length; i++) {
                        params.push(currentKeyValues[i]);
                        if (i === keyColumns.length - 1) {
                            whereConditions.push(`${keyColumns[i]} > $${params.length}`);
                        } else {
                            whereConditions.push(`${keyColumns[i]} = $${params.length}`);
                        }
                    }
                    query += ' WHERE ' + whereConditions.join(' AND ');
                }

                query += ' ORDER BY ' + keyColumns.join(', ');
                query += ` LIMIT ${this.batchSize}`;

                const result = await client.query(query, params);

                if (result.rows.length === 0) {
                    hasMore = false;
                    break;
                }

                for (const row of result.rows) {
                    const id = tableHandler.getId(row);

                    batch.push({
                        id,
                        data: row,
                        tableName: tableConfig.name,
                        isDelete: false
                    });

                    currentKeyValues = keyColumns.map(col => String(row[col] || ''));
                }

                // Update config with last processed keys and process the batch
                config = {
                    ...config,
                    tables: config.tables.map(t =>
                        t.name === tableConfig.name
                            ? { ...t, lastKeyValues: currentKeyValues }
                            : t
                    )
                };

                await this.processBatch(batch, config);
                batch = [];

                console.log(`Processed batch for ${tableConfig.name}, last key: ${currentKeyValues.join(',')}`);

                // If we got fewer rows than batch size, we're done
                if (result.rows.length < this.batchSize) {
                    hasMore = false;
                }
            }

            // Mark as completed
            config = {
                ...config,
                tables: config.tables.map(t =>
                    t.name === tableConfig.name
                        ? { ...t, lastKeyValues: [], initialLoadCompleted: true }
                        : t
                )
            };

            // Save the completion status
            const session = this.store.openSession();
            await session.store(config, this.configDocId);
            await session.saveChanges();

            return config;
        } finally {
            await client.end();
        }
    }

    private async getTableKeyColumns(tableName: string, client: Client): Promise<string[]> {
        const result = await client.query(`
            SELECT a.attname
            FROM pg_index i
            JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
            WHERE i.indrelid = $1::regclass AND i.indisprimary
            ORDER BY array_position(i.indkey, a.attnum)
        `, [tableName]);

        return result.rows.map((r: any) => r.attname);
    }

    private async processBatch(changes: ChangeRecord[], config: CdcConfig): Promise<void> {
        if (changes.length === 0) return;

        // Group changes by ID to load all documents in one request
        const idsToLoad = [...new Set(changes.map(c => c.id))];

        const session = this.store.openSession();

        // Load all documents at once
        const existingDocs: Record<string, any> = {};
        const loadResults = await session.load(idsToLoad);
        for (const id of idsToLoad) {
            existingDocs[id] = loadResults[id] || null;
        }

        // Process each change
        for (const change of changes) {
            const tableHandler = this.tables.get(change.tableName);
            if (!tableHandler) continue;

            if (change.isDelete) {
                if (tableHandler.onDelete) {
                    await tableHandler.onDelete(change.id, change.data, session, change.data);
                } else {
                    session.delete(change.id);
                }
            } else {
                let doc = existingDocs[change.id];

                if (!doc) {
                    // Create new document with defaults
                    doc = tableHandler.getDefault ? tableHandler.getDefault() : {};
                    if (!doc['@metadata']) {
                        doc['@metadata'] = {};
                    }
                    doc['@metadata']['@collection'] = tableHandler.collection;
                }

                const mergeFunc = tableHandler.merge || Object.assign;
                doc = mergeFunc(doc, change.data);
                await session.store(doc, change.id);
            }
        }

        // Save config
        await session.store(config, this.configDocId);
        await session.saveChanges();
    }

    private async startListening(): Promise<void> {
        console.log('Starting logical replication listener...');

        const session = this.store.openSession();
        const config = await session.load<CdcConfig>(this.configDocId) || { lastLsn: '0/0', tables: [] };

        const service = new LogicalReplicationService({
            connectionString: this.pgConnectionString
        }, {
            acknowledge: {
                auto: false,
                timeoutSeconds: 10
            }
        });

        const plugin = new PgoutputPlugin({
            protoVersion: 1,
            publicationNames: [this.publicationName]
        });

        let pending: ChangeRecord[] = [];

        service.on('data', async (lsn: string, log: LogEntry) => {
            if (log.tag === 'insert' && log.relation && log.new) {
                const tableHandler = this.tables.get(log.relation.name);
                if (!tableHandler) return;

                const row = log.new;
                const id = tableHandler.getId(row);

                pending.push({
                    id,
                    data: row,
                    tableName: log.relation.name,
                    isDelete: false
                });
            } else if (log.tag === 'update' && log.relation && log.new) {
                const tableHandler = this.tables.get(log.relation.name);
                if (!tableHandler) return;

                const row = log.new;
                const id = tableHandler.getId(row);

                pending.push({
                    id,
                    data: row,
                    tableName: log.relation.name,
                    isDelete: false
                });
            } else if (log.tag === 'delete' && log.relation) {
                const tableHandler = this.tables.get(log.relation.name);
                if (!tableHandler) return;

                const row = log.key || log.old || [];
                const id = tableHandler.getId(row);

                pending.push({
                    id,
                    data: row,
                    tableName: log.relation.name,
                    isDelete: true
                });
            } else if (log.tag === 'commit') {
                const batch = pending;
                pending = [];

                console.log(`Processing batch of ${batch.length} changes, LSN: ${lsn}`);
                config.lastLsn = lsn;
                await this.processBatch(batch, config);
                await service.acknowledge(lsn);
            }
        });

        service.on('error', (err: Error) => {
            console.error('Replication error:', err);
        });

        await service.subscribe(plugin, this.slotName);
        console.log('Listening for changes...');
    }

    async stop(): Promise<void> {
        if (this.store) {
            this.store.dispose();
        }
    }
}
