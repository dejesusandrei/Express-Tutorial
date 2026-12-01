import { env } from "../config/env.config.js";
import { passwordResetEmail, verificationEmail } from "./email/email.templates.js";
import { sendEmail } from "./email/email.transport.js";

/**
 * ============================================================================
 * EMAIL SERVICE: the only door the rest of the app uses to send email
 * ============================================================================
 *   email.templates.ts  decides WHAT the email says   (pure text)
 *   email.transport.ts  decides HOW it travels        (HTTPS to the provider)
 *   email.service.ts    connects them to your settings (this file)
 *
 * The function names and arguments are the same as before, so the verification
 * and password reset services do not change, and the tests that replace this
 * whole file with a fake outbox keep working.
 *
 * Callers do NOT wait for these functions (fire and forget), so a slow
 * provider can't make "forgot password" answer slower for real accounts than
 * for unknown ones. If sending fails, the caller logs it.
 * ============================================================================
 */
export const sendVerificationEmail = (
  to: string,
  verifyLink: string
): Promise<void> => sendEmail(env.email, { to, ...verificationEmail(verifyLink) });

export const sendPasswordResetEmail = (
  to: string,
  resetLink: string
): Promise<void> => sendEmail(env.email, { to, ...passwordResetEmail(resetLink) });