# Cyberville — Landing Page

Official landing page for **Cyberville**, a software development, cybersecurity and training company headquartered in Lagos, Nigeria and Juba, South Sudan, operating across Nigeria, South Sudan, Kenya and Ethiopia. We build websites, software, mobile and web applications, accounting and ERP systems, install CCTV, and deliver penetration testing, security audits and corporate training.

**Live site:** [cyberville.tech](https://cyberville.tech)

## Spotlight projects
The dark "Standout projects we have shipped" section (`#projects`) showcases Ilé Mẹ̀kúnnù, SukJuba, Beeshop's Place and The Sea Pride. Each `<article class="spot-card">` holds a four-page sliding screenshot carousel (tabs, arrows, swipe and auto-advance are handled in `js/main.js`, styles in `css/style.css`). Screenshots are 960×600 WebP files in `assets/projects/`. Replace a screenshot by keeping the same filename, or edit the markup to swap projects and labels.

## Projects slider
The "More of Our Work" slider below (`#more-projects`) lists additional live client projects and products from the team's repositories. To add or remove a project, edit the `<article class="proj-card">` entries in that section.

## Location pages
`locations/` holds the city pages served at `/locations/lagos`, `/locations/ibadan`, `/locations/juba`, `/locations/nairobi` and `/locations/addis-ababa` (clean URLs are enabled in `vercel.json`). Each page has unique copy, FAQs and JSON-LD (`ProfessionalService`, `BreadcrumbList`, `FAQPage`), and is listed in `sitemap.xml`. They are linked from the Locations section on the homepage.

## Service pages
`services/` holds the service pages served at `/services/software-development`, `/services/cybersecurity`, `/services/training`, `/services/pos` and `/services/cctv`. Each has unique copy, a delivery process, FAQs and JSON-LD (`Service`, `BreadcrumbList`, `FAQPage`), and is listed in `sitemap.xml`. They are linked from the homepage services grid, the footer and the city pages.

## Contact
- Primary contact / WhatsApp: +234 707 050 2236
- Enquiries / WhatsApp: +211 928 000 601 · +211 922 734 334
- Email: enquires@cyberville.tech
- Instagram: [@cybervilletech_](https://www.instagram.com/cybervilletech_/)
- TikTok / X / Facebook: @cybervilletech

## Locations
- Lagos, Nigeria
- Juba, South Sudan
- Addis Ababa, Ethiopia
- Nairobi, Kenya

## Tech Stack
- Pure HTML, CSS & vanilla JS — zero dependencies, zero build step
- Google Fonts (Archivo)
- Custom SVG logo & favicon (assets/)
- Fully responsive, accessible (WCAG-minded) and SEO-optimized

## SEO Features
- Keyword-targeted title/meta for "software development company in Nigeria and South Sudan" searches
- JSON-LD structured data: `Organization` with all four operating countries
- Open Graph + Twitter card with generated share image (`assets/og-image.png`)
- Local signals: address, phone in `tel:` format
- `robots.txt` + `sitemap.xml`
- FAQ section targeting real customer questions
- Fast: single page, no frameworks, inline CSS

### After deploying to Vercel (one-time)
1. **Google Search Console** — [search.google.com/search-console](https://search.google.com/search-console) → add property `cyberville.tech` (Domain type) → verify with the TXT record it gives you at your domain registrar → submit `https://cyberville.tech/sitemap.xml`
2. **Bing Webmaster Tools** — import directly from Google Search Console at [bing.com/webmasters](https://www.bing.com/webmasters)
3. **Google Business Profile** — create one for "Cyberville" in Lagos and Juba; link it to cyberville.tech. This is the single biggest local ranking factor.
4. Add your website link to your Instagram, TikTok, Facebook and X bios (social signals + backlinks).
5. Ask Global Pharmacy, BMG Tours, Jambah, TheSeaPride and your POS clients to link back to cyberville.tech — real client backlinks boost rankings.

Rankings take a few weeks after indexing. Search Console shows exactly which queries you appear for.

## Mail desk (`/mails`)
`/mails` is a private, PIN-protected outreach desk for Cyberville emails. It is built as a static page (`mails.html`, `css/mails.css`, `js/mails.js`) backed by one Vercel function (`api/mails.js`) and Resend.

- **Authentication:** `MAILS_PIN` (server-side only) plus an HMAC-signed HTTP-only session cookie using `MAILS_SESSION_SECRET`. The PIN never appears in browser code. Login attempts are rate-limited.
- **Email presets:** four ready-to-send templates: Cybersecurity & staff training (`security`), CCTV installation & surveillance (`cctv`), Websites, apps & business systems (`software`), and Branding & visual identity (`branding`). Pick one in the Send tab; subjects are set per preset.
- **One-to-one send:** the Send tab’s “Send to one person” form needs only an email address (first name and business name are optional) and sends immediately via Resend. It is for people who asked for the email or who you are replying to directly; the server records consent source `Direct request from recipient` and does not ask for consent fields.
- **Recipients (group sends):** stored as Resend contacts in the `Cyberville Security Briefing` segment (up to 500 per CSV import). Two add/import modes:
  - **My clients (WhatsApp / chat):** for your own clients who gave you their email directly on WhatsApp or in chat. Only `email` is required (first name and business optional; a plain one-email-per-line list works), plus one attestation checkbox. No consent form fields are needed, and no date is invented — the contact is recorded with status `whatsapp_contact`, source `WhatsApp — client shared email` and evidence `WhatsApp chat history with client (owner confirmed)`. Keep those conversations.
  - **Newsletter opt-in:** requires `consent_status`, `consent_source`, `consent_date` and `consent_evidence` for every row.
  - Both modes reject scraped, public-forum, purchased or explicitly unverified contacts and keep unsubscribed addresses suppressed. Duplicates are skipped.
- **Batches:** recipients are grouped into batches of `MAILS_BATCH_SIZE` (default 70). The collapsible group-send panel sends the next batch now or schedules it with a chosen preset. Each batch is a Resend segment; sending uses Resend Broadcasts so merge tags and the hosted unsubscribe link are handled by Resend.
- **Unsubscribe:** one-to-one emails include a signed one-click unsubscribe link and `List-Unsubscribe` headers; group broadcasts use Resend’s broadcast unsubscribe link. Both suppress the contact, and the desk also has a manual “Unsubscribe” action.
- **Template sync:** emails live in `marketing/email/` (`security-growth`, `cctv`, `software`, `branding` as `.html` and `.txt`). After editing them run `node scripts/sync-mail-templates.mjs` to update `api/_lib/templates.js`.

### Mail desk environment variables
Copy `.env.example` to `.env.local` for local development and set the same values in Vercel for Production/Preview:

| Variable | Purpose |
| --- | --- |
| `RESEND_API_KEY` | Resend API key for the verified `cyberville.tech` domain |
| `MAILS_PIN` | Private desk PIN |
| `MAILS_SESSION_SECRET` | Long random string used to sign session cookies |
| `MAILS_FROM_NAME` | Default sender display name |
| `MAILS_FROM_EMAIL` | Default sender email (must be on `MAILS_ALLOWED_DOMAIN`) |
| `MAILS_REPLY_TO` | Default reply-to email |
| `MAILS_POSTAL_ADDRESS` | Business postal address shown in the footer |
| `MAILS_ALLOWED_DOMAIN` | Verified sending domain (`cyberville.tech`) |
| `MAILS_BATCH_SIZE` | Recipients per batch (default 70, max 200) |

Do not commit `.env.local`. The mail desk runs locally via `vercel dev` (Vercel CLI loads `.env.local` automatically; if you source it in a shell, quote values containing spaces):

```bash
vercel dev --listen 3000
```

Then open http://localhost:3000/mails.

## Local Development
No build tools needed for the main site. Just open `index.html` in a browser, or serve it:

```bash
python3 -m http.server 8080
```

Then visit http://localhost:8080. The `/mails` desk and `/api/mails` function require `vercel dev`.

## Deployment (Vercel)
This is a static site — Vercel auto-detects it with no configuration:

1. Push to GitHub (already done if you're reading this from the repo)
2. Go to [vercel.com/new](https://vercel.com/new) and import this repository
3. Framework Preset: **Other**, no build command, output directory: default (`./`)
4. Click **Deploy**
5. Add your custom domain: Project → Settings → Domains → add `cyberville.tech` and `www.cyberville.tech`
6. At your domain registrar, point DNS to Vercel:
   - `A` record: `@` → `76.76.21.21`
   - `CNAME` record: `www` → `cname.vercel-dns.com`

Vercel provisions free SSL automatically.

No PWA: the site deliberately has no web manifest or service worker.
