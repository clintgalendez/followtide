import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderApp } from '../test/render.tsx';

const step = (number: number) =>
  screen.getByRole('group', { name: new RegExp(`^Step ${number}:`) });

describe('Sequence builder', () => {
  it('shows server validation errors inside the step they belong to, and they follow the step', async () => {
    const { user } = renderApp('/sequences/new');
    await user.click(await screen.findByRole('button', { name: 'Add SMS step' }));
    await user.type(within(step(1)).getByRole('textbox', { name: 'Subject' }), 'Hello');
    await user.click(screen.getByRole('button', { name: 'Create sequence' }));

    const summary = await screen.findByRole('heading', { name: 'There are 3 problems' });
    expect(summary.parentElement).toHaveFocus();
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveAccessibleDescription(
      /Error: Name is required/,
    );
    expect(within(step(1)).getByRole('textbox', { name: 'Message' })).toHaveAccessibleDescription(
      'Error: Required',
    );
    const smsBody = within(step(2)).getByRole('textbox', { name: 'Message' });
    expect(smsBody).toHaveAttribute('aria-invalid', 'true');

    await user.click(screen.getByRole('link', { name: 'Step 2 message: Required' }));
    expect(smsBody).toHaveFocus();

    // Moving the SMS step to the top keeps its error with it.
    await user.click(screen.getByRole('button', { name: 'Move up step 2' }));
    expect(within(step(1)).getByRole('textbox', { name: 'Message' })).toBe(smsBody);
    expect(screen.getByRole('link', { name: 'Step 1 message: Required' })).toBeInTheDocument();
  });

  it('reorders steps with the keyboard, keeping focus on the moved step and announcing it', async () => {
    const { user } = renderApp('/sequences/new');
    await user.click(await screen.findByRole('button', { name: 'Add SMS step' }));
    await user.type(within(step(2)).getByRole('textbox', { name: 'Message' }), 'Quick question');

    screen.getByRole('button', { name: 'Move up step 2' }).focus();
    await user.keyboard('{Enter}');

    expect(step(1)).toHaveAccessibleName('Step 1: SMS');
    expect(within(step(1)).getByRole('textbox', { name: 'Message' })).toHaveValue('Quick question');
    // "Move up" is now disabled for the top step, so focus moves to its "Move down".
    expect(screen.getByRole('button', { name: 'Move down step 1' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Move up step 1' })).toBeDisabled();
    expect(screen.getByText('Step moved to position 1 of 2.')).toBeInTheDocument();

    await user.keyboard('{Enter}');
    expect(step(2)).toHaveAccessibleName('Step 2: SMS');
    expect(screen.getByRole('button', { name: 'Move up step 2' })).toHaveFocus();
  });

  it('removes a step and moves focus to the steps heading', async () => {
    const { user } = renderApp('/sequences/new');
    expect(await screen.findByRole('button', { name: 'Remove step 1' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Add SMS step' }));
    await user.click(screen.getByRole('button', { name: 'Remove step 1' }));
    expect(screen.getByRole('heading', { name: 'Steps' })).toHaveFocus();
    expect(step(1)).toHaveAccessibleName('Step 1: SMS');
    expect(screen.getByText('Step 1 removed.')).toBeInTheDocument();
  });

  it('counts SMS characters and segments on the rendered message with the opt-out footer', async () => {
    const { user } = renderApp('/sequences/new');
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Channel' }), 'SMS');
    const body = screen.getByRole('textbox', { name: 'Message' });

    // Braces are typed with doubled brackets: user-event reads a single one as a key name.
    await user.type(body, 'Hi {{{{firstName}}');
    // "Hi Ana Reply STOP to opt out." in the sample lead's preview.
    expect(body).toHaveAccessibleDescription(
      '29 characters with the opt-out footer: 1 segment (GSM-7).',
    );

    await user.clear(body);
    await user.type(body, 'x'.repeat(140));
    expect(body).toHaveAccessibleDescription(/^163 characters .*: 2 segments \(GSM-7\)\.$/);

    await user.clear(body);
    await user.type(body, 'Salamat po 🙏');
    expect(body).toHaveAccessibleDescription(
      /: 1 segment \(UCS-2\)\. Emoji and some accented letters/,
    );
  });

  it('previews messages for a sample lead, with fallbacks', async () => {
    const { user } = renderApp('/sequences/new');
    await user.type(await screen.findByRole('textbox', { name: 'Subject' }), 'Hi {{{{firstName}}');
    await user.type(
      screen.getByRole('textbox', { name: 'Message' }),
      'Thanks for visiting, {{{{fullName}} from {{{{company|your team}}.',
    );
    await user.click(screen.getByText('Preview for a sample lead'));
    expect(screen.getByText('Thanks for visiting, Ana Reyes from Harbor Labs.')).toBeVisible();
    expect(screen.getByText('Hi Ana', { exact: false })).toBeVisible();
  });

  it('creates the sequence and opens it', async () => {
    const { user, store } = renderApp('/sequences/new');
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), 'Webinar follow-up');
    await user.click(screen.getByRole('checkbox', { name: 'Saturday' }));
    await user.type(
      within(step(1)).getByRole('textbox', { name: 'Subject' }),
      'Thanks for joining',
    );
    await user.type(
      within(step(1)).getByRole('textbox', { name: 'Message' }),
      'Hi {{{{firstName}}',
    );
    await user.click(screen.getByRole('button', { name: 'Add SMS step' }));
    await user.clear(within(step(2)).getByRole('spinbutton', { name: 'Wait' }));
    await user.type(within(step(2)).getByRole('spinbutton', { name: 'Wait' }), '3');
    await user.type(within(step(2)).getByRole('textbox', { name: 'Message' }), 'Any questions?');
    await user.click(screen.getByRole('button', { name: 'Create sequence' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Webinar follow-up' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Sent 3 days after the previous step')).toBeInTheDocument();
    expect(store.sequences[0]).toMatchObject({
      sendWindow: { days: [1, 2, 3, 4, 5, 6], startMinute: 540, endMinute: 1020 },
      steps: [
        {
          channel: 'email',
          delayMinutes: 0,
          subject: 'Thanks for joining',
          body: 'Hi {{firstName}}',
        },
        { channel: 'sms', delayMinutes: 4320, subject: null, body: 'Any questions?' },
      ],
    });
  });
});
