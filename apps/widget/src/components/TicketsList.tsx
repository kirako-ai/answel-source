import type { Id } from "@answel/convex/dataModel";
import { toWidgetLanguage } from "@answel/types";
import { Ticket } from "../icons";
import { formatTime } from "../utils/format";
import { getTicketStatusLabel } from "../utils/ticketStatus";
import { translate, useT, useWidgetLanguage } from "../i18n";

interface TicketItem {
  _id: Id<"tickets">;
  subject: string;
  defaultSubject?: boolean;
  visitorLanguage?: string;
  status: string;
  createdAt: number;
}

interface TicketsListProps {
  tickets: TicketItem[] | undefined;
  onSelectTicket: (id: Id<"tickets">) => void;
}

export function TicketsList({ tickets, onSelectTicket }: TicketsListProps) {
  const t = useT();
  const language = useWidgetLanguage();
  return (
    <div className="answel-tickets-list">
      {tickets && tickets.length > 0 ? (
        tickets.map((ticket) => (
          <button
            key={ticket._id}
            className="answel-ticket-item"
            onClick={() => onSelectTicket(ticket._id)}
          >
            <div className="answel-ticket-icon">
              <Ticket />
            </div>
            <div className="answel-ticket-content">
              <span className="answel-ticket-subject">
                {ticket.defaultSubject
                  ? translate(
                      toWidgetLanguage(ticket.visitorLanguage) ?? language,
                      "ticket.defaultSubject"
                    )
                  : ticket.subject}
              </span>
              <div className="answel-ticket-meta">
                <span className={`answel-ticket-status answel-ticket-status-${ticket.status}`}>
                  {getTicketStatusLabel(ticket.status, t)}
                </span>
                <span className="answel-ticket-time">{formatTime(ticket.createdAt, language)}</span>
              </div>
            </div>
          </button>
        ))
      ) : (
        <div className="answel-empty-list">
          <div className="answel-empty-icon">
            <Ticket />
          </div>
          <h3>{t("tickets.emptyTitle")}</h3>
          <p>{t("tickets.emptyBody")}</p>
        </div>
      )}
    </div>
  );
}
