// An art library image is named by a slug: lower-case words joined by hyphens ("magic ring" -> "magic-ring").
export const ART_SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/

/** The slug a file or display name gets: lower case, runs of anything but a-z and 0-9 become one hyphen. */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}
