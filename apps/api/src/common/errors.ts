/** Thrown when an entity referenced by a queued job no longer exists. */
export class EntityGoneError extends Error {
  constructor(what: string, id: string) {
    super(`${what} ${id} no longer exists`);
    this.name = 'EntityGoneError';
  }
}

/** Postgres unique_violation. */
export const isUniqueViolation = (err: unknown) => (err as { code?: string })?.code === '23505' || (err as { cause?: { code?: string } })?.cause?.code === '23505';
