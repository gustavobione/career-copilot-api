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

/** One entry per key, the first; `join` adds what a repeated one brings. */
function unique<T>(
  entries: T[],
  keyOf: (entry: T) => string,
  join?: (first: T, repeated: T) => void,
): T[] {
  const byKey = new Map<string, T>();
  for (const entry of entries) {
    const key = keyOf(entry);
    const first = byKey.get(key);
    if (first) join?.(first, entry);
    else byKey.set(key, entry);
  }
  return [...byKey.values()];
}

const keyOf = (...parts: (string | null)[]) =>
  parts.map((part) => fold(part ?? '')).join('|');

/** Blank bullets come as null. */
const texts = (bullets: (string | null)[]) =>
  unique(
    bullets.filter((text) => text !== null),
    fold,
  );

const joinBullets = (first: { bullets: string[] }, next: typeof first) => {
  first.bullets = texts([...first.bullets, ...next.bullets]);
};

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
    experiences: unique(
      experiences.filter((e) => e.company || e.role || e.bullets.length),
      (e) => keyOf(e.company, cleanDate(e.start), e.role),
      joinBullets,
    ),
    projects: unique(
      projects.filter((p) => p.name || p.description || p.bullets.length),
      (p) => keyOf(p.name),
      joinBullets,
    ),
    skills: named(read.skills),
    education: unique(
      read.education.filter((e) => e.institution || e.course),
      (e) => keyOf(e.institution, e.course),
    ),
    languages: named(read.languages),
  };
}
