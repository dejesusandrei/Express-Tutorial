import { afterEach, describe, expect, it, vi } from "vitest";

import {
  EmailDeliveryError,
  sendEmail,
  type EmailConfig,
  type EmailMessage,
} from "../../src/services//email/email.transport.js";

/**
 * ============================================================================
 * Testing the email transport with a FAKE fetch
 * ============================================================================
 * No real email is sent and no network is used. We give sendEmail a pretend
 * "fetch" that answers whatever we decide, then check what it was asked and how
 * sendEmail reacted: the right address, the right headers, one retry for
 * temporary problems, none for permanent ones, and no secrets in the errors.
 * ============================================================================
 */

const MESSAGE: EmailMessage = {
  to: "juan@example.com",
  subject: "Hello",
  text: "plain version",
  html: "<p>html version</p>",
};

const BREVO: EmailConfig = {
  provider: "brevo",
  apiKey: "brevo-secret-KEY-123",
  from: "noreply@example.com",
  fromName: "My App",
};

const RESEND: EmailConfig = {
  provider: "resend",
  apiKey: "re_secret-KEY-456",
  from: "noreply@example.com",
  fromName: "My App",
};

const reply = (status: number) => new Response(null, { status });

// A fake fetch, and a sleep that doesn't really wait (tests stay fast).
const fakes = () => {
  const fetchMock = vi.fn();
  const sleepMock = vi.fn(async () => {});

  return {
    fetchMock,
    sleepMock,
    deps: { fetch: fetchMock as unknown as typeof fetch, sleep: sleepMock },
  };
};

// Runs a promise that must fail, and returns the error.
const failureOf = async (promise: Promise<unknown>): Promise<EmailDeliveryError> => {
  try {
    await promise;
  } catch (error) {
    return error as EmailDeliveryError;
  }
  throw new Error("expected sendEmail to fail, but it succeeded");
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("what is sent to the provider", () => {
  it("Brevo: right address, api-key header, and body fields", async () => {
    const { fetchMock, deps } = fakes();
    fetchMock.mockResolvedValueOnce(reply(201));

    await sendEmail(BREVO, MESSAGE, deps);

    const [url, init] = fetchMock.mock.calls[0];

    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({ "api-key": BREVO.apiKey });
    expect(init.headers).not.toHaveProperty("Authorization");
    expect(JSON.parse(init.body)).toEqual({
      sender: { name: "My App", email: "noreply@example.com" },
      to: [{ email: "juan@example.com" }],
      subject: "Hello",
      htmlContent: "<p>html version</p>",
      textContent: "plain version",
    });
  });

  it("Resend: right address, Bearer token, and body fields", async () => {
    const { fetchMock, deps } = fakes();
    fetchMock.mockResolvedValueOnce(reply(200));

    await sendEmail(RESEND, MESSAGE, deps);

    const [url, init] = fetchMock.mock.calls[0];

    expect(url).toBe("https://api.resend.com/emails");
    expect(init.headers).toMatchObject({ Authorization: `Bearer ${RESEND.apiKey}` });
    expect(JSON.parse(init.body)).toEqual({
      from: "My App <noreply@example.com>",
      to: ["juan@example.com"],
      subject: "Hello",
      html: "<p>html version</p>",
      text: "plain version",
    });
  });

  it("always sets a time limit, so a provider that hangs can't hang us", async () => {
    const { fetchMock, deps } = fakes();
    fetchMock.mockResolvedValueOnce(reply(200));

    await sendEmail(BREVO, MESSAGE, deps);

    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });
});

describe("temporary problems are retried ONCE", () => {
  it("a 500 followed by a 200 succeeds, after waiting a little", async () => {
    const { fetchMock, sleepMock, deps } = fakes();
    fetchMock.mockResolvedValueOnce(reply(500)).mockResolvedValueOnce(reply(200));

    await sendEmail(BREVO, MESSAGE, deps);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sleepMock).toHaveBeenCalledTimes(1);
  });

  it("429 (too many requests) is retried", async () => {
    const { fetchMock, deps } = fakes();
    fetchMock.mockResolvedValueOnce(reply(429)).mockResolvedValueOnce(reply(200));

    await sendEmail(BREVO, MESSAGE, deps);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("a network error is retried", async () => {
    const { fetchMock, deps } = fakes();
    fetchMock
      .mockRejectedValueOnce(new Error("socket hang up"))
      .mockResolvedValueOnce(reply(200));

    await sendEmail(BREVO, MESSAGE, deps);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives up after ONE retry (never loops forever)", async () => {
    const { fetchMock, deps } = fakes();
    fetchMock.mockResolvedValue(reply(503));

    const error = await failureOf(sendEmail(BREVO, MESSAGE, deps));

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(error.status).toBe(503);
    expect(error.retryable).toBe(true);
  });
});

describe("permanent problems are NOT retried", () => {
  it("a 401 (bad API key) fails at once", async () => {
    const { fetchMock, sleepMock, deps } = fakes();
    fetchMock.mockResolvedValue(reply(401));

    const error = await failureOf(sendEmail(BREVO, MESSAGE, deps));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sleepMock).not.toHaveBeenCalled();
    expect(error.status).toBe(401);
    expect(error.retryable).toBe(false);
  });

  it("a 400 (bad request) fails at once", async () => {
    const { fetchMock, deps } = fakes();
    fetchMock.mockResolvedValue(reply(400));

    await failureOf(sendEmail(RESEND, MESSAGE, deps));

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("errors never leak secrets", () => {
  it("an HTTP error contains neither the API key nor the recipient", async () => {
    const { fetchMock, deps } = fakes();
    fetchMock.mockResolvedValue(reply(401));

    const error = await failureOf(sendEmail(BREVO, MESSAGE, deps));

    expect(error.message).not.toContain(BREVO.apiKey);
    expect(error.message).not.toContain(MESSAGE.to);
    expect(error.provider).toBe("brevo");
  });

  it("a network error hides the original message", async () => {
    const { fetchMock, deps } = fakes();
    fetchMock.mockRejectedValue(
      new Error(`connect ECONNREFUSED while sending to ${MESSAGE.to} with ${BREVO.apiKey}`)
    );

    const error = await failureOf(sendEmail(BREVO, MESSAGE, deps));

    expect(error.message).not.toContain(BREVO.apiKey);
    expect(error.message).not.toContain(MESSAGE.to);
    expect(error.message).not.toContain("ECONNREFUSED");
  });
});

describe("refuses dangerous or incomplete input before calling the network", () => {
  it("a line break in the recipient (header injection) is refused", async () => {
    const { fetchMock, deps } = fakes();

    await failureOf(
      sendEmail(
        BREVO,
        { ...MESSAGE, to: "a@example.com\r\nBcc: evil@example.com" },
        deps
      )
    );

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a line break in the subject is refused", async () => {
    const { fetchMock, deps } = fakes();

    await failureOf(
      sendEmail(BREVO, { ...MESSAGE, subject: "Hi\nBcc: evil@example.com" }, deps)
    );

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a real provider without an API key or sender is refused", async () => {
    const { fetchMock, deps } = fakes();

    const error = await failureOf(
      sendEmail({ provider: "brevo", fromName: "My App" }, MESSAGE, deps)
    );

    expect(error.message).toContain("not configured");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("the console provider (development only)", () => {
  it("sends nothing over the network", async () => {
    const { fetchMock, deps } = fakes();

    await sendEmail({ provider: "console", fromName: "My App" }, MESSAGE, deps);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is refused in production, where it would print reset links in the logs", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { deps } = fakes();

    const error = await failureOf(
      sendEmail({ provider: "console", fromName: "My App" }, MESSAGE, deps)
    );

    expect(error.message).toContain("not allowed in production");
  });
});