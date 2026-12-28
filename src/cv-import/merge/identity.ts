import type { Merge } from './shared.js';

/** An address as it is compared. */
const key = (url: string) =>
  url
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/+$/, '')
    .toLowerCase();

/** Completes the empty fields; a link of a project stays with the project. */
export function mergeIdentity({ draft, cv }: Merge): void {
  const { identity, projects } = draft.profile;
  for (const field of ['name', 'location', 'email', 'phone'] as const) {
    identity[field] ||= cv.identity[field];
  }
  for (const link of cv.identity.links) {
    if (!identity.links.some(({ url }) => key(url) === key(link.url))) {
      identity.links.push({ ...link });
    }
  }
  const ofProjects = new Set(
    [...projects, ...cv.read.projects].flatMap(({ url }) =>
      url ? [key(url)] : [],
    ),
  );
  identity.links = identity.links.filter(
    ({ url }) => !ofProjects.has(key(url)),
  );
}
