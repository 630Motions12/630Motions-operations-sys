import type { ReactNode } from 'react';
import { EmptyState, Spinner } from './ui';
import type { Row } from '../lib/types';

export interface Column<T> {
  key: string;
  header: string;
  render?: (row: T) => ReactNode;
  align?: 'left' | 'right' | 'center';
  className?: string;
  width?: string;
}

interface DataTableProps<T extends Row> {
  columns: Column<T>[];
  rows: T[];
  rowKey?: (row: T) => string | number;
  onRowClick?: (row: T) => void;
  loading?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  actions?: (row: T) => ReactNode;
  footer?: ReactNode;
}

export function DataTable<T extends Row>({
  columns,
  rows,
  rowKey,
  onRowClick,
  loading,
  emptyTitle = 'No records yet',
  emptyDescription,
  emptyAction,
  actions,
  footer,
}: DataTableProps<T>) {
  if (loading && rows.length === 0) {
    return (
      <div className="table-loading">
        <Spinner />
        <span>Loading records…</span>
      </div>
    );
  }

  if (rows.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />;
  }

  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} style={{ width: column.width }} className={column.align ? `align-${column.align}` : undefined}>
                {column.header}
              </th>
            ))}
            {actions ? <th className="align-right actions-col">Actions</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr
              key={rowKey ? rowKey(row) : (row.id ?? index)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              onKeyDown={onRowClick ? (event) => {
                if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
                event.preventDefault();
                onRowClick(row);
              } : undefined}
              tabIndex={onRowClick ? 0 : undefined}
              className={onRowClick ? 'clickable' : undefined}
            >
              {columns.map((column) => (
                <td key={column.key} className={[column.align ? `align-${column.align}` : '', column.className ?? ''].join(' ').trim()}>
                  {column.render ? column.render(row) : (row[column.key] ?? '—')}
                </td>
              ))}
              {actions ? (
                <td className="align-right actions-col" onClick={(event) => event.stopPropagation()}>
                  <div className="row-actions">{actions(row)}</div>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
        {footer ? <tfoot>{footer}</tfoot> : null}
      </table>
      {loading ? (
        <div className="table-refreshing">
          <Spinner size={14} /> Refreshing…
        </div>
      ) : null}
    </div>
  );
}
