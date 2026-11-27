export interface CompanyDoc {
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

export function DocHead({
  company,
  title,
  number,
  meta,
}: {
  company: CompanyDoc;
  title: string;
  number: string;
  meta: { label: string; value: string }[];
}) {
  return (
    <>
      <div className="doc-head">
        <div className="doc-brand">
          <img className="doc-brand-logo" src="/logo.png" alt={company.name || '630 Motions'} />
        </div>
        <div className="doc-from">
          {company.address}
          {company.address ? <br /> : null}
          {company.phone}
          {company.phone ? <br /> : null}
          {company.email}
          {company.website ? (
            <>
              <br />
              {company.website}
            </>
          ) : null}
          {company.tin ? (
            <>
              <br />
              TIN: {company.tin}
            </>
          ) : null}
        </div>
      </div>

      <div className="doc-title">
        <div>
          <h1>{title}</h1>
          <div className="doc-number">{number}</div>
        </div>
        <div className="doc-meta">
          {meta.map((entry) => (
            <span key={entry.label}>
              {entry.label}: <strong>{entry.value}</strong>
            </span>
          ))}
        </div>
      </div>
    </>
  );
}
