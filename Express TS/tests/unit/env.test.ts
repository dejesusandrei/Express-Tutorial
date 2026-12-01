import { describe, expect, it } from "vitest";

import { parseEnv } from "../../src/config/parseEnv.js";

/**
 * ============================================================================
 * Testing environment validation
 * ============================================================================
 * parseEnv is a pure function: we hand it a fake "env" object and check what
 * comes back (or what it complains about). We never touch the real .env.
 * ============================================================================
 */

const SECRET = "x7Kp2mQ9vL4nR8sT1wY6zB3cD5fG0hJa"; // 32 characters, random-looking

// A fully valid environment. Each test changes only what it cares about.
const validEnv = (overrides: Record<string, string | undefined> = {}) => ({
  NODE_ENV: "development",
  PORT: "3000",
  FRONTEND_URL: "http://localhost:5173",
  DB_HOST: "localhost",
  DB_PORT: "5432",
  DB_NAME: "express_dev",
  DB_USER: "postgres",
  DB_PASSWORD: "db-password-VALUE-123",
  JWT_SECRET: SECRET,
  EMAIL_PROVIDER: "brevo",
  EMAIL_API_KEY: "brevo-api-key-VALUE-000",
  EMAIL_FROM: "noreply@example.com",
  ...overrides,
});

// Runs parseEnv and returns the error message ("" if it did not throw).
const errorOf = (raw: Record<string, string | undefined>): string => {
  try {
    parseEnv(raw);
    return "";
  } catch (error) {
    return (error as Error).message;
  }
};

describe("parseEnv: valid settings", () => {
  it("returns typed settings (numbers are real numbers)", () => {
    const env = parseEnv(validEnv());

    expect(env.port).toBe(3000);
    expect(env.frontendUrl).toBe("http://localhost:5173");
    expect(env.jwtSecret).toBe(SECRET);
    expect(env.isProduction).toBe(false);
    expect(env.db).toEqual({
      host: "localhost",
      port: 5432,
      name: "express_dev",
      user: "postgres",
      password: "db-password-VALUE-123",
      ssl: false,
    });
  });

  it("uses safe defaults for optional settings", () => {
    const env = parseEnv(
      validEnv({
        NODE_ENV: undefined,
        PORT: undefined,
        DB_HOST: undefined,
        DB_PORT: undefined,
        TRUST_PROXY: undefined,
      })
    );

    expect(env.nodeEnv).toBe("development");
    expect(env.port).toBe(3000);
    expect(env.db.host).toBe("localhost");
    expect(env.db.port).toBe(5432);
    expect(env.trustProxy).toBe(0);
  });

  it("treats an empty value (PORT=) as not set, NOT as port 0", () => {
    expect(parseEnv(validEnv({ PORT: "" })).port).toBe(3000);
  });

  it("returns a frozen object (settings can't change at runtime)", () => {
    const env = parseEnv(validEnv());

    expect(Object.isFrozen(env)).toBe(true);
    expect(Object.isFrozen(env.db)).toBe(true);
  });
});

describe("parseEnv: secrets", () => {
  it("refuses to start without JWT_SECRET (no silent default)", () => {
    expect(errorOf(validEnv({ JWT_SECRET: undefined }))).toContain("JWT_SECRET");
  });

  it("rejects a JWT_SECRET shorter than 32 characters", () => {
    expect(errorOf(validEnv({ JWT_SECRET: "a".repeat(31) }))).toContain(
      "JWT_SECRET"
    );
  });

  it("accepts exactly 32 characters", () => {
    expect(errorOf(validEnv({ JWT_SECRET: "a1".repeat(16) }))).toBe("");
  });

  it("rejects a placeholder secret copied from an example", () => {
    expect(
      errorOf(validEnv({ JWT_SECRET: "changeme".padEnd(40, "x") }))
    ).toContain("JWT_SECRET");
  });

  it("NEVER prints the JWT secret in the error message", () => {
    const leaky = "my-short-secret-VALUE";

    expect(errorOf(validEnv({ JWT_SECRET: leaky }))).not.toContain(leaky);
  });

  it("NEVER prints the database password in the error message", () => {
    // Something else is wrong, and the message must still not leak the password.
    const message = errorOf(validEnv({ PORT: "abc" }));

    expect(message).toContain("PORT");
    expect(message).not.toContain("db-password-VALUE-123");
  });
});

describe("parseEnv: database settings", () => {
  it("requires DB_NAME, DB_USER, and DB_PASSWORD", () => {
    expect(errorOf(validEnv({ DB_NAME: undefined }))).toContain("DB_NAME");
    expect(errorOf(validEnv({ DB_USER: undefined }))).toContain("DB_USER");
    expect(errorOf(validEnv({ DB_PASSWORD: undefined }))).toContain("DB_PASSWORD");
  });

  it("rejects a DB_PORT that is not a number or out of range", () => {
    expect(errorOf(validEnv({ DB_PORT: "abc" }))).toContain("DB_PORT");
    expect(errorOf(validEnv({ DB_PORT: "70000" }))).toContain("DB_PORT");
  });
});

describe("parseEnv: other settings", () => {
  it("rejects a FRONTEND_URL that is not a URL", () => {
    expect(errorOf(validEnv({ FRONTEND_URL: "not a url" }))).toContain(
      "FRONTEND_URL"
    );
  });

  it("rejects an unknown NODE_ENV", () => {
    expect(errorOf(validEnv({ NODE_ENV: "staging" }))).toContain("NODE_ENV");
  });

  it("rejects a PORT that is not a number or out of range", () => {
    expect(errorOf(validEnv({ PORT: "abc" }))).toContain("PORT");
    expect(errorOf(validEnv({ PORT: "70000" }))).toContain("PORT");
    expect(errorOf(validEnv({ PORT: "0" }))).toContain("PORT");
  });
});

describe("parseEnv: production rules", () => {
  it("requires https:// for FRONTEND_URL in production", () => {
    const message = errorOf(
      validEnv({ NODE_ENV: "production", FRONTEND_URL: "http://myapp.com" })
    );

    expect(message).toContain("FRONTEND_URL");
    expect(message).toContain("https://");
  });

  it("accepts an https FRONTEND_URL in production", () => {
    const env = parseEnv(
      validEnv({ NODE_ENV: "production", FRONTEND_URL: "https://myapp.com" })
    );

    expect(env.isProduction).toBe(true);
  });

  it("allows http://localhost outside production", () => {
    expect(errorOf(validEnv({ NODE_ENV: "development" }))).toBe("");
  });
});

describe("parseEnv: reports ALL problems at once", () => {
  it("lists every bad setting, so you fix them in one go", () => {
    const message = errorOf(
      validEnv({ JWT_SECRET: undefined, FRONTEND_URL: "nope", DB_NAME: undefined })
    );

    expect(message).toContain("JWT_SECRET");
    expect(message).toContain("FRONTEND_URL");
    expect(message).toContain("DB_NAME");
  });
});

describe("parseEnv: API docs switch", () => {
  it("docs are ON by default in development", () => {
    expect(parseEnv(validEnv({ NODE_ENV: "development" })).docsEnabled).toBe(true);
  });

  it("docs are OFF by default in production (don't publish a map of the API)", () => {
    const env = parseEnv(
      validEnv({ NODE_ENV: "production", FRONTEND_URL: "https://myapp.com" })
    );

    expect(env.docsEnabled).toBe(false);
  });

  it("an explicit API_DOCS_ENABLED=true wins, even in production", () => {
    const env = parseEnv(
      validEnv({
        NODE_ENV: "production",
        FRONTEND_URL: "https://myapp.com",
        API_DOCS_ENABLED: "true",
      })
    );

    expect(env.docsEnabled).toBe(true);
  });

  it("an explicit API_DOCS_ENABLED=false turns docs off in development", () => {
    expect(
      parseEnv(validEnv({ API_DOCS_ENABLED: "false" })).docsEnabled
    ).toBe(false);
  });

  it("rejects an API_DOCS_ENABLED that is not true or false", () => {
    expect(errorOf(validEnv({ API_DOCS_ENABLED: "yes" }))).toContain(
      "API_DOCS_ENABLED"
    );
  });
});

describe("parseEnv: deployment settings", () => {
  it("DB_SSL is off by default and can be turned on", () => {
    expect(parseEnv(validEnv()).db.ssl).toBe(false);
    expect(parseEnv(validEnv({ DB_SSL: "true" })).db.ssl).toBe(true);
  });

  it("rejects a DB_SSL that is not true or false", () => {
    expect(errorOf(validEnv({ DB_SSL: "yes" }))).toContain("DB_SSL");
  });

  it("COOKIE_SAMESITE defaults to lax", () => {
    expect(parseEnv(validEnv()).cookieSameSite).toBe("lax");
  });

  it("COOKIE_SAMESITE=none is rejected outside production (the cookie would not be Secure)", () => {
    const message = errorOf(validEnv({ COOKIE_SAMESITE: "none" }));

    expect(message).toContain("COOKIE_SAMESITE");
    expect(message).toContain("production");
  });

  it("COOKIE_SAMESITE=none is accepted in production", () => {
    const env = parseEnv(
      validEnv({
        NODE_ENV: "production",
        FRONTEND_URL: "https://myapp.com",
        COOKIE_SAMESITE: "none",
      })
    );

    expect(env.cookieSameSite).toBe("none");
  });

  it("rejects an unknown COOKIE_SAMESITE", () => {
    expect(errorOf(validEnv({ COOKIE_SAMESITE: "maybe" }))).toContain(
      "COOKIE_SAMESITE"
    );
  });
});

describe("parseEnv: email settings", () => {
  it("defaults to the console provider when nothing is set", () => {
    const env = parseEnv(
      validEnv({
        EMAIL_PROVIDER: undefined,
        EMAIL_API_KEY: undefined,
        EMAIL_FROM: undefined,
      })
    );

    expect(env.email.provider).toBe("console");
    expect(env.email.fromName).toBe("Express TS API");
  });

  it("a real provider needs an API key", () => {
    expect(errorOf(validEnv({ EMAIL_API_KEY: undefined }))).toContain(
      "EMAIL_API_KEY"
    );
  });

  it("a real provider needs a sender address", () => {
    expect(errorOf(validEnv({ EMAIL_FROM: undefined }))).toContain("EMAIL_FROM");
  });

  it("rejects a sender address that is not an email", () => {
    expect(errorOf(validEnv({ EMAIL_FROM: "not-an-email" }))).toContain(
      "EMAIL_FROM"
    );
  });

  it("rejects a sender name with < > or a double quote (it could break the From header)", () => {
    expect(
      errorOf(validEnv({ EMAIL_FROM_NAME: "Evil <evil@example.com>" }))
    ).toContain("EMAIL_FROM_NAME");
  });

  it("rejects an unknown provider", () => {
    expect(errorOf(validEnv({ EMAIL_PROVIDER: "carrier-pigeon" }))).toContain(
      "EMAIL_PROVIDER"
    );
  });

  it("production must use a real provider (console would print reset links in the logs)", () => {
    const message = errorOf(
      validEnv({
        NODE_ENV: "production",
        FRONTEND_URL: "https://myapp.com",
        EMAIL_PROVIDER: "console",
      })
    );

    expect(message).toContain("EMAIL_PROVIDER");
    expect(message).toContain("production");
  });

  it("production with a real provider is accepted, and the settings come back frozen", () => {
    const env = parseEnv(
      validEnv({ NODE_ENV: "production", FRONTEND_URL: "https://myapp.com" })
    );

    expect(env.email).toEqual({
      provider: "brevo",
      apiKey: "brevo-api-key-VALUE-000",
      from: "noreply@example.com",
      fromName: "Express TS API",
    });
    expect(Object.isFrozen(env.email)).toBe(true);
  });

  it("NEVER prints the email API key in an error message", () => {
    const message = errorOf(
      validEnv({
        EMAIL_PROVIDER: "carrier-pigeon",
        EMAIL_API_KEY: "api-key-VALUE-789",
      })
    );

    expect(message).toContain("EMAIL_PROVIDER");
    expect(message).not.toContain("api-key-VALUE-789");
  });
});