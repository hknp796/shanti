/** An API failure with an HTTP-like status. Components read `message` (human-readable) and sometimes `status`. */
export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
