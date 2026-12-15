import type { PeriodBounds } from '../types/domain.ts';

export class BusinessRules {
  public static overlaps(aStart: string | Date, aEnd: string | Date, bStart: string | Date, bEnd: string | Date): boolean {
    return new Date(aStart) < new Date(bEnd) && new Date(aEnd) > new Date(bStart);
  }

  public static enrollmentState(paymentStatus: string, eligible: boolean): string {
    return paymentStatus === 'PAID' ? (eligible ? 'SUCCESS' : 'PAID_NEEDS_REVIEW') : 'PENDING_PAYMENT';
  }

  public static periodBounds(period: string): PeriodBounds {
    const [year, month] = period.split('-').map(Number);
    return {
      start: new Date(Date.UTC(year, month - 1, 1) - 7 * 3600000),
      end: new Date(Date.UTC(year, month, 1) - 7 * 3600000)
    };
  }

  public static scoreValid(metric: string, score: number | null, max: number): boolean {
    if (score === null || !Number.isFinite(score) || !Number.isFinite(max) || score < 0 || max <= 0 || score > max) return false;
    if (metric === 'PERCENT' || metric.endsWith('_PERCENT')) return max === 100;
    if (metric.startsWith('IELTS_')) return max === 9 && Number.isInteger(score * 2);
    if (metric === 'SAT_MATH' || metric === 'SAT_RW') return max === 800 && score >= 200 && Number.isInteger(score / 10);
    if (metric === 'SAT_TOTAL') return max === 1600 && score >= 400 && Number.isInteger(score / 10);
    return true;
  }

  public static paymentMatch(event: Record<string, any>, reference: string, amount: number, account: string): boolean {
    return (
      event.transferType === 'in' &&
      String(event.accountNumber) === String(account) &&
      Number(event.transferAmount) === Number(amount) &&
      String(event.content || '')
        .toUpperCase()
        .split(/[^A-Z0-9]+/)
        .includes(reference.toUpperCase())
    );
  }
}

export function overlaps(aStart: string | Date, aEnd: string | Date, bStart: string | Date, bEnd: string | Date): boolean {
  return BusinessRules.overlaps(aStart, aEnd, bStart, bEnd);
}

export function enrollmentState(paymentStatus: string, eligible: boolean): string {
  return BusinessRules.enrollmentState(paymentStatus, eligible);
}

export function periodBounds(period: string): PeriodBounds {
  return BusinessRules.periodBounds(period);
}

export function scoreValid(metric: string, score: number | null, max: number): boolean {
  return BusinessRules.scoreValid(metric, score, max);
}

export function paymentMatch(event: Record<string, any>, reference: string, amount: number, account: string): boolean {
  return BusinessRules.paymentMatch(event, reference, amount, account);
}
