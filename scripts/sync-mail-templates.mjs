import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const definitions = [
  {
    id: 'security',
    name: 'Cybersecurity & staff training',
    description: 'Leads with data-breach risk, a plain-language security review and practical staff training.',
    source: 'security-growth',
  },
  {
    id: 'cctv',
    name: 'CCTV installation & surveillance',
    description: 'Site survey, camera installation, recording, remote viewing and maintenance.',
    source: 'cctv',
  },
  {
    id: 'software',
    name: 'Websites, apps & business systems',
    description: 'Websites, e-commerce, mobile and web apps, POS, accounting and ERP.',
    source: 'software',
  },
  {
    id: 'branding',
    name: 'Branding & visual identity',
    description: 'Logo, brand identity, social and print graphics, and web design.',
    source: 'branding',
  },
];

const templates = {};
for (const definition of definitions) {
  const html = readFileSync(resolve(root, `marketing/email/${definition.source}.html`), 'utf8');
  const text = readFileSync(resolve(root, `marketing/email/${definition.source}.txt`), 'utf8');
  const subjectMatch = text.match(/^Subject:\s*(.+)$/m);
  if (!subjectMatch) throw new Error(`Missing Subject line in marketing/email/${definition.source}.txt`);
  templates[definition.id] = {
    id: definition.id,
    name: definition.name,
    description: definition.description,
    subject: subjectMatch[1].trim(),
    html,
    text,
  };
}

const output = `'use strict';\n\n// Generated from marketing/email/*.{html,txt}.\n// Run: node scripts/sync-mail-templates.mjs\nmodule.exports = ${JSON.stringify(
  { defaultId: 'security', templates },
  null,
  2,
)};\n`;

mkdirSync(resolve(root, 'api/_lib'), { recursive: true });
writeFileSync(resolve(root, 'api/_lib/templates.js'), output);
console.log(`Synced api/_lib/templates.js with ${Object.keys(templates).length} templates`);
