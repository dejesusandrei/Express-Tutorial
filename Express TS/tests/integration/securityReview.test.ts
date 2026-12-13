import { beforeEach, describe, expect, it, vi } from "vitest";

import { query } from "../../src/utils/databaseQueryHelper.js";
import { resetDatabase } from "../helpers/db.js";
import { clearOutbox } from "../helpers/emailOutbox.js";
import {
  createVerifiedUser,
  deleteAs,
  get,
  getAs,
  loginUser,
  postAs,
} from "../helpers/http.js";

vi.mock("../../src/services/email.service.js", async () => {
  const { outbox } = await import("../helpers/emailOutbox.js");

  return {
    sendVerificationEmail: async (to: string, link: string) => {
      outbox.verification.push({ to, link });
    },
    sendPasswordResetEmail: async (to: string, link: string) => {
      outbox.reset.push({ to, link });
    },
  };
});

/**
 * ============================================================================
 * INTEGRATION TESTS: findings of the final security review
 * ============================================================================
 * Each test below protects a fix made during the review, so it can't quietly
 * come back.
 * ============================================================================
 */

const ADMIN = "admin@example.com";
const ADMIN_TWO = "admin2@example.com";
const USER = "user@example.com";
const PASSWORD = "correct-horse-battery";

const tokenFor = async (email: string): Promise<string> => {
  const res = await loginUser(email, PASSWORD);
  return res.body.data.accessToken;
};

const idOf = async (email: string): Promise<string> => {
  const { rows } = await query<{ id: string }>(
    "SELECT id FROM users WHERE email = $1",
    [email]
  );
  return rows[0].id;
};

const exists = async (id: string): Promise<boolean> => {
  const { rows } = await query("SELECT 1 FROM users WHERE id = $1", [id]);
  return rows.length === 1;
};

beforeEach(async () => {
  await resetDatabase();
  clearOutbox();
  vi.spyOn(console, "error").mockImplementation(() => {});

  await createVerifiedUser(ADMIN, PASSWORD);
  await createVerifiedUser(ADMIN_TWO, PASSWORD);
  await createVerifiedUser(USER, PASSWORD);
  await query("UPDATE users SET role = 'admin' WHERE email = ANY($1)", [
    [ADMIN, ADMIN_TWO],
  ]);
});

describe("unknown routes answer in the standard error shape", () => {
  it("GET on a route that doesn't exist", async () => {
    const res = await get("/api/this-does-not-exist");

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({
      success: false,
      error: { status: 404, code: "ROUTE_NOT_FOUND" },
    });
  });

  it("does not repeat what the visitor typed", async () => {
    const res = await get("/api/secret-path-xyz");

    expect(JSON.stringify(res.body)).not.toContain("secret-path-xyz");
  });
});

describe("pagination limits", () => {
  it("limit 100 is fine, 101 is rejected", async () => {
    const token = await tokenFor(USER);

    expect((await getAs("/api/tasks?limit=100", token)).status).toBe(200);
    expect((await getAs("/api/tasks?limit=101", token)).status).toBe(400);
  });

  it("page 10000 is fine, 10001 is rejected", async () => {
    const token = await tokenFor(USER);

    expect((await getAs("/api/tasks?page=10000", token)).status).toBe(200);
    expect((await getAs("/api/tasks?page=10001", token)).status).toBe(400);
  });

  it("zero, text, and negative values are rejected", async () => {
    const token = await tokenFor(USER);

    expect((await getAs("/api/tasks?page=0", token)).status).toBe(400);
    expect((await getAs("/api/tasks?limit=0", token)).status).toBe(400);
    expect((await getAs("/api/tasks?limit=abc", token)).status).toBe(400);
    expect((await getAs("/api/tasks?page=-1", token)).status).toBe(400);
  });
});

describe("user ids are validated before the database", () => {
  it("GET /api/users/not-a-uuid -> 400", async () => {
    const res = await getAs("/api/users/not-a-uuid", await tokenFor(ADMIN));

    expect(res.status).toBe(400);
  });

  it("DELETE /api/users/not-a-uuid -> 400", async () => {
    const res = await deleteAs("/api/users/not-a-uuid", await tokenFor(ADMIN));

    expect(res.status).toBe(400);
  });
});

describe("deleting users", () => {
  it("a normal user cannot delete anybody", async () => {
    const adminId = await idOf(ADMIN);

    const res = await deleteAs(`/api/users/${adminId}`, await tokenFor(USER));

    expect(res.status).toBe(403);
    expect(await exists(adminId)).toBe(true);
  });

  it("an admin cannot delete their OWN account", async () => {
    const adminId = await idOf(ADMIN);

    const res = await deleteAs(`/api/users/${adminId}`, await tokenFor(ADMIN));

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("CANNOT_DELETE_SELF");
    expect(await exists(adminId)).toBe(true);
  });

  it("an admin can delete a normal user, and their tasks go with them", async () => {
    const userId = await idOf(USER);
    await postAs("/api/tasks", await tokenFor(USER)).send({ title: "My task" });

    const res = await deleteAs(`/api/users/${userId}`, await tokenFor(ADMIN));

    expect(res.status).toBe(200);
    expect(await exists(userId)).toBe(false);

    const { rows } = await query("SELECT 1 FROM tasks WHERE owner_id = $1", [userId]);
    expect(rows).toHaveLength(0);
  });

  it("an admin can delete ANOTHER admin (one admin is still left)", async () => {
    const otherId = await idOf(ADMIN_TWO);

    const res = await deleteAs(`/api/users/${otherId}`, await tokenFor(ADMIN));

    expect(res.status).toBe(200);
    expect(await exists(await idOf(ADMIN))).toBe(true);
  });

  it("a deleted user's access token stops working at once", async () => {
    const userToken = await tokenFor(USER);
    const userId = await idOf(USER);

    expect((await getAs("/api/users/me", userToken)).status).toBe(200);

    await deleteAs(`/api/users/${userId}`, await tokenFor(ADMIN));

    const after = await getAs("/api/users/me", userToken);
    expect(after.status).toBe(401);
  });
});