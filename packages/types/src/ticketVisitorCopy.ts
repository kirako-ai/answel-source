import type { WidgetLanguage } from "./widgetLanguage";

// Fixed ticket texts the visitor reads, in the four widget languages (#22, #223).
// The same wording as the web widget: a default subject and a resolution comment are
// not stored translated; each client (and the push notification) words them here.

const DEFAULT_SUBJECT: Record<WidgetLanguage, string> = {
  en: "Ticket from conversation",
  fr: "Ticket issu de la conversation",
  es: "Ticket de la conversación",
  de: "Ticket aus dem Gespräch",
};

const RESOLVED_COMMENT: Record<WidgetLanguage, string> = {
  en: "Ticket resolved: {summary}",
  fr: "Ticket résolu : {summary}",
  es: "Ticket resuelto: {summary}",
  de: "Ticket gelöst: {summary}",
};

const UPDATE_TITLE: Record<WidgetLanguage, string> = {
  en: "Ticket update",
  fr: "Mise à jour du ticket",
  es: "Actualización del ticket",
  de: "Aktualisierung des Tickets",
};

const RESOLVED_TITLE: Record<WidgetLanguage, string> = {
  en: "Ticket resolved",
  fr: "Ticket résolu",
  es: "Ticket resuelto",
  de: "Ticket gelöst",
};

const RESOLVED_BODY: Record<WidgetLanguage, string> = {
  en: 'Your ticket "{subject}" was resolved.',
  fr: "Votre ticket « {subject} » a été résolu.",
  es: 'Tu ticket "{subject}" se ha resuelto.',
  de: 'Ihr Ticket "{subject}" wurde gelöst.',
};

function fill(template: string, params: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? params[name] : match
  );
}

/** Subject shown to the visitor: the client's own words, or the default title in their language. */
export function ticketSubjectForVisitor(
  ticket: { subject: string; defaultSubject?: boolean },
  language: WidgetLanguage
): string {
  return ticket.defaultSubject ? DEFAULT_SUBJECT[language] : ticket.subject;
}

/** Comment shown to the visitor. A resolution is worded around the summary, like the widget. */
export function ticketCommentTextForVisitor(
  comment: { content: string; systemEvent?: "resolved" },
  language: WidgetLanguage
): string {
  if (comment.systemEvent !== "resolved") return comment.content;
  return fill(RESOLVED_COMMENT[language], { summary: comment.content });
}

/** Push title when a ticket changes or receives a reply. */
export function ticketUpdateNotificationTitle(language: WidgetLanguage): string {
  return UPDATE_TITLE[language];
}

/** Push title when a ticket is resolved. */
export function ticketResolvedNotificationTitle(language: WidgetLanguage): string {
  return RESOLVED_TITLE[language];
}

/** Push body when a ticket is resolved without a summary. `{subject}` is already translated. */
export function ticketResolvedNotificationBody(language: WidgetLanguage, subject: string): string {
  return fill(RESOLVED_BODY[language], { subject });
}
