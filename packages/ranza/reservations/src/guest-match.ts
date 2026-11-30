/**
 * How a typed name or number is compared with the Guests on file.
 *
 * One folding rule, applied by the database to the stored value and to what was
 * typed alike, so the two cannot disagree about what counts as the same letter:
 * a desk typing "Ozdemir" finds "Özdemir", "Ayse" finds "Ayşe", "ISTANBUL" finds
 * "İstanbul", and a number written with Arabic-Indic digits is read as digits.
 * It is the matching the Reservations list already gives a search
 * (`packages/ui/src/lib/search.ts`), restated in `@ranza/guests`, which owns the people being matched and
 * searches them for the Guests directory with the same rule; this file keeps the
 * names the booking search already imports.
 *
 * Only ever a suggestion (blueprint 18.7): a match is shown to the desk, who
 * decides, and nothing here merges two Guests.
 */

export {
  FOLD_FROM,
  FOLD_TO,
  MIN_NAME_CHARACTERS,
  MIN_NUMBER_DIGITS,
  PHONE_TAIL_DIGITS,
} from "@ranza/guests";
