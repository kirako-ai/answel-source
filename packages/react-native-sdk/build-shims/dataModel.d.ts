// Utilisé seulement par le build des types publiés (tsup.config.ts) : remplace
// `@answel/convex/dataModel`, qui fait partie du backend et n'est pas publié.
// `Id<"table">` reste le même type que celui de Convex.
import type { GenericId } from "convex/values";

export type Id<TableName extends string> = GenericId<TableName>;
