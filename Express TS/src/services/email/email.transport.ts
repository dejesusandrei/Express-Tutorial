
import { logger } from "../../utils/logger.js";

/**
 * ============================================================================
 * EMAIL TRANSPORT: ang taga-deliver ng emails
 * ============================================================================
 * Tumatanggap ng ready-made email at ipinapadala ito sa email provider
 * gaya ng Brevo o Resend gamit ang HTTPS API.
 *
 * BAKIT HTTPS AT HINDI SMTP?
 * Free Render web services block outbound SMTP ports (25, 465, 587).
 * HTTPS uses port 443, kaya API-based email sending ang gagamitin natin.
 *
 * SECURITY AT RELIABILITY:
 * - Timeout: hanggang 10 seconds lang maghihintay sa provider.
 * - Retry: isang beses lang uulit kapag temporary error ang nangyari.
 * - Safe errors: hindi isasama sa errors ang API key, recipient, o email link.
 * - Header injection: tatanggihan ang recipient o subject na may line breaks.
 *
 * Walang direct dependency sa environment variables.
 * Ipapasa natin ang settings bilang config para madaling i-test.
 * ============================================================================
 */

export type EmailProvider = "console" | "brevo" | "resend";

export type EmailConfig = {
  provider: EmailProvider;
  apiKey?: string;
  from?: string;
  fromName: string;
};

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

export type EmailDeps = {
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
};

// Custom error para makilala natin ang email delivery failures.
export class EmailDeliveryError extends Error {
  readonly provider: string;
  readonly status: number | undefined;
  readonly retryable: boolean;

  constructor(
    message: string,
    provider: string,
    status?: number,
    retryable = false
  ) {
    super(message);
    this.name = "EmailDeliveryError";
    this.provider = provider;
    this.status = status;
    this.retryable = retryable;
  }
}

// Maximum time na hihintayin ang isang API request.
const REQUEST_TIMEOUT_MS = 10_000;

// Maghintay ng kalahating segundo bago mag-retry.
const RETRY_DELAY_MS = 500;

// Two attempts = original request + one retry.
const MAX_ATTEMPTS = 2;

// Helper function para maghintay bago mag-retry.
const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

// Temporary HTTP errors lang ang puwedeng i-retry.
// Halimbawa: 429 (rate limit) at 5xx (server errors).
const isRetryableStatus = (status: number): boolean =>
  status === 429 || status >= 500;

type ProviderRequest = {
  url: string;
  headers: Record<string, string>;
  body: string;
};

// Gumawa ng request depende sa napiling email provider.
// Magkakaiba ang API URL, authentication header, at body format nila.
const buildRequest = (
  config: EmailConfig,
  message: EmailMessage
): ProviderRequest => {
  const apiKey = config.apiKey as string;
  const from = config.from as string;

  if (config.provider === "brevo") {
    return {
      url: "https://api.brevo.com/v3/smtp/email",
      headers: {
        "api-key": apiKey,
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        sender: { name: config.fromName, email: from },
        to: [{ email: message.to }],
        subject: message.subject,
        htmlContent: message.html,
        textContent: message.text,
      }),
    };
  }

  // Kung hindi Brevo, Resend ang gagamitin.
  return {
    url: "https://api.resend.com/emails",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: `${config.fromName} <${from}>`,
      to: [message.to],
      subject: message.subject,
      html: message.html,
      text: message.text,
    }),
  };
};

export const sendEmail = async (
  config: EmailConfig,
  message: EmailMessage,
  deps: EmailDeps = {}
): Promise<void> => {
  // Reject kapag may line break sa recipient o subject.
  // Para hindi makapag-inject ng additional email headers.
  if (/[\r\n]/.test(message.to) || /[\r\n]/.test(message.subject)) {
    throw new EmailDeliveryError("Invalid characters in the recipient or the subject", config.provider);
  }

  // ---- DEVELOPMENT: console provider ------------------------------

  // I-print lang ang email sa terminal, walang actual sending.
  if (config.provider === "console") {
    // Extra protection: bawal gamitin ang console provider sa production.
    // Ayaw nating lumabas ang password reset links sa production logs.
    if (process.env.NODE_ENV === "production") {
      throw new EmailDeliveryError("The console email provider is not allowed in production", config.provider);
    }

    logger.info({ event: "email.console", to: message.to, subject: message.subject, text: message.text }, "DEV EMAIL (not sent)" );
    return;
  }

  // Kailangan ang API key at sender email para makapagpadala.
  if (!config.apiKey || !config.from) {
    throw new EmailDeliveryError("The email provider is not configured", config.provider);
  }

  // ---- ACTUAL EMAIL SENDING ---------------------------------------

  // Gamitin ang custom fetch/sleep kung may ipinasa ang tests.
  // Kung wala, gamitin ang built-in fetch at default sleep.
  const doFetch = deps.fetch ?? fetch;
  const sleep = deps.sleep ?? defaultSleep;

  // Ihanda ang URL, headers, at body ng provider request.
  const request = buildRequest(config, message);

  let lastError: EmailDeliveryError | undefined;

  // Subukan mag-send hanggang dalawang beses.
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const response = await doFetch(request.url, {
        method: "POST",
        headers: request.headers,
        body: request.body,

        // Automatic timeout kapag lumampas sa 10 seconds.
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      // Basahin ang response body pero huwag i-log.
      // Para hindi aksidenteng mailabas ang sensitive information.
      await response.text().catch(() => "");

      // Kapag successful ang HTTP response, tapos na.
      if (response.ok) {
        return;
      }

      // Kapag failed, gumawa ng safe error.
      lastError = new EmailDeliveryError(
        `${config.provider} answered HTTP ${response.status}`,
        config.provider,
        response.status,
        isRetryableStatus(response.status)
      );
    } catch {
      // Network error, DNS issue, o request timeout.
      // Temporary failure ito kaya puwedeng mag-retry.
      lastError = new EmailDeliveryError(
        `${config.provider} could not be reached`,
        config.provider,
        undefined,
        true
      );
    }

    // Stop kapag permanent error o naubos na ang attempts.
    if (!lastError.retryable || attempt === MAX_ATTEMPTS) {
      break;
    }

    // Maghintay muna bago ang final retry.
    await sleep(RETRY_DELAY_MS);
  }

  // Ibalik ang final error kapag hindi successful ang sending.
  throw lastError as EmailDeliveryError;
};
