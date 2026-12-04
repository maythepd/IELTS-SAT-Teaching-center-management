export class BusinessError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly fields: Record<string, string>;

  constructor(status: number, code: string, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export class Validator {
  public static invalid(code: string, message: string, status: number = 422): never {
    throw new BusinessError(status, code, message);
  }

  public static text(value: unknown, max: number = 500): string {
    return typeof value === 'string' ? value.trim().slice(0, max) : '';
  }

  public static number(value: unknown, fallback: number | null = null): number | null {
    const n = Number(value);
    return value !== '' && value != null && Number.isFinite(n) ? n : fallback;
  }

  public static integer(value: unknown): number {
    const n = Number(value);
    if (!Number.isSafeInteger(n) || n < 1) Validator.invalid('INVALID_ID', 'Mã dữ liệu không hợp lệ.');
    return n;
  }

  public static date(value: unknown): Date {
    const d = new Date(value as any);
    if (!value || !Number.isFinite(d.getTime())) Validator.invalid('INVALID_DATE', 'Ngày giờ không hợp lệ.');
    return d;
  }

  public static email(value: unknown): string {
    const v = Validator.text(value, 254).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) Validator.invalid('INVALID_EMAIL', 'Email không hợp lệ.');
    return v;
  }
}

export function invalid(code: string, message: string, status: number = 422): never {
  return Validator.invalid(code, message, status);
}

export function text(value: unknown, max: number = 500): string {
  return Validator.text(value, max);
}

export function number(value: unknown, fallback: number | null = null): number | null {
  return Validator.number(value, fallback);
}

export function integer(value: unknown): number {
  return Validator.integer(value);
}

export function date(value: unknown): Date {
  return Validator.date(value);
}

export function email(value: unknown): string {
  return Validator.email(value);
}
