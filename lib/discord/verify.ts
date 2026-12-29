import nacl from "tweetnacl";

const HEX_REGEX = /^[0-9a-fA-F]+$/;

function hexToBytes(hex: string): Uint8Array | null {
  if (!hex || hex.length % 2 !== 0 || !HEX_REGEX.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = Number.parseInt(hex.slice(i, i + 2), 16);
  }
  return bytes;
}

export interface VerifyDiscordSignatureInput {
  rawBody: string;
  signature: string | null;
  timestamp: string | null;
  publicKey: string | undefined;
}

export function verifyDiscordSignature(
  input: VerifyDiscordSignatureInput,
): boolean {
  const { rawBody, signature, timestamp, publicKey } = input;
  if (!signature || !timestamp || !publicKey) {
    return false;
  }

  const signatureBytes = hexToBytes(signature);
  const publicKeyBytes = hexToBytes(publicKey);

  if (
    !signatureBytes ||
    !publicKeyBytes ||
    signatureBytes.length !== nacl.sign.signatureLength ||
    publicKeyBytes.length !== nacl.sign.publicKeyLength
  ) {
    return false;
  }

  try {
    const message = new TextEncoder().encode(timestamp + rawBody);
    return nacl.sign.detached.verify(message, signatureBytes, publicKeyBytes);
  } catch {
    return false;
  }
}
