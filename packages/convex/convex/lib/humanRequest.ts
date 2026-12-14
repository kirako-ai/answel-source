// Explicit request to talk to a human, in the languages of the widget: English, French,
// Spanish and German (#289). A phrase list on the visitor's message: free, instant and testable.
// A noun followed by "AI", "bot" or "virtual" is not a person ("talk to an agent AI").
const NOT_AI = String.raw`(?!\s+(?:de\s+)?(?:ia|ai|ki|bot|virtual|virtuel|virtuelle|virtuell|artificial|artificiel|artificielle|intelligent|inteligente|inteligencia|autonome|autonomo)\b)`;

const GERMAN_PERSON = String.raw`(?:menschen|mensch|person|mitarbeiter(?:in|n)?|berater(?:in)?|agent(?:en|in)?|kundenservice|kundendienst|kundensupport|support|jemand(?:em|en)?|kolleg(?:e|en|in)|vertreter(?:in)?|ansprechpartner(?:in)?)`;
const GERMAN_ADJECTIVE = String.raw`(?:(?:echten|echter|richtigen|realen|menschlichen|lebenden)\s+)?`;
const GERMAN_PERSON_PHRASE = String.raw`(?:mit\s+(?:(?:einem|einer|dem|der|ihrem|ihrer)\s+)?|an\s+(?:einen|eine|den|die)\s+|zu\s+(?:einem|einer)\s+)${GERMAN_ADJECTIVE}${GERMAN_PERSON}\b${NOT_AI}`;

const HUMAN_REQUEST_PATTERNS: RegExp[] = [
  // English
  new RegExp(
    String.raw`\b(?:talk|speak|chat|connect|transfer|escalat|reach|contact|call|put)\w*(?:\s+(?:me|us))?(?:\s+through)?(?:\s+(?:to|with))?\s+(?:a\s+|an\s+|the\s+|some\s+)?(?:(?:real|live|actual|human)\s+)?(?:human|person|people|someone|somebody|representative|agent|operator|employee|colleague|team\s+member)\b${NOT_AI}`
  ),
  /\b(?:real|live|actual)\s+(?:person|human|agent)\b/,
  /\bhuman\s+(?:agent|support|being|operator|representative|help|assistance)\b/,
  /\b(?:want|need|give\s+me|get\s+me|d\s+like)\s+(?:a\s+|an\s+)?(?:human|real\s+person|person|live\s+agent)\b/,
  /\bcustomer\s+service\b/,
  /\brepresentative\b/,
  // French
  new RegExp(
    String.raw`\b(?:parl|discut|echang|joind|contact|appel|pass|transfer|mett|mis|relie|redirig)\w*(?:\s+(?:me|moi|nous))?(?:\s+en\s+(?:relation|contact))?(?:\s+(?:a|avec))?\s+(?:un\s+|une\s+|le\s+|la\s+|l\s+)?(?:(?:vrai|vraie|veritable|reel|reelle)\s+)?(?:humain|humaine|personne|quelqu\s+un|conseiller|conseillere|agent|operateur|operatrice|representant|representante|responsable|collaborateur|collaboratrice|equipe|service\s+client)\b${NOT_AI}`
  ),
  /\b(?:veux|voudrais|souhaite\w*|besoin\s+d)\s+(?:un\s+|une\s+)?(?:(?:vrai|vraie)\s+)?(?:humain|personne|conseiller|quelqu\s+un)\b/,
  /\b(?:vrai|vraie|veritable)\s+(?:humain|personne)\b/,
  /\bagent\s+humain\b/,
  /\b(?:service|support)\s+client\b/,
  // Spanish
  new RegExp(
    String.raw`\b(?:habl|conversar|comunic|contact|llam|pas|transfer|pon|conect)\w*(?:\s+(?:me|nos))?(?:\s+en\s+contacto)?(?:\s+(?:con|a))?\s+(?:un\s+|una\s+|el\s+|la\s+|algun\s+|alguna\s+)?(?:(?:verdadero|verdadera|real)\s+)?(?:humano|humana|persona|alguien|agente|asesor|asesora|operador|operadora|representante|empleado|empleada|companero|companera|equipo|atencion\s+al\s+cliente|servicio\s+al\s+cliente)\b${NOT_AI}`
  ),
  /\b(?:quiero|necesito|quisiera)\s+(?:un\s+|una\s+)?(?:humano|persona|asesor|agente\s+humano)\b/,
  /\bpersona\s+(?:real|de\s+verdad)\b/,
  /\bhumano\s+real\b/,
  /\bagente\s+humano\b/,
  /\b(?:servicio|atencion)\s+(?:al\s+)?cliente\b/,
  // German: the person comes before or after the verb
  new RegExp(
    String.raw`\b(?:sprech|sprich|red|chatt|verbind|verbunden|leit|kontaktier|erreich|telefonier)\w*(?:\s+\w+){0,2}?\s+${GERMAN_PERSON_PHRASE}`
  ),
  new RegExp(
    String.raw`${GERMAN_PERSON_PHRASE}(?:\s+\w+){0,2}\s+(?:sprechen|reden|chatten|telefonieren|verbinden|verbunden|kontaktieren|schreiben|austauschen)\b`
  ),
  /\b(?:mochte|will|brauche|wunsche)\w*\s+(?:einen|eine)\s+(?:(?:echten|richtigen)\s+)?(?:menschen|mitarbeiter(?:in)?|person|berater(?:in)?)\b/,
  /\b(?:echte[rn]?|richtige[rn]?|reale[rn]?)\s+(?:mensch|menschen|person)\b/,
  /\bmenschlich\w*\s+(?:mitarbeiter\w*|agent\w*|support|kundenservice)\b/,
  /\bkunden(?:service|dienst)\b/,
];

// Lowercase, no accents, apostrophes and hyphens as spaces: "J'veux parler à quelqu'un" and
// "Ich möchte mit einem Menschen sprechen" reach the patterns the same way as plain text.
export const normalizeForMatching = (text: string): string =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ß/g, "ss")
    .replace(/['’`´-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export const isExplicitHumanRequest = (text: string): boolean => {
  const normalized = normalizeForMatching(text);
  return HUMAN_REQUEST_PATTERNS.some((pattern) => pattern.test(normalized));
};

// Phrase lists for the other hand-off signals, in the four widget languages (#302). Written
// naturally (accents, apostrophes): they go through the same normalization as the text. A phrase
// matches whole words; a trailing "*" makes it a stem ("rembours*" matches "remboursé").
const phrasesToRegExp = (phrases: readonly string[]): RegExp =>
  new RegExp(
    phrases
      .map((phrase) => {
        const stem = phrase.endsWith("*");
        const escaped = normalizeForMatching(stem ? phrase.slice(0, -1) : phrase).replace(
          /[.*+?^${}()|[\]\\]/g,
          "\\$&"
        );
        return String.raw`\b${escaped}${stem ? "" : String.raw`\b`}`;
      })
      .join("|")
  );

// Billing: sensitive for a customer, an ordinary pre-sales question for a prospect (#18)
const BILLING_TOPIC = phrasesToRegExp(["billing", "facturation", "facturacion", "abrechnung"]);

// Refunds, cancellation, account deletion, complaints and legal matters always go to a human
const SENSITIVE_TOPIC = phrasesToRegExp([
  "refund*",
  "cancel subscription",
  "cancel my subscription",
  "delete account",
  "delete my account",
  "complaint*",
  "legal",
  "lawsuit*",
  "rembours*",
  "résilier",
  "résiliation*",
  "annuler mon abonnement",
  "annuler l'abonnement",
  "supprimer mon compte",
  "supprimer le compte",
  "réclamation*",
  "plainte*",
  "juridique*",
  "avocat*",
  "en justice",
  "tribunal",
  "reembols*",
  "cancelar mi suscripción",
  "cancelar la suscripción",
  "eliminar mi cuenta",
  "borrar mi cuenta",
  "reclamación",
  "reclamaciones",
  "queja*",
  "abogado*",
  "demanda judicial",
  "rückerstattung*",
  "erstattung*",
  "geld zurück",
  "abo kündigen",
  "abonnement kündigen",
  "kündigung*",
  "konto löschen",
  "mein konto löschen",
  "beschwerde*",
  "reklamation*",
  "rechtlich*",
  "anwalt",
  "anwälte",
  "verklagen",
  "vor gericht",
]);

// The AI's answer offers a person
const OFFERS_HUMAN = phrasesToRegExp([
  "let me connect you",
  "human agent",
  "talk to a human",
  "speak to a human",
  "mettre en relation",
  "mets en relation",
  "agent humain",
  "membre de l'équipe",
  "membre de notre équipe",
  "poner en contacto",
  "ponerle en contacto",
  "ponerte en contacto",
  "agente humano",
  "menschlich*",
  "verbinde sie",
]);

// The AI's answer says it cannot answer
const CANNOT_ANSWER = phrasesToRegExp([
  "i don't have enough information",
  "i do not have enough information",
  "i cannot find",
  "i can't find",
  "i'm not sure",
  "i am not sure",
  "i don't know",
  "i do not know",
  "je n'ai pas assez d'information*",
  "je n'ai pas d'information*",
  "je ne dispose pas d'information*",
  "je ne trouve pas",
  "je ne suis pas sûr*",
  "je ne sais pas",
  "no tengo suficiente información",
  "no tengo información",
  "no dispongo de información",
  "no encuentro",
  "no estoy seguro",
  "no estoy segura",
  "no lo sé",
  "nicht genug informationen",
  "keine informationen",
  "ich finde keine*",
  "ich bin nicht sicher",
  "ich weiß nicht",
  "ich weiß es nicht",
]);

/** Refund, cancellation, account deletion, complaint or legal matter (and billing, unless pre-sales). */
export const isSensitiveTopic = (text: string, presales = false): boolean => {
  const normalized = normalizeForMatching(text);
  return SENSITIVE_TOPIC.test(normalized) || (!presales && BILLING_TOPIC.test(normalized));
};

/** The AI's answer says it cannot help and offers to bring in a person. */
export const answerOffersHumanInsteadOfAnswering = (response: string): boolean => {
  const normalized = normalizeForMatching(response);
  return OFFERS_HUMAN.test(normalized) && CANNOT_ANSWER.test(normalized);
};

/** The AI's answer admits uncertainty. */
export const answerIsUncertain = (response: string): boolean =>
  CANNOT_ANSWER.test(normalizeForMatching(response));
