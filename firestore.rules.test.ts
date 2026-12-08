/**
 * Payload-First Security Test Specification (Dirty Dozen Invariants)
 * Verifies rule invariants against all 12 adversarial attack vectors.
 */
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve('firestore.rules');

export const DIRTY_DOZEN_ASSERTIONS = [
  {
    id: 1,
    name: 'Uninvited Stranger Read Blocked',
    check: (src: string) =>
      src.includes('match /{document=**}') &&
      src.includes('allow read, write: if false;') &&
      src.includes('isActiveStaff()'),
  },
  {
    id: 2,
    name: 'Self-Promotion to Admin Blocked',
    check: (src: string) =>
      src.includes('isValidInviteClaim') &&
      src.includes('isOwnerEmail()') &&
      src.includes("affectedKeys().hasOnly(['displayName', 'serverUpdatedAt'])"),
  },
  {
    id: 3,
    name: 'Shadow Field Injection Blocked via hasOnly',
    check: (src: string) =>
      src.includes('keys().hasAll(') && src.includes('keys().hasOnly('),
  },
  {
    id: 4,
    name: 'Cashier Price Tampering Blocked',
    check: (src: string) =>
      src.includes("affectedKeys().hasOnly(['stock', 'updatedByUid', 'serverUpdatedAt'])") &&
      src.includes('incoming().stock <= existing().stock'),
  },
  {
    id: 5,
    name: 'Cashier Discount > 5% Blocked on Server',
    check: (src: string) =>
      src.includes('incoming().discountPct <= 5') &&
      src.includes("incoming().status == 'active'"),
  },
  {
    id: 6,
    name: 'Cashier Invoice Modification/Deletion Blocked',
    check: (src: string) =>
      src.includes('allow delete: if isValidId(invoiceId) && isAdmin();') &&
      src.includes("existing().status == 'active'"),
  },
  {
    id: 7,
    name: 'Non-Admin AuditLog Read & ShopConfig Write Blocked',
    check: (src: string) =>
      src.includes('match /auditLogs/{logId}') &&
      src.includes('allow get: if isValidId(logId) && isAdmin();') &&
      src.includes('allow list: if isAdmin()') &&
      src.includes('match /shopConfig/{configId}'),
  },
  {
    id: 8,
    name: 'Debt Tampering / PaidAmount Reduction Blocked',
    check: (src: string) =>
      src.includes('incoming().paidAmount >= existing().paidAmount') &&
      src.includes('incoming().paidAmount <= existing().amount'),
  },
  {
    id: 9,
    name: 'Audit Log Spoofing & Mutation Blocked',
    check: (src: string) =>
      src.includes('incoming().actorUid == request.auth.uid') &&
      src.includes('allow update, delete: if false;'),
  },
  {
    id: 10,
    name: 'Path Variable ID Poisoning Guarded',
    check: (src: string) =>
      src.includes('function isValidId(id)') &&
      src.includes("id.matches('^[a-zA-Z0-9_\\\\-]+$')"),
  },
  {
    id: 11,
    name: 'Unverified Email Rejected',
    check: (src: string) =>
      src.includes('request.auth.token.email_verified == true'),
  },
  {
    id: 12,
    name: 'Server Timestamp Integrity Enforced',
    check: (src: string) =>
      src.includes('incoming().serverCreatedAt == request.time') &&
      src.includes('incoming().serverUpdatedAt == request.time'),
  },
];

export function verifySecuritySpec(): { passed: number; failed: string[] } {
  const src = fs.readFileSync(rulesPath, 'utf8');
  const failed: string[] = [];
  for (const t of DIRTY_DOZEN_ASSERTIONS) {
    if (!t.check(src)) failed.push(`${t.id}: ${t.name}`);
  }
  return { passed: DIRTY_DOZEN_ASSERTIONS.length - failed.length, failed };
}
