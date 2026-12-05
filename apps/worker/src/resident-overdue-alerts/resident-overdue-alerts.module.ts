import { Module } from "@nestjs/common";
import type { Composition } from "../composition";
import { CompositionModule } from "../composition.module";
import { COMPOSITION } from "../tokens";
import { ResidentOverdueAlertsService } from "./resident-overdue-alerts.service";
import { RESIDENT_OVERDUE_ALERTS } from "./tokens";

/** Wiring, and nothing else (ADR 0016). */
@Module({
  imports: [CompositionModule],
  providers: [
    {
      provide: RESIDENT_OVERDUE_ALERTS,
      useFactory: (composition: Composition) =>
        composition.residentOverdueAlerts,
      inject: [COMPOSITION],
    },
    ResidentOverdueAlertsService,
  ],
})
export class ResidentOverdueAlertsModule {}
