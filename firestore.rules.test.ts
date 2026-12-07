/**
 * Phase 0 Security Rules Specification Tests (Dirty Dozen Payloads).
 * Run with Firebase Rules Unit Testing against the Firestore emulator.
 */
export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unverified admin email spoofing on companySettings',
    collection: '/companySettings/default',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { companyName: 'Hacked', email_verified: false },
  },
  {
    id: 2,
    name: 'Self-assigned admin role on seller creation',
    collection: '/sellers/seller-a',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'seller-a', name: 'Attacker', email: 'a@test.com', phone: '', role: 'admin', active: true },
  },
  {
    id: 3,
    name: 'Privilege escalation updating seller role',
    collection: '/sellers/seller-a',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { role: 'admin' },
  },
  {
    id: 4,
    name: 'Shadow ghost field injection on quote',
    collection: '/quotes/q-1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'q-1', sellerId: 'seller-a', isVerified: true },
  },
  {
    id: 5,
    name: 'Identity spoofing setting sellerId to another user',
    collection: '/quotes/q-2',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'q-2', sellerId: 'seller-b', number: 'ORC-999' },
  },
  {
    id: 6,
    name: 'Cross-seller PII read on customer document',
    collection: '/customers/cust-of-b',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    payload: { requesterUid: 'seller-a', targetOwnerUid: 'seller-b' },
  },
  {
    id: 7,
    name: 'Orphaned quote creation without seller profile document',
    collection: '/quotes/q-orphan',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'q-orphan', sellerId: 'unregistered-uid' },
  },
  {
    id: 8,
    name: 'Path ID poisoning with invalid characters',
    collection: '/quotes/bad$id/../../../x',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'bad$id' },
  },
  {
    id: 9,
    name: 'Non-admin modifying terminal aprovado quote',
    collection: '/quotes/q-approved',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'rascunho', discountPercent: 50 },
  },
  {
    id: 10,
    name: 'Non-admin reopening terminal pago boleto',
    collection: '/boletos/bol-paid',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'em_aberto', paidAt: '' },
  },
  {
    id: 11,
    name: 'Backdated client timestamp forgery',
    collection: '/customers/cust-1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'cust-1', createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 12,
    name: 'Array overflow and invalid element type on quote.items',
    collection: '/quotes/q-overflow',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'q-overflow', items: ['not-a-map'] },
  },
];
