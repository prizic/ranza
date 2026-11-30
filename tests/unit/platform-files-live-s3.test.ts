import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  ObjectIntegrityError,
  ObjectNotFoundError,
  createS3ObjectStore,
  sha256Hex,
} from "../../packages/platform/files/src";
import { signRequest } from "../../packages/platform/files/src/sigv4";

/**
 * The S3 store against a server that speaks S3, which the rest of this
 * directory's tests cannot say: they answer the store with a fake.
 *
 * Skipped unless `RANZA_TEST_S3_ENDPOINT` names one, with the credentials in
 * `RANZA_TEST_S3_KEY` and `RANZA_TEST_S3_SECRET` (they default to none). A
 * server that does not check signatures proves the protocol and not the
 * signing; the signing is proved by the AWS vectors in platform-files.test.ts,
 * and a server that does check them proves both.
 */
const endpoint = process.env.RANZA_TEST_S3_ENDPOINT;
const accessKeyId = process.env.RANZA_TEST_S3_KEY ?? "AKIDTEST";
const secretAccessKey = process.env.RANZA_TEST_S3_SECRET ?? "SECRETTEST";
const region = "us-east-1";
const bucket = `ranza-test-${randomUUID().slice(0, 8)}`;
const bytes = (text: string) => new TextEncoder().encode(text);

describe.skipIf(!endpoint)("the S3 store against a live server", () => {
  const store = () =>
    createS3ObjectStore({
      endpoint: endpoint as string,
      region,
      bucket,
      accessKeyId,
      secretAccessKey,
      forcePathStyle: true,
    });

  it("creates a bucket to work in", async () => {
    const url = new URL(`${endpoint}/${bucket}`);
    const signed = signRequest({
      method: "PUT",
      url,
      payloadSha256: sha256Hex(new Uint8Array()),
      accessKeyId,
      secretAccessKey,
      region,
      service: "s3",
      now: new Date(),
    });
    const response = await fetch(url, {
      method: "PUT",
      headers: { ...signed.headers, authorization: signed.authorization },
    });
    expect([200, 409]).toContain(response.status);
  });

  it("writes, heads, reads and deletes an object", async () => {
    const s3 = store();
    const body = bytes("a photograph, more or less");
    const sha256 = sha256Hex(body);
    const key = `org-1/maintenance_attachment/${randomUUID()}`;

    await s3.put({ key, body, contentType: "image/png", sha256 });
    await expect(s3.head(key)).resolves.toEqual({ sizeBytes: body.byteLength });
    const read = await s3.get(key, { sha256, maxBytes: 1000 });
    expect(Buffer.from(read).toString("utf8")).toBe(
      "a photograph, more or less",
    );

    await s3.delete(key);
    await expect(s3.head(key)).resolves.toBeNull();
    await expect(
      s3.get(key, { sha256, maxBytes: 1000 }),
    ).rejects.toBeInstanceOf(ObjectNotFoundError);
    await expect(s3.delete(key)).resolves.toBeUndefined();
  });

  it("round-trips an object of several megabytes with its hash intact", async () => {
    const s3 = store();
    const body = new Uint8Array(6 * 1024 * 1024).map((_, index) => index % 251);
    const sha256 = sha256Hex(body);
    const key = `org-1/data_export/${randomUUID()}`;
    await s3.put({ key, body, contentType: "text/csv", sha256 });
    const read = await s3.get(key, { sha256, maxBytes: body.byteLength });
    expect(sha256Hex(read)).toBe(sha256);
    await s3.delete(key);
  });

  it("refuses a read whose hash is not the one on the row", async () => {
    const s3 = store();
    const body = bytes("kept");
    const key = `org-1/data_export/${randomUUID()}`;
    await s3.put({
      key,
      body,
      contentType: "text/csv",
      sha256: sha256Hex(body),
    });
    await expect(
      s3.get(key, { sha256: "0".repeat(64), maxBytes: 1000 }),
    ).rejects.toBeInstanceOf(ObjectIntegrityError);
    await s3.delete(key);
  });
});
