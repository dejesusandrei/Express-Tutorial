import { describe, expect, it } from "vitest";

import {
  escapeHtml,
  passwordResetEmail,
  verificationEmail,
} from "../../src/services/email/email.templates";

/**
 * ============================================================================
 * Testing the email templates
 * ============================================================================
 * Pure functions: give a link, get an email. We check that the link is there,
 * that both versions exist, and that hostile text can't inject HTML.
 * ============================================================================
 */

const LINK = `https://app.example.com/verify-email?token=${"a".repeat(64)}`;

describe("verificationEmail", () => {
  it("has a subject, a plain-text version, and an HTML version", () => {
    const email = verificationEmail(LINK);

    expect(email.subject).toBeTruthy();
    expect(email.text).toBeTruthy();
    expect(email.html).toContain("<html>");
  });

  it("puts the link in BOTH versions", () => {
    const email = verificationEmail(LINK);

    expect(email.text).toContain(LINK);
    expect(email.html).toContain(LINK);
  });

  it("says what to do if it was not you", () => {
    expect(verificationEmail(LINK).text.toLowerCase()).toContain("ignore");
  });
});

describe("passwordResetEmail", () => {
  it("puts the link in BOTH versions", () => {
    const email = passwordResetEmail(LINK);

    expect(email.text).toContain(LINK);
    expect(email.html).toContain(LINK);
  });

  it("warns not to share the link, and says the password stays the same if ignored", () => {
    const text = passwordResetEmail(LINK).text;

    expect(text).toContain("Never share");
    expect(text).toContain("password stays the same");
  });

  it("has a different subject than the verification email", () => {
    expect(passwordResetEmail(LINK).subject).not.toBe(
      verificationEmail(LINK).subject
    );
  });
});

describe("HTML safety", () => {
  it("escapeHtml turns markup characters into harmless text", () => {
    expect(escapeHtml(`<a href="x">&'`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&amp;&#39;"
    );
  });

  it("a hostile link cannot inject a script into the HTML version", () => {
    const evil = 'https://x.example/?a="><script>alert(1)</script>';

    const { html, text } = verificationEmail(evil);

    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    // The plain-text version is not HTML, so it keeps the text as it is.
    expect(text).toContain(evil);
  });
});