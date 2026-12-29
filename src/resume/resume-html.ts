import { ApiError, type ApiErrorIssue } from '../common/api-error.js';
import {
  BASE_LANGUAGE,
  type Language,
  type TranslationLanguage,
} from '../profile/languages.js';
import type { Bullet, Profile, Variant } from '../profile/profile.schema.js';
import {
  formatPeriod,
  headings,
  htmlLang,
  statusLabel,
} from './resume-i18n.js';

/**
 * Renders a variant as a one-column, self-contained HTML resume. Page margins
 * are left to whoever prints it.
 */
export function renderResumeHtml(profile: Profile, variantId: string): string {
  const variant = profile.variants.find(({ id }) => id === variantId);
  if (!variant) {
    throw new ApiError(
      404,
      'NOT_FOUND',
      `Versão de CV não encontrada: "${variantId}".`,
    );
  }

  const reader = createReader(variant.lang);
  const html = renderDocument(profile, variant, reader.read);
  // Checked after rendering, so only the text the variant uses is required.
  if (reader.issues.length > 0) {
    throw new ApiError(
      422,
      'TRANSLATION_MISSING',
      `Faltam traduções para o CV em "${variant.lang}".`,
      reader.issues,
    );
  }
  return html;
}

type Translatable<Field extends string> = Record<Field, string> & {
  translations?: Partial<
    Record<TranslationLanguage, Partial<Record<Field, string>>>
  >;
};

/** The field in that language; never falls back to another one. */
function valueIn<Field extends string>(
  item: Translatable<Field>,
  field: Field,
  lang: Language,
): string | undefined {
  return lang === BASE_LANGUAGE
    ? item[field]
    : item.translations?.[lang]?.[field];
}

/** Reads a required field; `path` identifies it if the translation is missing. */
type Read = <Field extends string>(
  item: Translatable<Field>,
  field: Field,
  path: string,
) => string;

function createReader(lang: Language) {
  const issues: ApiErrorIssue[] = [];
  const read: Read = (item, field, path) => {
    const value = valueIn(item, field, lang);
    if (value === undefined) {
      const message = `Falta a tradução em "${lang}" do campo "${field}".`;
      issues.push({ path, message });
    }
    return value ?? '';
  };
  return { issues, read };
}

function renderDocument(
  profile: Profile,
  variant: Variant,
  read: Read,
): string {
  const { identity } = profile;
  const { lang } = variant;
  const titles = headings(lang);
  const header = [
    `<h1>${textHtml(identity.name)}</h1>`,
    paragraph(variant.headline, 'headline'),
    `<p class="contact">${renderContact(identity)}</p>`,
  ];
  const sections = [
    section(titles.summary, paragraph(variant.summary)),
    section(titles.experience, renderExperiences(profile, variant, read)),
    section(titles.projects, renderProjects(profile, variant, read)),
    section(titles.skills, renderSkills(profile, variant)),
    section(titles.education, renderEducation(profile, lang, read)),
    section(titles.languages, renderLanguages(profile, read)),
  ];

  return `<!DOCTYPE html>
<html lang="${htmlLang(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(`${identity.name} – ${variant.headline}`)}</title>
<style>${CSS}</style>
</head>
<body>
<header>
${header.filter(Boolean).join('\n')}
</header>
${sections.filter(Boolean).join('\n')}
</body>
</html>
`;
}

function renderContact(identity: Profile['identity']): string {
  const { location, email, phone = '', links } = identity;
  return [
    ...[location, email, phone].map(textHtml),
    ...links.map(({ url }) => renderLink(url)),
  ]
    .filter(Boolean)
    .join(' · ');
}

function renderExperiences(
  profile: Profile,
  variant: Variant,
  read: Read,
): string {
  return (
    profile.experiences
      .map((experience) => ({
        experience,
        bullets: selectBullets(experience.bullets, variant),
      }))
      .filter(({ bullets }) => bullets.length > 0)
      // Most recent first; YYYY-MM sorts chronologically as text.
      .sort((a, b) => b.experience.start.localeCompare(a.experience.start))
      .map(({ experience, bullets }) => {
        const { id, company, start, end } = experience;
        const role = read(experience, 'role', `${id}.role`);
        return entry(
          `${role} · ${company}`,
          paragraph(formatPeriod(start, end, variant.lang), 'meta'),
          renderBullets(bullets, read),
        );
      })
      .join('\n')
  );
}

function renderProjects(
  profile: Profile,
  variant: Variant,
  read: Read,
): string {
  return profile.projects
    .map((project) => ({
      project,
      bullets: selectBullets(project.bullets, variant),
    }))
    .filter(({ bullets }) => bullets.length > 0)
    .map(({ project, bullets }) => {
      const { id, name, url } = project;
      const description = read(project, 'description', `${id}.description`);
      return entry(
        name,
        url ? `<p class="meta">${renderLink(url)}</p>` : '',
        paragraph(description),
        renderBullets(bullets, read),
      );
    })
    .join('\n');
}

/** The variant's bullets among these, in the variant's order. */
function selectBullets(bullets: Bullet[], variant: Variant): Bullet[] {
  return variant.bulletIds.flatMap((id) =>
    bullets.filter((bullet) => bullet.id === id),
  );
}

function renderBullets(bullets: Bullet[], read: Read): string {
  return list(bullets.map((bullet) => read(bullet, 'text', bullet.id)));
}

function renderSkills(profile: Profile, variant: Variant): string {
  const names = variant.skillNames.map((name) => {
    const skill = profile.skills.find((candidate) => candidate.name === name);
    // Most technology names are the same everywhere, so this one may fall back.
    return (skill && valueIn(skill, 'name', variant.lang)) ?? name;
  });
  return list(names, 'skills');
}

function renderEducation(profile: Profile, lang: Language, read: Read): string {
  return profile.education
    .map((education) => {
      const { id, institution, start, end, status } = education;
      const course = read(education, 'course', `${id}.course`);
      const details = [
        institution,
        formatPeriod(start, end, lang),
        statusLabel(status, lang),
      ];
      return entry(course, paragraph(details.join(' · '), 'meta'));
    })
    .join('\n');
}

function renderLanguages(profile: Profile, read: Read): string {
  return list(
    profile.languages.map((language, i) => {
      const name = read(language, 'name', `languages.${i}.name`);
      const level = read(language, 'level', `languages.${i}.level`);
      return `${name} — ${level}`;
    }),
  );
}

// The helpers below escape the plain text they receive. `body` and `blocks`
// are HTML that other helpers already built. Empty content renders nothing.

function section(title: string, body: string): string {
  return body ? `<section>\n<h2>${title}</h2>\n${body}\n</section>` : '';
}

function entry(title: string, ...blocks: string[]): string {
  const content = [`<h3>${textHtml(title)}</h3>`, ...blocks];
  return `<article>\n${content.filter(Boolean).join('\n')}\n</article>`;
}

function paragraph(text: string, className?: string): string {
  if (!text) return '';
  const attribute = className ? ` class="${className}"` : '';
  return `<p${attribute}>${textHtml(text)}</p>`;
}

function list(items: string[], className?: string): string {
  if (items.length === 0) return '';
  const attribute = className ? ` class="${className}"` : '';
  const lines = items.map((item) => `<li>${textHtml(item)}</li>`);
  return `<ul${attribute}>\n${lines.join('\n')}\n</ul>`;
}

/** The visible text is the URL itself, without protocol and trailing slash. */
function renderLink(url: string): string {
  const text = url.replace(/^https?:\/*/i, '').replace(/\/+$/, '');
  return `<a href="${escapeHtml(url)}">${escapeHtml(text)}</a>`;
}

// A word with a hyphen inside: not a bare "-", nor a leading or trailing one.
const HYPHENATED = /([^\s/]+-[^\s/]+)/;

/**
 * Escaped element content in which hyphenated words never break across lines:
 * text extractors (and ATS) would read a broken "front-end" as "frontend". The
 * character stays a plain hyphen, so keyword searches still match.
 */
function textHtml(text: string): string {
  return (
    text
      // The capture group puts the hyphenated words at the odd positions.
      .split(HYPHENATED)
      .map((part, i) =>
        i % 2
          ? `<span class="nowrap">${escapeHtml(part)}</span>`
          : escapeHtml(part),
      )
      .join('')
  );
}

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ENTITIES[char]);
}

const CSS = `
@page { size: A4; }
html { background: #fff; color: #1a1a1a; }
body { margin: 0; font: 10.5pt/1.4 Arial, Helvetica, sans-serif; }
h1 { margin: 0; font-size: 20pt; line-height: 1.2; }
h2 { margin: 14pt 0 6pt; border-bottom: 1px solid #999; font-size: 11.5pt; text-transform: uppercase; }
h3 { margin: 8pt 0 0; font-size: 10.5pt; }
p { margin: 2pt 0; }
ul { margin: 3pt 0 0; padding-left: 14pt; }
a { display: inline-block; color: inherit; text-decoration: none; }
.headline { font-size: 12.5pt; }
.contact, .meta { color: #444; font-size: 10pt; }
.skills { padding: 0; list-style: none; }
.skills li { display: inline; }
.skills li:not(:last-child)::after { content: ","; }
h1, h2, h3, .meta:not(:last-child) { break-after: avoid; }
article > p:not(:last-child) { break-after: avoid; }
li { break-inside: avoid; }
.nowrap { white-space: nowrap; }
@media screen {
  body { max-width: 180mm; margin: 0 auto; padding: 15mm; }
}
`;
