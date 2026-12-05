import { Module } from "@nestjs/common";
import type { Composition } from "../composition";
import { CompositionModule } from "../composition.module";
import { COMPOSITION } from "../tokens";
import { CredentialRedactionService } from "./credential-redaction.service";
import { NotificationDeliveryService } from "./notification-delivery.service";
import { CREDENTIAL_REDACTOR, NOTIFICATION_DISPATCHER } from "./tokens";

@Module({
  imports: [CompositionModule],
  providers: [
    {
      provide: NOTIFICATION_DISPATCHER,
      useFactory: (composition: Composition) => composition.notifications,
      inject: [COMPOSITION],
    },
    {
      provide: CREDENTIAL_REDACTOR,
      useFactory: (composition: Composition) => composition.credentialRedactor,
      inject: [COMPOSITION],
    },
    NotificationDeliveryService,
    CredentialRedactionService,
  ],
})
export class NotificationsModule {}
