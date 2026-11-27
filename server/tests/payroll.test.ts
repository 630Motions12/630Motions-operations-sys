import { describe, expect, it } from 'vitest';
import {
  UGX_PAYE_BANDS,
  assertPayrollInput,
  calculatePaye,
  calculatePayrollTotals,
  calculateStatutory,
} from '../src/lib/payroll';

describe('Uganda PAYE bands', () => {
  it('charges nothing up to the tax-free threshold', () => {
    expect(calculatePaye(0)).toBe(0);
    expect(calculatePaye(235_000)).toBe(0);
  });

  it('applies the 10% band above 235,000', () => {
    expect(calculatePaye(300_000)).toBe(6_500);
  });

  it('applies the base tax plus 20% above 335,000', () => {
    expect(calculatePaye(400_000)).toBe(23_000);
  });

  it('applies the base tax plus 30% above 410,000', () => {
    expect(calculatePaye(500_000)).toBe(52_000);
    expect(calculatePaye(10_000_000)).toBe(2_902_000);
  });

  it('applies the final 10% band above 10,000,000', () => {
    expect(calculatePaye(12_000_000)).toBe(3_102_000);
  });

  it('accepts custom bands', () => {
    expect(calculatePaye(500, [{ from: 0, upTo: null, baseTax: 50, rate: 0 }])).toBe(50);
  });

  it('exposes the statutory bands in ascending order', () => {
    const thresholds = UGX_PAYE_BANDS.map((band) => band.from);
    expect(thresholds).toEqual([...thresholds].sort((a, b) => a - b));
  });
});

describe('statutory calculations', () => {
  it('deducts NSSF before calculating PAYE', () => {
    const result = calculateStatutory({ grossPay: 1_000_000 });
    expect(result.grossPay).toBe(1_000_000);
    expect(result.employeeNssf).toBe(50_000);
    expect(result.employerNssf).toBe(100_000);
    expect(result.taxableIncome).toBe(950_000);
    expect(result.paye).toBe(187_000);
  });

  it('honours configurable NSSF rates', () => {
    const result = calculateStatutory({ grossPay: 800_000, nssfEmployeeRate: 6, nssfEmployerRate: 12 });
    expect(result.employeeNssf).toBe(48_000);
    expect(result.employerNssf).toBe(96_000);
    expect(result.taxableIncome).toBe(752_000);
  });

  it('never returns negative statutory amounts', () => {
    const result = calculateStatutory({ grossPay: -500_000 });
    expect(result).toMatchObject({ grossPay: 0, employeeNssf: 0, employerNssf: 0, taxableIncome: 0, paye: 0 });
  });
});

describe('payroll totals', () => {
  const amounts = {
    basicSalary: 900_000,
    allowances: 100_000,
    paye: 187_000,
    employeeNssf: 50_000,
    otherDeductions: 10_000,
    employerNssf: 100_000,
  };

  it('computes gross, deductions and net pay', () => {
    expect(calculatePayrollTotals(amounts)).toEqual({
      grossPay: 1_000_000,
      totalDeductions: 247_000,
      netPay: 753_000,
    });
  });

  it('floors net pay at zero when deductions exceed gross', () => {
    const totals = calculatePayrollTotals({ ...amounts, basicSalary: 10_000, allowances: 0, otherDeductions: 5_000 });
    expect(totals.netPay).toBe(0);
  });
});

describe('payroll input validation', () => {
  it('accepts a balanced line', () => {
    expect(() =>
      assertPayrollInput({
        basicSalary: 500_000,
        allowances: 0,
        paye: 15_000,
        employeeNssf: 25_000,
        otherDeductions: 0,
        employerNssf: 50_000,
      }),
    ).not.toThrow();
  });

  it('rejects zero basic salary', () => {
    expect(() =>
      assertPayrollInput({
        basicSalary: 0,
        allowances: 100_000,
        paye: 0,
        employeeNssf: 0,
        otherDeductions: 0,
        employerNssf: 0,
      }),
    ).toThrow(/greater than zero/);
  });

  it('rejects negative amounts', () => {
    expect(() =>
      assertPayrollInput({
        basicSalary: 500_000,
        allowances: -1,
        paye: 0,
        employeeNssf: 0,
        otherDeductions: 0,
        employerNssf: 0,
      }),
    ).toThrow(/non-negative/);
  });

  it('rejects deductions that exceed gross pay', () => {
    expect(() =>
      assertPayrollInput({
        basicSalary: 100_000,
        allowances: 0,
        paye: 80_000,
        employeeNssf: 5_000,
        otherDeductions: 20_000,
        employerNssf: 10_000,
      }),
    ).toThrow(/cannot exceed gross pay/);
  });
});
