import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { formatDate, formatMoney, formatMonth } from '../lib/format';
import type { Row } from '../lib/types';
import { DocHead, type CompanyDoc } from '../components/DocHead';
import { Button, ErrorState, Loader } from '../components/ui';

interface InvoiceDoc extends Row {
  invoiceNumber: string;
  clientName: string;
  projectName?: string | null;
  quotationNumber?: string | null;
  issueDate: string;
  dueDate: string;
  status: string;
  description: string;
  notes?: string | null;
  amount: number;
  amountReceived: number;
  balanceDue: number;
}

interface QuotationDoc extends Row {
  quoteNumber: string;
  clientName: string;
  projectName?: string | null;
  issueDate: string;
  validUntil?: string | null;
  status: string;
  description: string;
  notes?: string | null;
  amount: number;
}

interface PayslipPayload {
  company: CompanyDoc;
  run: Row;
  employee: Row;
  record: Row;
}

interface SettingsPayload {
  company: CompanyDoc;
}

type PrintKind = 'invoice' | 'quotation' | 'payslip';

type Payload =
  | { kind: 'invoice'; company: CompanyDoc; invoice: InvoiceDoc }
  | { kind: 'quotation'; company: CompanyDoc; quotation: QuotationDoc }
  | { kind: 'payslip'; payslip: PayslipPayload };

export default function PrintPage({ kind }: { kind: PrintKind }) {
  const { id, runId, recordId } = useParams();
  const navigate = useNavigate();

  const query = useQuery<Payload>({
    queryKey: ['print', kind, id, runId, recordId],
    queryFn: async () => {
      if (kind === 'payslip') {
        const response = await api.get<PayslipPayload>(`/payroll/runs/${runId}/payslips/${recordId}`);
        return { kind: 'payslip', payslip: response.data };
      }
      const settings = (await api.get<SettingsPayload>('/settings')).data;
      if (kind === 'invoice') {
        const invoice = (await api.get<InvoiceDoc>(`/invoices/${id}`)).data;
        return { kind: 'invoice', company: settings.company, invoice };
      }
      const quotation = (await api.get<QuotationDoc>(`/quotations/${id}`)).data;
      return { kind: 'quotation', company: settings.company, quotation };
    },
  });

  useEffect(() => {
    document.title = kind === 'payslip' ? 'Payslip · 630 Motions' : `${kind === 'invoice' ? 'Invoice' : 'Quotation'} · 630 Motions`;
  }, [kind]);

  if (query.isLoading) {
    return (
      <div className="content" style={{ margin: '0 auto' }}>
        <Loader label="Preparing document…" />
      </div>
    );
  }
  if (query.isError || !query.data) {
    return (
      <div className="content" style={{ margin: '0 auto' }}>
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      </div>
    );
  }

  const payload = query.data;

  return (
    <div className="content" style={{ margin: '0 auto' }}>
      <div className="print-toolbar">
        <Button variant="ghost" icon={<ArrowLeft size={15} />} onClick={() => navigate(-1)}>
          Back
        </Button>
        <Button variant="gold" icon={<Printer size={15} />} onClick={() => window.print()}>
          Print document
        </Button>
      </div>

      <div className="doc-sheet">
        {payload.kind === 'invoice' ? (
          <>
            <DocHead
              company={payload.company}
              title="Invoice"
              number={payload.invoice.invoiceNumber}
              meta={[
                { label: 'Issued', value: formatDate(payload.invoice.issueDate) },
                { label: 'Due', value: formatDate(payload.invoice.dueDate) },
                { label: 'Status', value: payload.invoice.status },
              ]}
            />

            <div className="doc-party">
              <div>
                <h4>Billed to</h4>
                <p>
                  <strong>{payload.invoice.clientName}</strong>
                  {payload.invoice.projectName ? (
                    <>
                      <br />
                      {payload.invoice.projectName}
                    </>
                  ) : null}
                </p>
              </div>
              <div>
                <h4>Payment position</h4>
                <p>
                  Amount received: {formatMoney(payload.invoice.amountReceived)}
                  <br />
                  Balance due: <strong>{formatMoney(payload.invoice.balanceDue)}</strong>
                  {payload.invoice.quotationNumber ? (
                    <>
                      <br />
                      Quotation: {payload.invoice.quotationNumber}
                    </>
                  ) : null}
                </p>
              </div>
            </div>

            <table className="doc-table">
              <thead>
                <tr>
                  <th style={{ width: '70%' }}>Description</th>
                  <th style={{ textAlign: 'right' }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td style={{ whiteSpace: 'pre-wrap' }}>{payload.invoice.description}</td>
                  <td style={{ textAlign: 'right' }}>{formatMoney(payload.invoice.amount)}</td>
                </tr>
              </tbody>
            </table>

            <div className="doc-totals">
              <div>
                <span>Amount received</span>
                <span>{formatMoney(payload.invoice.amountReceived)}</span>
              </div>
              <div className="grand">
                <span>Balance due</span>
                <span>{formatMoney(payload.invoice.balanceDue)}</span>
              </div>
            </div>

            <div className="doc-notes">
              {payload.company.invoiceTerms ? <p>{payload.company.invoiceTerms}</p> : null}
              {payload.invoice.notes ? <p style={{ whiteSpace: 'pre-wrap' }}>{payload.invoice.notes}</p> : null}
            </div>

            <div className="doc-sign">
              <div>Prepared for {payload.company.name}</div>
              <div>Received by (client signature)</div>
            </div>
          </>
        ) : null}

        {payload.kind === 'quotation' ? (
          <>
            <DocHead
              company={payload.company}
              title="Quotation"
              number={payload.quotation.quoteNumber}
              meta={[
                { label: 'Issued', value: formatDate(payload.quotation.issueDate) },
                { label: 'Valid until', value: formatDate(payload.quotation.validUntil) },
                { label: 'Status', value: payload.quotation.status },
              ]}
            />

            <div className="doc-party">
              <div>
                <h4>Prepared for</h4>
                <p>
                  <strong>{payload.quotation.clientName}</strong>
                  {payload.quotation.projectName ? (
                    <>
                      <br />
                      {payload.quotation.projectName}
                    </>
                  ) : null}
                </p>
              </div>
              <div>
                <h4>Quotation value</h4>
                <p>{formatMoney(payload.quotation.amount)}</p>
              </div>
            </div>

            <table className="doc-table">
              <thead>
                <tr>
                  <th style={{ width: '70%' }}>Description</th>
                  <th style={{ textAlign: 'right' }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td style={{ whiteSpace: 'pre-wrap' }}>{payload.quotation.description}</td>
                  <td style={{ textAlign: 'right' }}>{formatMoney(payload.quotation.amount)}</td>
                </tr>
              </tbody>
            </table>

            <div className="doc-totals">
              <div className="grand">
                <span>Quoted total</span>
                <span>{formatMoney(payload.quotation.amount)}</span>
              </div>
            </div>

            <div className="doc-notes">
              {payload.company.quotationTerms ? <p>{payload.company.quotationTerms}</p> : null}
              {payload.quotation.notes ? <p style={{ whiteSpace: 'pre-wrap' }}>{payload.quotation.notes}</p> : null}
              <p>To proceed, confirm acceptance in writing and reference {payload.quotation.quoteNumber}.</p>
            </div>

            <div className="doc-sign">
              <div>For {payload.company.name}</div>
              <div>Client acceptance</div>
            </div>
          </>
        ) : null}

        {payload.kind === 'payslip' ? (
          <>
            <DocHead
              company={payload.payslip.company}
              title="Payslip"
              number={String(payload.payslip.employee.employeeNo ?? '')}
              meta={[
                { label: 'Period', value: formatMonth(payload.payslip.run.period) },
                { label: 'Status', value: String(payload.payslip.run.status) },
                { label: 'Pay date', value: payload.payslip.run.paymentDate ? formatDate(payload.payslip.run.paymentDate) : 'Pending' },
              ]}
            />

            <div className="doc-party">
              <div>
                <h4>Employee</h4>
                <p>
                  <strong>{payload.payslip.employee.fullName}</strong>
                  <br />
                  {payload.payslip.employee.position ?? '—'}
                  {payload.payslip.employee.nssfNumber ? (
                    <>
                      <br />
                      NSSF: {payload.payslip.employee.nssfNumber}
                    </>
                  ) : null}
                  {payload.payslip.employee.tinNumber ? (
                    <>
                      <br />
                      TIN: {payload.payslip.employee.tinNumber}
                    </>
                  ) : null}
                </p>
              </div>
              <div>
                <h4>Payment details</h4>
                <p>
                  Bank account: {payload.payslip.employee.bankAccount ?? '—'}
                  <br />
                  Employee no: {payload.payslip.employee.employeeNo ?? '—'}
                  {payload.payslip.run.paymentReference ? (
                    <>
                      <br />
                      Reference: {payload.payslip.run.paymentReference}
                    </>
                  ) : null}
                </p>
              </div>
            </div>

            <table className="doc-table">
              <thead>
                <tr>
                  <th style={{ width: '50%' }}>Earnings</th>
                  <th style={{ textAlign: 'right' }}>Amount</th>
                  <th style={{ width: '50%' }}>Deductions</th>
                  <th style={{ textAlign: 'right' }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Basic salary</td>
                  <td style={{ textAlign: 'right' }}>{formatMoney(payload.payslip.record.basicSalary)}</td>
                  <td>PAYE</td>
                  <td style={{ textAlign: 'right' }}>{formatMoney(payload.payslip.record.paye)}</td>
                </tr>
                <tr>
                  <td>Allowances</td>
                  <td style={{ textAlign: 'right' }}>{formatMoney(payload.payslip.record.allowances)}</td>
                  <td>NSSF (employee)</td>
                  <td style={{ textAlign: 'right' }}>{formatMoney(payload.payslip.record.employeeNssf)}</td>
                </tr>
                <tr>
                  <td>
                    <strong>Gross pay</strong>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <strong>{formatMoney(payload.payslip.record.grossPay)}</strong>
                  </td>
                  <td>Other deductions</td>
                  <td style={{ textAlign: 'right' }}>{formatMoney(payload.payslip.record.otherDeductions)}</td>
                </tr>
                <tr>
                  <td />
                  <td />
                  <td>
                    <strong>Total deductions</strong>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <strong>{formatMoney(payload.payslip.record.totalDeductions)}</strong>
                  </td>
                </tr>
              </tbody>
            </table>

            <div className="doc-totals">
              <div className="grand">
                <span>Net pay</span>
                <span>{formatMoney(payload.payslip.record.netPay)}</span>
              </div>
            </div>

            <div className="doc-notes">
              <p>
                Employer NSSF contribution: <strong>{formatMoney(payload.payslip.record.employerNssf)}</strong>. This is a company cost and is not
                deducted from the employee.
              </p>
              {payload.payslip.record.notes ? <p>{payload.payslip.record.notes}</p> : null}
              <p>This payslip is computer generated. Queries should be raised with the finance office.</p>
            </div>

            <div className="doc-sign">
              <div>Prepared by {payload.payslip.run.approvedByName ?? payload.payslip.run.submittedByName ?? 'Payroll'}</div>
              <div>Received by employee</div>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
