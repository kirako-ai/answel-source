/*
 * Competitor prices shown on /compare. Each figure was read on the vendor's own pricing page on
 * the date below. Before changing a figure, read the page again and update the date. A figure
 * that cannot be found on the vendor's page is not shown.
 */
export const comparedOn = "December 13, 2026";

export interface Competitor {
  name: string;
  pricingUrl: string;
  basis: string;
  entry: string;
  aiAgent: string;
  helpCenter: string;
  toursAndSurveys: string;
  freeTrial: string;
  note: string;
}

export const competitors: Competitor[] = [
  {
    name: "Intercom",
    pricingUrl: "https://www.intercom.com/pricing",
    basis: "Per seat",
    entry:
      "Essential: $29 per seat/month, billed annually ($19 for new customers). Advanced: $85. Expert: $132.",
    aiAgent: "Fin AI Agent: $0.99 per outcome, on every plan.",
    helpCenter: "Included from Essential.",
    toursAndSurveys:
      "Proactive Support Plus add-on, from $99 per workspace/month (product tours, checklists, surveys, series).",
    freeTrial: "14 days, no card.",
    note: "Monthly seat prices are not shown on the pricing page. Bulk emails are charged per email sent.",
  },
  {
    name: "Crisp",
    pricingUrl: "https://crisp.chat/en/pricing/",
    basis: "Per workspace",
    entry:
      "Mini: $45/month (4 seats). Essentials: $95/month (10 seats). Plus: $295/month (20 seats). Extra seat: $10/month.",
    aiAgent: "AI credits included: $5 (Mini), $25 (Essentials), $75 (Plus).",
    helpCenter: "Knowledge base from Essentials.",
    toursAndSurveys: "Not listed on the pricing page.",
    freeTrial: "14 days. A free plan with 2 seats.",
    note: "VAT excluded. Ticketing is listed on Plus.",
  },
  {
    name: "Chatwoot",
    pricingUrl: "https://www.chatwoot.com/pricing",
    basis: "Per agent",
    entry: "Startups: $19 per agent/month. Business: $39. Enterprise: $99.",
    aiAgent:
      "Captain AI: 300 credits (Startups), 500 (Business), 800 (Enterprise), then $20 per 1,000 credits.",
    helpCenter: "Included from Startups.",
    toursAndSurveys: "Not listed on the pricing page.",
    freeTrial: "15 days. A free plan for up to 2 agents.",
    note: "Open source and self-hostable: the Community Edition is free.",
  },
];

/*
 * Lowest paid plan of each vendor for a team of three, before AI overage, from the figures above
 * (read again on December 28, 2026, unchanged). Shown on the home page. Intercom is the list price
 * for seats billed annually, not its temporary price for new customers, which the note states.
 */
export const teamOfThree: { name: string; month: number; detail: string }[] = [
  {
    name: "Chatwoot",
    month: 57,
    detail: "Startups, 3 agents at $19. 300 AI credits a month.",
  },
  {
    name: "Intercom",
    month: 87,
    detail: "Essential, 3 seats at $29 billed annually. AI at $0.99 per outcome.",
  },
  {
    name: "Crisp",
    month: 95,
    detail: "Essentials, the first plan with a knowledge base. $25 of AI credits.",
  },
];
