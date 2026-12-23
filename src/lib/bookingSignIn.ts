export function canSignInToBook(provider: unknown): boolean {
  return typeof provider === 'string' && ['google.com', 'password', 'phone'].includes(provider);
}
