import { Module } from "@nestjs/common";
import type { Composition } from "../composition";
import { CompositionModule } from "../composition.module";
import { COMPOSITION } from "../tokens";
import { NotificationDeliveryService } from "./notification-delivery.service";
import { NOTIFICATION_DISPATCHER } from "./tokens";

@Module({
  imports: [CompositionModule],
  providers: [
    {
      provide: NOTIFICATION_DISPATCHER,
      useFactory: (composition: Composition) => composition.notifications,
      inject: [COMPOSITION],
    },
    NotificationDeliveryService,
  ],
})
export class NotificationsModule {}
