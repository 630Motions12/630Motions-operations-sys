import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { imageToDataUrl } from '../lib/files';
import type { PageMeta, Row } from '../lib/types';
import { useToast } from './ToastProvider';
import { useLookups, type Option } from './LookupContext';
import { DataTable, type Column } from './DataTable';
import { Button, Card, ConfirmDialog, EmptyState, ErrorState, Field, Modal, PageHeader, Pagination } from './ui';

export type FieldType = 'text' | 'textarea' | 'number' | 'money' | 'date' | 'time' | 'select' | 'checkbox' | 'email' | 'password' | 'photo';

export interface ResourceField {
  name: string;
  label: string;
  type?: FieldType;
  required?: boolean;
  options?: Option[] | (() => Option[]);
  suggestions?: string[];
  placeholder?: string;
  hint?: string;
  defaultValue?: unknown;
  span?: 1 | 2;
  min?: number;
  max?: number;
  step?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  clearable?: boolean;
  disabledOnEdit?: boolean;
}

export interface ResourceFilter {
  name: string;
  label: string;
  options: Option[] | (() => Option[]);
  allLabel?: string;
}

interface ResourcePageProps {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  endpoint: string;
  columns: Column<Row>[];
  fields?: ResourceField[];
  filters?: ResourceFilter[];
  canCreate?: boolean;
  canEdit?: boolean | ((row: Row) => boolean);
  canDelete?: boolean;
  createLabel?: string;
  editLabel?: string;
  searchPlaceholder?: string;
  dateFilter?: boolean;
  baseParams?: Record<string, string | number | undefined>;
  defaultSort?: string;
  rowActions?: (row: Row) => ReactNode;
  headerActions?: ReactNode;
  summary?: ReactNode;
  extraParams?: Record<string, string | number | undefined>;
  transformCreate?: (values: Record<string, unknown>) => Record<string, unknown>;
  transformEdit?: (values: Record<string, unknown>, row: Row) => Record<string, unknown>;
  editValues?: (row: Row) => Record<string, unknown>;
  extraInvalidate?: string[][];
  onSaved?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  modalWide?: boolean;
  formNote?: ReactNode;
  pageSize?: number;
  rowKey?: string;
  hideToolbar?: boolean;
}

const resolveOptions = (options: Option[] | (() => Option[]) | undefined): Option[] =>
  typeof options === 'function' ? options() : options ?? [];

function normalizeValues(fields: ResourceField[], values: Record<string, unknown>, touched: Set<string>): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  for (const field of fields) {
    if (field.type === 'photo' && !touched.has(field.name)) continue;
    const value = values[field.name];
    if (field.type === 'checkbox') {
      output[field.name] = Boolean(value);
      continue;
    }
    if (value === undefined || value === null || value === '') {
      if (field.clearable) {
        output[field.name] = null;
        continue;
      }
      if (field.type === 'number' || field.type === 'money' || field.type === 'date' || field.type === 'time') continue;
      output[field.name] = '';
      continue;
    }
    output[field.name] = field.type === 'number' || field.type === 'money' ? Number(value) : value;
  }
  return output;
}

export function ResourcePage({
  eyebrow,
  title,
  subtitle,
  endpoint,
  columns,
  fields = [],
  filters = [],
  canCreate = false,
  canEdit = false,
  canDelete = false,
  createLabel,
  editLabel = 'Save changes',
  searchPlaceholder = 'Search…',
  dateFilter = false,
  baseParams,
  defaultSort,
  rowActions,
  headerActions,
  summary,
  extraParams,
  transformCreate,
  transformEdit,
  editValues,
  extraInvalidate,
  onSaved,
  emptyTitle,
  emptyDescription,
  modalWide,
  formNote,
  pageSize = 20,
  rowKey = 'id',
  hideToolbar = false,
}: ResourcePageProps) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const lookups = useLookups();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterState, setFilterState] = useState<Record<string, string>>({});
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [modal, setModal] = useState<{ mode: 'create' | 'edit'; row?: Row } | null>(null);
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [photoTouched, setPhotoTouched] = useState<Set<string>>(new Set());
  const [formError, setFormError] = useState('');
  const [deleting, setDeleting] = useState<Row | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearchTerm(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const params = useMemo(
    () => ({
      page,
      pageSize,
      q: searchTerm || undefined,
      sort: defaultSort,
      ...(dateFilter ? { from: from || undefined, to: to || undefined } : {}),
      ...Object.fromEntries(Object.entries(filterState).filter(([, value]) => value !== '')),
      ...baseParams,
      ...extraParams,
    }),
    [page, pageSize, searchTerm, defaultSort, dateFilter, from, to, filterState, baseParams, extraParams],
  );

  const query = useQuery({
    queryKey: [endpoint, params],
    queryFn: async () => {
      const response = await api.get<Row[]>(endpoint, params);
      return { rows: response.data ?? [], meta: response.meta as PageMeta | undefined };
    },
  });

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: [endpoint] });
    for (const key of extraInvalidate ?? []) await queryClient.invalidateQueries({ queryKey: key });
    lookups.refresh();
    onSaved?.();
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!modal) return;
      let payload = normalizeValues(fields, values, photoTouched);
      if (modal.mode === 'create') {
        if (transformCreate) payload = transformCreate(payload);
        await api.post(endpoint, payload);
      } else if (modal.row) {
        if (transformEdit) payload = transformEdit(payload, modal.row);
        await api.patch(`${endpoint}/${modal.row[rowKey]}`, payload);
      }
    },
    onSuccess: async () => {
      const created = modal?.mode === 'create';
      setModal(null);
      toast.success(created ? 'Record created.' : 'Changes saved.');
      await invalidate();
    },
    onError: (error) => {
      const message = errorMessage(error);
      setFormError(message);
      toast.error(message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (row: Row) => {
      await api.delete(`${endpoint}/${row[rowKey]}`);
    },
    onSuccess: async () => {
      setDeleting(null);
      toast.success('Record deleted.');
      await invalidate();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const openCreate = () => {
    const initial: Record<string, unknown> = {};
    for (const field of fields) initial[field.name] = field.defaultValue ?? (field.type === 'checkbox' ? false : '');
    setValues(initial);
    setPhotoTouched(new Set());
    setFormError('');
    setModal({ mode: 'create' });
  };

  const openEdit = (row: Row) => {
    const source = editValues ? editValues(row) : row;
    const initial: Record<string, unknown> = {};
    for (const field of fields) {
      const value = source[field.name];
      initial[field.name] = value === null || value === undefined ? (field.type === 'checkbox' ? false : '') : value;
    }
    setValues(initial);
    setPhotoTouched(new Set());
    setFormError('');
    setModal({ mode: 'edit', row });
  };

  const updateValue = (field: ResourceField, raw: string | boolean) => {
    if (field.type === 'checkbox') {
      setValues((current) => ({ ...current, [field.name]: Boolean(raw) }));
      return;
    }
    if (field.type === 'select') {
      const option = resolveOptions(field.options).find((item) => String(item.value) === String(raw));
      setValues((current) => ({ ...current, [field.name]: option ? option.value : raw }));
      return;
    }
    setValues((current) => ({ ...current, [field.name]: raw }));
  };

  const setPhoto = (field: ResourceField, value: string) => {
    setValues((current) => ({ ...current, [field.name]: value }));
    setPhotoTouched((current) => new Set(current).add(field.name));
  };

  const editable = (row: Row) => (typeof canEdit === 'function' ? canEdit(row) : canEdit);
  const hasRowActions = Boolean(canEdit) || canDelete || Boolean(rowActions);

  const renderField = (field: ResourceField) => {
    const value = values[field.name];
    const disabled = modal?.mode === 'edit' && field.disabledOnEdit;
    if (field.type === 'checkbox') {
      return (
        <label className="checkbox-row">
          <input type="checkbox" required={field.required} checked={Boolean(value)} disabled={disabled} onChange={(event) => updateValue(field, event.target.checked)} />
          <span>{field.label}</span>
        </label>
      );
    }
    if (field.type === 'textarea') {
      return (
        <textarea
          className="textarea"
          rows={3}
          value={String(value ?? '')}
          disabled={disabled}
          required={field.required}
          minLength={field.minLength}
          maxLength={field.maxLength}
          placeholder={field.placeholder}
          onChange={(event) => updateValue(field, event.target.value)}
        />
      );
    }
    if (field.type === 'select') {
      const options = resolveOptions(field.options);
      return (
        <select className="select" value={String(value ?? '')} disabled={disabled} required={field.required} onChange={(event) => updateValue(field, event.target.value)}>
          <option value="">{field.placeholder ?? 'Select…'}</option>
          {options.map((option) => (
            <option key={String(option.value)} value={String(option.value)}>
              {option.label}
            </option>
          ))}
        </select>
      );
    }
    if (field.type === 'photo') {
      const photo = typeof value === 'string' ? value : '';
      return (
        <div className="photo-field">
          <div className="photo-preview">{photo ? <img src={photo} alt={field.label} /> : <span className="muted small">No photo</span>}</div>
          <div className="photo-actions">
            <label className="btn btn-ghost btn-sm photo-pick">
              <Upload size={14} />
              <span>{photo ? 'Replace photo' : 'Upload photo'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  try {
                    setPhoto(field, await imageToDataUrl(file));
                  } catch (error) {
                    toast.error(errorMessage(error));
                  }
                  event.target.value = '';
                }}
              />
            </label>
            {photo ? (
              <Button variant="ghost" size="sm" onClick={() => setPhoto(field, '')}>
                Remove
              </Button>
            ) : null}
            <span className="muted small">JPEG, PNG or WebP. Resized automatically.</span>
          </div>
        </div>
      );
    }
    return (
      <>
        <input
          className="input"
          type={field.type === 'money' || field.type === 'number' ? 'number' : field.type ?? 'text'}
          value={String(value ?? '')}
          disabled={disabled}
          required={field.required}
          minLength={field.minLength}
          maxLength={field.maxLength}
          pattern={field.pattern}
          placeholder={field.placeholder}
          min={field.min}
          max={field.max}
          step={field.step ?? (field.type === 'money' ? '0.01' : undefined)}
          list={field.suggestions?.length ? `resource-suggestions-${field.name}` : undefined}
          onChange={(event) => updateValue(field, event.target.value)}
        />
        {field.suggestions?.length ? (
          <datalist id={`resource-suggestions-${field.name}`}>
            {field.suggestions.map((suggestion) => (
              <option key={suggestion} value={suggestion} />
            ))}
          </datalist>
        ) : null}
      </>
    );
  };

  const rows = query.data?.rows ?? [];

  return (
    <div>
      <PageHeader
        eyebrow={eyebrow}
        title={title}
        subtitle={subtitle}
        actions={
          <>
            {headerActions}
            {canCreate && fields.length > 0 ? (
              <Button variant="gold" icon={<Plus size={16} />} onClick={openCreate}>
                {createLabel ?? 'New record'}
              </Button>
            ) : null}
          </>
        }
      />

      {summary}

      {!hideToolbar ? (
        <div className="toolbar">
          <div className="search">
            <Search size={16} />
            <input className="input" placeholder={searchPlaceholder} value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
          {filters.map((filter) => (
            <select
              key={filter.name}
              className="select"
              value={filterState[filter.name] ?? ''}
              onChange={(event) => {
                setFilterState((current) => ({ ...current, [filter.name]: event.target.value }));
                setPage(1);
              }}
            >
              <option value="">{filter.allLabel ?? `All ${filter.label.toLowerCase()}`}</option>
              {resolveOptions(filter.options).map((option) => (
                <option key={String(option.value)} value={String(option.value)}>
                  {option.label}
                </option>
              ))}
            </select>
          ))}
          {dateFilter ? (
            <>
              <input
                className="input"
                type="date"
                aria-label="From date"
                value={from}
                onChange={(event) => {
                  setFrom(event.target.value);
                  setPage(1);
                }}
              />
              <input
                className="input"
                type="date"
                aria-label="To date"
                value={to}
                onChange={(event) => {
                  setTo(event.target.value);
                  setPage(1);
                }}
              />
            </>
          ) : null}
        </div>
      ) : null}

      <Card>
        {query.isError ? (
          <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
        ) : (
          <DataTable
            columns={columns}
            rows={rows}
            loading={query.isFetching}
            emptyTitle={emptyTitle ?? `No ${title.toLowerCase()} yet`}
            emptyDescription={emptyDescription}
            emptyAction={
              canCreate && fields.length > 0 ? (
                <Button variant="ghost" size="sm" icon={<Plus size={14} />} onClick={openCreate}>
                  {createLabel ?? 'Create the first record'}
                </Button>
              ) : undefined
            }
            actions={
              hasRowActions
                ? (row) => (
                    <>
                      {rowActions?.(row)}
                      {editable(row) ? (
                        <button type="button" className="icon-btn" title="Edit" aria-label="Edit" onClick={() => openEdit(row)}>
                          <Pencil size={15} />
                        </button>
                      ) : null}
                      {canDelete ? (
                        <button type="button" className="icon-btn" title="Delete" aria-label="Delete" onClick={() => setDeleting(row)}>
                          <Trash2 size={15} />
                        </button>
                      ) : null}
                    </>
                  )
                : undefined
            }
          />
        )}
        <Pagination meta={query.data?.meta} onPage={setPage} />
      </Card>

      <Modal
        open={Boolean(modal)}
        wide={modalWide}
        title={modal?.mode === 'create' ? createLabel ?? `New ${title.toLowerCase().replace(/s$/, '')}` : `Edit record`}
        subtitle={modal?.mode === 'create' ? 'Fill in the details below.' : 'Update the details and save your changes.'}
        onClose={() => setModal(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setModal(null)}>
              Cancel
            </Button>
            <Button variant="gold" type="submit" form="resource-form" loading={saveMutation.isPending}>
              {modal?.mode === 'create' ? 'Create' : editLabel}
            </Button>
          </>
        }
      >
        <form
          id="resource-form"
          className="form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            setFormError('');
            saveMutation.mutate();
          }}
        >
          {fields.map((field) =>
            field.type === 'checkbox' ? (
              <Field key={field.name} className={field.span === 2 ? 'span-2' : ''}>
                {renderField(field)}
              </Field>
            ) : (
              <Field
                key={field.name}
                label={field.label}
                required={field.required}
                minLength={field.minLength}
                maxLength={field.maxLength}
                pattern={field.pattern}
                hint={field.hint}
                className={field.span === 2 ? 'span-2' : ''}
              >
                {renderField(field)}
              </Field>
            ),
          )}
          {formError ? <p className="form-error span-2">{formError}</p> : null}
          {formNote ? <div className="span-2 muted small">{formNote}</div> : null}
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete record"
        message="This action cannot be undone. Linked records may block the deletion."
        confirmLabel="Delete"
        busy={deleteMutation.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && deleteMutation.mutate(deleting)}
      />
    </div>
  );
}

export function LookupEmpty({ title, description }: { title: string; description?: string }) {
  return <EmptyState title={title} description={description} />;
}
