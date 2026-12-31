import { createPublicKey, createVerify, type KeyObject } from "node:crypto";
import { z } from "zod";
import { env } from "../../config/env.js";
import { ApiError } from "../../utils/api.js";

const certsUrl = "https://www.googleapis.com/oauth2/v3/certs";
const headerSchema = z.object({
  alg: z.literal("RS256"),
  kid: z.string().min(1),
});
const claimsSchema = z.object({
  iss: z.enum(["https://accounts.google.com", "accounts.google.com"]),
  aud: z.string(),
  exp: z.number(),
  sub: z.string().min(1).max(128).optional(),
  email: z.email().max(255),
  email_verified: z.literal(true),
  name: z.string().optional(),
  picture: z.url().max(1000).optional(),
});
const invalidToken = () =>
  new ApiError(401, "UNAUTHORIZED", "Thông tin đăng nhập Google không hợp lệ.");

function decodeJson(segment: string): unknown {
  try {
    return JSON.parse(Buffer.from(segment, "base64url").toString("utf8"));
  } catch {
    throw invalidToken();
  }
}

export function createGoogleTokenVerifier(fetchKeys: typeof fetch = fetch) {
  let keys = new Map<string, KeyObject>();
  let expiresAt = 0;
  let loading: Promise<void> | undefined;

  async function refreshKeys() {
    try {
      const response = await fetchKeys(certsUrl, {
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error("Google JWKS request failed");
      const jwks = await response.json();
      const next = new Map<string, KeyObject>();
      for (const key of jwks.keys) {
        if (
          typeof key.kid === "string" && key.kty === "RSA" &&
          (!key.alg || key.alg === "RS256") && (!key.use || key.use === "sig")
        ) {
          next.set(key.kid, createPublicKey({ key, format: "jwk" }));
        }
      }
      if (!next.size) throw new Error("No Google signing keys");
      const maxAge = response.headers.get("cache-control")
        ?.match(/(?:^|,)\s*max-age\s*=\s*"?(\d+)"?\s*(?:,|$)/i)?.[1];
      keys = next;
      expiresAt = Date.now() + Number(maxAge ?? 3600) * 1000;
    } catch {
      throw new ApiError(
        503, "GOOGLE_AUTH_UNAVAILABLE", "Tạm thời không thể xác minh đăng nhập Google.",
      );
    }
  }

  return async function verifyGoogleIdToken(credential: string) {
    const parts = credential.split(".");
    if (parts.length !== 3 || parts.some((part) => !/^[\w-]+$/.test(part)))
      throw invalidToken();
    const [header, payload, signature] = parts;
    const parsedHeader = headerSchema.safeParse(decodeJson(header));
    if (!parsedHeader.success) throw invalidToken();
    const { kid } = parsedHeader.data;
    if (Date.now() >= expiresAt || !keys.has(kid)) {
      loading ??= refreshKeys().finally(() => {
        loading = undefined;
      });
      await loading;
    }
    const key = keys.get(kid);
    if (!key) throw invalidToken();
    const verifier = createVerify("RSA-SHA256").update(header + "." + payload);
    if (!verifier.verify(key, Buffer.from(signature, "base64url"))) throw invalidToken();
    const claims = claimsSchema.safeParse(decodeJson(payload));
    if (
      !claims.success || !env.GOOGLE_CLIENT_ID ||
      claims.data.aud !== env.GOOGLE_CLIENT_ID || claims.data.exp <= Date.now() / 1000
    ) throw invalidToken();
    const { email, name, sub, picture } = claims.data;
    const avatarUrl =
      picture && picture.startsWith("https://") ? picture : null;
    return {
      sub: sub ?? null,
      email: email.toLowerCase(),
      fullName: name || email.split("@")[0],
      avatarUrl,
    };
  };
}

export type GoogleTokenVerifier = ReturnType<typeof createGoogleTokenVerifier>;
