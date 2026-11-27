import { round2 } from './http';

export interface PayeBand {
  upTo: number | null;
  baseTax: number;
  rate: number;
  from: number;
}

/** Uganda Revenue Authority monthly resident PAYE bands. Update via settings as legislation changes. */
export const UGX_PAYE_BANDS: PayeBand[] = [
  { from: 0, upTo: 235_000, baseTax: 0, rate: 0 },
  { from: 235_000, upTo: 335_000, baseTax: 0, rate: 0.1 },
  { from: 335_000, upTo: 410_000, baseTax: 10_000, rate: 0.2 },
  { from: 410_000, upTo: 10_000_000, baseTax: 25_000, rate: 0.3 },
  { from: 10_000_000, upTo: null, baseTax: 2_902_000, rate: 0.1 },
];

export interface StatutoryInput {
  grossPay: number;
  nssfEmployeeRate?: number;
  nssfEmployerRate?: number;
  payeBands?: PayeBand[];
}

export interface StatutoryResult {
  grossPay: number;
  employeeNssf: number;
  employerNssf: number;
  taxableIncome: number;
  paye: number;
}

export function calculatePaye(taxableIncome: number, bands: PayeBand[] = UGX_PAYE_BANDS): number {
  if (taxableIncome <= 0) return 0;
  const taxable = Math.max(0, taxableIncome);
  let tax = 0;
  for (const band of bands) {
    const upper = band.upTo ?? Number.POSITIVE_INFINITY;
    if (taxable > band.from) {
      const amountInBand = Math.min(taxable, upper) - band.from;
      tax = band.baseTax + amountInBand * band.rate;
    } else {
      break;
    }
  }
  return round2(Math.max(0, tax));
}

export function calculateStatutory(input: StatutoryInput): StatutoryResult {
  const grossPay = round2(Math.max(0, input.grossPay));
  const employeeRate = (input.nssfEmployeeRate ?? 5) / 100;
  const employerRate = (input.nssfEmployerRate ?? 10) / 100;
  const employeeNssf = round2(grossPay * employeeRate);
  const employerNssf = round2(grossPay * employerRate);
  const taxableIncome = round2(Math.max(0, grossPay - employeeNssf));
  const paye = calculatePaye(taxableIncome, input.payeBands);
  return { grossPay, employeeNssf, employerNssf, taxableIncome, paye };
}

export interface PayrollAmounts {
  basicSalary: number;
  allowances: number;
  paye: number;
  employeeNssf: number;
  otherDeductions: number;
  employerNssf: number;
}

export interface PayrollTotals {
  grossPay: number;
  totalDeductions: number;
  netPay: number;
}

export function calculatePayrollTotals(input: PayrollAmounts): PayrollTotals {
  const grossPay = round2(input.basicSalary + input.allowances);
  const totalDeductions = round2(input.paye + input.employeeNssf + input.otherDeductions);
  const netPay = round2(Math.max(0, grossPay - totalDeductions));
  return { grossPay, totalDeductions, netPay };
}

export function assertPayrollInput(input: PayrollAmounts): void {
  const values = Object.values(input);
  if (values.some((value) => !Number.isFinite(value) || value < 0)) {
    throw new Error('All payroll amounts must be non-negative numbers.');
  }
  const totals = calculatePayrollTotals(input);
  if (input.basicSalary <= 0) {
    throw new Error('Basic salary must be greater than zero.');
  }
  if (totals.totalDeductions > totals.grossPay) {
    throw new Error('Total deductions cannot exceed gross pay.');
  }
}
