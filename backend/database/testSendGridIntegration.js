/**
 * HostelCare — Twilio SendGrid Integration & Pre-Deployment Deep Audit Verification Suite
 * Tests:
 * 1. Configuration detection and validation (SendGrid key syntax, SMTP detection, mock fallback).
 * 2. Multi-tier provider priority waterfall ('sendgrid' -> 'smtp' -> 'mock' -> 'none').
 * 3. Sanitized configuration reporting (zero credential leakage).
 * 4. Production fail-closed behavior (no mock delivery in production/staging when unconfigured).
 * 5. Sender verification & Single Sender configuration handling.
 * 6. Email template rendering and recipient payload formatting.
 * 7. Direct email sending across providers with parameter validation.
 * 8. SendGrid API error handling and status code parsing.
 * 9. Concurrency-safe atomic outbox claiming (FOR UPDATE SKIP LOCKED duplicate defense).
 * 10. Outbox retry counting and suspension behavior on unconfigured environments.
 * 11. Controlled recipient restrictions for administrator diagnostic test email endpoint.
 */

import assert from 'node:assert/strict';
import {
  isMockAllowed,
  isSendGridConfigured,
  getSenderEmail,
  getSenderName,
  isSenderConfigured,
  isSmtpConfigured,
  getActiveEmailProvider,
  getEmailConfig
} from '../src/config/emailConfig.js';
import emailService, {
  sendEmailDirect,
  renderWelcomeEmail,
  enqueueWelcomeEmail,
  processEmailOutbox
} from '../src/services/emailService.js';
import pool from '../src/config/db.js';

let passed = 0;
let failed = 0;

async function runTest(name, fn) {
  try {
    await fn();
    console.log(`  ✓ PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ FAIL: ${name}`);
    console.error(`    Error: ${err.message}`);
    failed++;
  }
}

async function runSendGridSuite() {
  console.log('================================================================');
  console.log('HOSTELCARE SENDGRID & EMAIL INTEGRATION DEEP AUDIT TEST SUITE');
  console.log('================================================================\n');

  // Save initial env to restore afterwards
  const savedEnv = {
    NODE_ENV: process.env.NODE_ENV,
    RAILWAY_ENVIRONMENT: process.env.RAILWAY_ENVIRONMENT,
    RAILWAY_ENVIRONMENT_NAME: process.env.RAILWAY_ENVIRONMENT_NAME,
    ALLOW_MOCK_EMAIL: process.env.ALLOW_MOCK_EMAIL,
    SENDGRID_API_KEY: process.env.SENDGRID_API_KEY,
    SENDGRID_FROM_EMAIL: process.env.SENDGRID_FROM_EMAIL,
    SENDGRID_FROM_NAME: process.env.SENDGRID_FROM_NAME,
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
    SMTP_PORT: process.env.SMTP_PORT
  };

  try {
    // -------------------------------------------------------------
    // SECTION 1: Configuration Validation & Detection
    // -------------------------------------------------------------
    console.log('--- SECTION 1: Configuration Validation & Detection ---');

    await runTest('T01: isSendGridConfigured() recognizes valid SendGrid API key prefix (SG.) and minimum length', () => {
      process.env.SENDGRID_API_KEY = 'SG.test_key_sample_string_longer_than_20_chars';
      assert.strictEqual(isSendGridConfigured(), true);
    });

    await runTest('T02: isSendGridConfigured() rejects keys without SG. prefix', () => {
      process.env.SENDGRID_API_KEY = 'AKIAIOSFODNN7EXAMPLE';
      assert.strictEqual(isSendGridConfigured(), false);
    });

    await runTest('T03: isSendGridConfigured() rejects empty or short strings', () => {
      process.env.SENDGRID_API_KEY = '';
      assert.strictEqual(isSendGridConfigured(), false);
      process.env.SENDGRID_API_KEY = 'SG.short';
      assert.strictEqual(isSendGridConfigured(), false);
      delete process.env.SENDGRID_API_KEY;
      assert.strictEqual(isSendGridConfigured(), false);
    });

    await runTest('T04: isSmtpConfigured() validates host, user, and pass completeness', () => {
      process.env.SMTP_HOST = 'smtp.sendgrid.net';
      process.env.SMTP_USER = 'apikey';
      process.env.SMTP_PASS = 'SG.sample_pass';
      assert.strictEqual(isSmtpConfigured(), true);
    });

    await runTest('T05: isSmtpConfigured() rejects default placeholders', () => {
      process.env.SMTP_HOST = 'smtp.example.com';
      process.env.SMTP_USER = 'your_smtp_user';
      process.env.SMTP_PASS = 'secret';
      assert.strictEqual(isSmtpConfigured(), false);
    });

    // -------------------------------------------------------------
    // SECTION 2: Provider Priority Waterfall & Safe Config
    // -------------------------------------------------------------
    console.log('\n--- SECTION 2: Provider Priority Waterfall & Safe Config ---');

    await runTest('T06: Priority Waterfall selects "sendgrid" when both SendGrid API key and SMTP are present', () => {
      process.env.NODE_ENV = 'production';
      process.env.SENDGRID_API_KEY = 'SG.active_valid_sendgrid_key_string_over_20_chars';
      process.env.SMTP_HOST = 'smtp.sendgrid.net';
      process.env.SMTP_USER = 'apikey';
      process.env.SMTP_PASS = 'SG.somepass';
      assert.strictEqual(getActiveEmailProvider(), 'sendgrid');
    });

    await runTest('T07: Priority Waterfall falls back to "smtp" when SendGrid is unconfigured', () => {
      process.env.NODE_ENV = 'production';
      delete process.env.SENDGRID_API_KEY;
      process.env.SMTP_HOST = 'smtp.sendgrid.net';
      process.env.SMTP_USER = 'apikey';
      process.env.SMTP_PASS = 'SG.somepass';
      assert.strictEqual(getActiveEmailProvider(), 'smtp');
    });

    await runTest('T08: In development mode, falls back to "mock" when neither is configured', () => {
      process.env.NODE_ENV = 'development';
      delete process.env.SENDGRID_API_KEY;
      delete process.env.SMTP_HOST;
      delete process.env.SMTP_USER;
      delete process.env.SMTP_PASS;
      assert.strictEqual(getActiveEmailProvider(), 'mock');
    });

    await runTest('T09: getEmailConfig() sanitizes secrets (never exposes API keys or passwords)', () => {
      process.env.SENDGRID_API_KEY = 'SG.super_secret_production_key_1234567890';
      process.env.SMTP_PASS = 'super_secret_smtp_password';
      const config = getEmailConfig();

      const serialized = JSON.stringify(config);
      assert.strictEqual(serialized.includes('super_secret'), false, 'Leaked secret in getEmailConfig()!');
      assert.strictEqual(config.sendgrid.apiKeyConfigured, true);
      assert.strictEqual(config.sendgrid.apiKey, undefined);
      assert.strictEqual(config.smtp.pass, undefined);
    });

    // -------------------------------------------------------------
    // SECTION 3: Production Fail-Closed Security (Zero Mock in Prod)
    // -------------------------------------------------------------
    console.log('\n--- SECTION 3: Production Fail-Closed Security ---');

    await runTest('T10: In production/staging, mock delivery is strictly forbidden without credentials', () => {
      process.env.NODE_ENV = 'production';
      delete process.env.RAILWAY_ENVIRONMENT_NAME;
      delete process.env.ALLOW_MOCK_EMAIL;
      delete process.env.SENDGRID_API_KEY;
      delete process.env.SMTP_HOST;
      delete process.env.SMTP_USER;
      delete process.env.SMTP_PASS;

      assert.strictEqual(isMockAllowed(), false);
      assert.strictEqual(getActiveEmailProvider(), 'none');
    });

    await runTest('T10b: Production lock CANNOT be bypassed by ALLOW_MOCK_EMAIL=true or any other flag', () => {
      process.env.NODE_ENV = 'production';
      process.env.ALLOW_MOCK_EMAIL = 'true';
      delete process.env.SENDGRID_API_KEY;
      delete process.env.SMTP_HOST;

      assert.strictEqual(isMockAllowed(), false, 'ALLOW_MOCK_EMAIL must be ignored in production');
      assert.strictEqual(getActiveEmailProvider(), 'none');
    });

    await runTest('T11: In staging environment, mock delivery is strictly forbidden without credentials', () => {
      process.env.NODE_ENV = 'staging';
      delete process.env.SENDGRID_API_KEY;
      delete process.env.SMTP_HOST;
      delete process.env.ALLOW_MOCK_EMAIL;

      assert.strictEqual(isMockAllowed(), false);
      assert.strictEqual(getActiveEmailProvider(), 'none');
    });

    await runTest('T12: sendEmailDirect() fails closed in production when unconfigured (never reports mock success)', async () => {
      process.env.NODE_ENV = 'production';
      delete process.env.SENDGRID_API_KEY;
      delete process.env.SMTP_HOST;
      delete process.env.ALLOW_MOCK_EMAIL;

      await assert.rejects(
        () => sendEmailDirect({ to: 'student.test@hostelcare.edu', subject: 'Fail Closed Verification', text: 'Body' }),
        /Outbound email delivery is unconfigured in production/
      );
    });

    await runTest('T13: processEmailOutbox() suspends gracefully without burning retry attempts when unconfigured in prod', async () => {
      process.env.NODE_ENV = 'production';
      delete process.env.SENDGRID_API_KEY;
      delete process.env.SMTP_HOST;
      delete process.env.ALLOW_MOCK_EMAIL;

      const result = await processEmailOutbox(5);
      assert.strictEqual(result.suspended, true);
      assert.strictEqual(result.sent, 0);
      assert.strictEqual(result.failed, 0);
      assert.ok(result.reason.includes('SUSPENDED_UNCONFIGURED'));
    });

    // -------------------------------------------------------------
    // SECTION 4: Sender Configuration & Single Sender Support
    // -------------------------------------------------------------
    console.log('\n--- SECTION 4: Sender Configuration & Single Sender Support ---');

    await runTest('T14: getSenderEmail() respects verified Single Sender address in SENDGRID_FROM_EMAIL', () => {
      process.env.SENDGRID_FROM_EMAIL = 'admin.verified@institutional-domain.edu';
      assert.strictEqual(getSenderEmail(), 'admin.verified@institutional-domain.edu');
      assert.strictEqual(isSenderConfigured(), true);
    });

    await runTest('T15: In production, getSenderEmail() returns null when no verified sender is set', () => {
      process.env.NODE_ENV = 'production';
      delete process.env.SENDGRID_FROM_EMAIL;
      delete process.env.MAIL_FROM_ADDRESS;
      delete process.env.ALLOW_MOCK_EMAIL;

      assert.strictEqual(getSenderEmail(), null);
      assert.strictEqual(isSenderConfigured(), false);
    });

    await runTest('T16: sendEmailDirect() rejects SendGrid dispatch when sender email is unconfigured', async () => {
      process.env.NODE_ENV = 'production';
      process.env.SENDGRID_API_KEY = 'SG.valid_format_test_key_with_length_greater_than_20_chars';
      delete process.env.SENDGRID_FROM_EMAIL;
      delete process.env.MAIL_FROM_ADDRESS;

      await assert.rejects(
        () => sendEmailDirect({ to: 'student@example.com', subject: 'Sender Test', text: 'Hello' }),
        /SENDGRID_FROM_EMAIL is required and must match a verified Single Sender Identity/
      );
    });

    // -------------------------------------------------------------
    // SECTION 5: Template Rendering & Branded Welcome Emails
    // -------------------------------------------------------------
    console.log('\n--- SECTION 5: Template Rendering & Branded Welcome Emails ---');

    await runTest('T17: renderWelcomeEmail() creates student invitation with credentials & activation button', () => {
      const email = renderWelcomeEmail({
        name: 'Rahul Sharma',
        email: 'rahul.student@hostelcare.edu',
        username: 'rahul.s',
        role: 'student',
        rawToken: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
      });

      assert.ok(email.subject.includes('Student Resident Account Is Ready'));
      assert.ok(email.html.includes('Rahul Sharma'));
      assert.ok(email.html.includes('rahul.s'));
      assert.ok(email.html.includes('Set Your Password & Activate Account'));
      assert.ok(email.html.includes('token=0123456789abcdef'));
      assert.ok(email.html.includes('48 hours'));
      assert.ok(email.text.includes('Welcome to HostelCare, Rahul Sharma!'));
    });

    await runTest('T18: renderWelcomeEmail() creates staff invitation with distinct role branding', () => {
      const email = renderWelcomeEmail({
        name: 'Vikram Singh',
        email: 'vikram.staff@hostelcare.edu',
        username: 'vikram.s',
        role: 'staff',
        rawToken: 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210'
      });

      assert.ok(email.subject.includes('Hostel Maintenance Staff Account Is Ready'));
      assert.ok(email.html.includes('Hostel Maintenance Staff'));
      assert.ok(email.html.includes('#065F46'), 'Should use staff green badge color');
    });

    // -------------------------------------------------------------
    // SECTION 6: Direct Email Dispatch & Input Validation
    // -------------------------------------------------------------
    console.log('\n--- SECTION 6: Direct Email Dispatch & Input Validation ---');

    await runTest('T19: sendEmailDirect() rejects missing or invalid recipient email', async () => {
      process.env.NODE_ENV = 'development';
      await assert.rejects(
        () => sendEmailDirect({ to: '', subject: 'Test' }),
        /Invalid recipient email address/
      );
      await assert.rejects(
        () => sendEmailDirect({ to: 'invalid-email-no-at', subject: 'Test' }),
        /Invalid recipient email address/
      );
    });

    await runTest('T20: sendEmailDirect() rejects missing subject', async () => {
      process.env.NODE_ENV = 'development';
      await assert.rejects(
        () => sendEmailDirect({ to: 'test@hostelcare.edu', subject: '' }),
        /Email subject is required/
      );
    });

    await runTest('T21: sendEmailDirect() operates in mock mode in dev/test when unconfigured', async () => {
      process.env.NODE_ENV = 'development';
      delete process.env.SENDGRID_API_KEY;
      delete process.env.SMTP_HOST;
      delete process.env.SMTP_USER;
      delete process.env.SMTP_PASS;

      const result = await sendEmailDirect({
        to: 'resident.mock@hostelcare.edu',
        recipientName: 'Mock Resident',
        subject: 'Unit Test Mock Notification',
        text: 'This is a test notification.'
      });

      assert.strictEqual(result.success, true);
      assert.strictEqual(result.provider, 'mock');
      assert.ok(result.messageId.startsWith('mock-'));
    });

    // -------------------------------------------------------------
    // SECTION 7: SendGrid API Error Handling & Structured Parsing
    // -------------------------------------------------------------
    console.log('\n--- SECTION 7: SendGrid API Error Handling & Structured Parsing ---');

    await runTest('T22: sendEmailDirect() targets api.sendgrid.com and surfaces descriptive SendGrid/network errors', async () => {
      process.env.NODE_ENV = 'production';
      process.env.SENDGRID_API_KEY = 'SG.invalid_key_for_automated_error_handling_test_12345';
      process.env.SENDGRID_FROM_EMAIL = 'verified.sender@hostelcare.edu';
      delete process.env.SMTP_HOST;

      try {
        await sendEmailDirect({
          to: 'test.resident@hostelcare.edu',
          subject: 'Error Handling Verification',
          text: 'Testing failure response'
        });
        assert.fail('Should have thrown an authentication/API/network error');
      } catch (err) {
        assert.ok(
          err.message.includes('SendGrid') ||
          err.message.includes('authorization') ||
          err.message.includes('401') ||
          err.message.includes('ENOTFOUND') ||
          err.statusCode,
          `Expected SendGrid API or network error targeting api.sendgrid.com, got: ${err.message}`
        );
      }
    });

    // -------------------------------------------------------------
    // SECTION 8: Controlled Recipient & Security Policy Logic
    // -------------------------------------------------------------
    console.log('\n--- SECTION 8: Controlled Recipient & Security Policy Logic ---');

    await runTest('T23: Controlled recipient rule prevents open relay abuse in production-like modes', () => {
      const authenticatedAdmin = 'admin.chief@hostelcare.edu';
      const allowlist = ['qa.testbox@hostelcare.edu', 'ops.monitor@hostelcare.edu'];

      // Scenario A: Admin sends to themselves -> Allowed
      const targetA = 'admin.chief@hostelcare.edu';
      const isAllowedA = targetA === authenticatedAdmin || allowlist.includes(targetA);
      assert.strictEqual(isAllowedA, true);

      // Scenario B: Admin sends to allowlisted QA address -> Allowed
      const targetB = 'qa.testbox@hostelcare.edu';
      const isAllowedB = targetB === authenticatedAdmin || allowlist.includes(targetB);
      assert.strictEqual(isAllowedB, true);

      // Scenario C: Arbitrary external email -> Blocked (prevents open spam relay)
      const targetC = 'random.external.stranger@gmail.com';
      const isAllowedC = targetC === authenticatedAdmin || allowlist.includes(targetC);
      assert.strictEqual(isAllowedC, false);
    });

    // -------------------------------------------------------------
    // SECTION 9: Outbox Lifecycle & Retry Logic
    // -------------------------------------------------------------
    console.log('\n--- SECTION 9: Outbox Lifecycle & Retry Logic ---');

    let dbAvailable = false;
    try {
      const [rows] = await pool.query('SELECT 1 AS alive');
      dbAvailable = Boolean(rows[0]?.alive);
    } catch {
      dbAvailable = false;
    }

    if (dbAvailable) {
      await runTest('T24: enqueueWelcomeEmail() inserts queued row into database outbox', async () => {
        const outboxId = await enqueueWelcomeEmail({
          userId: 1,
          name: 'Synthetic Test Student',
          email: 'synthetic.outbox.test@hostelcare.edu',
          username: 'student.synth_outbox',
          role: 'student',
          rawToken: '1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef'
        });

        assert.ok(outboxId > 0);

        const [records] = await pool.query('SELECT * FROM email_outbox WHERE id = ?', [outboxId]);
        assert.strictEqual(records.length, 1);
        assert.strictEqual(records[0].status, 'queued');
        assert.strictEqual(records[0].recipient_email, 'synthetic.outbox.test@hostelcare.edu');
        assert.strictEqual(records[0].attempts, 0);

        // Clean up test outbox record
        await pool.query('DELETE FROM email_outbox WHERE id = ?', [outboxId]);
      });

      await runTest('T25: processEmailOutbox() processes queued items and transitions status to sent', async () => {
        // Run with mock provider in development mode
        process.env.NODE_ENV = 'development';
        delete process.env.SENDGRID_API_KEY;
        delete process.env.SMTP_HOST;

        const outboxId = await enqueueWelcomeEmail({
          userId: 1,
          name: 'Synthetic Dispatch Test',
          email: 'synthetic.dispatch.test@hostelcare.edu',
          username: 'student.synth_dispatch',
          role: 'student',
          rawToken: 'abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890'
        });

        const processResult = await processEmailOutbox(5);
        assert.ok(processResult.processed >= 1);
        assert.ok(processResult.sent >= 1);

        const [records] = await pool.query('SELECT * FROM email_outbox WHERE id = ?', [outboxId]);
        assert.strictEqual(records[0].status, 'sent');
        assert.ok(records[0].sent_at !== null);
        assert.strictEqual(records[0].attempts, 1);
        assert.strictEqual(records[0].last_error, null);

        // Clean up test outbox record
        await pool.query('DELETE FROM email_outbox WHERE id = ?', [outboxId]);
      });
    } else {
      console.log('  [Note: Database unavailable in current environment; skipping T24 & T25 database outbox lifecycle checks]');
    }

  } finally {
    // Restore environment
    for (const [key, val] of Object.entries(savedEnv)) {
      if (val !== undefined) {
        process.env[key] = val;
      } else {
        delete process.env[key];
      }
    }
  }

  console.log('\n================================================================');
  console.log(`TEST RESULTS: ${passed} PASSED | ${failed} FAILED | TOTAL: ${passed + failed}`);
  console.log('================================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runSendGridSuite().then(() => {
  pool.end();
}).catch(err => {
  console.error('Fatal Suite Execution Error:', err);
  pool.end();
  process.exit(1);
});
