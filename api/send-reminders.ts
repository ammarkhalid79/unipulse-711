import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

interface ApiRequest extends IncomingMessage {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
}

interface ApiResponse extends ServerResponse {
  status?: (code: number) => ApiResponse;
  json?: (body: unknown) => void;
}

interface FirestoreValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
  nullValue?: null;
  mapValue?: { fields?: Record<string, FirestoreValue> };
  arrayValue?: { values?: FirestoreValue[] };
}

interface FirestoreDocument {
  name: string;
  fields?: Record<string, FirestoreValue>;
}

interface RunQueryRow {
  document?: FirestoreDocument;
}

const CAMPUS_TIMEZONE = 'Asia/Karachi';

function sendJson(res: ApiResponse, statusCode: number, payload: unknown): void {
  if (typeof res.status === 'function') {
    const target = res.status(statusCode);
    if (typeof target.json === 'function') {
      target.json(payload);
      return;
    }
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function timingSafeBearerMatch(headerValue: string | string[] | undefined, secret: string): boolean {
  const raw = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (!raw || !secret) return false;
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(raw, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function formatPktDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat('en-PK', {
    timeZone: CAMPUS_TIMEZONE,
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

function docIdFromName(name: string): string {
  const parts = name.split('/');
  return parts[parts.length - 1] ?? '';
}

function readStringField(doc: FirestoreDocument, key: string): string {
  return doc.fields?.[key]?.stringValue ?? '';
}

function readTimestampField(doc: FirestoreDocument, key: string): string {
  return doc.fields?.[key]?.timestampValue ?? '';
}

async function getGoogleAccessToken(clientEmail: string, privateKeyPem: string): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: clientEmail,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      exp: nowSec + 3600,
      iat: nowSec,
    })
  );
  const unsignedJwt = `${header}.${claimSet}`;

  const normalizedKey = privateKeyPem.replace(/\\n/g, '\n');
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsignedJwt);
  signer.end();
  const signature = base64UrlEncode(signer.sign(normalizedKey));

  const assertion = `${unsignedJwt}.${signature}`;
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!tokenRes.ok) {
    throw new Error(`Google OAuth token exchange failed (${tokenRes.status}).`);
  }

  const tokenData = (await tokenRes.json()) as { access_token?: string };
  if (!tokenData.access_token) {
    throw new Error('Google OAuth response did not contain an access token.');
  }
  return tokenData.access_token;
}

async function runFirestoreQuery(
  baseDocUrl: string,
  accessToken: string,
  structuredQuery: Record<string, unknown>,
  parentSubpath = ''
): Promise<FirestoreDocument[]> {
  const endpoint = parentSubpath
    ? `${baseDocUrl}/${parentSubpath}:runQuery`
    : `${baseDocUrl}:runQuery`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ structuredQuery }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firestore query failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const rows = (await res.json()) as RunQueryRow[];
  return rows.flatMap((row) => (row.document ? [row.document] : []));
}

async function getFirestoreDoc(
  baseDocUrl: string,
  accessToken: string,
  relativePath: string
): Promise<FirestoreDocument | null> {
  const res = await fetch(`${baseDocUrl}/${relativePath}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Firestore read failed (${res.status}) for ${relativePath}.`);
  }
  return (await res.json()) as FirestoreDocument;
}

async function createFirestoreDoc(
  baseDocUrl: string,
  accessToken: string,
  collectionPath: string,
  fields: Record<string, FirestoreValue>,
  documentId?: string
): Promise<void> {
  const qs = documentId ? `?documentId=${encodeURIComponent(documentId)}` : '';
  const res = await fetch(`${baseDocUrl}/${collectionPath}${qs}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields }),
  });

  if (!res.ok && res.status !== 409) {
    const errText = await res.text();
    throw new Error(`Firestore write failed (${res.status}): ${errText.slice(0, 200)}`);
  }
}

async function sendResendEmail(params: {
  apiKey: string;
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<void> {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: params.from,
      to: [params.to],
      subject: params.subject,
      html: params.html,
      text: params.text,
    }),
  });

  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Resend API error (${res.status}): ${errBody.slice(0, 200)}`);
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed. Use GET or POST.' });
    return;
  }

  const cronSecret = process.env.CRON_SECRET?.trim() ?? '';
  if (!cronSecret) {
    sendJson(res, 500, { error: 'CRON_SECRET is not configured on the server.' });
    return;
  }

  if (!timingSafeBearerMatch(req.headers.authorization, cronSecret)) {
    sendJson(res, 401, { error: 'Unauthorized cron request.' });
    return;
  }

  const resendApiKey = process.env.RESEND_API_KEY?.trim() ?? '';
  const resendFromEmail = process.env.RESEND_FROM_EMAIL?.trim() ?? '';
  const projectId =
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.VITE_FIREBASE_PROJECT_ID?.trim() ||
    '';
  const databaseId =
    process.env.FIREBASE_DATABASE_ID?.trim() ||
    process.env.VITE_FIREBASE_DATABASE_ID?.trim() ||
    '(default)';
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim() ?? '';
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.trim() ?? '';
  const appUrl = (process.env.APP_URL?.trim() || '').replace(/\/+$/, '');

  const missing: string[] = [];
  if (!resendApiKey) missing.push('RESEND_API_KEY');
  if (!resendFromEmail) missing.push('RESEND_FROM_EMAIL');
  if (!projectId) missing.push('FIREBASE_PROJECT_ID');
  if (!clientEmail) missing.push('FIREBASE_CLIENT_EMAIL');
  if (!privateKey) missing.push('FIREBASE_PRIVATE_KEY');

  if (missing.length > 0) {
    sendJson(res, 500, {
      error: `Missing required server environment variables: ${missing.join(', ')}`,
    });
    return;
  }

  const lookaheadRaw = Number(process.env.REMINDER_LOOKAHEAD_HOURS ?? '36');
  const lookaheadHours = Number.isFinite(lookaheadRaw)
    ? Math.min(168, Math.max(1, Math.trunc(lookaheadRaw)))
    : 36;

  const now = new Date();
  const windowEnd = new Date(now.getTime() + lookaheadHours * 60 * 60 * 1000);
  const nowIso = now.toISOString();
  const windowEndIso = windowEnd.toISOString();

  const baseDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents`;

  try {
    const accessToken = await getGoogleAccessToken(clientEmail, privateKey);

    const upcomingEvents = await runFirestoreQuery(baseDocUrl, accessToken, {
      from: [{ collectionId: 'events' }],
      where: {
        compositeFilter: {
          op: 'AND',
          filters: [
            {
              fieldFilter: {
                field: { fieldPath: 'status' },
                op: 'EQUAL',
                value: { stringValue: 'published' },
              },
            },
            {
              fieldFilter: {
                field: { fieldPath: 'startTime' },
                op: 'GREATER_THAN_OR_EQUAL',
                value: { timestampValue: nowIso },
              },
            },
            {
              fieldFilter: {
                field: { fieldPath: 'startTime' },
                op: 'LESS_THAN_OR_EQUAL',
                value: { timestampValue: windowEndIso },
              },
            },
          ],
        },
      },
      orderBy: [{ field: { fieldPath: 'startTime' }, direction: 'ASCENDING' }],
    });

    const venueNameCache = new Map<string, string>();
    let remindersSent = 0;
    let skippedAlreadySent = 0;
    let failed = 0;

    for (const eventDoc of upcomingEvents) {
      const eventId = docIdFromName(eventDoc.name);
      const eventTitle = readStringField(eventDoc, 'title') || 'Campus Event';
      const venueId = readStringField(eventDoc, 'venueId');
      const startTimeIso = readTimestampField(eventDoc, 'startTime');
      const startPkt = `${formatPktDateTime(startTimeIso)} PKT`;

      let venueName = venueId || 'Campus Venue';
      if (venueId) {
        if (venueNameCache.has(venueId)) {
          venueName = venueNameCache.get(venueId) ?? venueName;
        } else {
          const venueDoc = await getFirestoreDoc(baseDocUrl, accessToken, `venues/${venueId}`);
          if (venueDoc) {
            const resolved = readStringField(venueDoc, 'name') || venueId;
            const location = readStringField(venueDoc, 'location');
            venueName = location ? `${resolved} (${location})` : resolved;
          }
          venueNameCache.set(venueId, venueName);
        }
      }

      const confirmedRegs = await runFirestoreQuery(
        baseDocUrl,
        accessToken,
        {
          from: [{ collectionId: 'registrations' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'status' },
              op: 'EQUAL',
              value: { stringValue: 'confirmed' },
            },
          },
        },
        `events/${eventId}`
      );

      for (const regDoc of confirmedRegs) {
        const uid = readStringField(regDoc, 'uid') || docIdFromName(regDoc.name);
        const attendeeEmail = readStringField(regDoc, 'attendeeEmail');
        const attendeeName = readStringField(regDoc, 'attendeeName') || 'Participant';
        const ticketToken = readStringField(regDoc, 'ticketToken');

        if (!uid || !attendeeEmail) continue;

        const markerPath = `events/${eventId}/remindersSent/${uid}`;
        const existingMarker = await getFirestoreDoc(baseDocUrl, accessToken, markerPath);
        if (existingMarker) {
          skippedAlreadySent += 1;
          continue;
        }

        const ticketUrl = appUrl ? `${appUrl}/events/${eventId}/ticket` : '';
        const subject = `Reminder: ${eventTitle} starts ${startPkt}`;
        const textLines = [
          `Hello ${attendeeName},`,
          '',
          `This is an upcoming event reminder for "${eventTitle}".`,
          `Start Time: ${startPkt}`,
          `Venue: ${venueName}`,
          ticketToken ? `Ticket Token: ${ticketToken}` : '',
          ticketUrl ? `Open QR Entry Pass: ${ticketUrl}` : '',
          '',
          'Please arrive 15 minutes early for check-in.',
        ].filter(Boolean);

        const html = `
          <div style="font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
            <p style="font-size: 12px; font-weight: 600; color: #047857; text-transform: uppercase; letter-spacing: 0.06em; margin: 0 0 8px;">Upcoming Event Reminder</p>
            <h1 style="font-size: 20px; margin: 0 0 12px; color: #0f172a;">${escapeHtml(eventTitle)}</h1>
            <p style="font-size: 14px; color: #334155; margin: 0 0 16px;">Hello ${escapeHtml(attendeeName)}, your confirmed campus event is coming up soon.</p>
            <table style="width: 100%; border-collapse: collapse; font-size: 14px; margin-bottom: 18px;">
              <tr>
                <td style="padding: 8px 0; color: #64748b; width: 120px;">Schedule</td>
                <td style="padding: 8px 0; font-weight: 600; color: #0f172a;">${escapeHtml(startPkt)}</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; color: #64748b;">Venue</td>
                <td style="padding: 8px 0; font-weight: 600; color: #0f172a;">${escapeHtml(venueName)}</td>
              </tr>
              ${
                ticketToken
                  ? `<tr>
                <td style="padding: 8px 0; color: #64748b;">Ticket Token</td>
                <td style="padding: 8px 0; font-family: monospace; font-weight: 600; color: #0f172a;">${escapeHtml(ticketToken)}</td>
              </tr>`
                  : ''
              }
            </table>
            ${
              ticketUrl
                ? `<p style="margin: 0 0 18px;"><a href="${escapeHtml(ticketUrl)}" style="display: inline-block; background-color: #047857; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 8px; font-size: 14px; font-weight: 600;">View QR Entry Pass</a></p>`
                : ''
            }
            <p style="font-size: 12px; color: #64748b; margin: 0;">Please bring your QR pass and arrive 15 minutes before the event starts.</p>
          </div>
        `;

        try {
          await sendResendEmail({
            apiKey: resendApiKey,
            from: resendFromEmail,
            to: attendeeEmail,
            subject,
            html,
            text: textLines.join('\n'),
          });

          const sentIso = new Date().toISOString();
          await createFirestoreDoc(
            baseDocUrl,
            accessToken,
            `events/${eventId}/remindersSent`,
            {
              eventId: { stringValue: eventId },
              uid: { stringValue: uid },
              sentAt: { timestampValue: sentIso },
            },
            uid
          );

          await createFirestoreDoc(baseDocUrl, accessToken, 'notifications', {
            uid: { stringValue: uid },
            title: { stringValue: `Upcoming Reminder: ${eventTitle}`.slice(0, 140) },
            message: {
              stringValue: `"${eventTitle}" starts ${startPkt} at ${venueName}. Have your QR pass ready for check-in.`.slice(
                0,
                500
              ),
            },
            type: { stringValue: 'reminder' },
            eventId: { stringValue: eventId },
            link: { stringValue: `/events/${eventId}/ticket` },
            read: { booleanValue: false },
            createdAt: { timestampValue: sentIso },
          });

          remindersSent += 1;
        } catch (sendErr) {
          console.error(`Failed reminder for event=${eventId} uid=${uid}:`, sendErr);
          failed += 1;
        }
      }
    }

    sendJson(res, 200, {
      ok: true,
      windowStart: nowIso,
      windowEnd: windowEndIso,
      eventsScanned: upcomingEvents.length,
      remindersSent,
      skippedAlreadySent,
      failed,
    });
  } catch (error) {
    console.error('Cron reminder job failed:', error);
    sendJson(res, 500, {
      error: error instanceof Error ? error.message : 'Failed to process event reminders.',
    });
  }
}
