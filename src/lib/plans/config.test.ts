import { describe, it, expect } from 'vitest';
import {
  PLANS,
  calculateThreeMonthPrice,
  calculateYearlyPrice,
  formatPrice,
  getPriceForPeriod,
  getSavings,
  hasEntitlement,
} from './config';

describe('Plans config pricing', () => {
  it('MAX pricing 20 DH monthly', () => {
    expect(PLANS['MAX'].monthlyCents).toBe(2000);
    expect(PLANS['MAX'].threeMonthCents).toBe(5820);
    expect(PLANS['MAX'].yearlyCents).toBe(22800);
  });
  it('X-MAX pricing 50 DH monthly', () => {
    expect(PLANS['X-MAX'].monthlyCents).toBe(5000);
    expect(PLANS['X-MAX'].threeMonthCents).toBe(14550);
    expect(PLANS['X-MAX'].yearlyCents).toBe(57000);
  });
  it('ULTRA MAX pricing 100 DH monthly', () => {
    expect(PLANS['ULTRA MAX'].monthlyCents).toBe(10000);
    expect(PLANS['ULTRA MAX'].threeMonthCents).toBe(29100);
    expect(PLANS['ULTRA MAX'].yearlyCents).toBe(114000);
  });
  it('FREE is 0', () => {
    expect(PLANS['FREE'].monthlyCents).toBe(0);
    expect(PLANS['FREE'].threeMonthCents).toBe(0);
    expect(PLANS['FREE'].yearlyCents).toBe(0);
  });
  it('3% discount calculation', () => {
    expect(calculateThreeMonthPrice(2000)).toBe(5820); // 20*3*0.97
    expect(calculateThreeMonthPrice(5000)).toBe(14550);
    expect(calculateThreeMonthPrice(10000)).toBe(29100);
  });
  it('5% discount calculation', () => {
    expect(calculateYearlyPrice(2000)).toBe(22800); // 20*12*0.95
    expect(calculateYearlyPrice(5000)).toBe(57000);
    expect(calculateYearlyPrice(10000)).toBe(114000);
  });
  it('formatPrice', () => {
    expect(formatPrice(0)).toBe('0 DH');
    expect(formatPrice(2000)).toBe('20 DH');
    expect(formatPrice(5820)).toBe('58.20 DH');
    expect(formatPrice(14550)).toBe('145.50 DH');
    expect(formatPrice(114000)).toBe('1,140 DH');
  });
  it('getPriceForPeriod', () => {
    expect(getPriceForPeriod(PLANS['MAX'], 'monthly')).toBe(2000);
    expect(getPriceForPeriod(PLANS['MAX'], '3months')).toBe(5820);
    expect(getPriceForPeriod(PLANS['MAX'], 'yearly')).toBe(22800);
  });
  it('getSavings 3% and 5%', () => {
    const s3 = getSavings(PLANS['MAX'], '3months');
    expect(s3?.percent).toBe(3);
    expect(s3?.amountCents).toBe(180); // 60 - 58.20 = 1.80 DH = 180 cents
    const sy = getSavings(PLANS['ULTRA MAX'], 'yearly');
    expect(sy?.percent).toBe(5);
    expect(sy?.amountCents).toBe(6000); // 1200 - 1140 = 60 DH
  });
  it('hierarchy FREE < MAX < X-MAX < ULTRA MAX', () => {
    expect(hasEntitlement('FREE', 'FREE')).toBe(true);
    expect(hasEntitlement('MAX', 'FREE')).toBe(true);
    expect(hasEntitlement('FREE', 'MAX')).toBe(false);
    expect(hasEntitlement('X-MAX', 'MAX')).toBe(true);
    expect(hasEntitlement('ULTRA MAX', 'X-MAX')).toBe(true);
    expect(hasEntitlement('MAX', 'ULTRA MAX')).toBe(false);
  });
  it('recommended flag X-MAX', () => {
    expect(PLANS['X-MAX'].recommended).toBe(true);
    expect(PLANS['MAX'].recommended).toBe(false);
  });
});
