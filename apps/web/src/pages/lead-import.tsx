import { type ImportResult, maxImportBytes, maxImportRows } from '@followtide/shared';
import { type SubmitEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useImportLeads } from '../api/leads.ts';
import { errorMessage } from '../components/feedback.tsx';
import { usePageTitle } from '../components/layout.tsx';

const sampleCsv = [
  'First name,Last name,Email,Phone,Company,Time zone,Tags',
  'Ana,Reyes,ana.reyes@example.com,,Harbor Labs,Asia/Manila,webinar',
  'Marco,Santos,,+1 202 555 0143,Tala Logistics,America/New_York,"referral, priority"',
].join('\n');
const sampleHref = `data:text/csv;charset=utf-8,${encodeURIComponent(`${sampleCsv}\n`)}`;

/** Moves focus to a heading when it first appears, so the result of an action is announced. */
function useFocusOnAppear<T extends HTMLElement>(visible: boolean) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (visible) ref.current?.focus();
  }, [visible]);
  return ref;
}

export function ImportLeadsPage() {
  usePageTitle('Import leads');
  const importLeads = useImportLeads();
  const [csv, setCsv] = useState<string>();
  const [fileError, setFileError] = useState<string>();
  const [preview, setPreview] = useState<ImportResult>();
  const [result, setResult] = useState<ImportResult>();
  const previewHeading = useFocusOnAppear<HTMLHeadingElement>(preview !== undefined && !result);
  const resultHeading = useFocusOnAppear<HTMLHeadingElement>(result !== undefined);

  async function chooseFile(file: File | undefined) {
    setPreview(undefined);
    setResult(undefined);
    setFileError(undefined);
    importLeads.reset();
    setCsv(undefined);
    if (!file) return;
    if (file.size > maxImportBytes) {
      setFileError('The file is larger than 2 MB. Split it into smaller files.');
      return;
    }
    setCsv(await file.text());
  }

  function check(event: SubmitEvent) {
    event.preventDefault();
    if (csv === undefined) {
      setFileError('Choose a CSV file to import.');
      return;
    }
    if (importLeads.isPending) return;
    importLeads.mutate({ csv, dryRun: true }, { onSuccess: setPreview });
  }

  function commit() {
    if (csv === undefined || importLeads.isPending) return;
    importLeads.mutate({ csv, dryRun: false }, { onSuccess: setResult });
  }

  const toImport = preview ? preview.created + preview.updated : 0;

  return (
    <>
      <p className="breadcrumb">
        <Link to="/leads">Leads</Link>
      </p>
      <h1>Import leads</h1>
      <p>
        Upload a CSV file with a header row. Recognised columns are First name (required), Last
        name, Email, Phone, Company, Time zone and Tags. Every row needs an email address or a phone
        number. Leads that already exist are matched by email or phone and only gain missing
        details.
      </p>
      <p>
        <a href={sampleHref} download="followtide-sample.csv">
          Download a sample file
        </a>
      </p>

      <form className="stack-form" noValidate onSubmit={check}>
        <div className={fileError ? 'field field-has-error' : 'field'}>
          <label htmlFor="csv-file">CSV file</label>
          <p id="csv-file-hint" className="hint">
            Up to {maxImportRows.toLocaleString()} rows and 2 MB. Nothing is saved until you
            confirm.
          </p>
          {fileError && (
            <p id="csv-file-error" className="error-message">
              <span className="visually-hidden">Error:</span> {fileError}
            </p>
          )}
          <input
            id="csv-file"
            type="file"
            accept=".csv,text/csv"
            aria-describedby={fileError ? 'csv-file-hint csv-file-error' : 'csv-file-hint'}
            aria-invalid={fileError ? true : undefined}
            onChange={(event) => void chooseFile(event.target.files?.[0])}
          />
        </div>
        <div className="actions">
          <button type="submit" className="button">
            {importLeads.isPending && !preview ? 'Checking…' : 'Check file'}
          </button>
        </div>
      </form>

      {importLeads.isError && (
        <div role="alert" className="alert alert-error">
          <p>{errorMessage(importLeads.error)}</p>
        </div>
      )}

      {preview && !result && (
        <section aria-labelledby="preview-title" className="panel">
          <h2 id="preview-title" ref={previewHeading} tabIndex={-1}>
            Check before importing
          </h2>
          <ImportCounts result={preview} />
          {preview.ignoredColumns.length > 0 && (
            <p>
              These columns are not recognised and will be ignored:{' '}
              {preview.ignoredColumns.join(', ')}.
            </p>
          )}
          {preview.rejected.length > 0 && <RejectedRows rows={preview.rejected} />}
          {toImport > 0 ? (
            <div className="actions">
              <button type="button" className="button" onClick={commit}>
                {importLeads.isPending
                  ? 'Importing…'
                  : `Import ${toImport} ${toImport === 1 ? 'lead' : 'leads'}`}
              </button>
              {preview.rejected.length > 0 && (
                <p className="hint">Rejected rows will be skipped.</p>
              )}
            </div>
          ) : (
            <p>There is nothing new to import from this file.</p>
          )}
        </section>
      )}

      {result && (
        <section aria-labelledby="result-title" className="panel">
          <h2 id="result-title" ref={resultHeading} tabIndex={-1}>
            Import complete
          </h2>
          <ImportCounts result={result} />
          <p>
            <Link to="/leads">View leads</Link>
          </p>
        </section>
      )}
    </>
  );
}

function ImportCounts({ result }: { result: ImportResult }) {
  const counts: [string, number][] = [
    ['Rows', result.totalRows],
    [result.dryRun ? 'New' : 'Created', result.created],
    [result.dryRun ? 'Will update' : 'Updated', result.updated],
    ['Unchanged', result.unchanged],
    ['Rejected', result.rejected.length],
  ];
  return (
    <dl className="stats">
      {counts.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value.toLocaleString()}</dd>
        </div>
      ))}
    </dl>
  );
}

function RejectedRows({ rows }: { rows: ImportResult['rejected'] }) {
  return (
    <table className="table">
      <caption>Rejected rows</caption>
      <thead>
        <tr>
          <th scope="col">Line</th>
          <th scope="col">Problems</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.line}>
            <th scope="row">{row.line}</th>
            <td>{row.errors.join('; ')}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
