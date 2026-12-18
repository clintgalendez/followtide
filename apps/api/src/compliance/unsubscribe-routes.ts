import { eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { AppDependencies } from '../app.ts';
import { leads } from '../db/schema.ts';
import { unsubscribeFromEmail } from './actions.ts';
import { verifyUnsubscribeToken } from './unsubscribe-token.ts';

function page(reply: FastifyReply, status: number, title: string, content: string) {
  return reply
    .code(status)
    .type('text/html; charset=utf-8')
    .header(
      'content-security-policy',
      "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
    )
    .header('referrer-policy', 'no-referrer').send(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  body { font: 1rem/1.5 system-ui, sans-serif; color: #1f2933; background: #f5f7fa; margin: 0; }
  main { max-width: 32rem; margin: 10vh auto; padding: 2rem; background: #fff; border-radius: 0.5rem; }
  h1 { font-size: 1.5rem; margin-top: 0; }
  button { font: inherit; padding: 0.6rem 1.2rem; border: 0; border-radius: 0.375rem; background: #1d4ed8; color: #fff; cursor: pointer; }
  button:focus-visible { outline: 3px solid #f59e0b; outline-offset: 2px; }
</style>
</head>
<body><main>${content}</main></body>
</html>`);
}

const unsubscribed = (reply: FastifyReply) =>
  page(
    reply,
    200,
    'Unsubscribed',
    "<h1>You're unsubscribed</h1><p>You will not receive further emails from us.</p>",
  );

export function unsubscribeRoutes(app: FastifyInstance, { db, config, now }: AppDependencies) {
  const leadFor = async (token: string) => {
    const leadId = verifyUnsubscribeToken(token, config.UNSUBSCRIBE_SECRET);
    if (!leadId) return undefined;
    const [lead] = await db.select().from(leads).where(eq(leads.id, leadId));
    return lead;
  };

  const invalid = (reply: FastifyReply) =>
    page(
      reply,
      404,
      'Link not valid',
      '<h1>This link is not valid</h1><p>Please use the unsubscribe link from a recent email.</p>',
    );

  void app.register((scope, _options, done) => {
    // RFC 8058 lets mail clients send one-click requests as multipart/form-data. The body says
    // nothing the URL does not, so it is read and ignored.
    scope.addContentTypeParser(
      'multipart/form-data',
      { parseAs: 'string' },
      (_req, _body, done) => {
        done(null, undefined);
      },
    );

    // GET only shows a confirmation, so link scanners that open URLs cannot unsubscribe anyone.
    scope.get<{ Params: { token: string } }>('/unsubscribe/:token', async (request, reply) => {
      const lead = await leadFor(request.params.token);
      if (!lead) return invalid(reply);
      if (lead.emailUnsubscribedAt) return unsubscribed(reply);
      return page(
        reply,
        200,
        'Unsubscribe',
        `<h1>Unsubscribe from our emails?</h1>
<p>We will stop sending you outreach emails straight away.</p>
<form method="post"><button type="submit">Unsubscribe</button></form>`,
      );
    });

    // The confirmation form above and one-click requests from mail clients both land here.
    scope.post<{ Params: { token: string } }>('/unsubscribe/:token', async (request, reply) => {
      const lead = await leadFor(request.params.token);
      if (!lead) return invalid(reply);
      await db.transaction((tx) => unsubscribeFromEmail(tx, lead.id, 'email_link', now()));
      return unsubscribed(reply);
    });
    done();
  });
}
