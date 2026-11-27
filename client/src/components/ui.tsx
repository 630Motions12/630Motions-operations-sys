import { cloneElement, isValidElement, useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, ChevronLeft, ChevronRight, Inbox, Loader2, X } from 'lucide-react';
import { initials, statusTone, type Tone } from '../lib/format';
import type { PageMeta } from '../lib/types';

/* --------------------------------- Button -------------------------------- */

type ButtonVariant = 'primary' | 'gold' | 'ghost' | 'danger' | 'subtle';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  loading?: boolean;
  icon?: ReactNode;
}

export function Button({ variant = 'primary', size = 'md', loading, icon, children, className = '', disabled, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      className={`btn btn-${variant} btn-${size} ${className}`.trim()}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Loader2 size={16} className="spin" /> : icon}
      {children ? <span>{children}</span> : null}
    </button>
  );
}

/* --------------------------------- Fields -------------------------------- */

interface FieldProps {
  label?: string;
  htmlFor?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  className?: string;
  children: ReactNode;
}

type NativeControlProps = {
  id?: string;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
};

export function Field({ label, htmlFor, hint, error, required, minLength, maxLength, pattern, className = '', children }: FieldProps) {
  const generatedId = useId();
  const nativeControl = isValidElement<NativeControlProps>(children) && typeof children.type === 'string' && ['input', 'select', 'textarea'].includes(children.type);
  const controlId = htmlFor ?? (nativeControl ? children.props.id : undefined) ?? generatedId;
  const control = nativeControl
    ? cloneElement(children, {
        id: children.props.id ?? controlId,
        required: required || children.props.required,
        minLength: minLength ?? children.props.minLength,
        maxLength: maxLength ?? children.props.maxLength,
        pattern: pattern ?? children.props.pattern,
      })
    : children;
  return (
    <div className={`field ${className}`.trim()}>
      {label ? (
        <label htmlFor={controlId}>
          {label}
          {required ? <span className="req"> *</span> : null}
        </label>
      ) : null}
      {control}
      {error ? <span className="field-error">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </div>
  );
}

/* --------------------------------- Badges -------------------------------- */

export function Badge({ tone = 'slate', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function StatusBadge({ status }: { status: unknown }) {
  return <Badge tone={statusTone(status)}>{String(status ?? '—')}</Badge>;
}

/* ---------------------------------- Card --------------------------------- */

export function Card({ children, className = '', tone }: { children: ReactNode; className?: string; tone?: 'dark' | 'gold' }) {
  return <section className={`card ${tone ? `card-${tone}` : ''} ${className}`.trim()}>{children}</section>;
}

export function CardHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="card-head">
      <div>
        <h3>{title}</h3>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

/* ------------------------------- Page header ----------------------------- */

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div>
        {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}
        <h1>{title}</h1>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </header>
  );
}

/* -------------------------------- Feedback ------------------------------- */

export function Spinner({ size = 20 }: { size?: number }) {
  return <Loader2 size={size} className="spin" aria-label="Loading" />;
}

export function Loader({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="loader">
      <Spinner size={22} />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-icon">{icon ?? <Inbox size={22} />}</span>
      <strong>{title}</strong>
      {description ? <p>{description}</p> : null}
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="empty empty-error">
      <span className="empty-icon">
        <AlertTriangle size={22} />
      </span>
      <strong>Something went wrong</strong>
      <p>{message}</p>
      {onRetry ? (
        <Button variant="ghost" size="sm" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

/* --------------------------------- Modal --------------------------------- */

const modalStack: string[] = [];
let bodyOverflowBeforeModals: string | null = null;
let nextModalId = 0;
const focusableSelector = [
  'input:not([type="hidden"]):not([disabled]):not([hidden])',
  'select:not([disabled]):not([hidden])',
  'textarea:not([disabled]):not([hidden])',
  'button:not([disabled]):not([hidden])',
  'a[href]:not([hidden])',
  '[tabindex]:not([tabindex="-1"]):not([hidden])',
].join(',');

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
  wide,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const modalIdRef = useRef<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  if (!modalIdRef.current) modalIdRef.current = `modal-${++nextModalId}`;

  useEffect(() => {
    if (!open) return undefined;
    const modalId = modalIdRef.current!;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    modalStack.push(modalId);
    if (modalStack.length === 1) bodyOverflowBeforeModals = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const isTopmost = () => {
      const backdrops = document.querySelectorAll<HTMLElement>('.modal-backdrop[data-modal-id]');
      return backdrops[backdrops.length - 1]?.dataset.modalId === modalId;
    };
    const handleKey = (event: KeyboardEvent) => {
      if (!isTopmost()) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const dialog = dialogRef.current;
      const focusable = Array.from(dialog?.querySelectorAll<HTMLElement>(focusableSelector) ?? []);
      if (focusable.length === 0) {
        event.preventDefault();
        dialog?.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !dialog?.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !dialog?.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKey);

    const dialog = dialogRef.current;
    const initialFocus = dialog?.querySelector<HTMLElement>('[data-autofocus]')
      ?? dialog?.querySelector<HTMLElement>(`.modal-body ${focusableSelector}`)
      ?? dialog?.querySelector<HTMLElement>(focusableSelector)
      ?? dialog;
    initialFocus?.focus({ preventScroll: true });

    return () => {
      document.removeEventListener('keydown', handleKey);
      const index = modalStack.indexOf(modalId);
      const wasTopmost = index === modalStack.length - 1;
      if (index >= 0) modalStack.splice(index, 1);
      if (modalStack.length === 0 && bodyOverflowBeforeModals !== null) {
        document.body.style.overflow = bodyOverflowBeforeModals;
        bodyOverflowBeforeModals = null;
      } else if (modalStack.length > 0) {
        document.body.style.overflow = 'hidden';
      }
      if (wasTopmost && previouslyFocused?.isConnected) previouslyFocused.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className="modal-backdrop" data-modal-id={modalIdRef.current} role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div ref={dialogRef} className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <div className="modal-head">
          <div>
            <h2>{title}</h2>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({
  open,
  title = 'Are you sure?',
  message,
  confirmLabel = 'Delete',
  busy,
  onConfirm,
  onCancel,
  tone = 'danger',
}: {
  open: boolean;
  title?: string;
  message: string;
  confirmLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  tone?: 'danger' | 'gold';
}) {
  return (
    <Modal
      open={open}
      title={title}
      onClose={onCancel}
      footer={
        <>
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant={tone} loading={busy} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="confirm-message">{message}</p>
    </Modal>
  );
}

/* ------------------------------- Pagination ------------------------------ */

export function Pagination({ meta, onPage }: { meta?: PageMeta; onPage: (page: number) => void }) {
  if (!meta) return null;
  const from = meta.total === 0 ? 0 : (meta.page - 1) * meta.pageSize + 1;
  const to = Math.min(meta.page * meta.pageSize, meta.total);
  return (
    <div className="pagination">
      <span>
        Showing <strong>{from}–{to}</strong> of <strong>{meta.total}</strong>
      </span>
      <div className="pagination-controls">
        <button type="button" className="icon-btn" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)} aria-label="Previous page">
          <ChevronLeft size={16} />
        </button>
        <span>
          Page {meta.page} of {meta.totalPages}
        </span>
        <button type="button" className="icon-btn" disabled={meta.page >= meta.totalPages} onClick={() => onPage(meta.page + 1)} aria-label="Next page">
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}

/* --------------------------------- Avatar -------------------------------- */

export function Avatar({ name, size = 'md', src }: { name: string; size?: 'sm' | 'md' | 'lg'; src?: string | null }) {
  if (src) return <img className={`avatar avatar-${size} avatar-img`} src={src} alt={name} />;
  return <span className={`avatar avatar-${size}`}>{initials(name)}</span>;
}

/* --------------------------------- Meters -------------------------------- */

export function Meter({ value, tone = 'gold' }: { value: number; tone?: Tone }) {
  const width = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className="meter" aria-label={`${width}%`}>
      <i className={`meter-fill tone-${tone}`} style={{ width: `${width}%` }} />
    </div>
  );
}
