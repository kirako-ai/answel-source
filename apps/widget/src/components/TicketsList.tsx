import type { Id } from "@answel/convex/dataModel";
import { toWidgetLanguage } from "@answel/types";
import { Ticket } from "../icons";
import { formatTime } from "../utils/format";
import { getTicketStatusLabel, getTicketStatusVariant } from "../utils/ticketStatus";
import { translate, useT, useWidgetLanguage } from "../i18n";
import { Badge, Card, Row } from "./ui";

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
        <Card>
          {tickets.map((ticket) => (
            <Row
              key={ticket._id}
              className="answel-ticket-item"
              leading={
                <span className="answel-tile">
                  <Ticket size={16} />
                </span>
              }
              title={
                ticket.defaultSubject
                  ? translate(
                      toWidgetLanguage(ticket.visitorLanguage) ?? language,
                      "ticket.defaultSubject"
                    )
                  : ticket.subject
              }
              description={formatTime(ticket.createdAt, language)}
              descriptionAsLabel
              trailing={
                <Badge
                  variant={getTicketStatusVariant(ticket.status)}
                  className={`answel-ticket-status answel-ticket-status-${ticket.status}`}
                >
                  {getTicketStatusLabel(ticket.status, t)}
                </Badge>
              }
              onClick={() => onSelectTicket(ticket._id)}
            />
          ))}
        </Card>
      ) : (
        <div className="answel-empty-list answel-list-empty">
          <span className="answel-tile">
            <Ticket size={16} />
          </span>
          <h3>{t("tickets.emptyTitle")}</h3>
          <p>{t("tickets.emptyBody")}</p>
        </div>
      )}
    </div>
  );
}
