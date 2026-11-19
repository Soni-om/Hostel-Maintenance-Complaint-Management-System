/**
 * HostelCare — Production Account Password Security Audit
 * Analyzes password hashes for shared or default passwords, hash algorithms,
 * and onboarding status without exposing passwords or hashes in plaintext.
 */

import pool from '../src/config/db.js';
import bcrypt from 'bcryptjs';

async function auditPasswords() {
  console.log('========================================================================');
  console.log('  HOSTELCARE — PRODUCTION PASSWORD SECURITY AUDIT');
  console.log('========================================================================\n');

  const connection = await pool.getConnection();
  try {
    const [users] = await connection.query(`
      SELECT id, name, email, username, role, password_hash, account_status, onboarding_status, created_at
      FROM users
      ORDER BY id ASC
    `);

    console.log(`Total production accounts audited: ${users.length}`);

    let bcryptCount = 0;
    let nonBcryptCount = 0;
    let nullHashCount = 0;
    const hashMap = new Map();

    for (const u of users) {
      const hash = u.password_hash;
      if (!hash) {
        nullHashCount++;
        continue;
      }
      if (hash.startsWith('$2a$') || hash.startsWith('$2b$') || hash.startsWith('$2y$')) {
        bcryptCount++;
      } else {
        nonBcryptCount++;
      }

      if (!hashMap.has(hash)) {
        hashMap.set(hash, []);
      }
      hashMap.get(hash).push({
        id: u.id,
        name: u.name,
        role: u.role,
        username: u.username,
        email: u.email,
        onboarding_status: u.onboarding_status
      });
    }

    console.log(`\n--- HASH ALGORITHM AUDIT ---`);
    console.log(`Bcrypt Hashes ($2a/$2b): ${bcryptCount} (${Math.round((bcryptCount / users.length) * 100)}%)`);
    console.log(`Non-Bcrypt / Weak Hashes: ${nonBcryptCount}`);
    console.log(`Missing / Null Hashes: ${nullHashCount}`);

    console.log(`\n--- SHARED HASH / DEFAULT PASSWORD ANALYSIS ---`);
    console.log(`Distinct Password Hashes: ${hashMap.size}`);

    let sharedGroupsCount = 0;
    let accountsWithSharedHash = 0;

    for (const [hash, accounts] of hashMap.entries()) {
      if (accounts.length > 1) {
        sharedGroupsCount++;
        accountsWithSharedHash += accounts.length;
        const maskedHash = hash.substring(0, 7) + '...' + hash.substring(hash.length - 4);
        console.log(`\n[ALERT] Shared Hash Group #${sharedGroupsCount} [${maskedHash}] shared by ${accounts.length} accounts:`);
        for (const acc of accounts) {
          console.log(`   - ID ${acc.id}: ${acc.username} (${acc.role}) - ${acc.name} <${acc.email}> [onboarding: ${acc.onboarding_status}]`);
        }
      }
    }

    console.log(`\n--- SUMMARY & RISK ASSESSMENT ---`);
    console.log(`Accounts with shared password hash: ${accountsWithSharedHash} / ${users.length} (${Math.round((accountsWithSharedHash / users.length) * 100)}%)`);
    console.log(`Accounts with unique password hash: ${users.length - accountsWithSharedHash} / ${users.length}`);

    // Check if the shared hash matches common default "Password@123"
    let defaultSeedMatches = 0;
    for (const [hash, accounts] of hashMap.entries()) {
      const isDefault = await bcrypt.compare('Password@123', hash);
      if (isDefault) {
        defaultSeedMatches += accounts.length;
        console.log(`\n[CRITICAL FINDING] ${accounts.length} accounts are currently using the default development/seed password ('Password@123'):`);
        for (const a of accounts) {
          console.log(`   - User ID ${a.id}: ${a.username} (${a.role})`);
        }
      }
    }

    console.log('\n========================================================================');
    console.log('  PASSWORD AUDIT COMPLETE');
    console.log('========================================================================\n');
  } finally {
    connection.release();
  }
}

auditPasswords()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('Audit Error:', err);
    process.exit(1);
  });
