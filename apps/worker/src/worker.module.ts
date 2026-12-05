import { Module } from "@nestjs/common";
import { ScheduleModule } from "@nestjs/schedule";
import { BusinessDayModule } from "./business-day/business-day.module";
import { DataExportModule } from "./export/data-export.module";
import { FilesModule } from "./files/files.module";
import { GuardianAlertsModule } from "./guardian-alerts/guardian-alerts.module";
import { ResidentOverdueAlertsModule } from "./resident-overdue-alerts/resident-overdue-alerts.module";
import { HeartbeatModule } from "./heartbeat/heartbeat.module";
import { ImportsModule } from "./imports/imports.module";
import { MaintenanceModule } from "./maintenance/maintenance.module";
import { NotificationsModule } from "./notifications/notifications.module";
import { OutboxModule } from "./outbox/outbox.module";
import { PaymentPlansModule } from "./payment-plans/payment-plans.module";
import { WebhookDeliveryModule } from "./webhooks/webhook-delivery.module";

/** Scheduling, and the job modules. Nothing else belongs at this level. */
@Module({
  imports: [
    ScheduleModule.forRoot(),
    OutboxModule,
    BusinessDayModule,
    PaymentPlansModule,
    GuardianAlertsModule,
    ResidentOverdueAlertsModule,
    MaintenanceModule,
    DataExportModule,
    FilesModule,
    WebhookDeliveryModule,
    ImportsModule,
    HeartbeatModule,
    NotificationsModule,
  ],
})
export class WorkerModule {}
