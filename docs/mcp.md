# Serveur MCP

Le serveur MCP d'answel (#35) donne à un agent (Claude Code, Cursor, VS Code, claude.ai, ChatGPT...) les opérations de tous les jours sur un espace : lire et chercher les conversations, répondre, laisser une note interne, gérer les tickets, chercher et modifier les articles du centre d'aide, consulter les contacts.

Chaque outil est une opération de l'API REST publique (`docs/api/openapi.json`) : mêmes règles, mêmes limites de débit (600 requêtes par minute et par espace, 60 recherches), même journal d'audit. Le code est dans `packages/convex/convex/mcp/`.

## Adresse et clé

- Adresse : `https://mcp.answel.com/mcp` (domaine branché sur le backend de production le 2026-12-14). Sur un autre déploiement, l'adresse de ses routes HTTP suivie de `/mcp` (`https://<déploiement>.convex.site/mcp`).
- Transport : HTTP "streamable" (`POST /mcp`), sans session. Le serveur parle les révisions 2025-03-26, 2025-06-18 et 2025-11-25 du protocole (avec `initialize`), et 2026-07-28 (sans).
- Les lots JSON-RPC (tableaux) sont refusés dans toutes les révisions : un message par requête.
- En-tête `Origin` : s'il est présent et que l'origine n'est pas autorisée, la réponse est 403. Aucune origine n'est autorisée par défaut ; `MCP_ALLOWED_ORIGINS` (origines séparées par des virgules) en autorise, pour un client qui tourne dans un navigateur. Les agents et clients de bureau n'envoient pas d'`Origin`.
- Authentification, au choix :
  - une clé d'API de l'espace, créée dans Réglages > Clés d'API, envoyée dans l'en-tête `Authorization: Bearer ans_live_...` (Claude Code, Cursor, VS Code et tout client où l'on colle un en-tête) ;
  - une connexion OAuth 2.1 (#270), pour les clients qui n'acceptent pas de clé fixe : connecteurs de claude.ai et de ChatGPT. Voir plus bas.
- Une clé ou une connexion ouvre un seul espace : l'agent ne voit rien d'autre.
- Une clé `read` (ou une connexion en lecture seule) ne reçoit que les outils de lecture. Une clé `read_write` reçoit tout. Pour un agent qui doit seulement lire et résumer, la lecture suffit.

## Connexion

Ne jamais écrire la clé dans un fichier versionné : la passer par une variable d'environnement.

Claude Code :

```sh
export ANSWEL_API_KEY=ans_live_...
claude mcp add --transport http answel https://mcp.answel.com/mcp \
  --header "Authorization: Bearer $ANSWEL_API_KEY"
```

Ou dans le `.mcp.json` d'un projet, qui lit la variable au démarrage :

```json
{
  "mcpServers": {
    "answel": {
      "type": "http",
      "url": "https://mcp.answel.com/mcp",
      "headers": { "Authorization": "Bearer ${ANSWEL_API_KEY}" }
    }
  }
}
```

Cursor (`~/.cursor/mcp.json`) :

```json
{
  "mcpServers": {
    "answel": {
      "url": "https://mcp.answel.com/mcp",
      "headers": { "Authorization": "Bearer ans_live_..." }
    }
  }
}
```

VS Code (`.vscode/mcp.json`), qui demande la clé au premier lancement :

```json
{
  "inputs": [
    { "type": "promptString", "id": "answel-key", "description": "Clé d'API answel", "password": true }
  ],
  "servers": {
    "answel": {
      "type": "http",
      "url": "https://mcp.answel.com/mcp",
      "headers": { "Authorization": "Bearer ${input:answel-key}" }
    }
  }
}
```

Tout autre client qui accepte un serveur MCP distant en HTTP avec un en-tête `Authorization` marche de la même façon.

## Connexion depuis claude.ai et ChatGPT (OAuth)

Les connecteurs de claude.ai (web, bureau, mobile) et de ChatGPT n'ont pas de champ pour un en-tête fixe : ils se connectent par OAuth. Il suffit de leur donner l'adresse du serveur, `https://mcp.answel.com/mcp`, sans identifiant ni secret : ils trouvent seuls le serveur d'autorisation et s'enregistrent.

claude.ai : ajouter un connecteur personnalisé avec cette adresse. Pour l'enregistrement du client, laisser le choix détecté par Claude : son propre client par document de métadonnées (CIMD) ou l'enregistrement automatique (DCR), les deux sont acceptés. Pas besoin de "votre propre client OAuth". Claude revient sur `https://claude.ai/api/mcp/auth_callback`.

ChatGPT : ajouter le serveur MCP avec cette adresse et l'authentification OAuth. ChatGPT utilise son document de métadonnées (CIMD) quand le serveur le permet, ce qui est le cas, sinon l'enregistrement dynamique. Comme le serveur envoie le paramètre `iss` (RFC 9207), ChatGPT peut revenir sur son adresse stable, `https://chatgpt.com/connector_platform_oauth_redirect`.

Les intitulés des menus changent souvent chez l'un et l'autre : se fier à leur aide (sources en bas de page) plutôt qu'à des noms de boutons.

Ce qui se passe ensuite :

1. Le client ouvre une page d'answel (`https://app.answel.com/oauth/consent`). La personne se connecte si besoin.
2. Elle choisit l'espace et le droit : la lecture par défaut, l'écriture seulement si elle coche la case. Tout membre peut donner la lecture d'un espace dont il lit la boîte de réception ; seuls le propriétaire et les admins peuvent donner l'écriture, et pas pendant que l'espace est en lecture seule. La page nomme l'application avec l'hôte de son adresse de retour. Seuls Claude et ChatGPT sont marqués "verified" (liste dans `KNOWN_CLIENTS`, `packages/convex/convex/lib/oauth.ts`) ; toute autre application reçoit un avertissement (nom non vérifié), de même qu'une adresse de retour sur un autre hôte que celui du document de métadonnées, ou sur l'ordinateur de la personne (`localhost`).
3. Le client reçoit des jetons pour cet espace seulement. Les réponses et notes écrites par l'agent sont signées par la personne qui a autorisé.
4. L'application apparaît dans Réglages > Connected apps, où l'on peut la déconnecter à tout moment. Chacun y voit les siennes ; le propriétaire et les admins voient et déconnectent toutes celles de l'espace.

Une connexion cesse de marcher quand la personne qui l'a autorisée quitte l'espace : la retirer de l'espace révoque ses autorisations, et elles ne reviennent pas si elle y est ajoutée de nouveau. Son droit d'écriture redevient une lecture si elle ne peut plus le donner (rôle changé). Autoriser à nouveau la même application, pour le même espace, remplace l'autorisation précédente.

### Détails techniques

Le code est dans `packages/convex/convex/mcp/oauthServer.ts` (adresses HTTP), `packages/convex/convex/oauth.ts` (clients, consentement, jetons, autorisations) et `apps/web/src/app/oauth/consent/`. Il suit la spécification d'autorisation MCP (révisions 2025-11-25 et 2026-07-28).

| Adresse | Rôle |
|---|---|
| `GET /.well-known/oauth-protected-resource/mcp` | Métadonnées de la ressource protégée (RFC 9728), ressource `<origine>/mcp` |
| `GET /.well-known/oauth-protected-resource` | Les mêmes, ressource `<origine>` (RFC 9728 §3.3), pour un client qui ne cherche qu'à la racine |
| `GET /.well-known/oauth-authorization-server` | Métadonnées du serveur d'autorisation (RFC 8414) |
| `GET /oauth/authorize` | Demande d'autorisation, renvoie vers la page de consentement de l'app |
| `POST /oauth/token` | Code contre jetons, rafraîchissement |
| `POST /oauth/register` | Enregistrement dynamique (RFC 7591) |
| `POST /oauth/revoke` | Révocation d'un jeton (RFC 7009) |

- Le 401 de `/mcp` porte `WWW-Authenticate: Bearer realm="answel", resource_metadata="<origine>/.well-known/oauth-protected-resource/mcp", scope="read write"`.
- L'émetteur est l'origine de la requête, et la ressource cette origine suivie de `/mcp` : un jeton émis par une adresse du déploiement ne vaut que sur cette adresse. Le paramètre `resource` peut aussi valoir l'origine seule (celle du document à la racine) : il désigne le même serveur MCP.
- `/oauth/authorize` ne redirige jamais en cas d'erreur, même vers une adresse de retour enregistrée : il affiche une page d'erreur (RFC 9700 §4.11.2). Seule la page de consentement renvoie vers le client, avec un code ou `access_denied`.
- Un document de métadonnées (CIMD) est récupéré de nouveau après 10 minutes, pas à chaque demande. Un document refusé donne toujours le même message, quelle qu'en soit la raison.
- Limites des adresses anonymes, par adresse IP du client (réseau /64 en IPv6, l'adresse n'est stockée qu'en empreinte) : 60 demandes d'autorisation et 20 enregistrements par minute. Sans adresse IP, une limite commune plus haute (1 200 et 600 par minute). 100 demandes en attente de consentement au plus par client (2 000 pour Claude et ChatGPT, partagés par tous leurs utilisateurs). Un client qui n'a jamais échangé de code est effacé après un jour sans demande.
- Clients publics seulement : PKCE `S256` obligatoire, pas de secret (`token_endpoint_auth_methods_supported: ["none"]`). Adresses de retour en correspondance exacte, en https, ou en http sur `localhost`, `127.0.0.1` ou `[::1]`.
- Portées : `read`, `write`, et `offline_access` côté serveur d'autorisation (claude.ai ne demande des jetons de rafraîchissement que s'il le voit). Un jeton de rafraîchissement est toujours émis.
- Durées : jeton d'accès 1 heure, jeton de rafraîchissement 90 jours, renouvelé à chaque usage (rotation : un jeton déjà échangé et présenté de nouveau révoque l'autorisation ; dans la minute qui suit l'échange, il est seulement refusé, deux requêtes du client se sont croisées), code 5 minutes à usage unique, demande de consentement 15 minutes.
- Un rafraîchissement qui demande l'écriture alors que l'autorisation ne la donne plus (rôle changé) n'est pas refusé : il reçoit la lecture, et le `scope` de la réponse le dit.
- Les jetons (`ans_oat_...`, `ans_ort_...`) et les codes (`ans_oac_...`) ne sont stockés qu'en empreinte SHA-256, comme les clés.
- L'API REST (`/v1/`) refuse ces jetons : ils sont émis pour le serveur MCP seulement. Une intégration qui appelle l'API utilise une clé.
- Droits, limites de débit, idempotence et journal d'audit sont ceux des clés : une autorisation est enregistrée comme une clé de l'espace (nom de l'application), et ses écritures sont inscrites au journal comme celles de l'API.

## Essai rapide

```sh
curl -s https://mcp.answel.com/mcp \
  -H "Authorization: Bearer $ANSWEL_API_KEY" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_workspace","arguments":{}}}'
```

## Outils

| Domaine | Outils |
|---|---|
| Espace | `get_workspace` (à appeler d'abord), `list_members` |
| Conversations | `list_conversations`, `search_conversations`, `get_conversation`, `list_messages`, `reply_to_conversation`, `list_notes`, `add_note`, `update_conversation`, `list_tags`, `add_conversation_tag`, `remove_conversation_tag` |
| Contacts | `search_contacts`, `list_contacts`, `get_contact`, `list_contact_events` |
| Tickets | `list_tickets`, `get_ticket`, `create_ticket`, `update_ticket`, `list_ticket_comments`, `add_ticket_comment`, `list_ticket_forms` |
| Centre d'aide | `search_articles`, `list_articles`, `get_article`, `create_article`, `update_article`, `publish_article`, `unpublish_article`, `list_collections`, `get_article_translation`, `put_article_translation`, `publish_article_translation`, `list_saved_replies` |

Une réponse (`reply_to_conversation`, ou `add_ticket_comment` sans `internal`) part chez le contact, signée par le membre qui a créé la clé, ou par la personne qui a autorisé la connexion OAuth (ou par le membre donné dans `authorId`), et arrête l'agent IA intégré sur la conversation. Les outils qui créent ou envoient acceptent un argument `idempotencyKey` : un agent qui relance un appel après une erreur réseau avec la même valeur n'envoie pas deux fois la même réponse.

Une erreur (identifiant inconnu, argument invalide, droit insuffisant, espace en lecture seule, limite de débit) revient comme résultat d'outil en erreur, avec le message et le code de l'API, pour que l'agent corrige son appel.

## Sources (OAuth)

Consultées le 2026-12-13 :

- Spécification MCP, autorisation : https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization et https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization
- Bonnes pratiques de sécurité MCP : https://modelcontextprotocol.io/specification/2025-11-25/basic/security_best_practices
- Connecteurs personnalisés de Claude : https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp
- Authentification des connecteurs de Claude (client `https://claude.ai/oauth/mcp-oauth-client-metadata`, retour `https://claude.ai/api/mcp/auth_callback`) : https://claude.com/docs/connectors/building/authentication
- Authentification des applications ChatGPT (client `https://chatgpt.com/oauth/client.json`, retour `https://chatgpt.com/connector_platform_oauth_redirect`) : https://developers.openai.com/apps-sdk/build/auth
- RFC 9700 (bonnes pratiques de sécurité OAuth 2.0) : https://www.rfc-editor.org/rfc/rfc9700.html

## Ajouter un outil

Ajouter une entrée dans `SPECS` de `packages/convex/convex/mcp/tools.ts`, qui pointe vers l'`operationId` d'une route de l'API : le schéma d'entrée vient de la route. Les tests (`packages/convex/tests/mcp.test.ts`) vérifient que chaque outil est appelé au moins une fois.
