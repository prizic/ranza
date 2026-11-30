import { Module } from "@nestjs/common";
import { createComposition, type Composition } from "./composition";
import { COMPOSITION, TELEMETRY } from "./tokens";

/**
 * The composition root, provided once for every job module that imports it.
 *
 * `createComposition` is the async factory, so a worker whose role turns out to
 * be privileged fails during module initialisation and the process never
 * reaches its first interval.
 */
@Module({
  providers: [
    { provide: COMPOSITION, useFactory: createComposition },
    {
      provide: TELEMETRY,
      useFactory: (composition: Composition) => composition.telemetry,
      inject: [COMPOSITION],
    },
  ],
  exports: [COMPOSITION, TELEMETRY],
})
export class CompositionModule {}
