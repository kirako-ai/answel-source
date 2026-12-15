import {
  DEFAULT_WIDGET_LANGUAGE,
  WIDGET_LANGUAGES,
  toWidgetLanguage,
  type WidgetLanguage,
} from "./widgetLanguage";

export const EMAIL_CAMPAIGN_LANGUAGES = WIDGET_LANGUAGES;
export type EmailCampaignLanguage = WidgetLanguage;

export const EMAIL_LANGUAGE_LABELS: Record<EmailCampaignLanguage, string> = {
  en: "English",
  fr: "Français",
  es: "Español",
  de: "Deutsch",
};

export interface EmailFooterCopy {
  /** Template containing `{workspace}`. */
  receivedFrom: string;
  unsubscribe: string;
}

const FOOTER_COPY: Record<EmailCampaignLanguage, EmailFooterCopy> = {
  en: {
    receivedFrom: "You received this e-mail from {workspace}.",
    unsubscribe: "Unsubscribe",
  },
  fr: {
    receivedFrom: "Vous avez reçu cet e-mail de {workspace}.",
    unsubscribe: "Se désinscrire",
  },
  es: {
    receivedFrom: "Has recibido este correo de {workspace}.",
    unsubscribe: "Darse de baja",
  },
  de: {
    receivedFrom: "Sie haben diese E-Mail von {workspace} erhalten.",
    unsubscribe: "Abmelden",
  },
};

export interface UnsubscribePageCopy {
  title: string;
  confirmHeading: string;
  /** Template containing `{workspace}`. */
  confirmBody: string;
  confirmButton: string;
  doneHeading: string;
  /** Template containing `{workspace}`. */
  doneBody: string;
  invalidHeading: string;
  invalidBody: string;
}

const UNSUBSCRIBE_PAGE_COPY: Record<EmailCampaignLanguage, UnsubscribePageCopy> = {
  en: {
    title: "Unsubscribe",
    confirmHeading: "Unsubscribe",
    confirmBody: "Stop receiving e-mails from {workspace}?",
    confirmButton: "Unsubscribe",
    doneHeading: "You are unsubscribed",
    doneBody: "You will no longer receive e-mails from {workspace}.",
    invalidHeading: "Link not valid",
    invalidBody: "This unsubscribe link is not valid.",
  },
  fr: {
    title: "Se désinscrire",
    confirmHeading: "Se désinscrire",
    confirmBody: "Ne plus recevoir d'e-mails de {workspace} ?",
    confirmButton: "Se désinscrire",
    doneHeading: "Vous êtes désinscrit",
    doneBody: "Vous ne recevrez plus d'e-mails de {workspace}.",
    invalidHeading: "Lien invalide",
    invalidBody: "Ce lien de désinscription n'est pas valide.",
  },
  es: {
    title: "Darse de baja",
    confirmHeading: "Darse de baja",
    confirmBody: "¿Dejar de recibir correos de {workspace}?",
    confirmButton: "Darse de baja",
    doneHeading: "Te has dado de baja",
    doneBody: "Ya no recibirás correos de {workspace}.",
    invalidHeading: "Enlace no válido",
    invalidBody: "Este enlace de baja no es válido.",
  },
  de: {
    title: "Abmelden",
    confirmHeading: "Abmelden",
    confirmBody: "Keine E-Mails mehr von {workspace} erhalten?",
    confirmButton: "Abmelden",
    doneHeading: "Sie wurden abgemeldet",
    doneBody: "Sie erhalten keine E-Mails mehr von {workspace}.",
    invalidHeading: "Ungültiger Link",
    invalidBody: "Dieser Abmeldelink ist ungültig.",
  },
};

export function getEmailFooterCopy(language: EmailCampaignLanguage): EmailFooterCopy {
  return FOOTER_COPY[language];
}

export function getUnsubscribePageCopy(language: EmailCampaignLanguage): UnsubscribePageCopy {
  return UNSUBSCRIBE_PAGE_COPY[language];
}

const NAMED_HTML_ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  eacute: "é",
  egrave: "è",
  ecirc: "ê",
  euml: "ë",
  agrave: "à",
  acirc: "â",
  auml: "ä",
  ccedil: "ç",
  icirc: "î",
  iuml: "ï",
  iacute: "í",
  ocirc: "ô",
  ouml: "ö",
  oacute: "ó",
  ugrave: "ù",
  ucirc: "û",
  uuml: "ü",
  uacute: "ú",
  ntilde: "ñ",
  szlig: "ß",
  oelig: "œ",
  aacute: "á",
};

function stripHtmlAndVariables(input: string): string {
  return input
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/\{\{[^}]*\}\}/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&([a-z]+);/gi, (match, name: string) => NAMED_HTML_ENTITIES[name.toLowerCase()] ?? match)
    .replace(/&#(\d+);/g, (_match, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : " ";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : " ";
    });
}

const STOPWORDS: Record<EmailCampaignLanguage, ReadonlySet<string>> = {
  en: new Set([
    "the",
    "and",
    "for",
    "with",
    "your",
    "our",
    "you",
    "from",
    "this",
    "that",
    "have",
    "has",
    "are",
    "was",
    "will",
    "can",
    "not",
    "but",
    "all",
    "hello",
    "thanks",
    "thank",
    "please",
    "welcome",
    "new",
    "here",
    "click",
    "account",
    "update",
    "best",
    "regards",
    "team",
    "we",
    "they",
    "their",
    "about",
    "more",
  ]),
  fr: new Set([
    "bonjour",
    "bonsoir",
    "salut",
    "merci",
    "votre",
    "vos",
    "notre",
    "nos",
    "vous",
    "nous",
    "pour",
    "avec",
    "dans",
    "sur",
    "une",
    "des",
    "les",
    "est",
    "sont",
    "mais",
    "plus",
    "tout",
    "tous",
    "cette",
    "aux",
    "par",
    "pas",
    "qui",
    "que",
    "bienvenue",
    "équipe",
    "nouveau",
    "nouvelle",
    "nouvelles",
    "voici",
    "cordialement",
    "être",
    "avoir",
    "découvrez",
    "cliquez",
    "ici",
    "compte",
    "abonnement",
    "désinscrire",
    "aujourd",
    "hui",
    "très",
    "chez",
  ]),
  es: new Set([
    "hola",
    "gracias",
    "para",
    "con",
    "por",
    "una",
    "unos",
    "unas",
    "los",
    "las",
    "del",
    "que",
    "como",
    "cómo",
    "más",
    "pero",
    "todo",
    "todos",
    "esta",
    "este",
    "estos",
    "estas",
    "nuestro",
    "nuestra",
    "vuestro",
    "tus",
    "sus",
    "bienvenido",
    "bienvenida",
    "equipo",
    "nuevo",
    "nueva",
    "aquí",
    "cuenta",
    "saludos",
    "desde",
    "sobre",
    "entre",
    "también",
    "puedes",
    "hacer",
    "haz",
    "clic",
    "hola",
    "buenos",
    "días",
    "tardes",
  ]),
  de: new Set([
    "hallo",
    "guten",
    "danke",
    "vielen",
    "bitte",
    "und",
    "der",
    "die",
    "das",
    "den",
    "dem",
    "ein",
    "eine",
    "einen",
    "einer",
    "für",
    "mit",
    "von",
    "auf",
    "aus",
    "bei",
    "nach",
    "über",
    "wir",
    "sie",
    "ihr",
    "ihre",
    "ihren",
    "ihrem",
    "unser",
    "unsere",
    "nicht",
    "auch",
    "noch",
    "oder",
    "aber",
    "wenn",
    "willkommen",
    "neu",
    "neue",
    "neuen",
    "hier",
    "konto",
    "grüße",
    "grüßen",
    "freundlichen",
    "klicken",
    "jetzt",
  ]),
};

/**
 * Lightweight language detection for campaign/series e-mail footers across the four supported
 * languages (`en`, `fr`, `es`, `de`). Defaults to English when uncertain or tied.
 */
export function detectEmailLanguage(
  ...texts: Array<string | null | undefined>
): EmailCampaignLanguage {
  const plain = stripHtmlAndVariables(texts.filter(Boolean).join(" ")).toLowerCase();
  if (!plain.trim()) {
    return DEFAULT_WIDGET_LANGUAGE;
  }

  const scores: Record<EmailCampaignLanguage, number> = {
    en: 0,
    fr: 0,
    es: 0,
    de: 0,
  };

  // Word-level stopword scoring (highest signal)
  const words = plain.match(/[\p{L}]+/gu) ?? [];
  for (const word of words) {
    for (const lang of EMAIL_CAMPAIGN_LANGUAGES) {
      if (STOPWORDS[lang].has(word)) {
        scores[lang] += 2;
      }
    }
  }

  // French elisions ("l'équipe", "d'un", "qu'il", "c'est", "n'est")
  const frElisions = plain.match(/\b(?:l|d|n|s|c|j|qu)['’][\p{L}]/gu);
  if (frElisions) {
    scores.fr += frElisions.length * 2;
  }

  // Distinct script/punctuation cues as tie-breakers
  if (/[¿¡ñ]/u.test(plain)) {
    scores.es += 3;
  }
  if (/[ßäöü]/u.test(plain)) {
    scores.de += 3;
  }
  if (/[çœèêàùîô]/u.test(plain)) {
    scores.fr += 2;
  }
  if (/é/u.test(plain)) {
    scores.fr += 1;
  }

  let best: EmailCampaignLanguage = DEFAULT_WIDGET_LANGUAGE;
  let bestScore = scores.en;
  let tied = false;

  for (const lang of ["fr", "es", "de"] as const) {
    if (scores[lang] > bestScore) {
      best = lang;
      bestScore = scores[lang];
      tied = false;
    } else if (scores[lang] === bestScore && bestScore > 0) {
      tied = true;
    }
  }

  if (bestScore === 0 || tied) {
    return DEFAULT_WIDGET_LANGUAGE;
  }
  return best;
}

/** Explicit campaign language when set, otherwise detected from the subject and content. */
export function resolveEmailLanguage(
  explicitLanguage: string | null | undefined,
  ...texts: Array<string | null | undefined>
): EmailCampaignLanguage {
  return toWidgetLanguage(explicitLanguage) ?? detectEmailLanguage(...texts);
}
