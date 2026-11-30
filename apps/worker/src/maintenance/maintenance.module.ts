import { Module } from "@nestjs/common";
import type { Composition } from "../composition";
import { CompositionModule } from "../composition.module";
import { COMPOSITION } from "../tokens";
import { PreventiveMaintenanceService } from "./preventive-maintenance.service";
import { PREVENTIVE_MAINTENANCE } from "./tokens";

/** Wiring, and nothing else (ADR 0016). */
@Module({
  imports: [CompositionModule],
  providers: [
    {
      provide: PREVENTIVE_MAINTENANCE,
      useFactory: (composition: Composition) =>
        composition.preventiveMaintenance,
      inject: [COMPOSITION],
    },
    PreventiveMaintenanceService,
  ],
})
export class MaintenanceModule {}
