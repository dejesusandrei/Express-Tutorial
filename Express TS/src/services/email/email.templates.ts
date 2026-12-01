
/**
 * ============================================================================
 * EMAIL TEMPLATES: kung ano ang laman ng emails
 * ============================================================================
 * Pure functions ito: tumatanggap ng text at gumagawa ng email content.
 * Walang API calls o external settings, kaya madaling i-test.
 *
 * Bawat email ay may dalawang version:
 * - text: plain text version para sa email apps na hindi nagdi-display ng HTML.
 * - html: formatted version para mas maayos tingnan.
 *
 * SECURITY:
 * 1. Lahat ng dynamic text na ilalagay sa HTML ay dumadaan sa escapeHtml().
 *    Para hindi makapag-inject ng HTML o scripts ang special characters.
 * 2. Link lang ang dynamic content sa emails natin. Hindi muna tayo naglalagay
 *    ng user-provided name o ibang input.
 * 3. May instruction palagi kung hindi ang user ang nag-request.
 *    Hindi rin natin sinasabi na hihingin ng support ang password o link.
 * ============================================================================
 */

export type EmailContent = {
  subject: string;
  text: string;
  html: string;
};

// I-convert ang special HTML characters para maging safe silang ipakita.
export const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

// Shared HTML layout para pare-pareho ang design ng emails.
// Inline styles ang gamit dahil may email apps na hindi nagbabasa ng <style> blocks.
const layout = (options: {
  heading: string;
  paragraphs: string[];
  buttonLabel: string;
  link: string;
  footer: string;
}): string => {
  // I-escape muna ang link bago ilagay sa HTML.
  const link = escapeHtml(options.link);

  return `
    <!DOCTYPE html>
      <html>
        <body style="margin:0;padding:24px;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b;">
          <div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:8px;padding:32px;">
            <h1 style="font-size:20px;margin:0 0 16px 0;">${escapeHtml(options.heading)}</h1>
            ${options.paragraphs
              // I-escape ang bawat paragraph bago isama sa HTML.
              .map((p) => `<p style="font-size:15px;line-height:1.5;margin:0 0 16px 0;">${escapeHtml(p)}</p>`)
              .join("\n      ")}
            <p style="margin:24px 0;">
              <a href="${link}" style="background:#2563eb;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;font-size:15px;display:inline-block;">${escapeHtml(options.buttonLabel)}</a>
            </p>
            <p style="font-size:13px;line-height:1.5;color:#52525b;margin:0 0 8px 0;">If the button does not work, copy this address into your browser:</p>
            <p style="font-size:13px;word-break:break-all;color:#52525b;margin:0 0 24px 0;">${link}</p>
            <p style="font-size:13px;line-height:1.5;color:#52525b;margin:0;">${escapeHtml(options.footer)}</p>
          </div>
        </body>
      </html>`;
};

// Email na ipapadala kapag kailangan i-verify ang email address.
export const verificationEmail = (link: string): EmailContent => {
  const paragraphs = [
    "Thanks for signing up. Please confirm that this email address is yours.",
    "The link works only once and expires after a while.",
  ];

  // Message kapag hindi ang recipient ang gumawa ng account.
  const footer =
    "If you did not create an account, you can ignore this email. Nothing will happen.";

  return {
    subject: "Confirm your email address",
    text: [
      ...paragraphs,
      "",
      "Open this link to confirm your email address:",
      link,
      "",
      footer,
    ].join("\n"),
    // Gumamit ng shared layout para consistent ang HTML design.
    html: layout({
      heading: "Confirm your email address",
      paragraphs,
      buttonLabel: "Confirm email",
      link,
      footer,
    }),
  };
};

// Email na ipapadala kapag may password reset request.
export const passwordResetEmail = (link: string): EmailContent => {
  const paragraphs = [
    "Someone asked to reset the password of your account.",
    "The link works only once and expires soon. Never share it: anyone who has it can set a new password.",
  ];

  // Paalala kung hindi ang recipient ang nag-request ng password reset.
  const footer =
    "If you did not ask for this, ignore this email. Your password stays the same.";

  return {
    subject: "Reset your password",
    text: [
      ...paragraphs,
      "",
      "Open this link to choose a new password:",
      link,
      "",
      footer,
    ].join("\n"),
    html: layout({
      heading: "Reset your password",
      paragraphs,
      buttonLabel: "Choose a new password",
      link,
      footer,
    }),
  };
};
