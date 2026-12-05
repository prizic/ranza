import { Module } from "@nestjs/common";
import type { Composition } from "../composition";
import { CompositionModule } from "../composition.module";
import { COMPOSITION } from "../tokens";
import { WEBHOOK_DELIVERY, WEBHOOK_KEY_ROTATION } from "./tokens";
import { WebhookDeliveryService } from "./webhook-delivery.service";
import { WebhookKeyRotationService } from "./webhook-key-rotation.service";

@Module({
  imports: [CompositionModule],
  providers: [
    {
      provide: WEBHOOK_DELIVERY,
      useFactory: (composition: Composition) => composition.webhooks,
      inject: [COMPOSITION],
    },
    {
      provide: WEBHOOK_KEY_ROTATION,
      useFactory: (composition: Composition) => composition.webhookKeyRotation,
      inject: [COMPOSITION],
    },
    WebhookDeliveryService,
    WebhookKeyRotationService,
  ],
})
export class WebhookDeliveryModule {}
