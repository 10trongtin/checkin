-- BT-32: Allow event-level test emails to log into email_logs without requiring a registration row
ALTER TABLE "email_logs" ALTER COLUMN "registrationId" DROP NOT NULL;
