import type { CvRead } from '../cv-read.js';
import { cleanDate, fold } from './shared.js';

/** Blank strings become null, at any depth. */
function blankToNull(value: unknown): unknown {
  if (typeof value === 'string') return value.trim() || null;
  if (Array.isArray(value)) return value.map(blankToNull);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, blankToNull(child)]),
  );
}

/** One entry per key, the first, completed with what its repeats bring. */
function unique<T extends object>(
  entries: T[],
  keyOf: (entry: T) => string,
): T[] {
  const byKey = new Map<string, T>();
  for (const entry of entries) {
    const key = keyOf(entry);
    const first = byKey.get(key);
    if (first) complete(first, entry);
    else byKey.set(key, { ...entry });
  }
  return [...byKey.values()];
}

/** Fills the nulls of the first entry and joins the bullets. */
function complete<T extends object>(first: T, repeated: T): void {
  const target = first as Record<string, unknown>;
  for (const [key, value] of Object.entries(repeated)) {
    if (key === 'bullets') {
      target[key] = texts([
        ...(target[key] as string[]),
        ...(value as string[]),
      ]);
    } else {
      target[key] ??= value;
    }
  }
}

const keyOf = (...parts: (string | null)[]) =>
  parts.map((part) => fold(part ?? '')).join('|');

/** Blank bullets come as null. */
function texts(bullets: (string | null)[]): string[] {
  const byText = new Map<string, string>();
  for (const text of bullets) {
    if (text !== null && !byText.has(fold(text))) byText.set(fold(text), text);
  }
  return [...byText.values()];
}

type Named<T> = T & { name: string };

export type CleanRead = Omit<CvRead, 'skills' | 'languages'> & {
  skills: Named<CvRead['skills'][number]>[];
  languages: Named<CvRead['languages'][number]>[];
};

/** The answer without blanks, empty entries and repeated ones. */
export function cleanRead(answer: CvRead): CleanRead {
  const read = blankToNull(answer) as CvRead;
  const named = <T extends { name: string | null }>(entries: T[]) =>
    unique(
      entries.filter((e): e is Named<T> => e.name !== null),
      ({ name }) => fold(name),
    );
  const experiences = read.experiences.map((e) => ({
    ...e,
    bullets: texts(e.bullets),
  }));
  const projects = read.projects.map((p) => ({
    ...p,
    bullets: texts(p.bullets),
  }));
  return {
    ...read,
    // Entries with nothing to be named by are only repeats when their bullets
    // are the same too: an empty key never equals another.
    experiences: unique(
      experiences.filter((e) => e.company || e.role || e.bullets.length),
      (e) =>
        e.company || e.role
          ? keyOf(e.company, cleanDate(e.start), e.role)
          : keyOf('bullets', ...e.bullets),
    ),
    projects: unique(
      projects.filter((p) => p.name || p.description || p.bullets.length),
      (p) => {
        if (p.name) return keyOf('name', p.name);
        if (p.description) return keyOf('description', p.description);
        return keyOf('bullets', ...p.bullets);
      },
    ),
    skills: named(read.skills),
    education: unique(
      read.education.filter((e) => e.institution || e.course),
      (e) =>
        keyOf(
          e.institution,
          e.course,
          e.institution && e.course ? null : cleanDate(e.start),
        ),
    ),
    languages: named(read.languages),
  };
}
