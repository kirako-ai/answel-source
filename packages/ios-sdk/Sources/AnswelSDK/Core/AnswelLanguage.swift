import Foundation

/// The four languages of the answel widget and SDKs (#22).
public enum AnswelLanguage: String, CaseIterable {
    case en, fr, es, de

    /// "fr-FR", "fr_CA" or "FR" give `.fr`; an unknown language gives nil.
    init?(tag: String?) {
        guard let tag = tag?.trimmingCharacters(in: .whitespaces), !tag.isEmpty else { return nil }
        let primary = tag.split(whereSeparator: { $0 == "-" || $0 == "_" }).first.map(String.init) ?? tag
        self.init(rawValue: primary.lowercased())
    }

    /// Same rule as the widget: the forced language, else the first device language the workspace
    /// enabled, else the workspace default, else English.
    static func resolve(
        forced: String?,
        deviceLanguages: [String],
        supportedLanguages: [String]?,
        defaultLanguage: String?
    ) -> AnswelLanguage {
        if let forced = AnswelLanguage(tag: forced) {
            return forced
        }
        let supported = Set((supportedLanguages ?? []).compactMap { AnswelLanguage(tag: $0) })
        for tag in deviceLanguages {
            if let language = AnswelLanguage(tag: tag), supported.contains(language) {
                return language
            }
        }
        return AnswelLanguage(tag: defaultLanguage) ?? .en
    }
}

/// Texts of the SDK screens, in the four languages.
struct AnswelStrings {
    let language: AnswelLanguage

    private func pick(_ en: String, _ fr: String, _ es: String, _ de: String) -> String {
        switch language {
        case .en: return en
        case .fr: return fr
        case .es: return es
        case .de: return de
        }
    }

    var messages: String { pick("Messages", "Messages", "Mensajes", "Nachrichten") }
    var help: String { pick("Help", "Aide", "Ayuda", "Hilfe") }
    var tickets: String { pick("Tickets", "Tickets", "Tickets", "Tickets") }
    var done: String { pick("Done", "Fermer", "Cerrar", "Fertig") }
    var retry: String { pick("Retry", "Réessayer", "Reintentar", "Erneut versuchen") }
    var somethingWentWrong: String {
        pick("Something went wrong.", "Une erreur est survenue.", "Algo salió mal.", "Etwas ist schiefgelaufen.")
    }
    var newConversation: String { pick("New conversation", "Nouvelle conversation", "Nueva conversación", "Neue Unterhaltung") }
    var noConversations: String {
        pick("No conversations yet", "Aucune conversation", "Aún no hay conversaciones", "Noch keine Unterhaltungen")
    }
    var startConversationHint: String {
        pick(
            "Send us a message, we'll get back to you as soon as possible.",
            "Envoyez-nous un message, nous vous répondrons au plus vite.",
            "Envíanos un mensaje, te responderemos lo antes posible.",
            "Schreiben Sie uns, wir antworten so schnell wie möglich."
        )
    }
    var conversation: String { pick("Conversation", "Conversation", "Conversación", "Unterhaltung") }
    var typeMessage: String { pick("Type a message...", "Écrivez un message...", "Escribe un mensaje...", "Nachricht schreiben...") }
    var send: String { pick("Send", "Envoyer", "Enviar", "Senden") }
    var conversationClosed: String {
        pick("This conversation is closed.", "Cette conversation est terminée.", "Esta conversación está cerrada.", "Diese Unterhaltung ist geschlossen.")
    }
    var typing: String { pick("Typing...", "En train d'écrire...", "Escribiendo...", "Schreibt...") }
    var searchArticles: String { pick("Search articles", "Rechercher un article", "Buscar artículos", "Artikel suchen") }
    var noArticles: String { pick("No articles yet", "Aucun article", "Aún no hay artículos", "Noch keine Artikel") }
    var noResults: String { pick("No results", "Aucun résultat", "Sin resultados", "Keine Ergebnisse") }
    var noTickets: String { pick("No tickets yet", "Aucun ticket", "Aún no hay tickets", "Noch keine Tickets") }
    var newTicket: String { pick("New ticket", "Nouveau ticket", "Nuevo ticket", "Neues Ticket") }
    var subject: String { pick("Subject", "Objet", "Asunto", "Betreff") }
    var description: String { pick("Description", "Description", "Descripción", "Beschreibung") }
    var create: String { pick("Create", "Créer", "Crear", "Erstellen") }
    var cancel: String { pick("Cancel", "Annuler", "Cancelar", "Abbrechen") }
    var reply: String { pick("Reply...", "Répondre...", "Responder...", "Antworten...") }
    var close: String { pick("Close", "Fermer", "Cerrar", "Schließen") }
    var aiBadge: String { pick("AI", "IA", "IA", "KI") }

    func ticketStatus(_ status: String) -> String {
        switch status {
        case "submitted": return pick("Submitted", "Envoyé", "Enviado", "Eingereicht")
        case "in_progress": return pick("In progress", "En cours", "En curso", "In Bearbeitung")
        case "waiting_on_customer": return pick("Waiting on you", "En attente de votre réponse", "Esperando tu respuesta", "Wartet auf Sie")
        case "resolved": return pick("Resolved", "Résolu", "Resuelto", "Gelöst")
        default: return status
        }
    }

    // Same wording as `packages/types/src/ticketVisitorCopy.ts` (#223).

    func ticketSubject(_ ticket: TicketData) -> String {
        guard ticket.defaultSubject == true else { return ticket.subject }
        return pick("Ticket from conversation", "Ticket issu de la conversation", "Ticket de la conversación", "Ticket aus dem Gespräch")
    }

    func ticketComment(_ comment: TicketCommentData) -> String {
        guard comment.systemEvent == "resolved" else { return comment.content }
        let template = pick("Ticket resolved: {summary}", "Ticket résolu : {summary}", "Ticket resuelto: {summary}", "Ticket gelöst: {summary}")
        return template.replacingOccurrences(of: "{summary}", with: comment.content)
    }
}
