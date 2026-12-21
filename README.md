# Cyberville — Landing Page

Official landing page for **Cyberville**, a software development, cybersecurity and training company headquartered in Lagos, Nigeria and Juba, South Sudan, operating across Nigeria, South Sudan, Kenya and Ethiopia. We build websites, software, mobile and web applications, accounting and ERP systems, install CCTV, and deliver penetration testing, security audits and corporate training.

**Live site:** [cyberville.tech](https://cyberville.tech)

## Projects slider
The "Our Work" slider in `index.html` lists live client projects and products from the team's repositories. To add or remove a project, edit the `<article class="proj-card">` entries in that section.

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

## Local Development
No build tools needed. Just open `index.html` in a browser, or serve it:

```bash
python3 -m http.server 8080
```

Then visit http://localhost:8080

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
