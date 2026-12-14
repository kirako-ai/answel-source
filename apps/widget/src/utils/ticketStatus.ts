import type { MessageKey, Translate } from "../i18n";

const TICKET_STATUS_KEYS: Record<string, MessageKey> = {
  submitted: "ticket.status.submitted",
  in_progress: "ticket.status.in_progress",
  waiting_on_customer: "ticket.status.waiting_on_customer",
  resolved: "ticket.status.resolved",
};

export function getTicketStatusLabel(status: string, t: Translate): string {
  const key = TICKET_STATUS_KEYS[status];
  return key ? t(key) : status;
}
