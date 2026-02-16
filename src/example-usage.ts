import { PostgresToRavenReplicator, TableConfig } from './cdc2';

// Loan transaction type enum based on Mifos values
enum LoanTransactionType {
    INVALID = 'INVALID',
    DISBURSEMENT = 'DISBURSEMENT',
    REPAYMENT = 'REPAYMENT',
    CONTRA = 'CONTRA',
    WAIVE_INTEREST = 'WAIVE_INTEREST',
    REPAYMENT_AT_DISBURSEMENT = 'REPAYMENT_AT_DISBURSEMENT',
    WRITEOFF = 'WRITEOFF',
    MARKED_FOR_RESCHEDULING = 'MARKED_FOR_RESCHEDULING',
    RECOVERY_REPAYMENT = 'RECOVERY_REPAYMENT',
    WAIVE_CHARGES = 'WAIVE_CHARGES',
    ACCRUAL = 'ACCRUAL',
    INITIATE_TRANSFER = 'INITIATE_TRANSFER',
    APPROVE_TRANSFER = 'APPROVE_TRANSFER',
    WITHDRAW_TRANSFER = 'WITHDRAW_TRANSFER',
    REJECT_TRANSFER = 'REJECT_TRANSFER',
    REFUND = 'REFUND',
    CHARGE_PAYMENT = 'CHARGE_PAYMENT',
    REFUND_FOR_ACTIVE_LOAN = 'REFUND_FOR_ACTIVE_LOAN',
    INCOME_POSTING = 'INCOME_POSTING'
}

const LOAN_TRANSACTION_TYPE_MAP: Record<number, string> = {
    0: LoanTransactionType.INVALID,
    1: LoanTransactionType.DISBURSEMENT,
    2: LoanTransactionType.REPAYMENT,
    3: LoanTransactionType.CONTRA,
    4: LoanTransactionType.WAIVE_INTEREST,
    5: LoanTransactionType.REPAYMENT_AT_DISBURSEMENT,
    6: LoanTransactionType.WRITEOFF,
    7: LoanTransactionType.MARKED_FOR_RESCHEDULING,
    8: LoanTransactionType.RECOVERY_REPAYMENT,
    9: LoanTransactionType.WAIVE_CHARGES,
    10: LoanTransactionType.ACCRUAL,
    12: LoanTransactionType.INITIATE_TRANSFER,
    13: LoanTransactionType.APPROVE_TRANSFER,
    14: LoanTransactionType.WITHDRAW_TRANSFER,
    15: LoanTransactionType.REJECT_TRANSFER,
    16: LoanTransactionType.REFUND,
    17: LoanTransactionType.CHARGE_PAYMENT,
    18: LoanTransactionType.REFUND_FOR_ACTIVE_LOAN,
    19: LoanTransactionType.INCOME_POSTING
};

// Savings transaction type enum based on Mifos values
enum SavingsTransactionType {
    INVALID = 'INVALID',
    DEPOSIT = 'DEPOSIT',
    WITHDRAWAL = 'WITHDRAWAL',
    INTEREST_POSTING = 'INTEREST_POSTING',
    WITHDRAWAL_FEE = 'WITHDRAWAL_FEE',
    ANNUAL_FEE = 'ANNUAL_FEE',
    WAIVE_CHARGE = 'WAIVE_CHARGE',
    PAY_CHARGE = 'PAY_CHARGE',
    DIVIDEND_PAYOUT = 'DIVIDEND_PAYOUT',
    INITIATE_TRANSFER = 'INITIATE_TRANSFER',
    APPROVE_TRANSFER = 'APPROVE_TRANSFER',
    WITHDRAW_TRANSFER = 'WITHDRAW_TRANSFER',
    REJECT_TRANSFER = 'REJECT_TRANSFER',
    WRITTEN_OFF = 'WRITTEN_OFF',
    OVERDRAFT_INTEREST = 'OVERDRAFT_INTEREST',
    WITHHOLD_TAX = 'WITHHOLD_TAX'
}

const SAVINGS_TRANSACTION_TYPE_MAP: Record<number, string> = {
    0: SavingsTransactionType.INVALID,
    1: SavingsTransactionType.DEPOSIT,
    2: SavingsTransactionType.WITHDRAWAL,
    3: SavingsTransactionType.INTEREST_POSTING,
    4: SavingsTransactionType.WITHDRAWAL_FEE,
    5: SavingsTransactionType.ANNUAL_FEE,
    6: SavingsTransactionType.WAIVE_CHARGE,
    7: SavingsTransactionType.PAY_CHARGE,
    8: SavingsTransactionType.DIVIDEND_PAYOUT,
    12: SavingsTransactionType.INITIATE_TRANSFER,
    13: SavingsTransactionType.APPROVE_TRANSFER,
    14: SavingsTransactionType.WITHDRAW_TRANSFER,
    15: SavingsTransactionType.REJECT_TRANSFER,
    16: SavingsTransactionType.WRITTEN_OFF,
    17: SavingsTransactionType.OVERDRAFT_INTEREST,
    19: SavingsTransactionType.WITHHOLD_TAX
};

// Type definitions for our database rows
interface ClientRow {
    id: number;
    [key: string]: any;
}

interface LoanRow {
    id: number;
    loan_id?: number;
    [key: string]: any;
}

interface LoanTransactionRow {
    id: number;
    loan_id: number;
    transaction_type_enum: number;
    transaction_date: string;
    amount: number;
    principal_portion_derived: number;
    interest_portion_derived: number;
    fee_charges_portion_derived: number;
}

interface LoanArrearsRow {
    loan_id: number;
    overdue_since_date_derived: string;
    total_overdue_derived: number;
    number_of_days_overdue: number;
}

interface SavingsAccountRow {
    id: number;
    [key: string]: any;
}

interface SavingsTransactionRow {
    id: number;
    savings_account_id: number;
    transaction_type_enum: number;
    transaction_date: string;
    amount: number;
}

interface LoanRepaymentScheduleRow {
    id: number;
    loan_id: number;
    installment: number;
    duedate: string;
    [key: string]: any;
}

// interface LoanTransactionRepaymentScheduleMappingRow {
//     loan_transaction_id: number;
//     loan_schedule_id: number;
//     loan_id: number;
//     amount: number;
//     principal_portion_derived: number;
//     interest_portion_derived: number;
//     fee_charges_portion_derived: number;
//     penalty_charges_portion_derived: number;
// }

// Document type definitions
interface ClientDocument {
    loans: any[];
    savings: any[];
    total_loan_balance: number;
    total_savings_balance: number;
    '@metadata'?: {
        '@collection': string;
    };
    [key: string]: any;
}

interface LoanDocument {
    loan_id?: number;
    repayment_schedule: Array<{
        id: number;
        installment?: number;
        duedate: string;
        transaction_mappings?: Array<{
            loan_transaction_id: number;
            amount: number;
            principal_portion: number;
            interest_portion: number;
            fee_charges_portion: number;
            penalty_charges_portion: number;
        }>;
        [key: string]: any;
    }>;
    transactions: LoanTransaction[];
    arrears: LoanArrears | null;
    '@metadata'?: {
        '@collection': string;
    };
    [key: string]: any;
}

interface LoanTransaction {
    id: number;
    transaction_type_enum: string;
    transaction_date: string;
    amount: number;
    principal_portion_derived: number;
    interest_portion_derived: number;
    fee_charges_portion_derived: number;
    schedule_mappings?: Array<{
        loan_schedule_id: number;
        amount: number;
        principal_portion: number;
        interest_portion: number;
        fee_charges_portion: number;
        penalty_charges_portion: number;
    }>;
}

interface LoanArrears {
    overdue_since_date_derived: string;
    total_overdue_derived: number;
    number_of_days_overdue: number;
}

interface SavingsDocument {
    savings_account_id?: number;
    transactions: SavingsTransaction[];
    '@metadata'?: {
        '@collection': string;
    };
    [key: string]: any;
}

interface SavingsTransaction {
    id: number;
    transaction_type_enum: string;
    transaction_date: string;
    amount: number;
}

// Configure table handlers
const tables = new Map<string, TableConfig>();

// Client table configuration
tables.set('m_client', {
    collection: 'Clients',
    getId: (row: ClientRow) => `clients/${row.id}`,
    getDefault: (): ClientDocument => ({
        loans: [],
        savings: [],
        total_loan_balance: 0,
        total_savings_balance: 0
    }),
    merge: (existing: ClientDocument, newData: ClientRow) => Object.assign(existing, newData)
});

// Loan table configuration
tables.set('m_loan', {
    collection: 'Loans',
    getId: (row: LoanRow) => `loans/${row.id}`,
    getDefault: (): LoanDocument => ({
        repayment_schedule: [],
        transactions: [],
        arrears: null
    }),
    merge: (existing: LoanDocument, newData: LoanRow) => Object.assign(existing, newData)
});

// Loan transaction configuration
tables.set('m_loan_transaction', {
    collection: 'Loans',
    getId: (row: LoanTransactionRow) => `loans/${row.loan_id}`,
    getDefault: (): LoanDocument => ({
        loan_id: undefined,
        repayment_schedule: [],
        transactions: [],
        arrears: null
    }),
    merge: (loanDoc: LoanDocument, row: LoanTransactionRow) => {
        // Custom logic: upsert transaction into loan's transactions array
        const transaction: LoanTransaction = {
            id: row.id,
            transaction_type_enum: LOAN_TRANSACTION_TYPE_MAP[row.transaction_type_enum] || `UNKNOWN_${row.transaction_type_enum}`,
            transaction_date: row.transaction_date,
            amount: row.amount,
            principal_portion_derived: row.principal_portion_derived,
            interest_portion_derived: row.interest_portion_derived,
            fee_charges_portion_derived: row.fee_charges_portion_derived
        };

        const existingIdx = loanDoc.transactions.findIndex(t => t.id === transaction.id);
        if (existingIdx >= 0) {
            loanDoc.transactions[existingIdx] = Object.assign(loanDoc.transactions[existingIdx], transaction);
        } else {
            loanDoc.transactions.push(transaction);
        }

        // Sort by transaction_date descending (newest first)
        loanDoc.transactions.sort((a, b) =>
            new Date(b.transaction_date).getTime() - new Date(a.transaction_date).getTime()
        );

        return loanDoc;
    }
});

// Loan arrears aging configuration
tables.set('m_loan_arrears_aging', {
    collection: 'Loans',
    getId: (row: LoanArrearsRow) => `loans/${row.loan_id}`,
    getDefault: (): LoanDocument => ({
        loan_id: undefined,
        repayment_schedule: [],
        transactions: [],
        arrears: null
    }),
    merge: (loanDoc: LoanDocument, row: LoanArrearsRow) => {
        // Custom logic: update arrears in loan document
        loanDoc.arrears = {
            overdue_since_date_derived: row.overdue_since_date_derived,
            total_overdue_derived: row.total_overdue_derived,
            number_of_days_overdue: row.number_of_days_overdue
        };

        return loanDoc;
    }
});

// Loan repayment schedule configuration
tables.set('m_loan_repayment_schedule', {
    collection: 'Loans',
    getId: (row: LoanRepaymentScheduleRow) => `loans/${row.loan_id}`,
    getDefault: (): LoanDocument => ({
        loan_id: undefined,
        repayment_schedule: [],
        transactions: [],
        arrears: null
    }),
    merge: (loanDoc: LoanDocument, row: LoanRepaymentScheduleRow) => {
        // Custom logic: upsert schedule item into loan's repayment_schedule array
        const scheduleItem = { ...row };

        const existingIdx = loanDoc.repayment_schedule.findIndex(s => s.id === row.id);
        if (existingIdx >= 0) {
            loanDoc.repayment_schedule[existingIdx] = Object.assign(loanDoc.repayment_schedule[existingIdx], scheduleItem);
        } else {
            loanDoc.repayment_schedule.push(scheduleItem);
        }

        // Sort by installment number or due date
        loanDoc.repayment_schedule.sort((a, b) => {
            if (a.installment !== undefined && b.installment !== undefined) {
                return a.installment - b.installment;
            }
            return new Date(a.duedate).getTime() - new Date(b.duedate).getTime();
        });

        return loanDoc;
    }
});

// // Loan transaction to repayment schedule mapping configuration
// tables.set('m_loan_transaction_repayment_schedule_mapping', {
//     collection: 'Loans',
//     getId: (row: LoanTransactionRepaymentScheduleMappingRow) => `loans/${row.loan_id}`,
//     getDefault: (): LoanDocument => ({
//         loan_id: undefined,
//         repayment_schedule: [],
//         transactions: [],
//         arrears: null
//     }),
//     merge: (loanDoc: LoanDocument, row: LoanTransactionRepaymentScheduleMappingRow) => {
//         // Add mapping to transaction
//         const transactionIdx = loanDoc.transactions.findIndex(t => t.id === row.loan_transaction_id);
//         if (transactionIdx !== -1) {
//             if (!loanDoc.transactions[transactionIdx].schedule_mappings) {
//                 loanDoc.transactions[transactionIdx].schedule_mappings = [];
//             }

//             const mapping = {
//                 loan_schedule_id: row.loan_schedule_id,
//                 amount: row.amount,
//                 principal_portion: row.principal_portion_derived,
//                 interest_portion: row.interest_portion_derived,
//                 fee_charges_portion: row.fee_charges_portion_derived,
//                 penalty_charges_portion: row.penalty_charges_portion_derived
//             };

//             const existingMappingIdx = loanDoc.transactions[transactionIdx].schedule_mappings!.findIndex(
//                 m => m.loan_schedule_id === row.loan_schedule_id
//             );

//             if (existingMappingIdx === -1) {
//                 loanDoc.transactions[transactionIdx].schedule_mappings!.push(mapping);
//             } else {
//                 loanDoc.transactions[transactionIdx].schedule_mappings![existingMappingIdx] = 
//                     Object.assign(loanDoc.transactions[transactionIdx].schedule_mappings![existingMappingIdx], mapping);
//             }
//         }

//         // Add mapping to repayment schedule item
//         const scheduleIdx = loanDoc.repayment_schedule.findIndex(s => s.id === row.loan_schedule_id);
//         if (scheduleIdx !== -1) {
//             if (!loanDoc.repayment_schedule[scheduleIdx].transaction_mappings) {
//                 loanDoc.repayment_schedule[scheduleIdx].transaction_mappings = [];
//             }

//             const txMapping = {
//                 loan_transaction_id: row.loan_transaction_id,
//                 amount: row.amount,
//                 principal_portion: row.principal_portion_derived,
//                 interest_portion: row.interest_portion_derived,
//                 fee_charges_portion: row.fee_charges_portion_derived,
//                 penalty_charges_portion: row.penalty_charges_portion_derived
//             };

//             const existingTxMappingIdx = loanDoc.repayment_schedule[scheduleIdx].transaction_mappings!.findIndex(
//                 m => m.loan_transaction_id === row.loan_transaction_id
//             );

//             if (existingTxMappingIdx === -1) {
//                 loanDoc.repayment_schedule[scheduleIdx].transaction_mappings!.push(txMapping);
//             } else {
//                 loanDoc.repayment_schedule[scheduleIdx].transaction_mappings![existingTxMappingIdx] = 
//                     Object.assign(loanDoc.repayment_schedule[scheduleIdx].transaction_mappings![existingTxMappingIdx], txMapping);
//             }
//         }

//         return loanDoc;
//     }
// });

// Savings account configuration
tables.set('m_savings_account', {
    collection: 'SavingsAccounts',
    getId: (row: SavingsAccountRow) => `savings/${row.id}`,
    getDefault: (): SavingsDocument => ({
        transactions: []
    }),
    merge: (existing: SavingsDocument, newData: SavingsAccountRow) => Object.assign(existing, newData)
});

// Savings account transaction configuration
tables.set('m_savings_account_transaction', {
    collection: 'SavingsAccounts',
    getId: (row: SavingsTransactionRow) => `savings/${row.savings_account_id}`,
    getDefault: (): SavingsDocument => ({
        savings_account_id: undefined,
        transactions: []
    }),
    merge: (savingsDoc: SavingsDocument, row: SavingsTransactionRow) => {
        // Custom logic: upsert transaction into savings account's transactions array
        const transaction: SavingsTransaction = {
            id: row.id,
            transaction_type_enum: SAVINGS_TRANSACTION_TYPE_MAP[row.transaction_type_enum] || `UNKNOWN_${row.transaction_type_enum}`,
            transaction_date: row.transaction_date,
            amount: row.amount
        };

        const existingIdx = savingsDoc.transactions.findIndex(t => t.id === transaction.id);
        if (existingIdx >= 0) {
            savingsDoc.transactions[existingIdx] = Object.assign(savingsDoc.transactions[existingIdx], transaction);
        } else {
            savingsDoc.transactions.push(transaction);
        }

        // Sort by transaction_date descending (newest first)
        savingsDoc.transactions.sort((a, b) =>
            new Date(b.transaction_date).getTime() - new Date(a.transaction_date).getTime()
        );

        return savingsDoc;
    }
});

// Create and run replicator
const replicator = new PostgresToRavenReplicator({
    pgConnectionString: 'postgresql://postgres:postgres@localhost:5432/fineract_default',
    ravenDbUrl: 'http://localhost:8081',
    ravenDbDatabase: 'fineract_ai',
    publicationName: 'ravendb_cdc',
    slotName: 'ravendb_slot',
    batchSize: 2048,
    tables
});

async function main() {
    try {
        await replicator.run();
    } catch (err) {
        console.error('Replication error:', err);
        process.exit(1);
    }
}

process.on('SIGINT', async () => {
    console.log('Shutting down...');
    await replicator.stop();
    process.exit(0);
});

main();
