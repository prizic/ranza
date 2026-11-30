import { createHash, createHmac } from "node:crypto";

/**
 * AWS Signature Version 4, for the header-based form, and nothing else.
 *
 * Written against the published algorithm and checked against AWS's own test
 * suite (see `sigv4.test.ts`): a signer that is only ever verified by the code
 * that wrote it can be wrong in a way nobody sees until a provider says 403.
 *
 * It signs exactly the headers it is given, plus `host` and `x-amz-date`. A
 * caller that wants `x-amz-content-sha256` signed (S3 does) puts it in the
 * headers itself, which keeps this function ignorant of any one service.
 */
export interface SignRequest {
  method: string;
  url: URL;
  /** Extra headers to send and sign. Names are matched case-insensitively. */
  headers?: Readonly<Record<string, string>>;
  /** Lower-case hex SHA-256 of the body, or of the empty string. */
  payloadSha256: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
  region: string;
  service: string;
  now: Date;
}

export interface SignedRequest {
  /** Every header to send, `authorization` included, names lower-cased. */
  headers: Record<string, string>;
  /** `authorization`'s value on its own, for tests and logs that must not carry the rest. */
  authorization: string;
}

function hmac(key: string | Buffer, data: string): Buffer {
  return createHmac("sha256", key).update(data, "utf8").digest();
}

function sha256(data: string): string {
  return createHash("sha256").update(data, "utf8").digest("hex");
}

/** RFC 3986: everything but the unreserved set is percent-encoded, uppercase. */
function encode(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/** The path, each segment encoded once. S3 does not double-encode; every other service would. */
function canonicalPath(url: URL, service: string): string {
  const raw = url.pathname === "" ? "/" : url.pathname;
  const segments = raw.split("/").map((segment) => {
    const decoded = decodeURIComponent(segment);
    return encode(decoded);
  });
  const once = segments.join("/");
  return service === "s3"
    ? once
    : once
        .split("/")
        .map((segment) => encode(segment))
        .join("/");
}

/** Query parameters sorted by encoded name, then by encoded value. */
function canonicalQuery(url: URL): string {
  const pairs: [string, string][] = [];
  url.searchParams.forEach((value, name) => {
    pairs.push([encode(name), encode(value)]);
  });
  pairs.sort(([nameA, valueA], [nameB, valueB]) =>
    nameA === nameB
      ? valueA < valueB
        ? -1
        : valueA > valueB
          ? 1
          : 0
      : nameA < nameB
        ? -1
        : 1,
  );
  return pairs.map(([name, value]) => `${name}=${value}`).join("&");
}

function amzDate(now: Date): string {
  return now.toISOString().replace(/[:-]|\.\d{3}/g, "");
}

export function signRequest(request: SignRequest): SignedRequest {
  const timestamp = amzDate(request.now);
  const date = timestamp.slice(0, 8);

  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(request.headers ?? {})) {
    headers[name.toLowerCase()] = value.trim().replace(/\s+/g, " ");
  }
  headers.host = request.url.host;
  headers["x-amz-date"] = timestamp;
  if (request.sessionToken)
    headers["x-amz-security-token"] = request.sessionToken;

  const signedNames = Object.keys(headers).sort();
  const canonicalHeaders = signedNames
    .map((name) => `${name}:${headers[name]}\n`)
    .join("");
  const signedHeaders = signedNames.join(";");

  const canonicalRequest = [
    request.method.toUpperCase(),
    canonicalPath(request.url, request.service),
    canonicalQuery(request.url),
    canonicalHeaders,
    signedHeaders,
    request.payloadSha256,
  ].join("\n");

  const scope = `${date}/${request.region}/${request.service}/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    timestamp,
    scope,
    sha256(canonicalRequest),
  ].join("\n");

  const signingKey = hmac(
    hmac(
      hmac(hmac(`AWS4${request.secretAccessKey}`, date), request.region),
      request.service,
    ),
    "aws4_request",
  );
  const signature = createHmac("sha256", signingKey)
    .update(stringToSign, "utf8")
    .digest("hex");

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${request.accessKeyId}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return { headers: { ...headers, authorization }, authorization };
}
