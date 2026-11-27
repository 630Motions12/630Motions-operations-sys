import { useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, ListChecks, Plus, Save, Settings2, Trash2, Wallet } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { useToast } from '../components/ToastProvider';
import { useLookups, type CompanySettings, type PayrollSettings } from '../components/LookupContext';
import { Button, Card, CardHeader, ErrorState, Field, Loader, PageHeader } from '../components/ui';

interface BriefingItem {
  id: string;
  label: string;
  placeholder: string;
}

interface MetricItem {
  id: string;
  label: string;
  hint: string;
}

interface ChecklistSettings {
  currency: string;
  briefing: BriefingItem[];
  metrics: MetricItem[];
}

interface SettingsPayload {
  company: CompanySettings;
  payroll: PayrollSettings;
  checklist: ChecklistSettings;
}

type SettingsTab = 'company' | 'payroll' | 'checklist';

const TABS: { key: SettingsTab; label: string; icon: ReactNode }[] = [
  { key: 'company', label: 'Company', icon: <Building2 size={15} /> },
  { key: 'payroll', label: 'Payroll', icon: <Wallet size={15} /> },
  { key: 'checklist', label: 'Checklists', icon: <ListChecks size={15} /> },
];

const slug = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'item';

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const lookups = useLookups();

  const query = useQuery({
    queryKey: ['settings'],
    queryFn: async () => (await api.get<SettingsPayload>('/settings')).data,
  });

  const [tab, setTab] = useState<SettingsTab>('company');
  const [company, setCompany] = useState<CompanySettings | null>(null);
  const [payroll, setPayroll] = useState<PayrollSettings | null>(null);
  const [checklist, setChecklist] = useState<ChecklistSettings | null>(null);

  useEffect(() => {
    if (!query.data) return;
    setCompany(query.data.company);
    setPayroll(query.data.payroll);
    setChecklist({
      currency: query.data.checklist?.currency ?? query.data.company.currency,
      briefing: (query.data.checklist?.briefing ?? []) as BriefingItem[],
      metrics: (query.data.checklist?.metrics ?? []) as MetricItem[],
    });
  }, [query.data]);

  const afterSave = async (message: string) => {
    toast.success(message);
    await queryClient.invalidateQueries({ queryKey: ['settings'] });
    await queryClient.invalidateQueries({ queryKey: ['lookups'] });
    lookups.refresh();
  };

  const saveCompany = useMutation({
    mutationFn: async () => {
      await api.put('/settings/company', company);
    },
    onSuccess: () => void afterSave('Company settings saved.'),
    onError: (error) => toast.error(errorMessage(error)),
  });

  const savePayroll = useMutation({
    mutationFn: async () => {
      await api.put('/settings/payroll', payroll);
    },
    onSuccess: () => void afterSave('Payroll settings saved.'),
    onError: (error) => toast.error(errorMessage(error)),
  });

  const saveChecklist = useMutation({
    mutationFn: async () => {
      await api.put('/settings/checklist', checklist);
    },
    onSuccess: () => void afterSave('Checklist settings saved.'),
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (query.isError) return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;
  if (query.isLoading || !company || !payroll || !checklist) return <Loader label="Loading settings…" />;

  const updateBriefing = (index: number, patch: Partial<BriefingItem>) => {
    setChecklist({
      ...checklist,
      briefing: checklist.briefing.map((item, position) => (position === index ? { ...item, ...patch } : item)),
    });
  };

  const updateMetric = (index: number, patch: Partial<MetricItem>) => {
    setChecklist({
      ...checklist,
      metrics: checklist.metrics.map((item, position) => (position === index ? { ...item, ...patch } : item)),
    });
  };

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title="Settings"
        subtitle="Company identity, statutory payroll references and daily checklist configuration. Every change is written to the audit trail."
        actions={
          <>
            {TABS.map((entry) => (
              <Button key={entry.key} variant={tab === entry.key ? 'gold' : 'ghost'} icon={entry.icon} onClick={() => setTab(entry.key)}>
                {entry.label}
              </Button>
            ))}
          </>
        }
      />

      {tab === 'company' ? (
        <Card>
          <CardHeader title="Company profile" subtitle="Used on invoices, quotations, receipts, payslips and system emails." />
          <form
            className="form-grid"
            onSubmit={(event) => {
              event.preventDefault();
              saveCompany.mutate();
            }}
          >
            <Field label="Legal / trading name" required>
              <input className="input" required minLength={1} maxLength={120} value={company.name} onChange={(event) => setCompany({ ...company, name: event.target.value })} />
            </Field>
            <Field label="Address">
              <input className="input" value={company.address} onChange={(event) => setCompany({ ...company, address: event.target.value })} />
            </Field>
            <Field label="Phone">
              <input className="input" value={company.phone} onChange={(event) => setCompany({ ...company, phone: event.target.value })} />
            </Field>
            <Field label="Email">
              <input className="input" type="email" maxLength={190} value={company.email} onChange={(event) => setCompany({ ...company, email: event.target.value })} />
            </Field>
            <Field label="Website">
              <input className="input" value={company.website} onChange={(event) => setCompany({ ...company, website: event.target.value })} />
            </Field>
            <Field label="TIN">
              <input className="input" value={company.tin} onChange={(event) => setCompany({ ...company, tin: event.target.value })} />
            </Field>
            <Field label="Currency" hint="Three-letter ISO code, e.g. UGX." required>
              <input
                className="input"
                required
                minLength={3}
                maxLength={3}
                pattern="[A-Z]{3}"
                value={company.currency}
                onChange={(event) => setCompany({ ...company, currency: event.target.value.toUpperCase() })}
              />
            </Field>
            <Field label="Invoice terms" className="span-2">
              <textarea
                className="textarea"
                rows={3}
                value={company.invoiceTerms}
                onChange={(event) => setCompany({ ...company, invoiceTerms: event.target.value })}
              />
            </Field>
            <Field label="Quotation terms" className="span-2">
              <textarea
                className="textarea"
                rows={3}
                value={company.quotationTerms}
                onChange={(event) => setCompany({ ...company, quotationTerms: event.target.value })}
              />
            </Field>
            <Field label="Receipt footer" className="span-2">
              <textarea
                className="textarea"
                rows={2}
                value={company.receiptFooter}
                onChange={(event) => setCompany({ ...company, receiptFooter: event.target.value })}
              />
            </Field>
            <div className="span-2 form-actions" style={{ marginTop: 0 }}>
              <Button type="submit" variant="gold" icon={<Save size={15} />} loading={saveCompany.isPending}>
                Save company settings
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      {tab === 'payroll' ? (
        <div className="grid-2">
          <Card>
            <CardHeader title="Statutory payroll" subtitle="Reference rates applied when generating or recalculating runs." />
            <form
              className="form-grid"
              onSubmit={(event) => {
                event.preventDefault();
                savePayroll.mutate();
              }}
            >
              <Field label="Payroll currency" required>
                <input
                  className="input"
                  required
                  minLength={3}
                  maxLength={3}
                  pattern="[A-Z]{3}"
                  value={payroll.currency}
                  onChange={(event) => setPayroll({ ...payroll, currency: event.target.value.toUpperCase() })}
                />
              </Field>
              <Field label="Auto-calculate" hint="Recalculate lines whenever they are edited.">
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={payroll.autoCalculate}
                    onChange={(event) => setPayroll({ ...payroll, autoCalculate: event.target.checked })}
                  />
                  Enable automatic recalculation
                </label>
              </Field>
              <Field label="NSSF employee rate (%)" required>
                <input
                  className="input"
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={payroll.nssfEmployeeRate}
                  onChange={(event) => setPayroll({ ...payroll, nssfEmployeeRate: Number(event.target.value) })}
                />
              </Field>
              <Field label="NSSF employer rate (%)" required>
                <input
                  className="input"
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={payroll.nssfEmployerRate}
                  onChange={(event) => setPayroll({ ...payroll, nssfEmployerRate: Number(event.target.value) })}
                />
              </Field>
              <Field label="Guidance note" className="span-2">
                <textarea
                  className="textarea"
                  rows={4}
                  value={payroll.note}
                  onChange={(event) => setPayroll({ ...payroll, note: event.target.value })}
                />
              </Field>
              <div className="span-2 form-actions" style={{ marginTop: 0 }}>
                <Button type="submit" variant="gold" icon={<Save size={15} />} loading={savePayroll.isPending}>
                  Save payroll settings
                </Button>
              </div>
            </form>
          </Card>

          <Card tone="gold">
            <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
              <Settings2 size={20} />
              <div>
                <strong>Statutory note</strong>
                <p className="muted small" style={{ marginTop: 6 }}>
                  PAYE is calculated using the Uganda Revenue Authority monthly bands. NSSF is applied at the employee and employer rates above.
                  These are configurable references — confirm the current URA and NSSF guidance with your accountant before each payroll cycle.
                </p>
                <p className="muted small" style={{ marginTop: 8 }}>
                  Maker-checker approval is enforced at the payroll run level and cannot be disabled here.
                </p>
              </div>
            </div>
          </Card>
        </div>
      ) : null}

      {tab === 'checklist' ? (
        <>
          <Card>
            <CardHeader title="Briefing prompts" subtitle="Questions shown at the top of each staff member's daily service checklist." />
            <div className="stack" style={{ gap: 14 }}>
              {checklist.briefing.map((item, index) => (
                <div key={`${item.id}-${index}`} className="grid-3" style={{ alignItems: 'end' }}>
                  <Field label="Label">
                    <input
                      className="input"
                      value={item.label}
                      onChange={(event) => updateBriefing(index, { label: event.target.value, id: item.id || slug(event.target.value) })}
                    />
                  </Field>
                  <Field label="Placeholder">
                    <input className="input" value={item.placeholder} onChange={(event) => updateBriefing(index, { placeholder: event.target.value })} />
                  </Field>
                  <div className="row" style={{ gap: 8 }}>
                    <Field label="Key">
                      <input className="input" value={item.id} onChange={(event) => updateBriefing(index, { id: slug(event.target.value) })} />
                    </Field>
                    <button
                      type="button"
                      className="icon-btn"
                      title="Remove prompt"
                      aria-label="Remove prompt"
                      onClick={() => setChecklist({ ...checklist, briefing: checklist.briefing.filter((_, position) => position !== index) })}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="form-actions" style={{ justifyContent: 'flex-start', marginTop: 16 }}>
              <Button
                variant="ghost"
                icon={<Plus size={15} />}
                onClick={() =>
                  setChecklist({
                    ...checklist,
                    briefing: [...checklist.briefing, { id: `prompt-${checklist.briefing.length + 1}`, label: '', placeholder: '' }],
                  })
                }
              >
                Add prompt
              </Button>
            </div>
          </Card>

          <Card className="mt-24">
            <CardHeader title="Weekly metrics" subtitle="Numeric indicators captured on every checklist submission." />
            <div className="stack" style={{ gap: 14 }}>
              {checklist.metrics.map((item, index) => (
                <div key={`${item.id}-${index}`} className="grid-3" style={{ alignItems: 'end' }}>
                  <Field label="Label">
                    <input
                      className="input"
                      value={item.label}
                      onChange={(event) => updateMetric(index, { label: event.target.value, id: item.id || slug(event.target.value) })}
                    />
                  </Field>
                  <Field label="Hint">
                    <input className="input" value={item.hint} onChange={(event) => updateMetric(index, { hint: event.target.value })} />
                  </Field>
                  <div className="row" style={{ gap: 8 }}>
                    <Field label="Key">
                      <input className="input" value={item.id} onChange={(event) => updateMetric(index, { id: slug(event.target.value) })} />
                    </Field>
                    <button
                      type="button"
                      className="icon-btn"
                      title="Remove metric"
                      aria-label="Remove metric"
                      onClick={() => setChecklist({ ...checklist, metrics: checklist.metrics.filter((_, position) => position !== index) })}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="form-actions" style={{ justifyContent: 'flex-start', marginTop: 16 }}>
              <Button
                variant="ghost"
                icon={<Plus size={15} />}
                onClick={() =>
                  setChecklist({
                    ...checklist,
                    metrics: [...checklist.metrics, { id: `metric-${checklist.metrics.length + 1}`, label: '', hint: '' }],
                  })
                }
              >
                Add metric
              </Button>
            </div>
          </Card>

          <Card className="mt-24">
            <CardHeader title="Checklist currency" subtitle="Shown on checklist metrics and finance sections." />
            <div className="grid-2">
              <Field label="Currency" hint="Three-letter ISO code." required>
                <input
                  className="input"
                  required
                  minLength={3}
                  maxLength={3}
                  pattern="[A-Z]{3}"
                  value={checklist.currency}
                  onChange={(event) => setChecklist({ ...checklist, currency: event.target.value.toUpperCase() })}
                />
              </Field>
              <div className="form-actions" style={{ marginTop: 0, alignItems: 'flex-end' }}>
                <Button variant="gold" icon={<Save size={15} />} loading={saveChecklist.isPending} onClick={() => saveChecklist.mutate()}>
                  Save checklist settings
                </Button>
              </div>
            </div>
          </Card>
        </>
      ) : null}
    </div>
  );
}
