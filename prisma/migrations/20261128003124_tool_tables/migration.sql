-- Tool tables outside the ERD: test mailbox, audit log, error log.
-- They support testing and operations only; no business table refers to them.

-- CreateTable
CREATE TABLE "tool_mail" (
    "mail_id" SERIAL NOT NULL,
    "sent_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "to_address" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "html" TEXT NOT NULL,
    "text" TEXT,
    "tag" TEXT,
    "transport" TEXT NOT NULL,

    CONSTRAINT "tool_mail_pkey" PRIMARY KEY ("mail_id")
);

-- CreateTable
CREATE TABLE "tool_audit_log" (
    "audit_id" SERIAL NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "event" TEXT NOT NULL,
    "actor_role" TEXT NOT NULL,
    "actor_id" INTEGER,
    "actor_email" TEXT,
    "ip" TEXT,
    "target_type" TEXT,
    "target_id" TEXT,
    "before" JSONB,
    "after" JSONB,
    "meta" JSONB,

    CONSTRAINT "tool_audit_log_pkey" PRIMARY KEY ("audit_id")
);

-- CreateTable
CREATE TABLE "tool_error_log" (
    "error_id" SERIAL NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "scope" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "stack" TEXT,
    "extra" JSONB,

    CONSTRAINT "tool_error_log_pkey" PRIMARY KEY ("error_id")
);

-- CreateIndex
CREATE INDEX "tool_mail_sent_at_idx" ON "tool_mail"("sent_at");

-- CreateIndex
CREATE INDEX "tool_mail_to_address_sent_at_idx" ON "tool_mail"("to_address", "sent_at");

-- CreateIndex
CREATE INDEX "tool_audit_log_at_idx" ON "tool_audit_log"("at");

-- CreateIndex
CREATE INDEX "tool_audit_log_event_at_idx" ON "tool_audit_log"("event", "at");

-- CreateIndex
CREATE INDEX "tool_error_log_at_idx" ON "tool_error_log"("at");
