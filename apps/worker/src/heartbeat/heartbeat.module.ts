import { Module } from "@nestjs/common";
import type { Composition } from "../composition";
import { CompositionModule } from "../composition.module";
import { COMPOSITION } from "../tokens";
import { HeartbeatService } from "./heartbeat.service";
import { DEAD_LETTER_COUNT } from "./tokens";

/** Wiring, and nothing else (ADR 0016). */
@Module({
  imports: [CompositionModule],
  providers: [
    {
      provide: DEAD_LETTER_COUNT,
      useFactory: (composition: Composition) => () =>
        composition.outbox.countDeadLetters(),
      inject: [COMPOSITION],
    },
    HeartbeatService,
  ],
})
export class HeartbeatModule {}
