# Fineract PostgreSQL to RavenDB CDC Replicator

A Change Data Capture (CDC) replicator that synchronizes data from Apache Fineract/Mifos PostgreSQL database to RavenDB in real-time using PostgreSQL logical replication.

## Overview

This tool provides seamless, real-time synchronization of Fineract banking data from PostgreSQL to RavenDB. It handles both initial data loading and continuous replication of changes, making it ideal for building modern analytics, reporting, or API layers on top of Fineract data.

### Key Features

- **Initial Bulk Load**: Efficiently loads existing data from all configured PostgreSQL tables
- **Real-time CDC**: Uses PostgreSQL logical replication to capture and replicate changes instantly
- **Resumable**: Tracks progress and can resume from where it left off after interruptions
- **Batched Processing**: Processes changes in configurable batches for optimal performance
- **Type-Safe**: Full TypeScript support with comprehensive type definitions
- **Flexible Document Modeling**: 
  - Custom document ID generation
  - Intelligent merging of related data
  - Support for denormalized documents (e.g., embedding transactions within loans)
- **Custom Handlers**: Define custom logic for inserts, updates, and deletes per table
- **Transaction Support**: All changes within a batch are committed atomically to RavenDB

## Architecture

### How It Works

```
PostgreSQL (Fineract)          Logical Replication          RavenDB
    Database         ──────────────────────────────>     Document Store
      │                                                     │
      │  1. Initial Load (Batched)                          │
      │────────────────────────────────────────────────────>│
      │                                                     │
      │  2. Logical Replication Stream                      │
      │────────────────────────────────────────────────────>│
      │     - INSERT/UPDATE/DELETE                          │
      │     - Batched & Processed                           │
```

### Process Flow

1. **Setup Phase**
   - Creates PostgreSQL publication (if not exists)
   - Creates replication slot for change tracking
   - Initializes or loads CDC configuration from RavenDB

2. **Initial Load Phase**
   - For each configured table:
     - Reads data in batches (default: 2048 rows)
     - Transforms to RavenDB documents
     - Tracks progress (last processed key)
     - Stores in RavenDB
   - Progress is persisted, allowing resumption after failures

3. **Live Replication Phase**
   - Connects to PostgreSQL logical replication slot
   - Receives change stream (INSERT, UPDATE, DELETE)
   - Batches changes for efficiency
   - For each batch:
     - Loads affected documents from RavenDB
     - Applies changes using merge logic or custom handlers
     - Commits all changes in a single transaction
   - Updates LSN (Log Sequence Number) to track replication position

## Project Structure

```
fineract-cdc/
├── README.md                      # This file
├── package.json                   # Node.js dependencies
├── tsconfig.json                  # TypeScript configuration
├── src/
│   ├── cdc2.ts                    # Main CDC replicator implementation
│   ├── example-usage.ts           # Complete example with all Fineract tables
│   ├── pg-logical-replication.d.ts # Type definitions for pg-logical-replication
```

## Installation

### Prerequisites

- Node.js 18+ and npm
- PostgreSQL 10+ with logical replication enabled
- RavenDB 5.0+
- TypeScript knowledge for customization

### PostgreSQL Configuration

Ensure logical replication is enabled in PostgreSQL:

```bash
# In postgresql.conf
wal_level = logical
max_replication_slots = 4
max_wal_senders = 4
```

Then restart PostgreSQL.

### Install Dependencies

```bash
cd fineract-cdc
npm install
```

This installs:
- `pg` - PostgreSQL client
- `pg-logical-replication` - Logical replication support
- `ravendb` - RavenDB Node.js client
- TypeScript and type definitions

## Configuration

### Basic Setup

Create your configuration file (e.g., `config.ts`):

```typescript
import { PostgresToRavenReplicator, TableConfig } from './src/cdc2';

const tables = new Map<string, TableConfig>();

// Simple table - direct mapping
tables.set('m_client', {
    collection: 'Clients',
    getId: (row) => `clients/${row.id}`,
    getDefault: () => ({
        loans: [],
        savings: [],
        total_loan_balance: 0,
        total_savings_balance: 0
    }),
    merge: (existing, newData) => Object.assign(existing, newData)
});

const replicator = new PostgresToRavenReplicator({
    pgConnectionString: 'Host=localhost;Username=postgres;Password=yourpass;Database=fineract',
    ravenDbUrl: 'http://localhost:8080',
    ravenDbDatabase: 'Fineract',
    publicationName: 'fineract_cdc',  // optional, defaults to 'ravendb_cdc'
    slotName: 'fineract_slot',        // optional, defaults to 'ravendb_slot'
    batchSize: 2048,                  // optional, defaults to 2048
    configDocId: 'config/cdc',        // optional, defaults to 'config/cdc'
    tables
});

await replicator.run();
```

### Advanced Configuration

For complex scenarios like denormalization (embedding child records):

```typescript
// Loan with embedded transactions
tables.set('m_loan', {
    collection: 'Loans',
    getId: (row) => `loans/${row.id}`,
    getDefault: () => ({
        transactions: [],
        repayment_schedule: [],
        arrears: null
    }),
    merge: (existing, newData) => Object.assign(existing, newData)
});

// Loan transaction - embeds within parent loan document
tables.set('m_loan_transaction', {
    collection: 'Loans',
    getId: (row) => `loans/${row.loan_id}`,
    getDefault: () => ({ transactions: [] }),
    onUpsert: async (id, loanDoc, session, row) => {
        const transaction = {
            id: row.id,
            type: LOAN_TRANSACTION_TYPE_MAP[row.transaction_type_enum],
            date: row.transaction_date,
            amount: row.amount,
            principal_portion: row.principal_portion_derived,
            interest_portion: row.interest_portion_derived,
            fee_charges_portion: row.fee_charges_portion_derived,
            penalty_charges_portion: row.penalty_charges_portion_derived,
            outstanding_loan_balance: row.outstanding_loan_balance_derived,
            is_reversed: row.is_reversed
        };
        
        // Upsert into array
        const idx = loanDoc.transactions.findIndex(t => t.id === transaction.id);
        if (idx >= 0) {
            loanDoc.transactions[idx] = transaction;
        } else {
            loanDoc.transactions.push(transaction);
        }
        
        await session.store(loanDoc, id);
    },
    onDelete: async (id, loanDoc, session, row) => {
        loanDoc.transactions = loanDoc.transactions.filter(t => t.id !== row.id);
        await session.store(loanDoc, id);
    }
});
```

### Table Configuration Options

Each table configuration supports:

| Property | Type | Required | Description |
|----------|------|----------|-------------|
| `collection` | `string` | Yes | RavenDB collection name |
| `getId` | `(row) => string` | Yes | Function to generate document ID from row |
| `getDefault` | `() => object` | No | Default document structure for new documents |
| `merge` | `(existing, newData) => object` | No | Custom merge function (default: `Object.assign`) |
| `onUpsert` | `async (id, doc, session, row) => void` | No | Custom handler for INSERT/UPDATE |
| `onDelete` | `async (id, doc, session, row) => void` | No | Custom handler for DELETE |

## Usage

### Development Mode

Run with TypeScript directly (with automatic recompilation):

```bash
npm run dev
```

### Production Mode

Build and run the compiled JavaScript:

```bash
npm run build
npm start
```

### Running Specific Configuration

```bash
# Using ts-node for development
npx ts-node your-config.ts

# Or after building
node dist/your-config.js
```

## Example

See [src/example-usage.ts](src/example-usage.ts) for a complete, production-ready example that handles all Fineract core tables:

- **Clients** (`m_client`)
- **Loans** (`m_loan`)
  - Transactions (`m_loan_transaction`)
  - Repayment Schedule (`m_loan_repayment_schedule`)
  - Arrears Aging (`m_loan_arrears_aging`)
- **Savings Accounts** (`m_savings_account`)
  - Transactions (`m_savings_account_transaction`)

The example includes:
- Full TypeScript type definitions
- Transaction type enum mappings
- Denormalized document structures
- Custom upsert/delete handlers

## Monitoring & Operations

### Graceful Shutdown

Press `Ctrl+C` to gracefully shutdown. The replicator will:
- Commit the current batch
- Update the LSN position
- Close connections cleanly

### Progress Tracking

CDC progress is stored in RavenDB under the document ID `config/cdc` (configurable). This includes:
- Last LSN position for replication
- Per-table initial load status
- Last processed keys for resumption

### Resuming After Failure

The replicator automatically resumes from the last committed position. No manual intervention needed.

### Performance Tuning

- **Batch Size**: Increase for higher throughput (e.g., 4096), decrease for lower latency
- **Publication**: Configure only necessary tables in PostgreSQL publication
- **RavenDB**: Ensure proper indexing for document lookups

## Transforms Directory

The `src/transforms/` directory contains legacy JavaScript transformation scripts that were used with an earlier RavenDB ETL approach. These are kept for reference but are not used by the CDC replicator. The TypeScript configuration in `example-usage.ts` provides equivalent and more flexible functionality.

## Troubleshooting

### "Publication does not exist"
Run the replicator once - it will automatically create the publication.

### "Replication slot already exists"
Delete the existing slot or use a different `slotName` in configuration:
```sql
SELECT pg_drop_replication_slot('fineract_slot');
```

### "Cannot connect to RavenDB"
Verify RavenDB is running and the URL is correct. Check for authentication if enabled.

### High Memory Usage
Reduce `batchSize` in configuration.

### Slow Initial Load
Initial load can take time for large databases. Progress is tracked and can be resumed.

## Development

### Building

```bash
npm run build
```

Output is in `dist/` directory.

### Type Checking

```bash
npx tsc --noEmit
```

### Adding New Tables

1. Define your row interface (TypeScript)
2. Add table configuration to the `tables` Map
3. Implement `getId`, and optionally `getDefault`, `merge`, `onUpsert`, `onDelete`
4. Add the table to PostgreSQL publication (or recreate publication)

## License

ISC

## Contributing

Contributions welcome! This is designed to be extended for various Fineract deployment scenarios.

## Support

For issues related to:
- **PostgreSQL logical replication**: Check PostgreSQL logs and configuration
- **RavenDB operations**: Check RavenDB studio and logs  
- **TypeScript errors**: Ensure dependencies are installed and types are correct

## References

- [PostgreSQL Logical Replication](https://www.postgresql.org/docs/current/logical-replication.html)
- [RavenDB Node.js Client](https://ravendb.net/docs/article-page/5.4/nodejs/client-api/what-is-a-document-store)
- [Apache Fineract](https://fineract.apache.org/)
