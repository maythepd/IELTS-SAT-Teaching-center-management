import { randomBytes, scryptSync, timingSafeEqual, createHash, createCipheriv, createDecipheriv } from 'node:crypto';
import { config } from '../config/appConfig.ts';

export class SecurityUtil {
  private static readonly tokenBytes: number = 32;
  private static readonly saltBytes: number = 16;
  private static readonly keyLength: number = 64;
  private static readonly ivBytes: number = 12;

  private static encryptionKey(): Buffer {
    if (!/^[a-f0-9]{64}$/i.test(config.key)) {
      throw new Error('DATA_KEY_HEX must contain 32 random bytes encoded as 64 hex characters');
    }
    return Buffer.from(config.key, 'hex');
  }

  public static token(): string {
    return randomBytes(SecurityUtil.tokenBytes).toString('hex');
  }

  public static hash(value: unknown): string {
    return createHash('sha256').update(String(value)).digest('hex');
  }

  public static passwordHash(password: string): string {
    const salt = randomBytes(SecurityUtil.saltBytes).toString('hex');
    return salt + ':' + scryptSync(password, salt, SecurityUtil.keyLength).toString('hex');
  }

  public static passwordMatches(password: string, stored: string | null | undefined): boolean {
    if (!stored?.includes(':')) return false;
    const [salt, h] = stored.split(':');
    const expected = Buffer.from(h, 'hex');
    const actual = scryptSync(String(password), salt, SecurityUtil.keyLength);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }

  public static safeEqual(a: unknown, b: unknown): boolean {
    const x = Buffer.from(String(a));
    const y = Buffer.from(String(b));
    return x.length === y.length && timingSafeEqual(x, y);
  }

  public static encrypt(buffer: Buffer): Buffer {
    const iv = randomBytes(SecurityUtil.ivBytes);
    const c = createCipheriv('aes-256-gcm', SecurityUtil.encryptionKey(), iv);
    return Buffer.concat([iv, c.update(buffer), c.final(), c.getAuthTag()]);
  }

  public static decrypt(buffer: Buffer): Buffer {
    const d = createDecipheriv('aes-256-gcm', SecurityUtil.encryptionKey(), buffer.subarray(0, SecurityUtil.ivBytes));
    d.setAuthTag(buffer.subarray(-16));
    return Buffer.concat([d.update(buffer.subarray(SecurityUtil.ivBytes, -16)), d.final()]);
  }

  public static seal(value: unknown): string {
    return SecurityUtil.encrypt(Buffer.from(JSON.stringify(value))).toString('base64');
  }

  public static unseal(value: string): any {
    return JSON.parse(SecurityUtil.decrypt(Buffer.from(value, 'base64')).toString());
  }
}

export const token = () => SecurityUtil.token();
export const hash = (value: unknown) => SecurityUtil.hash(value);
export const passwordHash = (password: string) => SecurityUtil.passwordHash(password);
export const passwordMatches = (password: string, stored: string | null | undefined) => SecurityUtil.passwordMatches(password, stored);
export const safeEqual = (a: unknown, b: unknown) => SecurityUtil.safeEqual(a, b);
export const encrypt = (buffer: Buffer) => SecurityUtil.encrypt(buffer);
export const decrypt = (buffer: Buffer) => SecurityUtil.decrypt(buffer);
export const seal = (value: unknown) => SecurityUtil.seal(value);
export const unseal = (value: string) => SecurityUtil.unseal(value);
