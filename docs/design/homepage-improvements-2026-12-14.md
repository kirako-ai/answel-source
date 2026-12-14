> Liste des dix améliorations de la page d'accueil validée par Gauthier le 2026-12-14, recopiée telle quelle (en anglais). Ce qui a été fait et les écarts sont notés en fin de fichier.

# answel homepage: 10 improvements to apply (approved by Gauthier 2026-12-14)

Source: in-depth critique by Gemini Neon of the homepage merged in PR #362 (main b6f2a16), apps/site/app/(home)/page.tsx, components/site/home-interactive.tsx, components/site/home/shots.tsx, components/site/header.tsx, app/global.css, app/theme.css. Goal: eye candy at the level of Resend, Linear, Raycast, Stripe, Vercel, AgentMail, Browser Use, without hurting clarity or performance. Diagnosis: product starts at y=796px on 1440x900 (5px visible on 390x844 mobile, header 125px); the same "Mia Chen / HMAC" conversation appears in 8 of 10 visuals; mobile section uses a shrunk web capture (cut text, ⌘+K) instead of the native app; page is 12,512px desktop / 18,448px mobile with 11 identical-looking sections.

1. Product above the fold, no luminance clash in hero.
   - Header CTA "Start free trial" becomes neutral (white on dark or dark glass), cyan reserved for the single main hero CTA.
   - Compact hero stack (pt-10 md:pt-14, subtitle max 2 lines with text-balance, fix orphan "answers first."), move the mono facts row below the visual as a proof band, put the main CTA and the copyable <InstallSnippet/> on one row, demote "Read the docs" to a discreet link. Product stage should start around y=510-550px at 1440x900.
   - Remove the grey rounded tray `.home-stage` ("box in a box"): inbox capture sits on the dark background, lit from behind by a soft radial cone (e.g. radial-gradient(65% 45% at 50% 0%, rgb(92 225 230 / .16), transparent 72%)), 1px specular top edge, fade bottom with mask-image linear-gradient(to bottom,#000 62%,transparent).
   - Remove the cut phone from the hero (keep it for #mobile); move the widget off the AI answer text and use a widget capture on a dark/slate customer theme (#111317), no default blue links / violet badge.

2. Architectural light system.
   - Dark homepage background deeper (#050506), cards #0d0e10 -> #090a0b with 1px border brighter on top (top rgb(255 255 255/.11), sides .06).
   - Replace `border-y border-a-line` section separators with centered light hairlines (h-px bg-gradient-to-r from-transparent via-white/12 to-transparent), plus a faint top light beam on major sections.
   - Cursor-reactive card borders on card grids: one passive pointermove listener per grid sets --mx/--my; ::before radial-gradient(380px circle at var(--mx) var(--my), rgb(92 225 230/.18), transparent 60%) masked to a 1px border (mask-composite: exclude); disabled on touch and prefers-reduced-motion.
   - Founder price card: replace the diffuse cyan box-shadow with a directional 1px gradient border (cyan on top edge fading to white 8% at bottom) and a subtle inner light cone.
   - Grain currently imperceptible (opacity .05): make it subtly visible or drop it; avoid repeating the identical .home-glow 4 times.

3. New product asset set (demo workspace "Lumen" on answel-test, demo data only, never customer data).
   - Varied conversations and realistic relative times (2m, 14m, 1h), neutral demo account (e.g. alex@lumen.dev), no "gauthier.demo@test" visible.
   - #mobile: real native iOS app capture (see docs/store-assets/app-store/iphone-6.9-02-conversation.png; recapture with Lumen data and an active thread with AI reply) in a thin titanium/black frame with edge highlight and a floating iOS push notification ("answel · Mia Chen replied" or other name).
   - #ai-agent: don't bury settings-ai behind the conversation; either a two-view switcher (Support agent / Visitor agent) or a crop on the AI configuration panel only (single sidebar, credible counter like "312 / 500 included", no violet Beta badge, no default blue slider).
   - Tickets card: crop the ticket list without the left sidebar so statuses and priorities are readable.
   - Help center card: frame in a mini address bar "help.lumen.dev" with a soft dark bottom fade (no harsh white hole).

4. Developers & agents = real MCP session + unified code blocks.
   - In #developers, default tab "MCP session" (then mcp.json, REST, Webhooks): a developer prompt ("Triage open webhook threads and draft a help article"), then 3 stacked tool calls with status dot, realistic latency (~140ms) and results (list_conversations -> 3 open, reply_to_conversation -> replied with HMAC doc, publish_article -> help.lumen.dev/webhooks). Clicking a tool chip highlights its call or shows a minimal JSON schema. Use the real MCP tool names of answel (packages/convex MCP server) and real REST endpoints.
   - Fix title orphan "Your code can drive / it." (e.g. "Built for your code. Ready for your agents.").
   - One <CodeWindow> component used everywhere (step 01 snippet, MobileSdkTabs, DevCodeTabs): Shiki highlighting at build time (sober white/grey/cyan palette, zero client JS), discreet line numbers, monochrome platform icons (Swift, Kotlin, React Native, MCP, REST, Webhooks), sliding active-tab indicator in CSS. Remove the old dashed-border style of MobileSdkTabs.

5. Living product bento (#product), small client components, static fallback with reduced motion.
   - Chat widget card: the 5 colour dots become real buttons (aria-pressed) recolouring a mini launcher and greeting bubble live (CSS transition 200ms on --demo-accent).
   - Outbound card: a 3-node email series diagram (trigger user.signed_up -> wait 2d -> email "Onboarding check-in" -> goal activated) linked by 1px SVG lines with a cyan dot travelling (stroke-dashoffset), "10,000 emails/mo included" as footer.
   - Onboarding card: the tooltip "Next" cycles through 3 steps moving a cyan focus ring between mini UI elements.
   - Surveys card: clickable 0-10 NPS scores with immediate feedback and a small NPS distribution bar.
   - Replace the 7 identical uppercase mono kickers on cards with a sober 16px icon aligned with the title.

6. Shorter, rhythmic page (target about -2,500 to -3,000px, no content removed).
   - #how: replace the 3 big cards (965px) with an architectural 3-column band separated by 1px vertical hairlines and 3 custom wireframe SVG figures (FIG_01 script tag, FIG_02 AI answer + citations, FIG_03 handoff to team), ~460px.
   - #faq: native accordion <details name="faq"><summary> animated with grid-template-rows 0fr->1fr and a "+" rotating 45deg; all text stays in the DOM for SEO.
   - #compare: 2px cyan top edge on the answel column, key figures bold first in each cell ($29/month, 500 AI replies/month, Included), detail as secondary grey line.

7. Verifiable proof band under the hero + live widget.
   - Under the hero visual, a 4-column hairline grid with 4 clickable facts: "GNU AGPL-3.0 / Exact deployed code on GitHub" (github.com/kirako-ai/answel-source, NEVER the private repo), "OpenAPI 3.1 + MCP / Inspect the live schema" (/docs/api, /docs/mcp or the real doc paths), "Live status" with a sober green dot (status.answel.com only if published, otherwise omit), "$29 flat · 3 seats / 500 AI replies · 14-day trial, no card" (#pricing). No fake logos or testimonials.
   - In #ai-agent, when the support widget is active (NEXT_PUBLIC_ANSWEL_SUPPORT_WORKSPACE_ID set), a secondary button "Try the live widget on this page" that opens the real widget.
   - #open-source: replace the two text-heavy cards with a small readable architecture diagram (client app -> answel cloud or self-hosted AGPL -> source mirror / EU error logs / JSON export) above the GitHub, Security, DPA, Sub-processors links.

8. Mobile designed on its own (390px).
   - Header one line 56px (logo left, compact "Start trial" + menu button right opening an accessible dark blurred panel).
   - Below 640px no widget overlay over the conversation: full-width clean capture (not zoomed 150%) with a 2-button segmented switch (Inbox | Widget).
   - SDK tabs on one row with short labels and an icon copy button; InstallSnippet shows "cdn.answel.com/widget.js" without mid-URL truncation.
   - #compare on mobile: right fade mask + sticky first column, or a competitor selector "answel vs [Intercom | Crisp | Chatwoot]".

9. Reliable motion + brand signature.
   - Remove filter: blur(4px) from @keyframes home-rise; never hide the hero LCP image with opacity 0 + delay; short arrival on transform (translateY(10px)->0, 550ms cubic-bezier(.16,1,.3,1)).
   - Replace .home-reveal based on animation-timeline: view() by a shared IntersectionObserver (~25 lines, once, threshold .1, 60ms stagger per card, immediate with reduced motion); keep a ±12px parallax only under @supports (animation-timeline: view()). The final CTA must never stay semi-transparent.
   - Fix .home-card:hover in light theme (html:not(.dark) .home-card:hover border rgb(0 0 0/.16)).
   - Brand signature: a thin cyan blinking text cursor (steps(2,start) 1s), echoing the logo bubble-with-cursor, in the MCP prompt line and at the end of the final CTA title ("Start answering today."). Subtle.

10. Performance and accessibility.
   - Move the Fumadocs UI and fumadocs-openapi CSS presets out of the global stylesheet into the /docs layout (~187KB dev CSS on the homepage); replace fumadocs-ui ThemeSwitch in footer.tsx with a ~20-line native theme toggle reading localStorage.theme.
   - priority on all hero <Shot> images (widget and mobile were loading="lazy"), sizes of Peek aligned with the real rendered width; Logo as a single inline SVG with currentColor and var(--answel-accent) (no double light/dark image request).
   - Replace <s>/<b>/<em> used for syntax colouring with <span>; tabs with role="tablist/tab/tabpanel", aria-controls, roving tabIndex and ArrowLeft/ArrowRight/Home/End; CopyButton with aria-live="polite" "Copied"; .home-title-dim bottom stop #6b6b6b -> #7d7d7d; tabular-nums on prices, counters and step numbers.

## Mise en oeuvre (2026-12-14)

Les dix points sont appliqués dans `apps/site`. Écarts et limites :

- Captures : nouvel espace de démonstration "Lumen" sur answel-test (compte Alex Rivera, données fictives : six conversations, cinq tickets, huit articles), créé, alimenté et capturé en une seule passe par script, car le nettoyage e2e efface les comptes `@test.example.com`. L'adresse du compte de test est remplacée à l'affichage par `alex@lumen.dev` sur les captures.
- Application iOS : la capture native vient de `docs/store-assets/app-store/iphone-6.9-02-conversation.png` (compte de démonstration de la revue App Store, données fictives). Recapturer avec Lumen demande le pilotage du simulateur, non disponible pour l'agent dans cette session.
- Widget : le badge "AI" violet et les liens bleus des sources sont des couleurs codées en dur dans `apps/widget/src/styles.css`, qui ne suivent pas le thème du client. Laissés tels quels (hors périmètre de la page d'accueil) ; à traiter à part.
- Compteur de réponses IA : la capture montre le vrai compteur de l'espace de démonstration (0 / 500), pas un chiffre inventé.
- Bande de preuves : `status.answel.com` n'est pas publié (redirection vers une page Better Stack non publiée), donc pas de fait "Live status" ; la quatrième case renvoie au DPA et aux sous-traitants. Le texte existant "live uptime on status.answel.com" de la section open source est conservé mais devient inexact tant que la page n'est pas publiée.
- Styles Fumadocs : chargés par `app/docs/docs.css` (documentation et pages juridiques) ; les liens vers ces pages ne sont plus préchargés depuis le site (`components/site/site-link.tsx`).
