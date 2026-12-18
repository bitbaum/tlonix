/** The commit and time next.config.ts stamped into this build; null when unknown. */
export function buildCommit(value: string | undefined = process.env.BUILD_COMMIT): string | null {
  return value && /^[0-9a-f]{7,40}$/.test(value) ? value : null;
}

export function builtAt(value: string | undefined = process.env.BUILD_TIME): string | null {
  return value && !Number.isNaN(Date.parse(value)) ? value : null;
}
