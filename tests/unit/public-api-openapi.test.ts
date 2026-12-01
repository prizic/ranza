import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  API_KEY_SCOPES,
  buildOpenApiDocument,
} from "../../packages/ranza/integrations/src";

const root = path.resolve(__dirname, "../..");
const document = buildOpenApiDocument({
  serverUrl: "https://app.example.test",
}) as {
  openapi: string;
  info: { title: string; version: string };
  servers: { url: string }[];
  security: unknown[];
  paths: Record<string, Record<string, Operation>>;
  components: {
    securitySchemes: Record<string, unknown>;
    schemas: Record<string, unknown>;
    headers: Record<string, unknown>;
  };
};

interface Operation {
  operationId: string;
  security?: { bearerAuth: string[] }[];
  parameters?: { name: string; in: string; required?: boolean }[];
  responses: Record<string, { headers?: Record<string, unknown> }>;
}

const METHODS = new Set(["get", "post", "put", "patch", "delete"]);

function operations(): {
  route: string;
  method: string;
  operation: Operation;
}[] {
  return Object.entries(document.paths).flatMap(([route, item]) =>
    Object.entries(item)
      .filter(([method]) => METHODS.has(method))
      .map(([method, operation]) => ({ route, method, operation })),
  );
}

function refs(value: unknown, found: string[] = []): string[] {
  if (Array.isArray(value)) value.forEach((entry) => refs(entry, found));
  else if (typeof value === "object" && value !== null) {
    for (const [key, entry] of Object.entries(value)) {
      if (key === "$ref" && typeof entry === "string") found.push(entry);
      else refs(entry, found);
    }
  }
  return found;
}

function pointer(target: string): unknown {
  expect(target.startsWith("#/")).toBe(true);
  return target
    .slice(2)
    .split("/")
    .reduce<unknown>(
      (node, key) => (node as Record<string, unknown> | undefined)?.[key],
      document,
    );
}

describe("the OpenAPI document (ADR 0085)", () => {
  it("is OpenAPI 3.1.0 with a title, a version and the server it was asked for", () => {
    expect(document.openapi).toBe("3.1.0");
    expect(document.info.title).toBeTruthy();
    expect(document.info.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(document.servers).toEqual([{ url: "https://app.example.test" }]);
  });

  it("survives being sent as JSON and read back", () => {
    expect(JSON.parse(JSON.stringify(document))).toEqual(document);
  });

  it("resolves every $ref it contains", () => {
    const all = refs(document);
    expect(all.length).toBeGreaterThan(10);
    for (const target of all) expect(pointer(target), target).toBeDefined();
  });

  it("names every operation once, and gives each at least one response", () => {
    const ids = operations().map(({ operation }) => operation.operationId);
    expect(ids.every(Boolean)).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { route, method, operation } of operations()) {
      expect(
        Object.keys(operation.responses).length,
        `${method} ${route}`,
      ).toBeGreaterThan(0);
    }
  });

  it("declares the bearer scheme that every secured operation names", () => {
    expect(Object.keys(document.components.securitySchemes)).toEqual([
      "bearerAuth",
    ]);
    for (const { route, method, operation } of operations()) {
      for (const requirement of operation.security ?? []) {
        expect(Object.keys(requirement), `${method} ${route}`).toEqual([
          "bearerAuth",
        ]);
      }
    }
  });

  it("asks of each operation a scope the database knows, and answers 401, 403 and 429 where a key is needed", () => {
    const known: readonly string[] = API_KEY_SCOPES;
    for (const { route, method, operation } of operations()) {
      const scopes = (operation.security ?? []).flatMap(
        (entry) => entry.bearerAuth,
      );
      for (const scope of scopes)
        expect(known, `${method} ${route}`).toContain(scope);
      if (scopes.length > 0) {
        for (const status of ["401", "403", "429"]) {
          expect(
            operation.responses[status],
            `${method} ${route} ${status}`,
          ).toBeDefined();
        }
      }
    }
  });

  it("states Retry-After on a 429 and x-request-id on every error", () => {
    for (const { operation } of operations()) {
      const limited = operation.responses["429"];
      if (limited) expect(limited.headers).toHaveProperty("Retry-After");
      for (const [status, response] of Object.entries(operation.responses)) {
        if (Number(status) >= 400)
          expect(response.headers).toHaveProperty("x-request-id");
      }
    }
  });

  it("requires the Idempotency-Key header to place a reservation", () => {
    const post = document.paths["/api/v1/reservations"]!.post!;
    expect(post.parameters).toContainEqual(
      expect.objectContaining({
        name: "Idempotency-Key",
        in: "header",
        required: true,
      }),
    );
    expect(Object.keys(post.responses)).toEqual(
      expect.arrayContaining(["200", "201", "400", "404", "409"]),
    );
  });

  it("describes money as an integer in minor units, never a number with a fraction", () => {
    const text = JSON.stringify(document.components.schemas);
    expect(text).not.toContain('"type":"number"');
    expect(text).toContain("minor unit");
  });

  it("is a description of exactly the routes that exist, no more and no fewer", () => {
    const v1 = path.join(root, "apps/operator-workspace/src/app/api/v1");
    const served = readdirSync(v1)
      .filter((entry) => statSync(path.join(v1, entry)).isDirectory())
      .map((entry) => `/api/v1/${entry}`)
      .sort();
    expect(Object.keys(document.paths).sort()).toEqual(served);
  });
});
