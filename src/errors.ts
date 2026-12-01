/** What an error says, for a message of our own; anything thrown that is not an `Error` is spelled out. */
export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
