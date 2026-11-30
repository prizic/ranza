import { Module } from "@nestjs/common";
import type { Composition } from "../composition";
import { CompositionModule } from "../composition.module";
import { COMPOSITION } from "../tokens";
import { FileRetentionService } from "./file-retention.service";
import { FILE_RETENTION } from "./tokens";

/** Wiring, and nothing else (ADR 0016). */
@Module({
  imports: [CompositionModule],
  providers: [
    {
      provide: FILE_RETENTION,
      useFactory: (composition: Composition) => composition.fileRetention,
      inject: [COMPOSITION],
    },
    FileRetentionService,
  ],
})
export class FilesModule {}
