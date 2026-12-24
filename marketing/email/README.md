# Cyberville outreach email

Security-led business introduction from **Temi at Cyberville**, with websites, applications and business systems as the secondary offer. The primary call to action is WhatsApp.

## Files

Each preset has a branded, mobile-responsive HTML email (table layout, inline styles) and a matching plain-text version. Run `node scripts/sync-mail-templates.mjs` after editing any of them.

| Preset | Files | Focus |
| --- | --- | --- |
| `security` (default) | `security-growth.html` / `.txt` | Cybersecurity review, staff training and secure digital growth |
| `cctv` | `cctv.html` / `.txt` | Site survey, camera installation, recording, remote viewing and maintenance |
| `software` | `software.html` / `.txt` | Websites, e-commerce, mobile and web apps, POS, accounting and ERP |
| `branding` | `branding.html` / `.txt` | Logo, brand identity, social and print graphics, web design |

## Recommended subject lines

1. `A practical security review for {{company_name}}`
2. `Before one wrong click becomes a business problem`
3. `Secure the systems {{company_name}} runs on`

Preheader: `Practical cybersecurity, staff training and secure digital products for {{company_name}} from Cyberville.`

## Personalisation fields

Replace every placeholder before sending:

| Placeholder | Example | Required |
| --- | --- | --- |
| `{{first_name}}` | `Ada` | Yes |
| `{{company_name}}` | `Acme Pharmacy` | Yes |
| `{{temi_email}}` | Confirmed Cyberville mailbox for Temi | Yes |
| `{{postal_address}}` | Cyberville's valid business/postal address | Yes |
| `{{unsubscribe_url}}` | Working recipient-specific opt-out URL | Yes |

Do not send with unresolved placeholders. Use a verified sender identity such as `Temi from Cyberville <temi@cyberville.tech>` only after confirming that the mailbox exists and Temi can receive replies.

## Campaign approach

Use the same brand template with small, truthful changes for each segment rather than sending an identical bulk message:

- **Nigeria:** security reviews for customer, payment and operational systems; staff awareness; POS/ERP and digital products.
- **Kenya:** web, mobile and API security; secure product development; startup and SME training.
- **Ethiopia:** accounting/ERP and operational-system security; staff, finance and IT training; offline-first options where useful.
- **South Sudan:** practical staff awareness; POS/ERP and device hardening; local support and connectivity-aware systems.

Do not claim that a recipient has been breached, invent security findings or use unverified breach statistics. The scenario in the email is explicitly illustrative.

## Resend integration

The sending pipeline is implemented at `/mails` (`mails.html`, `js/mails.js`, `api/mails.js`), protected by a server-side PIN and session cookie. It supports two flows:

- **One-to-one:** pick a preset, enter a recipient’s email (name and business optional) and send immediately. Intended for people who asked Temi for the email or for direct replies; no consent form is required, and the contact is recorded with source `Direct request from recipient`.
- **Group batches:** recipients are stored in the Resend `Cyberville Security Briefing` segment, grouped into batches (default 70), and sent or scheduled via Resend Broadcasts with Resend’s hosted unsubscribe page. Use either:
  - **Your own clients** who shared their email with you on WhatsApp or in chat (`email`, optional `first_name` / `company_name`; one attestation tick). The server records source `WhatsApp — client shared email` and evidence `WhatsApp chat history with client (owner confirmed)`; no consent date or consent form is invented. Keep the chat history as your record.
  - **Newsletter opt-ins** with stored consent source, date and evidence for every contact.

See the main `README.md` for environment variables and local development.

The Resend API key is stored locally in `marketing/email/.env.local` and the project root `.env.local` (owner-only permissions and ignored by Git). Never commit it or copy it into browser code. `.env.example` files show variable names only.

Account check on 2026-12-24: `cyberville.tech` is linked in the `eu-west-1` region with status **verified**; DKIM, SPF `rsend` and SPF `send` are all verified. The older `RESEND_API_KEY` in Vercel Production pointed at the failed-domain account and must stay replaced with the verified-domain key.

### Policy gate

Resend's Acceptable Use Policy (updated 2026-12-09) prohibits unsolicited messages, cold outreach, purchased lists and scraped contact data. It requires explicit recipient opt-in, a valid company name and address, disclosure of why the recipient is being contacted, and a frictionless unsubscribe honoured within 7 days. Complaint rate must stay below 0.08% and bounce rate below 4%.

Only send through Resend to contacts who explicitly opted in to Cyberville communications, or to your own existing clients who gave you their email directly and whose WhatsApp/chat history you have. Scraped directories, public-forum lists, purchased lists and cold prospecting are not eligible. A high daily volume such as 70 messages per day requires a genuine audience, a warm-up plan, suppression handling and active bounce/complaint monitoring. Never invent a consent date or evidence reference.

### Client list format (own clients via WhatsApp)

For your own clients, the CSV only needs `email`, with optional `first_name` and `company_name` columns; a plain one-email-per-line list also works. Up to 500 rows per import. The person importing ticks that these are their own clients who shared their email on WhatsApp or in chat and that they have those conversations. The desk records:

- `consent_status` — `whatsapp_contact`
- `consent_source` — `WhatsApp — client shared email`
- `consent_evidence` — `WhatsApp chat history with client (owner confirmed)`
- `consent_date` — left blank rather than invented

Rows whose existing source/status marks them as public-forum, scraped, purchased, “Not verified” or without consent are rejected, and unsubscribed contacts stay suppressed.

### Consent register format (newsletter opt-ins)

Use `consent-register.example.csv` as the required schema. Every eligible recipient must have:

- `email` — matching an address in the source list after trimming and lowercasing
- `consent_status` — `opt_in`
- `consent_source` — the page, form, event or agreement where consent was collected
- `consent_date` — ISO date or date-time with timezone
- `consent_evidence` — reference to the stored submission/export that can substantiate consent
- `unsubscribed_at` — empty; any unsubscribe date excludes the recipient
- `first_name` — optional; do not guess it from an email address

The prospect file `cyberville_tech_cybersecurity_prospects_90.csv` is not itself a consent record. An address is eligible only when it appears in both files and has complete opt-in evidence.

1. Confirm Temi's sender address, reply handling and business/postal address.
2. Keep the verified Resend records intact; do not remove or replace existing Cloudflare Email Routing, Google SPF or Resend DNS records.
3. Import only your own clients who shared their email with you (keeping the WhatsApp/chat history) or newsletter contacts with documented opt-in and consent records. Never import the prospect CSVs; remove invalid, suppressed and previously opted-out recipients.
4. Map the placeholders in the sending pipeline and configure a working recipient-specific unsubscribe/suppression flow.
5. Send test emails to approved internal addresses and review desktop/mobile rendering, links, personalisation and plain text.
6. Start with a small approved opt-in batch, monitor bounces/complaints/replies and pause on abnormal results. Never send a campaign without explicit approval.

## Brand references

- Navy `#001f6b`
- Blue `#0069e0`
- Sky `#5fd5f2`
- Ink `#071426`
- Soft background `#edf6fd`
- Font stack: `Archivo, Arial, Helvetica, sans-serif`
- Hosted logo: `https://www.cyberville.tech/assets/logo-mark.png`

The CTA opens Cyberville's published primary WhatsApp number, `+234 707 050 2236`, with a message addressed to Temi.
