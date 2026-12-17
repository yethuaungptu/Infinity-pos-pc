// Shop licenses and setup files (main process). The IPOS License Generator
// makes both; it has the same format in src/main/provisioning.js.
//
// Shop license key (one key for a whole shop, limited number of computers):
//   IPOSS1.<base64url(JSON payload)>.<base64url(Ed25519 signature)>
//   payload: { v: 1, t: 'shop', id, name, shopId, seats, exp, iat }
//
// Setup file (.ipos), JSON:
//   { format: 'infinity-pos-setup', v: 1, body, sig }
//   body = base64url(JSON payload), sig = Ed25519 over "IPOSF1." + body
//   payload: { v: 1, id, shopId, shop: { name, address, phone, email },
//              license: <IPOSS1 key> | null,
//              cloud: { kdf: { N, r, p }, salt, iv, tag, data } | null, iat }
//   cloud.data = AES-256-GCM of JSON { uri, dbName }, key = scrypt(PIN, salt),
//   additional data "ipos-setup-v1|<shopId>".
//
// The signature proves the vendor made the file. The PIN keeps the database
// password unreadable if the file itself leaks.

import crypto from 'crypto';
import { LICENSE_PUBLIC_KEY_PEM } from '../licensePublicKey';

export const SHOP_PREFIX = 'IPOSS1';
const SETUP_SIGN_PREFIX = 'IPOSF1';
const SETUP_FORMAT = 'infinity-pos-setup';
const MAX_FILE_BYTES = 64 * 1024;

export interface ShopLicensePayload {
  v: number;
  t: 'shop';
  id: string;
  name: string;
  shopId: string;
  seats: number;
  exp: string | null;
  iat: string;
}

export interface SetupFileContents {
  id: string;
  shopId: string;
  shop: { name: string; address: string; phone: string; email: string };
  license: string | null;
  licenseInfo: ShopLicensePayload | null;
  cloud: { uri: string; dbName: string } | null;
}

const verifySignature = (prefix: string, body: string, signature: string) =>
  crypto.verify(
    null,
    Buffer.from(`${prefix}.${body}`),
    crypto.createPublicKey(LICENSE_PUBLIC_KEY_PEM),
    Buffer.from(signature, 'base64url'),
  );

export function isShopLicenseKey(key: string) {
  return String(key || '').trim().startsWith(`${SHOP_PREFIX}.`);
}

export function verifyShopLicense(key: string): ShopLicensePayload {
  const parts = String(key || '').trim().split('.');
  if (parts.length !== 3 || parts[0] !== SHOP_PREFIX) {
    throw new Error('This is not a shop license key.');
  }
  if (!verifySignature(SHOP_PREFIX, parts[1], parts[2])) {
    throw new Error('Invalid license key.');
  }
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  if (
    payload.v !== 1 ||
    payload.t !== 'shop' ||
    !payload.shopId ||
    !Number.isInteger(payload.seats) ||
    payload.seats < 1
  ) {
    throw new Error('Unsupported shop license.');
  }
  return payload as ShopLicensePayload;
}

const pinKey = (pin: string, salt: Buffer, kdf: { N: number; r: number; p: number }) =>
  crypto.scryptSync(pin.normalize('NFC'), salt, 32, {
    N: kdf.N,
    r: kdf.r,
    p: kdf.p,
    maxmem: 256 * kdf.N * kdf.r,
  });

// verifyOnly: check that the vendor made the file, without the PIN.
export function readSetupFile(
  text: string,
  pin: string,
  options: { verifyOnly?: boolean } = {},
): SetupFileContents {
  if (Buffer.byteLength(String(text || '')) > MAX_FILE_BYTES) {
    throw new Error('This is not an Infinity POS setup file.');
  }
  let file: any;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('This is not an Infinity POS setup file.');
  }
  if (file?.format !== SETUP_FORMAT || file.v !== 1 || !file.body || !file.sig) {
    throw new Error('This is not an Infinity POS setup file.');
  }
  if (!verifySignature(SETUP_SIGN_PREFIX, file.body, file.sig)) {
    throw new Error(
      'This setup file was changed or was not made by your vendor. Ask for a new one.',
    );
  }
  const payload = JSON.parse(Buffer.from(file.body, 'base64url').toString('utf8'));
  if (payload.v !== 1 || !payload.shopId || !payload.shop?.name) {
    throw new Error('This setup file uses a version this app does not support.');
  }

  let cloud: SetupFileContents['cloud'] = null;
  if (payload.cloud && !options.verifyOnly) {
    const pinText = String(pin || '').trim();
    if (!pinText) throw new Error('Enter the PIN for this setup file.');
    const c = payload.cloud;
    const b = (s: string) => Buffer.from(s, 'base64');
    try {
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        pinKey(pinText, b(c.salt), c.kdf),
        b(c.iv),
        { authTagLength: 16 },
      );
      decipher.setAAD(Buffer.from(`ipos-setup-v1|${payload.shopId}`));
      decipher.setAuthTag(b(c.tag));
      const plain = Buffer.concat([decipher.update(b(c.data)), decipher.final()]);
      const parsed = JSON.parse(plain.toString('utf8'));
      cloud = { uri: String(parsed.uri), dbName: String(parsed.dbName || 'infinity_pos') };
    } catch {
      throw new Error('Wrong PIN.');
    }
  }

  let licenseInfo: ShopLicensePayload | null = null;
  if (payload.license) {
    licenseInfo = verifyShopLicense(payload.license);
    if (licenseInfo.shopId !== payload.shopId) {
      throw new Error('The license in this setup file belongs to a different shop.');
    }
  }

  return {
    id: String(payload.id || ''),
    shopId: String(payload.shopId),
    shop: {
      name: String(payload.shop.name || ''),
      address: String(payload.shop.address || ''),
      phone: String(payload.shop.phone || ''),
      email: String(payload.shop.email || ''),
    },
    license: payload.license || null,
    licenseInfo,
    cloud,
  };
}
