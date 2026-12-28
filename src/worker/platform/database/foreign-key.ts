// D1 only tells it in the message, which Drizzle keeps in the cause.
export function isForeignKeyViolation(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.message.startsWith("D1_ERROR: FOREIGN KEY constraint failed") ||
      isForeignKeyViolation(error.cause))
  );
}
