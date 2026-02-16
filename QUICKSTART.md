# Quick Start Guide

Get started with Fineract CDC replication in 5 minutes.

## Prerequisites

- PostgreSQL with Fineract database running
- RavenDB instance running
- Node.js 18+ installed

## Step 1: Enable PostgreSQL Logical Replication

Edit `postgresql.conf`:
```
wal_level = logical
max_replication_slots = 4
max_wal_senders = 4
```

Restart PostgreSQL:
```bash
sudo systemctl restart postgresql
```

## Step 2: Install Dependencies

```bash
cd fineract-cdc
npm install
```

## Step 3: Configure Connection

Edit `src/example-usage.ts` and update the connection strings:

```typescript
const replicator = new PostgresToRavenReplicator({
    pgConnectionString: 'Host=localhost;Username=postgres;Password=yourpass;Database=fineract',
    ravenDbUrl: 'http://localhost:8080',
    ravenDbDatabase: 'Fineract',
    // ... rest of config
});
```

## Step 4: Run the Replicator

Development mode (with hot reload):
```bash
npm run dev
```

Or build and run:
```bash
npm run build
npm start
```

## Step 5: Verify

1. Check console output - should see:
   ```
   Starting initial load for table: m_client
   Processed batch for m_client, last key: 1000
   Initial load completed for all tables.
   Listening for changes...
   ```

2. Open RavenDB Studio: `http://localhost:8080`
3. Navigate to your database (Fineract)
4. Browse collections: Clients, Loans, SavingsAccounts

## What's Happening?

1. **Initial Load**: All existing data is loaded from PostgreSQL to RavenDB
2. **Live Replication**: Any INSERT/UPDATE/DELETE in PostgreSQL is immediately replicated

## Make a Test Change

In PostgreSQL:
```sql
UPDATE m_client SET display_name = 'Test Client Updated' WHERE id = 1;
```

Check RavenDB Studio - the change should appear within seconds!

## Stopping the Replicator

Press `Ctrl+C` for graceful shutdown. Progress is saved, so you can restart anytime.

## Next Steps

- Customize table mappings in `src/example-usage.ts`
- Add more tables to synchronize
- Implement custom handlers for complex transformations
- Read the full [README.md](README.md) for advanced features

## Troubleshooting

**"Publication does not exist"**
- Run the replicator - it creates the publication automatically

**"Cannot connect to PostgreSQL"**
- Check connection string
- Verify PostgreSQL is running and accepts connections

**"Cannot connect to RavenDB"**
- Verify RavenDB is running: `curl http://localhost:8080`
- Check RavenDB URL in configuration

**"Permission denied"**
- Ensure PostgreSQL user has REPLICATION privilege:
  ```sql
  ALTER USER postgres WITH REPLICATION;
  ```

## Performance Tips

- Start with small `batchSize` (512) during testing
- Increase to 2048-4096 for production
- Monitor RavenDB writes in Studio
- Check PostgreSQL replication lag: 
  ```sql
  SELECT * FROM pg_replication_slots;
  ```
