import {
  type Channel,
  defaultSendWindow,
  estimateSms,
  maxSteps,
  renderTemplate,
  smsOptOutFooter,
  templateValuesFor,
} from '@followtide/shared';
import { type SubmitEvent, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError, type FieldIssue } from '../api/client.ts';
import { type SequenceDraft, useCreateSequence } from '../api/sequences.ts';
import { errorMessage } from '../components/feedback.tsx';
import { ErrorSummary, Field } from '../components/form.tsx';
import { usePageTitle } from '../components/layout.tsx';
import { channelLabels, formatMinute, weekdays } from '../format.ts';

const sampleLead = { firstName: 'Ana', lastName: 'Reyes', company: 'Harbor Labs' };
const sampleValues = templateValuesFor(sampleLead);

const units = { minutes: 1, hours: 60, days: 1440 } as const;
type DelayUnit = keyof typeof units;

interface StepState {
  /** Stable across reordering, so ids, focus and server errors follow the step. */
  key: number;
  channel: Channel;
  delayValue: string;
  delayUnit: DelayUnit;
  subject: string;
  body: string;
}

let nextKey = 0;
const newStep = (channel: Channel, isFirst: boolean): StepState => ({
  key: nextKey++,
  channel,
  delayValue: isFirst ? '0' : '2',
  delayUnit: isFirst ? 'minutes' : 'days',
  subject: '',
  body: '',
});

const stepFields: Record<string, { suffix: string; label: string }> = {
  delayMinutes: { suffix: 'delay', label: 'delay' },
  subject: { suffix: 'subject', label: 'subject' },
  body: { suffix: 'body', label: 'message' },
  channel: { suffix: 'channel', label: 'channel' },
};
const windowFields: Record<string, string> = {
  days: 'send-days',
  startMinute: 'send-start',
  endMinute: 'send-end',
};

/** Maps server issue paths such as `steps.1.body` to the id of the control they belong to. */
function errorsFor(issues: FieldIssue[], steps: StepState[]): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const { path, message } of issues) {
    const [head, second, third] = path.split('.');
    let id = 'name';
    if (head === 'steps') {
      const step = second === undefined ? undefined : steps[Number(second)];
      const field = third === undefined ? undefined : stepFields[third];
      id = step && field ? `step-${step.key}-${field.suffix}` : 'add-email-step';
    } else if (head === 'sendWindow') {
      id = windowFields[second ?? ''] ?? 'send-days';
    }
    errors[id] ??= message;
  }
  return errors;
}

const toTime = (minute: number) => formatMinute(Math.min(minute, 1439));
const fromTime = (value: string) => {
  const [hours = 'NaN', minutes = 'NaN'] = value.split(':');
  return Number(hours) * 60 + Number(minutes);
};

export function NewSequencePage() {
  usePageTitle('New sequence');
  const navigate = useNavigate();
  const create = useCreateSequence();
  const [name, setName] = useState('');
  const [days, setDays] = useState<number[]>(defaultSendWindow.days);
  const [start, setStart] = useState(toTime(defaultSendWindow.startMinute));
  const [end, setEnd] = useState(toTime(defaultSendWindow.endMinute));
  const [steps, setSteps] = useState<StepState[]>(() => [newStep('email', true)]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [announcement, setAnnouncement] = useState('');
  const pendingFocus = useRef<string[]>([]);

  // After a step is added, moved or removed, put focus where the user expects it.
  useEffect(() => {
    for (const id of pendingFocus.current) {
      const target = document.getElementById(id);
      if (target && !(target instanceof HTMLButtonElement && target.disabled)) {
        target.focus();
        break;
      }
    }
    pendingFocus.current = [];
  }, [steps]);

  const update = (key: number, patch: Partial<StepState>) => {
    setSteps((current) => current.map((step) => (step.key === key ? { ...step, ...patch } : step)));
  };

  function move(index: number, offset: -1 | 1) {
    const step = steps[index];
    const other = steps[index + offset];
    if (!step || !other) return;
    const next = [...steps];
    next[index] = other;
    next[index + offset] = step;
    setSteps(next);
    const [same, opposite] = offset < 0 ? ['up', 'down'] : ['down', 'up'];
    pendingFocus.current = [`step-${step.key}-${same}`, `step-${step.key}-${opposite}`];
    setAnnouncement(`Step moved to position ${index + offset + 1} of ${steps.length}.`);
  }

  function remove(index: number) {
    setSteps((current) => current.filter((_, i) => i !== index));
    pendingFocus.current = ['steps-title'];
    setAnnouncement(`Step ${index + 1} removed.`);
  }

  function add(channel: Channel) {
    const step = newStep(channel, steps.length === 0);
    setSteps((current) => [...current, step]);
    pendingFocus.current = [`step-${step.key}-delay`];
    setAnnouncement(`${channelLabels[channel]} step ${steps.length + 1} added.`);
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (create.isPending) return;
    const draft: SequenceDraft = {
      name,
      sendWindow: { days, startMinute: fromTime(start), endMinute: fromTime(end) },
      steps: steps.map((step) => {
        const delayMinutes = Math.round(Number(step.delayValue) * units[step.delayUnit]);
        return step.channel === 'email'
          ? { channel: 'email', delayMinutes, subject: step.subject, body: step.body }
          : { channel: 'sms', delayMinutes, body: step.body };
      }),
    };
    create.mutate(draft, {
      onSuccess: (sequence) => void navigate(`/sequences/${sequence.id}`),
      onError: (error) => {
        setErrors(error instanceof ApiError ? errorsFor(error.issues, steps) : {});
      },
    });
  }

  const labels: Record<string, string> = {
    name: 'Name',
    'send-days': 'Days',
    'send-start': 'Start time',
    'send-end': 'End time',
    'add-email-step': 'Steps',
  };
  steps.forEach((step, index) => {
    for (const { suffix, label } of Object.values(stepFields)) {
      labels[`step-${step.key}-${suffix}`] = `Step ${index + 1} ${label}`;
    }
  });
  const unexpected =
    create.isError && !(create.error instanceof ApiError && create.error.issues.length > 0);

  return (
    <>
      <p className="breadcrumb">
        <Link to="/sequences">Sequences</Link>
      </p>
      <h1>New sequence</h1>
      <ErrorSummary errors={errors} labels={labels} />
      {unexpected && (
        <p role="alert" className="alert alert-error">
          {errorMessage(create.error)}
        </p>
      )}
      <p role="status" className="visually-hidden">
        {announcement}
      </p>

      <div className="builder">
        <form className="stack-form" noValidate onSubmit={submit}>
          <Field id="name" label="Name" hint="Only your team sees this." error={errors.name}>
            {(props) => (
              <input
                {...props}
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                }}
                autoComplete="off"
              />
            )}
          </Field>

          <fieldset className="panel">
            <legend>Send window</legend>
            <p className="hint">
              Messages wait for these hours in each lead’s own time zone, so nobody is texted at
              night.
            </p>
            <fieldset
              className={errors['send-days'] ? 'field field-has-error' : 'field'}
              aria-describedby={errors['send-days'] ? 'send-days-error' : undefined}
            >
              <legend>Days</legend>
              {errors['send-days'] && (
                <p id="send-days-error" className="error-message">
                  <span className="visually-hidden">Error:</span> {errors['send-days']}
                </p>
              )}
              <div className="checkbox-row">
                {weekdays.map((dayName, index) => {
                  const day = index + 1;
                  return (
                    <label key={dayName} className="checkbox">
                      <input
                        type="checkbox"
                        id={index === 0 ? 'send-days' : undefined}
                        checked={days.includes(day)}
                        onChange={(event) => {
                          setDays((current) =>
                            event.target.checked
                              ? [...current, day].sort((a, b) => a - b)
                              : current.filter((d) => d !== day),
                          );
                        }}
                      />
                      {dayName}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <div className="inline-fields">
              <Field id="send-start" label="From" error={errors['send-start']}>
                {(props) => (
                  <input
                    {...props}
                    type="time"
                    value={start}
                    onChange={(event) => {
                      setStart(event.target.value);
                    }}
                  />
                )}
              </Field>
              <Field id="send-end" label="Until" error={errors['send-end']}>
                {(props) => (
                  <input
                    {...props}
                    type="time"
                    value={end}
                    onChange={(event) => {
                      setEnd(event.target.value);
                    }}
                  />
                )}
              </Field>
            </div>
          </fieldset>

          <section aria-labelledby="steps-title">
            <h2 id="steps-title" tabIndex={-1}>
              Steps
            </h2>
            <ol className="steps">
              {steps.map((step, index) => (
                <li key={step.key}>
                  <StepEditor
                    step={step}
                    index={index}
                    count={steps.length}
                    errors={errors}
                    onChange={(patch) => {
                      update(step.key, patch);
                    }}
                    onMove={(offset) => {
                      move(index, offset);
                    }}
                    onRemove={() => {
                      remove(index);
                    }}
                  />
                </li>
              ))}
            </ol>
            {errors['add-email-step'] && (
              <p className="error-message">
                <span className="visually-hidden">Error:</span> {errors['add-email-step']}
              </p>
            )}
            {steps.length < maxSteps ? (
              <div className="actions">
                <button
                  id="add-email-step"
                  type="button"
                  className="button button-secondary"
                  onClick={() => {
                    add('email');
                  }}
                >
                  Add email step
                </button>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => {
                    add('sms');
                  }}
                >
                  Add SMS step
                </button>
              </div>
            ) : (
              <p className="hint">A sequence can have up to {maxSteps} steps.</p>
            )}
          </section>

          <div className="actions">
            <button type="submit" className="button">
              {create.isPending ? 'Saving…' : 'Create sequence'}
            </button>
            <Link to="/sequences">Cancel</Link>
          </div>
        </form>

        <aside aria-labelledby="variables-title" className="panel variables">
          <h2 id="variables-title">Personalise messages</h2>
          <p>Use these variables in subjects and messages:</p>
          <dl className="details">
            <dt>
              <code>{'{{firstName}}'}</code>
            </dt>
            <dd>First name</dd>
            <dt>
              <code>{'{{lastName}}'}</code>
            </dt>
            <dd>Last name</dd>
            <dt>
              <code>{'{{fullName}}'}</code>
            </dt>
            <dd>First and last name</dd>
            <dt>
              <code>{'{{company}}'}</code>
            </dt>
            <dd>Company</dd>
          </dl>
          <p>
            Add a fallback for leads without a value: <code>{'{{company|your team}}'}</code>.
          </p>
          <p>
            Every email gets an unsubscribe link and every SMS ends with “{smsOptOutFooter}”. You
            cannot remove them.
          </p>
        </aside>
      </div>
    </>
  );
}

interface StepEditorProps {
  step: StepState;
  index: number;
  count: number;
  errors: Record<string, string>;
  onChange: (patch: Partial<StepState>) => void;
  onMove: (offset: -1 | 1) => void;
  onRemove: () => void;
}

function StepEditor({ step, index, count, errors, onChange, onMove, onRemove }: StepEditorProps) {
  const id = (suffix: string) => `step-${step.key}-${suffix}`;
  const number = index + 1;
  const preview = renderTemplate(step.body, sampleValues);
  const sms = estimateSms(`${preview} ${smsOptOutFooter}`);

  return (
    <fieldset className="panel step">
      <legend>
        Step {number}: {channelLabels[step.channel]}
      </legend>
      <div className="inline-fields">
        <Field id={id('channel')} label="Channel" error={errors[id('channel')]}>
          {(props) => (
            <select
              {...props}
              value={step.channel}
              onChange={(event) => {
                onChange({ channel: event.target.value as Channel });
              }}
            >
              <option value="email">Email</option>
              <option value="sms">SMS</option>
            </select>
          )}
        </Field>
        <Field
          id={id('delay')}
          label="Wait"
          hint={index === 0 ? 'After the lead is enrolled' : 'After the previous step'}
          error={errors[id('delay')]}
        >
          {(props) => (
            <input
              {...props}
              type="number"
              inputMode="numeric"
              min={0}
              value={step.delayValue}
              onChange={(event) => {
                onChange({ delayValue: event.target.value });
              }}
            />
          )}
        </Field>
        <Field id={id('unit')} label="Unit">
          {(props) => (
            <select
              {...props}
              value={step.delayUnit}
              onChange={(event) => {
                onChange({ delayUnit: event.target.value as DelayUnit });
              }}
            >
              <option value="minutes">Minutes</option>
              <option value="hours">Hours</option>
              <option value="days">Days</option>
            </select>
          )}
        </Field>
      </div>

      {step.channel === 'email' && (
        <Field id={id('subject')} label="Subject" error={errors[id('subject')]}>
          {(props) => (
            <input
              {...props}
              value={step.subject}
              onChange={(event) => {
                onChange({ subject: event.target.value });
              }}
            />
          )}
        </Field>
      )}

      <Field
        id={id('body')}
        label="Message"
        hint={
          step.channel === 'sms' ? (
            <span id={id('count')}>
              {sms.units} characters with the opt-out footer: {sms.segments}{' '}
              {sms.segments === 1 ? 'segment' : 'segments'} ({sms.encoding}).
              {sms.encoding === 'UCS-2' &&
                ' Emoji and some accented letters switch the whole message to UCS-2, which fits fewer characters per segment.'}
            </span>
          ) : undefined
        }
        error={errors[id('body')]}
      >
        {(props) => (
          <textarea
            {...props}
            rows={step.channel === 'email' ? 7 : 3}
            value={step.body}
            onChange={(event) => {
              onChange({ body: event.target.value });
            }}
          />
        )}
      </Field>

      <details className="preview">
        <summary>Preview for a sample lead</summary>
        {step.channel === 'email' && (
          <p>
            <strong>Subject:</strong> {renderTemplate(step.subject, sampleValues)}
          </p>
        )}
        <p className="preview-body">
          {preview}
          {step.channel === 'sms' && ` ${smsOptOutFooter}`}
        </p>
      </details>

      <div className="actions step-actions">
        <button
          id={id('up')}
          type="button"
          className="button button-secondary"
          disabled={index === 0}
          onClick={() => {
            onMove(-1);
          }}
        >
          Move up <span className="visually-hidden">step {number}</span>
        </button>
        <button
          id={id('down')}
          type="button"
          className="button button-secondary"
          disabled={index === count - 1}
          onClick={() => {
            onMove(1);
          }}
        >
          Move down <span className="visually-hidden">step {number}</span>
        </button>
        <button
          type="button"
          className="button button-secondary"
          disabled={count === 1}
          onClick={onRemove}
        >
          Remove <span className="visually-hidden">step {number}</span>
        </button>
      </div>
    </fieldset>
  );
}
