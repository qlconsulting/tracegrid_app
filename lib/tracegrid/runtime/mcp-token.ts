import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { RuntimeFailure, type McpOAuthCredential } from "./contracts";

/** RFC 6750 bearer tokens: opaque values are supported as well as JWTs. */
export function normalizeAccessToken(input: string): string {
  const token = input.trim().replace(/^Bearer +/i, "");
  if (!/^[A-Za-z0-9._~+/-]+=*$/.test(token) || token.length > 16000) {
    throw new RuntimeFailure("invalid_arguments", "Enter a valid OAuth access token without line breaks.", 400);
  }
  return token;
}

/** The key comes from the app's secret grant; tokens persist only as AES-256-GCM ciphertext. */
export function createMcpTokenCipher(readKey: () => string | undefined) {
  function key() {
    const value = readKey();
    if (!value || !/^[A-Za-z0-9+/]{43}=$/.test(value)) throw new RuntimeFailure("authentication_required", "Secure MCP token storage is unavailable. Restart the managed Preview to load its granted encryption key, or reload the deployment environment.", 503);
    return Buffer.from(value, "base64");
  }
  const aad = (credential: Pick<McpOAuthCredential, "alias" | "audience">) => Buffer.from(JSON.stringify(["tracegrid-mcp-oauth-v1", credential.alias, credential.audience]));
  return {
    seal(input: string, connectionId: string, endpoint: string): McpOAuthCredential {
      const token = normalizeAccessToken(input);
      const credential: McpOAuthCredential = { kind: "oauth", alias: connectionId, audience: endpoint };
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key(), iv);
      cipher.setAAD(aad(credential));
      const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
      credential.encryptedToken = ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join(".");
      return credential;
    },
    open(credential: McpOAuthCredential): string {
      const encryptionKey = key();
      try {
        const [version, iv, tag, ciphertext, extra] = (credential.encryptedToken ?? "").split(".");
        if (version !== "v1" || !iv || !tag || !ciphertext || extra !== undefined) throw new Error("Invalid envelope");
        const nonce = Buffer.from(iv, "base64url");
        const authTag = Buffer.from(tag, "base64url");
        if (nonce.length !== 12 || authTag.length !== 16) throw new Error("Invalid envelope");
        const decipher = createDecipheriv("aes-256-gcm", encryptionKey, nonce);
        decipher.setAAD(aad(credential));
        decipher.setAuthTag(authTag);
        return normalizeAccessToken(Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8"));
      } catch {
        throw new RuntimeFailure("authentication_required", "The saved MCP access token could not be opened. Enter a new access token in the connection settings.", 401);
      }
    },
  };
}
