import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api';
import { useAuth } from '../auth/AuthContext';
import type { Row } from '../lib/types';

export interface Option {
  value: string | number;
  label: string;
}

export interface CompanySettings {
  name: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  tin: string;
  currency: string;
  invoiceTerms: string;
  quotationTerms: string;
  receiptFooter: string;
}

export interface PayrollSettings {
  currency: string;
  nssfEmployeeRate: number;
  nssfEmployerRate: number;
  autoCalculate: boolean;
  note: string;
}

interface SettingsPayload {
  company: CompanySettings;
  payroll: PayrollSettings;
  checklist: { currency: string; briefing: unknown[]; metrics: unknown[] };
}

interface LookupValue {
  loading: boolean;
  currency: string;
  company: CompanySettings | null;
  payroll: PayrollSettings | null;
  checklist: { briefing: unknown[]; metrics: unknown[] } | null;
  services: Option[];
  clients: Option[];
  projects: Option[];
  users: Option[];
  taskAssignees: Option[];
  managerUsers: Option[];
  employees: Option[];
  assets: Option[];
  invoices: Option[];
  refresh: () => void;
}

const LookupContext = createContext<LookupValue | undefined>(undefined);

const toOptions = (rows: Row[], label: (row: Row) => string): Option[] =>
  rows.map((row) => ({ value: Number(row.id) || String(row.id), label: label(row) }));

const LOOKUP_PAGE_SIZE = 200;

const listQuery = (path: string) => async () => {
  const rows: Row[] = [];
  let page = 1;
  let totalPages = 1;
  do {
    const response = await api.get<Row[]>(path, { page, pageSize: LOOKUP_PAGE_SIZE });
    const batch = response.data ?? [];
    rows.push(...batch);
    if (!response.meta || batch.length < response.meta.pageSize) break;
    totalPages = Math.max(1, response.meta.totalPages);
    page += 1;
  } while (page <= totalPages);
  return rows;
};

export function LookupProvider({ children }: { children: ReactNode }) {
  const { isManager } = useAuth();
  const settingsQuery = useQuery({ queryKey: ['lookups', 'settings'], queryFn: async () => (await api.get<SettingsPayload>('/settings')).data });
  const servicesQuery = useQuery({ queryKey: ['lookups', 'services'], queryFn: listQuery('/users/services') });
  const clientsQuery = useQuery({ queryKey: ['lookups', 'clients'], queryFn: listQuery('/clients') });
  const projectsQuery = useQuery({ queryKey: ['lookups', 'projects'], queryFn: listQuery('/projects') });
  const usersQuery = useQuery({ queryKey: ['lookups', 'users'], queryFn: listQuery('/users'), enabled: isManager });
  const peopleQuery = useQuery({ queryKey: ['lookups', 'employees'], queryFn: listQuery('/people/options'), enabled: isManager });
  const assetsQuery = useQuery({ queryKey: ['lookups', 'assets'], queryFn: listQuery('/inventory') });
  const invoicesQuery = useQuery({ queryKey: ['lookups', 'invoices'], queryFn: listQuery('/invoices'), enabled: isManager });

  const refresh = useCallback(() => {
    void servicesQuery.refetch();
    void clientsQuery.refetch();
    void projectsQuery.refetch();
    void usersQuery.refetch();
    void peopleQuery.refetch();
    void assetsQuery.refetch();
    void invoicesQuery.refetch();
    void settingsQuery.refetch();
  }, [servicesQuery, clientsQuery, projectsQuery, usersQuery, peopleQuery, assetsQuery, invoicesQuery, settingsQuery]);

  const value = useMemo<LookupValue>(() => {
    const settings = settingsQuery.data;
    return {
      loading:
        settingsQuery.isLoading ||
        servicesQuery.isLoading ||
        clientsQuery.isLoading ||
        projectsQuery.isLoading ||
        usersQuery.isLoading ||
        peopleQuery.isLoading ||
        assetsQuery.isLoading,
      currency: settings?.company?.currency ?? settings?.payroll?.currency ?? 'UGX',
      company: settings?.company ?? null,
      payroll: settings?.payroll ?? null,
      checklist: settings?.checklist ?? null,
      services: (servicesQuery.data ?? []).map((service) => ({ value: String(service.id), label: String(service.name) })),
      clients: toOptions(clientsQuery.data ?? [], (row) => String(row.name)),
      projects: toOptions(projectsQuery.data ?? [], (row) => (row.clientName ? `${row.name} · ${row.clientName}` : String(row.name))),
      users: toOptions(usersQuery.data ?? [], (row) => `${row.fullName} (${row.role})`),
      taskAssignees: toOptions(usersQuery.data ?? [], (row) => {
        const department = row.role === 'staff'
          ? row.staffCategory === 'partnership'
            ? 'Partnership'
            : row.staffCategory === 'business_development'
              ? 'Business Development'
              : null
          : null;
        return `${department ? `${department} · ` : ''}${row.fullName} (${row.role})`;
      }),
      managerUsers: toOptions((usersQuery.data ?? []).filter((row) => row.role === 'admin' || row.role === 'manager'), (row) => `${row.fullName} (${row.role})`),
      employees: toOptions(peopleQuery.data ?? [], (row) => `${row.fullName}${row.employeeNo ? ` · ${row.employeeNo}` : ''}`),
      assets: toOptions(assetsQuery.data ?? [], (row) => `${row.name}${row.assetCode ? ` · ${row.assetCode}` : ''}`),
      invoices: toOptions(invoicesQuery.data ?? [], (row) => `${row.invoiceNumber} · ${row.clientName}`),
      refresh,
    };
  }, [settingsQuery.data, settingsQuery.isLoading, servicesQuery.data, servicesQuery.isLoading, clientsQuery.data, clientsQuery.isLoading, projectsQuery.data, projectsQuery.isLoading, usersQuery.data, usersQuery.isLoading, peopleQuery.data, peopleQuery.isLoading, assetsQuery.data, assetsQuery.isLoading, invoicesQuery.data, refresh]);

  return <LookupContext.Provider value={value}>{children}</LookupContext.Provider>;
}

export function useLookups(): LookupValue {
  const context = useContext(LookupContext);
  if (!context) throw new Error('useLookups must be used inside LookupProvider.');
  return context;
}
