/**
 * The two Turkish identifiers, checked the way the database checks them
 * (`app.is_tc_kimlik`, `app.is_vkn`), and the mask an identity number is shown
 * in. The same rules in both places is deliberate: the module can refuse before
 * a statement runs, and the database refuses when somebody else's code does not.
 */

const DIGITS = (value: string, length: number) =>
  new RegExp(`^[0-9]{${length}}$`).test(value);

/** A T.C. kimlik number: eleven digits, not starting with 0, two derived digits. */
export function validateTcKimlik(value: string): boolean {
  if (!DIGITS(value, 11) || value.startsWith("0")) return false;
  const d = [...value].map(Number);
  const sumAt = (places: readonly number[]) =>
    places.reduce((sum, place) => sum + (d[place] ?? 0), 0);
  const odd = sumAt([0, 2, 4, 6, 8]);
  const even = sumAt([1, 3, 5, 7]);
  const tenth = (((odd * 7 - even) % 10) + 10) % 10;
  const eleventh = sumAt([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) % 10;
  return d[9] === tenth && d[10] === eleventh;
}

/** A vergi kimlik numarası: ten digits, the last derived from the first nine. */
export function validateVkn(value: string): boolean {
  if (!DIGITS(value, 10)) return false;
  const d = [...value].map(Number);
  let sum = 0;
  for (let place = 0; place < 9; place += 1) {
    const shifted = ((d[place] ?? 0) + (9 - place)) % 10;
    let part = (shifted * 2 ** (9 - place)) % 9;
    if (shifted !== 0 && part === 0) part = 9;
    sum += part;
  }
  return (10 - (sum % 10)) % 10 === d[9];
}

/**
 * An identity number as it is shown and as the ledger keeps it: stars and the
 * last four, so `10000000146` is `*******0146`. A number of four or fewer is
 * all stars, since showing it would be showing it.
 */
export function maskIdentityNumber(value: string): string {
  if (value.length <= 4) return "*".repeat(value.length);
  return "*".repeat(value.length - 4) + value.slice(-4);
}
