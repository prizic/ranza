import { Module } from "@nestjs/common";
import type { Composition } from "../composition";
import { CompositionModule } from "../composition.module";
import { COMPOSITION } from "../tokens";
import { GuardianAlertsService } from "./guardian-alerts.service";
import { GUARDIAN_ALERTS } from "./tokens";

/** Wiring, and nothing else (ADR 0016). */
@Module({
  imports: [CompositionModule],
  providers: [
    {
      provide: GUARDIAN_ALERTS,
      useFactory: (composition: Composition) => composition.guardianAlerts,
      inject: [COMPOSITION],
    },
    GuardianAlertsService,
  ],
})
export class GuardianAlertsModule {}
