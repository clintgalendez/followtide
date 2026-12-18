import type { LeadInput } from '@followtide/shared';
import { type SubmitEvent, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError } from '../api/client.ts';
import { useCreateLead } from '../api/leads.ts';
import { errorMessage } from '../components/feedback.tsx';
import { ErrorSummary, Field, issuesByField } from '../components/form.tsx';
import { usePageTitle } from '../components/layout.tsx';

const labels: Record<string, string> = {
  firstName: 'First name',
  lastName: 'Last name',
  email: 'Email',
  phone: 'Phone',
  company: 'Company',
  timeZone: 'Time zone',
  tags: 'Tags',
};

export function NewLeadPage() {
  usePageTitle('Add lead');
  const navigate = useNavigate();
  const create = useCreateLead();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const timeZones = useMemo(() => Intl.supportedValuesOf('timeZone'), []);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (create.isPending) return;
    const form = new FormData(event.currentTarget);
    // Blank inputs are left out rather than sent as empty strings.
    const value = (key: string) => {
      const text = (form.get(key) as string | null)?.trim();
      return text === '' ? undefined : text;
    };
    const input: Partial<LeadInput> = {
      firstName: value('firstName'),
      lastName: value('lastName'),
      email: value('email'),
      phone: value('phone'),
      company: value('company'),
      timeZone: value('timeZone'),
      tags: value('tags')
        ?.split(',')
        .map((tag) => tag.trim())
        .filter(Boolean),
    };
    create.mutate(input, {
      onSuccess: (lead) => void navigate(`/leads/${lead.id}`),
      onError: (error) => {
        setErrors(error instanceof ApiError ? issuesByField(error.issues) : {});
      },
    });
  }

  const unexpected =
    create.isError && !(create.error instanceof ApiError && create.error.issues.length > 0);

  return (
    <>
      <p className="breadcrumb">
        <Link to="/leads">Leads</Link>
      </p>
      <h1>Add lead</h1>
      <ErrorSummary errors={errors} labels={labels} />
      {unexpected && (
        <p role="alert" className="alert alert-error">
          {errorMessage(create.error)}
        </p>
      )}
      <form className="stack-form" noValidate onSubmit={submit}>
        <Field id="firstName" label="First name" error={errors.firstName}>
          {(props) => <input {...props} name="firstName" autoComplete="off" />}
        </Field>
        <Field id="lastName" label="Last name (optional)" error={errors.lastName}>
          {(props) => <input {...props} name="lastName" autoComplete="off" />}
        </Field>
        <Field
          id="email"
          label="Email"
          hint="Provide an email address, a phone number, or both."
          error={errors.email}
        >
          {(props) => <input {...props} name="email" type="email" autoComplete="off" />}
        </Field>
        <Field
          id="phone"
          label="Phone"
          hint="Include the country code for numbers outside the default country, for example +1 202 555 0123."
          error={errors.phone}
        >
          {(props) => <input {...props} name="phone" type="tel" autoComplete="off" />}
        </Field>
        <Field id="company" label="Company (optional)" error={errors.company}>
          {(props) => <input {...props} name="company" autoComplete="off" />}
        </Field>
        <Field
          id="timeZone"
          label="Time zone"
          hint="Messages are sent within the sequence's hours in this time zone."
          error={errors.timeZone}
        >
          {(props) => (
            <select {...props} name="timeZone" defaultValue="">
              <option value="">Use the default time zone</option>
              {timeZones.map((zone) => (
                <option key={zone} value={zone}>
                  {zone.replaceAll('_', ' ')}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field
          id="tags"
          label="Tags (optional)"
          hint="Separate tags with commas."
          error={errors.tags}
        >
          {(props) => <input {...props} name="tags" autoComplete="off" />}
        </Field>
        <div className="actions">
          <button type="submit" className="button">
            {create.isPending ? 'Saving…' : 'Add lead'}
          </button>
          <Link to="/leads">Cancel</Link>
        </div>
      </form>
    </>
  );
}
