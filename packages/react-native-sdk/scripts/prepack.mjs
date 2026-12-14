// Lancé par `npm pack` / `npm publish` : construit le paquet et y copie la licence du dépôt
// (le dossier du paquet n'a pas de LICENSE à lui, et npm n'embarque que ce qui est dedans).
import { copyFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
execSync("npm run build", { cwd: root, stdio: "inherit" });
copyFileSync(join(root, "..", "..", "LICENSE"), join(root, "LICENSE"));
