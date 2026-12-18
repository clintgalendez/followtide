import { and, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AppDependencies } from '../app.ts';
import { optInToSms, optOutOfSms, recordReply } from '../compliance/actions.ts';
import { activities, leads, messages } from '../db/schema.ts';
import { AppError } from '../http/errors.ts';
import { isValidTwilioSignature } from './twilio-signature.ts';

// Twilio's default opt-out and opt-in keywords for messaging.
const stopKeywords = new Set([
  'STOP',
  'STOPALL',
  'UNSUBSCRIBE',
  'CANCEL',
  'END',
  'QUIT',
  'OPTOUT',
  'REVOKE',
]);
const startKeywords = new Set(['START', 'UNSTOP', 'YES']);

const statusCallback = z.object({
  MessageSid: z.string().min(1),
  MessageStatus: z.string().min(1),
  ErrorCode: z.string().optional(),
});

const inboundMessage = z.object({
  From: z.string().min(1),
  Body: z.string().default(''),
});

const emptyTwiml = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';

export function twilioWebhookRoutes(app: FastifyInstance, { db, config, now }: AppDependencies) {
  /** Rejects requests that were not signed by Twilio with our auth token. */
  function verifiedParams(request: FastifyRequest): Record<string, string> {
    if (!config.TWILIO_AUTH_TOKEN) {
      throw new AppError(503, 'webhooks_disabled', 'Twilio webhooks are not configured');
    }
    const params = z.record(z.string(), z.string()).catch({}).parse(request.body);
    // Twilio signs the public URL it called, which can differ from what this process sees behind a proxy.
    const url = `${config.PUBLIC_BASE_URL}${request.url}`;
    const signature = request.headers['x-twilio-signature'];
    if (
      !isValidTwilioSignature(
        config.TWILIO_AUTH_TOKEN,
        url,
        params,
        typeof signature === 'string' ? signature : undefined,
      )
    ) {
      throw new AppError(403, 'invalid_signature', 'Request signature is not valid');
    }
    return params;
  }

  app.post('/webhooks/twilio/status', async (request, reply: FastifyReply) => {
    const { MessageSid, MessageStatus, ErrorCode } = statusCallback.parse(verifiedParams(request));
    const [message] = await db
      .select()
      .from(messages)
      .where(eq(messages.providerMessageId, MessageSid));
    if (!message) {
      request.log.info({ MessageSid }, 'status callback for an unknown message');
      return reply.code(204).send();
    }

    if (MessageStatus === 'delivered') {
      await db
        .update(messages)
        .set({ status: 'delivered', deliveredAt: now() })
        .where(and(eq(messages.id, message.id), eq(messages.status, 'sent')));
    } else if (MessageStatus === 'undelivered' || MessageStatus === 'failed') {
      const error = `Carrier reported ${MessageStatus}${ErrorCode ? ` (error ${ErrorCode})` : ''}`;
      await db.transaction(async (tx) => {
        const updated = await tx
          .update(messages)
          .set({ status: 'failed', error })
          .where(and(eq(messages.id, message.id), eq(messages.status, 'sent')))
          .returning({ id: messages.id });
        if (updated.length === 0) return;
        await tx.insert(activities).values({
          leadId: message.leadId,
          type: 'message_failed',
          detail: { messageId: message.id, channel: message.channel, error },
        });
        if (ErrorCode === '21610') await optOutOfSms(tx, message.leadId, 'twilio_21610', now());
      });
    }
    // Intermediate statuses (queued, sending, sent) add nothing to what the worker recorded.
    return reply.code(204).send();
  });

  app.post('/webhooks/twilio/inbound', async (request, reply) => {
    const { From, Body } = inboundMessage.parse(verifiedParams(request));
    const [lead] = await db.select().from(leads).where(eq(leads.phone, From));
    if (lead) {
      const keyword = Body.trim().toUpperCase();
      await db.transaction(async (tx) => {
        if (stopKeywords.has(keyword)) await optOutOfSms(tx, lead.id, 'keyword', now());
        else if (startKeywords.has(keyword)) await optInToSms(tx, lead.id, 'keyword');
        else await recordReply(tx, lead, 'sms', Body);
      });
    } else {
      request.log.info('inbound SMS from a number that is not a lead');
    }
    // An empty TwiML response: Twilio handles keyword confirmations itself.
    return reply.type('text/xml').send(emptyTwiml);
  });
}
