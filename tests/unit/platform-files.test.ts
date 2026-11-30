import {
  mkdtemp,
  mkdir,
  readdir,
  readFile,
  symlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { resolveFilesStorage } from "../../packages/config/src";
import {
  FilesInputError,
  ObjectIntegrityError,
  ObjectNotFoundError,
  ObjectTooLargeError,
  StoreRefusedError,
  StoreUnavailableError,
  cleanFilename,
  createCircuitBreaker,
  createFileService,
  createLocalDiskObjectStore,
  createMemoryObjectStore,
  createS3ObjectStore,
  sha256Hex,
  type FilesClient,
} from "../../packages/platform/files/src";
import { signRequest } from "../../packages/platform/files/src/sigv4";

const EMPTY =
  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
const bytes = (text: string) => new TextEncoder().encode(text);
// jsdom has its own Uint8Array, so two arrays with the same bytes are not
// deeply equal across the realms; compare what they say.
const text = (value: Uint8Array) => Buffer.from(value).toString("utf8");

describe("Signature Version 4", () => {
  // Known-answer vectors from AWS's own SigV4 test suite, fetched on 2026-11-30
  // from the copy botocore ships (tests/unit/auth/aws4_testsuite: get-vanilla,
  // get-vanilla-query-order-key-case, post-vanilla-query), whose published
  // credentials are AKIDEXAMPLE and the secret below. They were not derived
  // from this implementation: a signer checked only by the code that wrote it
  // can be wrong in a way nobody sees until a provider answers 403.
  const credentials = {
    accessKeyId: "AKIDEXAMPLE",
    secretAccessKey: "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY",
    region: "us-east-1",
    service: "service",
    now: new Date("2015-08-30T12:36:00Z"),
    payloadSha256: EMPTY,
  };
  const scope =
    "AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, SignedHeaders=host;x-amz-date, Signature=";

  it("signs get-vanilla as AWS does", () => {
    const signed = signRequest({
      ...credentials,
      method: "GET",
      url: new URL("https://example.amazonaws.com/"),
    });
    expect(signed.authorization).toBe(
      `${scope}5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31`,
    );
  });

  it("sorts the query as AWS does", () => {
    const signed = signRequest({
      ...credentials,
      method: "GET",
      url: new URL(
        "https://example.amazonaws.com/?Param2=value2&Param1=value1",
      ),
    });
    expect(signed.authorization).toBe(
      `${scope}b97d918cfa904a5beff61c982a1b6f458b799221646efd99d3219ec94cdf2500`,
    );
  });

  it("signs a POST with a query as AWS does", () => {
    const signed = signRequest({
      ...credentials,
      method: "POST",
      url: new URL("https://example.amazonaws.com/?Param1=value1"),
    });
    expect(signed.authorization).toBe(
      `${scope}28038455d6de14eafc1f9222cf5aa6f1a96197d7deb8263271d420d138af7f11`,
    );
  });

  it("changes the signature when a signed header changes", () => {
    const base = {
      ...credentials,
      method: "PUT",
      url: new URL("https://example.amazonaws.com/a"),
    };
    const one = signRequest({
      ...base,
      headers: { "content-type": "image/png" },
    });
    const other = signRequest({
      ...base,
      headers: { "content-type": "image/jpeg" },
    });
    expect(one.authorization).not.toBe(other.authorization);
  });
});

function fakeFetch(responses: (Response | Error)[]): {
  fetch: typeof fetch;
  calls: { url: string; init: RequestInit }[];
} {
  const calls: { url: string; init: RequestInit }[] = [];
  const queue = [...responses];
  return {
    calls,
    fetch: (async (url: URL, init: RequestInit) => {
      calls.push({ url: String(url), init });
      const next = queue.shift() ?? new Response("", { status: 500 });
      if (next instanceof Error) throw next;
      return next;
    }) as typeof fetch,
  };
}

function s3(
  responses: (Response | Error)[],
  extra: Partial<Parameters<typeof createS3ObjectStore>[0]> = {},
) {
  const sent = fakeFetch(responses);
  const delays: number[] = [];
  let clock = 1_700_000_000_000;
  const store = createS3ObjectStore({
    endpoint: "https://s3.example.test",
    region: "eu-central-1",
    bucket: "ranza",
    accessKeyId: "AKID",
    secretAccessKey: "SECRET",
    forcePathStyle: true,
    fetch: sent.fetch,
    now: () => clock,
    random: () => 0.999,
    sleep: async (milliseconds) => {
      delays.push(milliseconds);
    },
    ...extra,
  });
  return {
    store,
    calls: sent.calls,
    delays,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

describe("the S3 store", () => {
  const body = bytes("hello bucket");
  const sha256 = sha256Hex(body);

  it("writes with a signed path-style request that carries the payload hash", async () => {
    const { store, calls } = s3([new Response("", { status: 200 })]);
    await store.put({
      key: "org/maint/one",
      body,
      contentType: "image/png",
      sha256,
    });

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://s3.example.test/ranza/org/maint/one");
    expect(calls[0]?.init.method).toBe("PUT");
    const headers = calls[0]?.init.headers as Record<string, string>;
    expect(headers["x-amz-content-sha256"]).toBe(sha256);
    expect(headers.authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKID\/\d{8}\/eu-central-1\/s3\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=[a-f0-9]{64}$/,
    );
    expect(headers.host).toBeUndefined();
  });

  it("uses the bucket as a host name when path style is off", async () => {
    const { store, calls } = s3([new Response("", { status: 200 })], {
      forcePathStyle: false,
    });
    await store.put({ key: "a/b", body, contentType: "image/png", sha256 });
    expect(calls[0]?.url).toBe("https://ranza.s3.example.test/a/b");
  });

  it("refuses bytes that are not the hash it was given, before sending anything", async () => {
    const { store, calls } = s3([]);
    await expect(
      store.put({
        key: "a/b",
        body,
        contentType: "image/png",
        sha256: "0".repeat(64),
      }),
    ).rejects.toBeInstanceOf(ObjectIntegrityError);
    expect(calls).toHaveLength(0);
  });

  it("retries a 503 with a bounded, jittered delay and then succeeds", async () => {
    const { store, calls, delays } = s3([
      new Response("", { status: 503 }),
      new Response("", { status: 500 }),
      new Response("", { status: 200 }),
    ]);
    await store.put({ key: "a/b", body, contentType: "image/png", sha256 });
    expect(calls).toHaveLength(3);
    // random() is 0.999, so each delay is just under its ceiling: 100, then 200.
    expect(delays).toEqual([Math.floor(0.999 * 100), Math.floor(0.999 * 200)]);
  });

  it("does not retry a refusal", async () => {
    const { store, calls } = s3([new Response("", { status: 403 })]);
    await expect(
      store.put({ key: "a/b", body, contentType: "image/png", sha256 }),
    ).rejects.toMatchObject({ name: "StoreRefusedError", status: 403 });
    expect(calls).toHaveLength(1);
  });

  it("gives up with StoreUnavailable after the attempts run out", async () => {
    const { store, calls } = s3([
      new Error("socket hang up"),
      new Error("socket hang up"),
      new Error("socket hang up"),
    ]);
    await expect(
      store.put({ key: "a/b", body, contentType: "image/png", sha256 }),
    ).rejects.toBeInstanceOf(StoreUnavailableError);
    expect(calls).toHaveLength(3);
  });

  it("treats a timeout as transient and says so", async () => {
    const timeout = Object.assign(new Error("aborted"), {
      name: "TimeoutError",
    });
    const { store } = s3([timeout, timeout, timeout]);
    await expect(
      store.put({ key: "a/b", body, contentType: "image/png", sha256 }),
    ).rejects.toThrow(/did not answer within 10000 ms/);
  });

  it("leaves a failing store alone, then probes it once after the cooldown", async () => {
    const failures = Array.from({ length: 10 }, () => new Error("down"));
    const { store, calls, advance } = s3(
      [
        ...failures,
        new Response("", { status: 200 }),
        new Response("", { status: 200 }),
      ],
      { maxAttempts: 1, circuitFailureThreshold: 3, circuitCooldownMs: 30_000 },
    );
    const put = () =>
      store.put({ key: "a/b", body, contentType: "image/png", sha256 });

    for (let index = 0; index < 3; index += 1) {
      await expect(put()).rejects.toBeInstanceOf(StoreUnavailableError);
    }
    expect(calls).toHaveLength(3);
    expect(store.circuit.state()).toBe("open");

    await expect(put()).rejects.toThrow(/left alone/);
    expect(calls).toHaveLength(3);

    advance(30_001);
    expect(store.circuit.state()).toBe("half_open");
    // The probe hits the next queued failure, so the circuit opens again.
    await expect(put()).rejects.toBeInstanceOf(StoreUnavailableError);
    expect(calls).toHaveLength(4);
    expect(store.circuit.state()).toBe("open");
  });

  it("does not count a refusal against the circuit", async () => {
    const { store } = s3(
      Array.from({ length: 5 }, () => new Response("", { status: 403 })),
      { circuitFailureThreshold: 2 },
    );
    for (let index = 0; index < 5; index += 1) {
      await expect(
        store.put({ key: "a/b", body, contentType: "image/png", sha256 }),
      ).rejects.toBeInstanceOf(StoreRefusedError);
    }
    expect(store.circuit.state()).toBe("closed");
  });

  it("reads bytes back only when they are the promised hash", async () => {
    const good = s3([new Response(Buffer.from(body), { status: 200 })]);
    expect(text(await good.store.get("a/b", { sha256, maxBytes: 100 }))).toBe(
      "hello bucket",
    );

    const tampered = s3([
      new Response(Buffer.from(bytes("hello bucket!")), { status: 200 }),
    ]);
    await expect(
      tampered.store.get("a/b", { sha256, maxBytes: 100 }),
    ).rejects.toBeInstanceOf(ObjectIntegrityError);
  });

  it("refuses to read more than the caller will accept, declared or not", async () => {
    const declared = s3([
      new Response(Buffer.from(body), {
        status: 200,
        headers: { "content-length": "999999" },
      }),
    ]);
    await expect(
      declared.store.get("a/b", { sha256, maxBytes: 100 }),
    ).rejects.toBeInstanceOf(ObjectIntegrityError);

    const undeclared = s3([new Response(Buffer.from(body), { status: 200 })]);
    await expect(
      undeclared.store.get("a/b", { sha256, maxBytes: 4 }),
    ).rejects.toBeInstanceOf(ObjectIntegrityError);
  });

  it("says not found for 404, and a delete of nothing is not an error", async () => {
    const missing = s3([new Response("", { status: 404 })]);
    await expect(
      missing.store.get("a/b", { sha256, maxBytes: 100 }),
    ).rejects.toBeInstanceOf(ObjectNotFoundError);
    const gone = s3([new Response("", { status: 404 })]);
    await expect(gone.store.delete("a/b")).resolves.toBeUndefined();
    const absent = s3([new Response("", { status: 404 })]);
    await expect(absent.store.head("a/b")).resolves.toBeNull();
  });

  it("refuses a key that climbs before any request is made", async () => {
    const { store, calls } = s3([]);
    await expect(store.delete("../other")).rejects.toBeInstanceOf(
      FilesInputError,
    );
    expect(calls).toHaveLength(0);
  });
});

describe("the circuit breaker", () => {
  it("lets exactly one probe through while half open", () => {
    let clock = 0;
    const breaker = createCircuitBreaker({
      failureThreshold: 1,
      cooldownMs: 10,
      now: () => clock,
    });
    breaker.failed();
    expect(breaker.allows()).toBe(false);
    clock = 11;
    expect(breaker.allows()).toBe(true);
    expect(breaker.allows()).toBe(false);
    breaker.succeeded();
    expect(breaker.state()).toBe("closed");
  });
});

describe("the local disk store", () => {
  async function scratch() {
    const parent = await mkdtemp(path.join(os.tmpdir(), "ranza-files-"));
    const root = path.join(parent, "files");
    return {
      parent,
      root,
      store: createLocalDiskObjectStore({ rootDirectory: root }),
    };
  }
  const body = bytes("on disk");
  const sha256 = sha256Hex(body);

  it("stores and reads back, atomically, leaving no partial file", async () => {
    const { root, store } = await scratch();
    await store.put({
      key: "org/p/one",
      body,
      contentType: "text/plain",
      sha256,
    });
    expect(text(await store.get("org/p/one", { sha256, maxBytes: 100 }))).toBe(
      "on disk",
    );
    await expect(store.head("org/p/one")).resolves.toEqual({
      sizeBytes: body.byteLength,
    });
    expect(await readdir(path.join(root, "org", "p"))).toEqual(["one"]);
  });

  it("refuses keys that climb or are absolute", async () => {
    const { store } = await scratch();
    for (const key of [
      "../x",
      "a/../../x",
      "/etc/passwd",
      "a//b",
      "a/./b",
      "",
    ]) {
      await expect(
        store.put({ key, body, contentType: "text/plain", sha256 }),
      ).rejects.toBeInstanceOf(FilesInputError);
    }
  });

  it("refuses a symlinked directory that leads out of the root, even to a sibling that shares its prefix", async () => {
    const { parent, root, store } = await scratch();
    const sibling = path.join(parent, "files-evil");
    await mkdir(sibling);
    await mkdir(root, { recursive: true });
    await symlink(sibling, path.join(root, "org"));
    await expect(
      store.put({ key: "org/one", body, contentType: "text/plain", sha256 }),
    ).rejects.toBeInstanceOf(FilesInputError);
    expect(await readdir(sibling)).toEqual([]);
  });

  it("refuses to read through a symlink at the key itself", async () => {
    const { parent, root, store } = await scratch();
    const outside = path.join(parent, "secret.txt");
    await writeFile(outside, body);
    await mkdir(root, { recursive: true });
    await symlink(outside, path.join(root, "leak"));
    await expect(
      store.get("leak", { sha256, maxBytes: 100 }),
    ).rejects.toBeInstanceOf(FilesInputError);
  });

  it("notices bytes edited on disk, and bytes that were never there", async () => {
    const { root, store } = await scratch();
    await store.put({
      key: "org/p/one",
      body,
      contentType: "text/plain",
      sha256,
    });
    await writeFile(path.join(root, "org", "p", "one"), "edited");
    await expect(
      store.get("org/p/one", { sha256, maxBytes: 100 }),
    ).rejects.toBeInstanceOf(ObjectIntegrityError);
    await expect(
      store.get("org/p/none", { sha256, maxBytes: 100 }),
    ).rejects.toBeInstanceOf(ObjectNotFoundError);
    await expect(store.head("org/p/none")).resolves.toBeNull();
  });

  it("refuses bytes that are not the hash, and writes nothing", async () => {
    const { root, store } = await scratch();
    await expect(
      store.put({
        key: "org/p/one",
        body,
        contentType: "text/plain",
        sha256: "f".repeat(64),
      }),
    ).rejects.toBeInstanceOf(ObjectIntegrityError);
    await expect(
      readFile(path.join(root, "org", "p", "one")),
    ).rejects.toThrow();
  });

  it("deletes, and deleting nothing is fine", async () => {
    const { store } = await scratch();
    await store.put({
      key: "org/p/one",
      body,
      contentType: "text/plain",
      sha256,
    });
    await store.delete("org/p/one");
    await store.delete("org/p/one");
    await expect(store.head("org/p/one")).resolves.toBeNull();
  });
});

function recordingClient(options: { failInsert?: boolean } = {}) {
  const statements: { sql: string; values: unknown[] }[] = [];
  const row = { current: null as Record<string, unknown> | null };
  const client: FilesClient = {
    async $executeRawUnsafe(sql: string, ...values: unknown[]) {
      statements.push({ sql, values });
      if (options.failInsert && /insert into files\.objects/.test(sql)) {
        throw new Error("policy refused the insert");
      }
      if (/insert into files\.objects/.test(sql)) {
        row.current = {
          id: values[0],
          organization_id: values[1],
          scope_id: values[2],
          purpose: values[3],
          storage_driver: values[4],
          bucket: values[5],
          object_key: values[6],
          filename: values[7],
          content_type: values[8],
          size_bytes: values[9],
          sha256: values[10],
          uploaded_by: null,
          retention_until: values[11],
          created_at: new Date(),
        };
      }
      return 1;
    },
    async $queryRawUnsafe<T>(sql: string) {
      statements.push({ sql, values: [] });
      return (row.current ? [row.current] : []) as T;
    },
  };
  return { client, statements };
}

describe("the file service", () => {
  const ORGANIZATION = "11111111-1111-4111-8111-111111111111";
  const upload = {
    organizationId: ORGANIZATION,
    scopeId: null,
    purpose: "maintenance_attachment",
    filename: "C:\\fakepath\\leak.JPG",
    contentType: "IMAGE/JPEG",
    body: bytes("jpeg bytes"),
    allowedContentTypes: ["image/jpeg", "application/pdf"],
  };

  it("stores, records and logs an upload, with a cleaned name and a lower-cased type", async () => {
    const store = createMemoryObjectStore();
    const service = createFileService({ store });
    const { client, statements } = recordingClient();
    const file = await service.uploadWithin(client, upload);

    expect(file.filename).toBe("leak.JPG");
    expect(file.contentType).toBe("image/jpeg");
    expect(file.sha256).toBe(sha256Hex(upload.body));
    expect(store.keys()).toEqual([
      `${ORGANIZATION}/maintenance_attachment/${file.id}`,
    ]);
    expect(
      statements.some((s) => /insert into files\.access_logs/.test(s.sql)),
    ).toBe(true);
  });

  it("takes the bytes out again when the record is refused", async () => {
    const store = createMemoryObjectStore();
    const service = createFileService({ store });
    await expect(
      service.uploadWithin(
        recordingClient({ failInsert: true }).client,
        upload,
      ),
    ).rejects.toThrow("policy refused the insert");
    expect(store.keys()).toEqual([]);
  });

  it("refuses a type the purpose does not accept, an empty file and a large one, before storing", async () => {
    const store = createMemoryObjectStore();
    const service = createFileService({ store });
    const { client } = recordingClient();
    await expect(
      service.uploadWithin(client, { ...upload, contentType: "text/html" }),
    ).rejects.toBeInstanceOf(FilesInputError);
    await expect(
      service.uploadWithin(client, { ...upload, body: new Uint8Array() }),
    ).rejects.toBeInstanceOf(FilesInputError);
    await expect(
      service.uploadWithin(client, { ...upload, maxBytes: 3 }),
    ).rejects.toBeInstanceOf(ObjectTooLargeError);
    await expect(
      service.uploadWithin(client, { ...upload, purpose: "Bad Purpose" }),
    ).rejects.toBeInstanceOf(FilesInputError);
    expect(store.keys()).toEqual([]);
  });

  it("downloads what it uploaded, and notices bytes changed behind its back", async () => {
    const store = createMemoryObjectStore();
    const service = createFileService({ store });
    const { client, statements } = recordingClient();
    const file = await service.uploadWithin(client, upload);

    const read = await service.downloadWithin(client, file.id);
    expect(text(read.body)).toBe("jpeg bytes");
    expect(
      statements.filter(
        (s) => /access_logs/.test(s.sql) && s.values[2] === "download",
      ),
    ).toHaveLength(1);

    await service.downloadWithin(client, file.id, { log: false });
    expect(
      statements.filter(
        (s) => /access_logs/.test(s.sql) && s.values[2] === "download",
      ),
    ).toHaveLength(1);

    store.tamper(store.keys()[0] as string, bytes("tampered!!"));
    await expect(
      service.downloadWithin(client, file.id),
    ).rejects.toBeInstanceOf(ObjectIntegrityError);
  });

  it("says not found for a row the policies hid", async () => {
    const service = createFileService({ store: createMemoryObjectStore() });
    await expect(
      service.downloadWithin(
        recordingClient().client,
        "22222222-2222-4222-8222-222222222222",
      ),
    ).rejects.toBeInstanceOf(ObjectNotFoundError);
  });

  it("will not read a file that lives in another store", async () => {
    const service = createFileService({
      store: createMemoryObjectStore("other"),
    });
    const first = createFileService({ store: createMemoryObjectStore("one") });
    const { client } = recordingClient();
    const file = await first.uploadWithin(client, upload);
    await expect(service.downloadWithin(client, file.id)).rejects.toMatchObject(
      {
        name: "StoreMismatchError",
      },
    );
  });

  it("deletes the mark and the bytes together", async () => {
    const store = createMemoryObjectStore();
    const service = createFileService({ store });
    const { client } = recordingClient();
    const file = await service.uploadWithin(client, upload);
    await service.deleteWithin(client, file.id);
    expect(store.keys()).toEqual([]);
  });
});

describe("file names", () => {
  it("keeps the last path segment and drops what a disk or a header cannot hold", () => {
    expect(cleanFilename("a/b/photo.png")).toBe("photo.png");
    expect(cleanFilename("..\\..\\boot.ini")).toBe("boot.ini");
    expect(cleanFilename("  spaced   out\u0007.pdf ")).toBe("spaced out.pdf");
    expect(cleanFilename("é".repeat(300)).length).toBe(255);
  });

  it("refuses a name that is nothing", () => {
    for (const name of ["", "   ", "..", ".", "dir/", "\u0000"]) {
      expect(() => cleanFilename(name)).toThrow(FilesInputError);
    }
  });
});

it("does not let a fake timer leak between tests", () => {
  vi.useRealTimers();
  expect(vi.isFakeTimers()).toBe(false);
});

describe("the storage configuration", () => {
  const complete = {
    FILES_STORAGE_DRIVER: "s3",
    FILES_S3_ENDPOINT: "https://s3.example.test/",
    FILES_S3_REGION: "eu-central-1",
    FILES_S3_BUCKET: "ranza",
    FILES_S3_ACCESS_KEY_ID: "AKID",
    FILES_S3_SECRET_ACCESS_KEY: "hunter2-value",
  };

  it("keeps files in the database when nothing is set", () => {
    expect(resolveFilesStorage({})).toEqual({ driver: "none" });
    expect(resolveFilesStorage({ FILES_STORAGE_DRIVER: "  " })).toEqual({
      driver: "none",
    });
  });

  it("reads a complete s3 setting, with path style off unless asked", () => {
    expect(resolveFilesStorage(complete)).toEqual({
      driver: "s3",
      endpoint: "https://s3.example.test",
      region: "eu-central-1",
      bucket: "ranza",
      accessKeyId: "AKID",
      secretAccessKey: "hunter2-value",
      forcePathStyle: false,
    });
    expect(
      resolveFilesStorage({ ...complete, FILES_S3_FORCE_PATH_STYLE: "true" }),
    ).toMatchObject({ forcePathStyle: true });
  });

  it("refuses an incomplete s3 setting by naming what is missing, and never the values", () => {
    const { FILES_S3_SECRET_ACCESS_KEY: _secret, ...incomplete } = complete;
    expect(() => resolveFilesStorage(incomplete)).toThrow(
      "FILES_STORAGE_DRIVER=s3 needs FILES_S3_SECRET_ACCESS_KEY",
    );
    let message = "";
    try {
      resolveFilesStorage({ ...incomplete, FILES_S3_ACCESS_KEY_ID: "" });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain("FILES_S3_ACCESS_KEY_ID");
    expect(message).not.toContain("hunter2-value");
  });

  it("refuses an endpoint that would send credentials in the clear", () => {
    expect(() =>
      resolveFilesStorage({
        ...complete,
        FILES_S3_ENDPOINT: "http://s3.example.test",
      }),
    ).toThrow(/https/);
    expect(
      resolveFilesStorage({
        ...complete,
        FILES_S3_ENDPOINT: "http://localhost:9000",
      }),
    ).toMatchObject({ driver: "s3" });
    expect(() =>
      resolveFilesStorage({
        ...complete,
        FILES_S3_ENDPOINT: "https://u:p@s3.example.test",
      }),
    ).toThrow(/credentials/);
  });

  it("needs a directory for local, and knows no other driver", () => {
    expect(() =>
      resolveFilesStorage({ FILES_STORAGE_DRIVER: "local" }),
    ).toThrow(/FILES_LOCAL_DIR/);
    expect(
      resolveFilesStorage({
        FILES_STORAGE_DRIVER: "local",
        FILES_LOCAL_DIR: "/data",
      }),
    ).toEqual({ driver: "local", directory: "/data" });
    expect(() => resolveFilesStorage({ FILES_STORAGE_DRIVER: "gcs" })).toThrow(
      /local or s3/,
    );
    expect(() =>
      resolveFilesStorage({ FILES_STORAGE_DRIVER: "memory" }),
    ).toThrow(/local or s3/);
  });
});
