/**
 * Khata (ledger) entry delete ka hisaab — pure functions, testable.
 *
 * PaymentEntry.save ka asar: party ka balance `balance - amount` ho
 * jata hai (customer credit ghata, vendor payable ghata). Delete ka
 * asar uska seedha ulta hai: balance `+ amount`. Beech me aur entries
 * aayi hon to bhi har entry ka asar alag hai, isliye current balance
 * par ulta asar hi sahi reversal hai.
 */

export interface LedgerReversal {
  /** Party ki table jisme balance badlega. */
  table: 'customers' | 'vendors';
  /** Balance wala field. */
  field: 'credit' | 'payable';
  /** Naya balance (2 decimal tak saaf). */
  next: number;
}

/** Entry delete karne par party ka balance kaise badle. */
export function ledgerDeleteReversal(
  entry: { party: string; amount: number },
  currentBalance: number,
): LedgerReversal {
  const isCustomer = entry.party === 'customer';
  return {
    table: isCustomer ? 'customers' : 'vendors',
    field: isCustomer ? 'credit' : 'payable',
    next: +(currentBalance + entry.amount).toFixed(2),
  };
}

/** Undo (entry wapas lagana) par balance phir se waisa hi kata jaisa
 *  save ke waqt kata tha. */
export function ledgerRestoreReversal(
  entry: { party: string; amount: number },
  currentBalance: number,
): LedgerReversal {
  const isCustomer = entry.party === 'customer';
  return {
    table: isCustomer ? 'customers' : 'vendors',
    field: isCustomer ? 'credit' : 'payable',
    next: +(currentBalance - entry.amount).toFixed(2),
  };
}
