package com.answel.sdk.ui

/** Texts of the SDK screens in the four widget languages (#22). */
internal data class AnswelStrings(
    val messages: String,
    val conversation: String,
    val close: String,
    val back: String,
    val newConversation: String,
    val noConversations: String,
    val startConversation: String,
    val typeMessage: String,
    val send: String,
    val sendFailed: String,
    val loadFailed: String,
    val support: String,
    val you: String,
    val helpCenter: String,
    val searchArticles: String,
    val noResults: String,
    val noArticles: String,
    val contactSupport: String,
    val cantFind: String,
    val article: String,
    val stillNeedHelp: String,
    val carouselNotFound: String,
    val next: String,
    val getStarted: String,
    val openChat: String,
    /** Badge of the AI agent's messages. */
    val aiBadge: String
) {
    companion object {
        private val EN = AnswelStrings(
            messages = "Messages",
            conversation = "Conversation",
            close = "Close",
            back = "Back",
            newConversation = "New conversation",
            noConversations = "No conversations yet",
            startConversation = "Start a conversation",
            typeMessage = "Type a message...",
            send = "Send",
            sendFailed = "Message not sent. Try again.",
            loadFailed = "Could not load. Try again later.",
            support = "Support",
            you = "You",
            helpCenter = "Help Center",
            searchArticles = "Search articles...",
            noResults = "No results found",
            noArticles = "No articles available",
            contactSupport = "Contact support",
            cantFind = "Can't find what you're looking for? Contact us",
            article = "Article",
            stillNeedHelp = "Still need help?",
            carouselNotFound = "Nothing to show",
            next = "Next",
            getStarted = "Get started",
            openChat = "Open chat",
            aiBadge = "AI"
        )

        private val FR = AnswelStrings(
            messages = "Messages",
            conversation = "Conversation",
            close = "Fermer",
            back = "Retour",
            newConversation = "Nouvelle conversation",
            noConversations = "Aucune conversation pour l'instant",
            startConversation = "Démarrer une conversation",
            typeMessage = "Écrivez un message...",
            send = "Envoyer",
            sendFailed = "Message non envoyé. Réessayez.",
            loadFailed = "Chargement impossible. Réessayez plus tard.",
            support = "Support",
            you = "Vous",
            helpCenter = "Centre d'aide",
            searchArticles = "Rechercher un article...",
            noResults = "Aucun résultat",
            noArticles = "Aucun article disponible",
            contactSupport = "Contacter le support",
            cantFind = "Vous ne trouvez pas ? Écrivez-nous",
            article = "Article",
            stillNeedHelp = "Besoin d'aide ?",
            carouselNotFound = "Rien à afficher",
            next = "Suivant",
            getStarted = "Commencer",
            openChat = "Ouvrir le chat",
            aiBadge = "IA"
        )

        private val ES = AnswelStrings(
            messages = "Mensajes",
            conversation = "Conversación",
            close = "Cerrar",
            back = "Atrás",
            newConversation = "Nueva conversación",
            noConversations = "Todavía no hay conversaciones",
            startConversation = "Iniciar una conversación",
            typeMessage = "Escribe un mensaje...",
            send = "Enviar",
            sendFailed = "Mensaje no enviado. Inténtalo de nuevo.",
            loadFailed = "No se pudo cargar. Inténtalo más tarde.",
            support = "Soporte",
            you = "Tú",
            helpCenter = "Centro de ayuda",
            searchArticles = "Buscar artículos...",
            noResults = "Sin resultados",
            noArticles = "No hay artículos disponibles",
            contactSupport = "Contactar con soporte",
            cantFind = "¿No encuentras lo que buscas? Escríbenos",
            article = "Artículo",
            stillNeedHelp = "¿Necesitas más ayuda?",
            carouselNotFound = "Nada que mostrar",
            next = "Siguiente",
            getStarted = "Empezar",
            openChat = "Abrir chat",
            aiBadge = "IA"
        )

        private val DE = AnswelStrings(
            messages = "Nachrichten",
            conversation = "Unterhaltung",
            close = "Schließen",
            back = "Zurück",
            newConversation = "Neue Unterhaltung",
            noConversations = "Noch keine Unterhaltungen",
            startConversation = "Unterhaltung starten",
            typeMessage = "Nachricht schreiben...",
            send = "Senden",
            sendFailed = "Nachricht nicht gesendet. Bitte erneut versuchen.",
            loadFailed = "Laden fehlgeschlagen. Bitte später erneut versuchen.",
            support = "Support",
            you = "Sie",
            helpCenter = "Hilfe-Center",
            searchArticles = "Artikel suchen...",
            noResults = "Keine Ergebnisse",
            noArticles = "Keine Artikel verfügbar",
            contactSupport = "Support kontaktieren",
            cantFind = "Nicht gefunden, was Sie suchen? Schreiben Sie uns",
            article = "Artikel",
            stillNeedHelp = "Brauchen Sie noch Hilfe?",
            carouselNotFound = "Nichts anzuzeigen",
            next = "Weiter",
            getStarted = "Los geht's",
            openChat = "Chat öffnen",
            aiBadge = "KI"
        )

        fun forLanguage(language: String): AnswelStrings = when (language) {
            "fr" -> FR
            "es" -> ES
            "de" -> DE
            else -> EN
        }
    }
}
