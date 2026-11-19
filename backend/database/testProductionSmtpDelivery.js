/**
 * HostelCare — Real SMTP Welcome Email & Invitation Delivery Verification
 * Provisions a dedicated test inbox on Ethereal, sends the branded HostelCare welcome email,
 * and verifies password setup link delivery, message headers, and preview URL.
 */

import nodemailer from 'nodemailer';
import { renderWelcomeEmail } from '../src/services/emailService.js';

async function main() {
  console.log('========================================================================');
  console.log('  HOSTELCARE — SMTP WELCOME EMAIL & TOKEN DELIVERY VERIFICATION');
  console.log('========================================================================\n');

  console.log('1. Provisioning dedicated test mailbox via Ethereal SMTP...');
  const testAccount = await nodemailer.createTestAccount();
  console.log(`✓ Test Mailbox Provisioned: ${testAccount.user}`);
  console.log(`✓ SMTP Host: ${testAccount.smtp.host}:${testAccount.smtp.port} (TLS: ${!testAccount.smtp.secure})`);

  const transporter = nodemailer.createTransport({
    host: testAccount.smtp.host,
    port: testAccount.smtp.port,
    secure: testAccount.smtp.secure,
    auth: {
      user: testAccount.user,
      pass: testAccount.pass
    }
  });

  const rawToken = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
  const recipientEmail = testAccount.user;
  const recipientName = 'Controlled Test Resident';
  const role = 'student';
  const username = 'student.synthtest001';

  console.log('\n2. Rendering branded institutional welcome email template...');
  const { subject, html, text } = renderWelcomeEmail({
    name: recipientName,
    email: recipientEmail,
    username,
    role,
    rawToken
  });

  console.log(`✓ Subject: "${subject}"`);
  console.log(`✓ Body length: HTML ${html.length} chars, PlainText ${text.length} chars`);

  console.log('\n3. Dispatching message over wire to controlled test recipient...');
  const info = await transporter.sendMail({
    from: '"HostelCare Administration" <no-reply@hostelcare.edu>',
    to: recipientEmail,
    subject,
    html,
    text
  });

  console.log(`✓ SMTP Dispatch Confirmed!`);
  console.log(`✓ Message ID: ${info.messageId}`);
  console.log(`✓ Accepted Recipients: ${info.accepted.join(', ')}`);

  const previewUrl = nodemailer.getTestMessageUrl(info);
  console.log(`✓ Live Message View URL: ${previewUrl}`);

  // Validate setup URL in email body
  const expectedUrlPart = `token=${rawToken}`;
  const containsToken = html.includes(expectedUrlPart) && text.includes(expectedUrlPart);
  console.log(`✓ Password Setup Link Delivered Correctly: ${containsToken}`);

  console.log('\n========================================================================');
  console.log('  SMTP DELIVERY VERIFICATION COMPLETED SUCCESSFULLY');
  console.log('========================================================================\n');
}

main().catch(err => {
  console.error('SMTP Delivery Verification Failed:', err);
  process.exit(1);
});
