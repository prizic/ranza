import type { AccommodationModule } from "@ranza/accommodation";
import type { OperatingModel } from "@ranza/core";
import type { postChargeWithin } from "@ranza/folios";
import {
  IMPORT_BATCH,
  PEOPLE_COLUMNS,
  ROOM_COLUMNS,
  admissionOf,
  bookingOf,
  cellsByColumn,
  chosenMapping,
  instalmentsOf,
  matchColumns,
  placeOf,
  readPerson,
  readRoom,
  readTable,
  stagePeople,
  stageRooms,
  type ColumnMapping,
  type ColumnSpec,
  type ImportKind,
  type ImportRow,
  type ImportStatus,
  type ImportsModule,
  type PlaceOnFile,
  type RoomDefaults,
  type RowOutcome,
  type StagedRow,
} from "@ranza/imports";
import type { PaymentPlansModule } from "@ranza/payment-plans";
import type { BookableUnit, ReservationsModule } from "@ranza/reservations";
import { importedSchedule } from "../features/front-office/payment-plan-split";
import { readFileAmount } from "../lib/amount";

/**
 * What turns a file into records (IMP-S1-*, IMP-S2-*, IMP-S3-*, ADR 0065).
 *
 * The imports module keeps the record of a file; this makes each row through
 * the command a person would have used by hand, under the same user's
 * session, and tells the record what came of it. So an import can do nothing
 * its uploader could not: there is no other way into any table from here.
 *
 * Free of the framework on purpose, so the integration suite runs it against a
 * real database as the application does.
 */
export interface ImportRunDeps {
  imports: ImportsModule;
  accommodation: Pick<AccommodationModule, "addUnits" | "listUnits">;
  reservations: Pick<
    ReservationsModule,
    | "checkInWithin"
    | "createReservation"
    | "listBookableUnits"
    | "listUnavailableUnits"
  >;
  paymentPlans: Pick<
    PaymentPlansModule,
    "createPaymentPlanWithin" | "planOffer"
  >;
  /** Folios' own charge, posted inside the person's transaction (IMP-S3-02). */
  postChargeWithin: typeof postChargeWithin;
  /** What the carried-over line says, in the importer's language. */
  carriedOver: string;
  operatingModel(
    userId: string,
    propertyId: string,
  ): Promise<OperatingModel | null>;
  /** Told of a row that failed for a reason nobody named. */
  report(event: string, context: Record<string, unknown>, error: unknown): void;
}

export type PreviewOutcome =
  | { status: "staged"; importId: string; sheetsIgnored: number }
  | {
      /** A required column no heading matched: the person says which it is. */
      status: "needsMapping";
      headers: readonly string[];
      mapping: ColumnMapping;
      missing: readonly string[];
    };

export interface PreviewInput {
  propertyId: string;
  fileName: string;
  bytes: Uint8Array;
  /** The columns a person chose, when the headings did not say. */
  chosen?: Readonly<Record<string, number | null>> | undefined;
}

/** By name and not `instanceof`: an action is bundled apart from the page. */
function isNamed(error: unknown, name: string): boolean {
  return error instanceof Error && error.name === name;
}

/** What a refused person is called in the result, by the error's name. */
const REFUSALS: Readonly<Record<string, string>> = {
  UnitUnavailableError: "bed_taken",
  GuestNotAdmittedError: "not_admitted",
  PriceChangedError: "price_changed",
  UnitNotInServiceError: "not_in_service",
  ReservationRefusedError: "not_permitted",
  GuestWriteError: "not_permitted",
  ReservationPeriodError: "invalid",
  GuestDetailsError: "invalid",
  GuestParticularsError: "invalid",
  InstalmentAfterTermError: "instalments_after_leaving",
  PaymentPlanInputError: "invalid",
  PaymentPlanRefusedError: "not_permitted",
  UnitHasOccupantError: "occupied",
  FolioAmountError: "invalid",
  // A Folio its own check-in just opened refuses a charge for one reason in
  // practice: the importer may not post one (finance.post_charge).
  FolioWriteError: "balance_not_permitted",
  NoFolioError: "no_billing",
};

/**
 * The step a person was refused at and why (IMP-S3-07): the booking, the
 * plan, the check-in or the balance, each said apart so the row names what to
 * put right.
 */
function refusalOf(error: unknown): string | null {
  if (isNamed(error, "PaymentPlanNotAllowedError")) {
    return (error as { reason?: string }).reason === "no_billing"
      ? "no_billing"
      : "invalid";
  }
  if (isNamed(error, "CheckInError")) {
    return (error as { reason?: string }).reason === "not_permitted"
      ? "check_in_not_permitted"
      : "check_in_refused";
  }
  return (
    Object.entries(REFUSALS).find(([name]) => isNamed(error, name))?.[1] ?? null
  );
}

/** A balance to carry at a Property that keeps no Folios (IMP-S3-07). */
class NoFolioError extends Error {
  override name = "NoFolioError";
}

/** A bed by its room and its own name, or a room let whole. */
function placesOf(units: readonly BookableUnit[]): PlaceOnFile[] {
  return units.map((unit) => ({
    unitId: unit.unitId,
    room: unit.roomName ?? unit.unitName,
    bed: unit.roomName === null ? null : unit.unitName,
    admits: unit.admits,
  }));
}

/** What a batch of people is booked against, read afresh for each batch. */
interface PeopleBatch {
  today: string;
  places: readonly PlaceOnFile[];
  units: ReadonlyMap<string, BookableUnit>;
  residentByDefault: boolean;
  keepsAccounts: boolean;
  amount(typed: string): ReturnType<typeof readFileAmount>;
  schedule: typeof importedSchedule;
}

export function createImportRun(deps: ImportRunDeps) {
  async function isDormitory(
    userId: string,
    propertyId: string,
  ): Promise<boolean> {
    return (await deps.operatingModel(userId, propertyId)) === "dormitory";
  }

  /**
   * Reads a file and records the preview. The file itself is not kept: what
   * is stored is its rows, which the sweep forgets (IMP-S1-15).
   */
  async function preview(
    userId: string,
    kind: ImportKind,
    input: PreviewInput,
    columns: readonly ColumnSpec[],
    stage: (
      rows: { rowNumber: number; cells: Record<string, string> }[],
    ) => Promise<StagedRow[]>,
  ): Promise<PreviewOutcome> {
    const table = await readTable(input.bytes, input.fileName);
    const match = input.chosen
      ? chosenMapping(input.chosen, table.headers, columns)
      : matchColumns(table.headers, columns);
    if (match.missing.length > 0) {
      return {
        status: "needsMapping",
        headers: table.headers,
        mapping: match.mapping,
        missing: match.missing,
      };
    }
    const rows = await stage(cellsByColumn(table, match.mapping));
    const importId = await deps.imports.stageImport(userId, {
      propertyId: input.propertyId,
      kind,
      fileName: input.fileName,
      rows,
    });
    return { status: "staged", importId, sheetsIgnored: table.sheetsIgnored };
  }

  function previewRooms(userId: string, input: PreviewInput) {
    return preview(userId, "rooms", input, ROOM_COLUMNS, async (rows) => {
      const [existing, letByTheBed] = await Promise.all([
        deps.accommodation.listUnits(userId, input.propertyId),
        isDormitory(userId, input.propertyId),
      ]);
      return stageRooms(
        rows,
        new Set(existing.units.map((unit) => unit.name)),
        { letByTheBed },
      );
    });
  }

  /**
   * People, each checked against the beds the Property has and the ones
   * already promised over their nights, as the booking dialog marks them.
   */
  function previewPeople(userId: string, input: PreviewInput) {
    return preview(userId, "people", input, PEOPLE_COLUMNS, async (rows) => {
      const batch = await peopleBatch(userId, input.propertyId);
      const periods = new Map<
        string,
        { startsOn: string; endsOn: string | null }
      >();
      for (const { cells } of rows) {
        const { person } = readPerson(cells, batch);
        if (person === null) continue;
        const nights = bookingOf(person, batch.today);
        periods.set(`${nights.startsOn}|${nights.endsOn ?? ""}`, nights);
      }
      const taken = new Map<string, ReadonlySet<string>>();
      for (const [key, nights] of periods) {
        const unavailable = await deps.reservations.listUnavailableUnits(
          userId,
          input.propertyId,
          nights.startsOn,
          nights.endsOn,
        );
        taken.set(key, new Set(unavailable.map((unit) => unit.unitId)));
      }
      return stagePeople(rows, {
        ...batch,
        taken: (startsOn, endsOn) =>
          taken.get(`${startsOn}|${endsOn ?? ""}`) ?? new Set(),
      });
    });
  }

  async function peopleBatch(
    userId: string,
    propertyId: string,
  ): Promise<PeopleBatch> {
    const [day, units, residentByDefault, offer] = await Promise.all([
      deps.imports.propertyDay(userId, propertyId),
      deps.reservations.listBookableUnits(userId, propertyId),
      isDormitory(userId, propertyId),
      deps.paymentPlans.planOffer(userId, propertyId),
    ]);
    if (day === null) throw new Error("that Property is out of reach");
    return {
      today: day.today,
      places: placesOf(units),
      units: new Map(units.map((unit) => [unit.unitId, unit])),
      residentByDefault,
      keepsAccounts: offer !== null,
      // In the Property's own currency, whatever the screen's language.
      amount: (typed) => readFileAmount(typed, day.currency),
      schedule: importedSchedule,
    };
  }

  /** One room, by accommodation's own command; what it answered, as an outcome. */
  async function importRoom(
    userId: string,
    propertyId: string,
    row: ImportRow,
    defaults: RoomDefaults,
  ): Promise<RowOutcome> {
    const { room } = readRoom(row.cells, defaults);
    if (room === null) return { state: "refused", outcome: "invalid" };
    try {
      const added = await deps.accommodation.addUnits(userId, {
        ...room,
        propertyId,
        count: 1,
      });
      return { state: "imported", resultId: added.unitIds[0] ?? null };
    } catch (error) {
      // Added by somebody since the preview: decided by the unique name.
      if (isNamed(error, "UnitNameTakenError")) {
        return { state: "skipped", outcome: "already_there" };
      }
      if (isNamed(error, "UnitRefusedError")) {
        return { state: "refused", outcome: "not_permitted" };
      }
      if (isNamed(error, "UnitConfigurationError")) {
        return { state: "refused", outcome: "invalid" };
      }
      deps.report(
        "import.row_failed",
        { propertyId, userId, rowNumber: row.rowNumber },
        error,
      );
      return { state: "refused", outcome: "failed" };
    }
  }

  /**
   * One person, as one act (IMP-S3-07): booked by reservations' own command,
   * given their plan by payment plans', checked in when they already live
   * there, and charged what they owed from before by the Folio's, all in the
   * booking's transaction (IMP-S2-01, IMP-S2-05, IMP-S3-01, IMP-S3-02). The
   * row is settled there too, so a closed tab can never leave a booking whose
   * row still says ready, and any step refused makes nothing and names itself.
   */
  async function importPerson(
    userId: string,
    importId: string,
    propertyId: string,
    row: ImportRow,
    batch: PeopleBatch,
  ): Promise<RowOutcome | ImportStatus> {
    const { person } = readPerson(row.cells, batch);
    if (person === null) return { state: "refused", outcome: "invalid" };
    if (person.leaving !== null && person.leaving <= batch.today) {
      return { state: "refused", outcome: "already_left" };
    }
    const found = placeOf(person, batch.places);
    if ("problem" in found)
      return { state: "refused", outcome: "no_such_place" };
    if (admissionOf(person, found.place)) {
      return { state: "refused", outcome: "not_admitted" };
    }
    const nights = bookingOf(person, batch.today);
    // Asked again: a day may have passed since the preview.
    const schedule = instalmentsOf(person, batch);
    if ("problem" in schedule) {
      return { state: "refused", outcome: schedule.problem.code };
    }
    if (person.balanceMinor !== null && !nights.checkInNow) {
      return { state: "refused", outcome: "balance_before_moving_in" };
    }
    const unit = batch.units.get(found.place.unitId);
    const byTheNight = person.stayType === "guest";

    // Set by the booking's own transaction; a closure TypeScript cannot follow.
    let settled = null as ImportStatus | null;
    const book = (existingGuestId?: string) =>
      deps.reservations.createReservation(
        userId,
        {
          propertyId,
          accommodationUnitId: found.place.unitId,
          ...(existingGuestId ? { existingGuestId } : {}),
          guestName: person.fullName,
          guestEmail: person.email,
          guestPhone: person.phone,
          guestGender: person.gender,
          particulars: person.particulars,
          stayType: person.stayType,
          startsOn: nights.startsOn,
          endsOn: nights.endsOn,
          // Quoted as the booking dialog quotes it (ADR 0038): a Guest at
          // the bed's price, a Resident never by the night.
          quotedRateMinor: byTheNight ? (unit?.nightlyRateMinor ?? null) : null,
          quotedCurrency: byTheNight ? (unit?.rateCurrency ?? null) : null,
        },
        async (tx, booking) => {
          if (schedule.instalments.length > 0) {
            await deps.paymentPlans.createPaymentPlanWithin(
              tx,
              userId,
              booking.reservationId,
              [...schedule.instalments],
            );
          }
          if (nights.checkInNow) {
            // They already sleep there: the desk's "Check in anyway".
            const { folioId } = await deps.reservations.checkInWithin(
              tx,
              userId,
              booking.reservationId,
              { readinessAcknowledged: true },
            );
            if (person.balanceMinor !== null) {
              if (folioId === null) throw new NoFolioError();
              await deps.postChargeWithin(tx, userId, {
                folioId,
                description: deps.carriedOver,
                amountMinor: person.balanceMinor,
              });
            }
          }
          settled = await deps.imports.settleRowWithin(
            tx,
            userId,
            importId,
            row.rowNumber,
            { state: "imported", resultId: booking.reservationId },
          );
        },
      );
    try {
      try {
        await book();
      } catch (error) {
        // Guided import runs a file without a desk prompt per row (IMP-S2-02):
        // an exact email match reuses the Guest on file without altering their
        // profile. `createReservation` throws before any write, so retrying
        // once with `existingGuestId` keeps the whole row atomic.
        if (isNamed(error, "ExistingGuestMatchError")) {
          const match = (error as { existingGuestMatch?: { guestId?: string } })
            .existingGuestMatch;
          if (match?.guestId) {
            await book(match.guestId);
          } else {
            throw error;
          }
        } else {
          throw error;
        }
      }
    } catch (error) {
      if (isNamed(error, "ImportStateError")) throw error;
      const refusal = refusalOf(error);
      if (refusal) return { state: "refused", outcome: refusal };
      deps.report(
        "import.row_failed",
        { propertyId, userId, rowNumber: row.rowNumber },
        error,
      );
      return { state: "refused", outcome: "failed" };
    }
    return settled ?? "importing";
  }

  /**
   * Imports the next few ready rows and answers where the import stands, so a
   * page asks again until it is finished and a closed tab only pauses it
   * (IMP-S1-11). A row is settled the moment its command answers: one that
   * was imported is never offered again.
   */
  async function importNext(
    userId: string,
    importId: string,
  ): Promise<ImportStatus> {
    const { kind, propertyId, rows } = await deps.imports.nextReadyRows(
      userId,
      importId,
      IMPORT_BATCH,
    );
    if (rows.length === 0) {
      return (
        (await deps.imports.getImport(userId, importId))?.status ?? "finished"
      );
    }

    const importRow =
      kind === "rooms"
        ? await roomRunner(userId, propertyId)
        : await peopleRunner(userId, importId, propertyId);

    let status: ImportStatus = "importing";
    for (const row of rows) {
      if (status !== "importing") break;
      try {
        const done = await importRow(row);
        status =
          typeof done === "string"
            ? done
            : await deps.imports.settleRow(
                userId,
                importId,
                row.rowNumber,
                done,
              );
      } catch (error) {
        // Settled already by the same person's other tab, or the import was
        // stopped under this request: the record is right, so read it and go on.
        if (!isNamed(error, "ImportStateError")) throw error;
        status =
          (await deps.imports.getImport(userId, importId))?.status ??
          "finished";
      }
    }
    return status;
  }

  async function roomRunner(userId: string, propertyId: string) {
    const defaults = { letByTheBed: await isDormitory(userId, propertyId) };
    return (row: ImportRow) => importRoom(userId, propertyId, row, defaults);
  }

  async function peopleRunner(
    userId: string,
    importId: string,
    propertyId: string,
  ) {
    const batch = await peopleBatch(userId, propertyId);
    return (row: ImportRow) =>
      importPerson(userId, importId, propertyId, row, batch);
  }

  return { importNext, previewPeople, previewRooms };
}

export type ImportRun = ReturnType<typeof createImportRun>;
