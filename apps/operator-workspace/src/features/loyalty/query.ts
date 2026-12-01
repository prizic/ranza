/** The Loyalty screen's address, with the Property and whatever is chosen on it. */
export function loyaltyHref(
  route: string,
  propertyId: string,
  choice: { q?: string; guest?: string } = {},
): string {
  const query = new URLSearchParams({ property: propertyId });
  if (choice.q) query.set("q", choice.q);
  if (choice.guest) query.set("guest", choice.guest);
  return `${route}?${query.toString()}`;
}
