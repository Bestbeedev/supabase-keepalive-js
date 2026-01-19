# supabase-keepalive (JavaScript / Node.js)

Client et CLI **backend-only** pour envoyer un ping minimal à votre base de données Supabase et éviter sa mise en pause automatique (plan Free).

- Aucune donnée envoyée vers un serveur tiers
- Aucun SaaS, aucun dashboard, aucun tracking
- Aucune clé API stockée : tout reste dans vos **variables d'environnement**
- Pensé pour être appelé depuis : **cron, GitHub Actions, CI/CD, serverless jobs, workers**

Ce dépôt est la **version JavaScript / Node.js** du projet `supabase-keepalive`.

> ⚠️ **Interdiction absolue d'utilisation côté frontend.**
> Ce package est réservé aux environnements **Node.js / backend**.

---

## Sommaire

- [Installation](#installation)
- [Prérequis Supabase](#prérequis-supabase)
- [Utilisation rapide (CLI)](#utilisation-rapide-cli)
- [Utilisation en code (bibliothèque)](#utilisation-en-code-bibliothèque)
- [Configuration](#configuration)
- [Sécurité](#sécurité)
- [Stratégies de planification](#stratégies-de-planification)
- [Licence](#licence)

---

## Installation

Compatible avec **npm**, **pnpm**, **yarn**, **bun** et **npx**.

### npm

```bash
npm install supabase-keepalive
```

### pnpm

```bash
pnpm add supabase-keepalive
```

### yarn

```bash
yarn add supabase-keepalive
```

### bun

```bash
bun add supabase-keepalive
```

### Exécution ad hoc via npx

```bash
npx supabase-keepalive ping
```

> Remarque : la commande CLI `supabase-keepalive` sera exposée via le champ `bin` du `package.json`.

---

## Prérequis Supabase

Avant d'utiliser ce package, votre projet Supabase doit exposer une fonction RPC de keepalive.

```sql
create or replace function keepalive_ping()
returns void
language plpgsql
security definer
as $$
begin
  perform 1;
end;
$$;
```

- Cette fonction ne lit ni n'écrit aucune donnée métier.
- Elle sert uniquement à générer un **minimum d'activité** pour empêcher la mise en pause.

Par défaut, le package appellera la RPC `keepalive_ping`. Le nom est configurable.

---

## Utilisation rapide (CLI)

### Avec variables d'environnement

```bash
export SUPABASE_URL="https://xxxxx.supabase.co"
export SUPABASE_KEY="your-anon-or-service-role-key"

npx supabase-keepalive ping
```

Ou, une fois installé localement :

```bash
supabase-keepalive ping
```

Le CLI :

- effectue un **unique ping** à votre projet Supabase
- retourne un code de sortie **0** en cas de succès, **1** en cas d'échec
- n'affiche jamais la clé API en clair

### Avec flags (overrides)

```bash
supabase-keepalive ping \
  --url "https://xxxxx.supabase.co" \
  --key "your-key" \
  --rpc-name "keepalive_ping" \
  --timeout 5000
```

### Autres commandes utiles

- `supabase-keepalive show-sql`

  Affiche le SQL complet pour créer la fonction RPC de keepalive (par défaut `keepalive_ping`) :

  ```bash
  node bin/supabase-keepalive show-sql
  # ou, une fois publié :
  npx supabase-keepalive show-sql
  ```

  Vous pouvez changer le nom de la fonction avec `--rpc-name` :

  ```bash
  npx supabase-keepalive show-sql --rpc-name my_keepalive_ping
  ```

- `supabase-keepalive doctor`

  Vérifie que la RPC existe et répond correctement :

  ```bash
  SUPABASE_URL="https://xxxxx.supabase.co" \
  SUPABASE_KEY="your-key" \
  npx supabase-keepalive doctor --verbose
  ```

  En cas de succès, un message confirme que la fonction répond.
  Si la fonction est manquante, la commande affiche un message explicite
  avec le SQL à appliquer dans Supabase (ou vos migrations).

---

## Utilisation en code (bibliothèque)

```ts
import { keepAlive } from "supabase-keepalive";

const result = await keepAlive({
  supabaseUrl: process.env.SUPABASE_URL!,
  apiKey: process.env.SUPABASE_KEY!,
  rpcName: "keepalive_ping",    // optionnel, par défaut "keepalive_ping"
  timeoutMs: 5000,               // optionnel
});

if (!result.ok) {
  console.error("Keepalive failed:", result.error);
  process.exitCode = 1;
} else {
  console.log("Keepalive succeeded in", result.durationMs, "ms");
}
```

La bibliothèque :

- effectue un appel HTTP `POST` vers l'endpoint RPC Supabase
- ne log jamais la clé API
- renvoie un objet structuré avec `ok`, `status`, `durationMs` et éventuellement `error`

---

## Configuration

### Variables d'environnement

- `SUPABASE_URL` : URL de votre projet Supabase (`https://xxxxx.supabase.co`)
- `SUPABASE_KEY` : clé API (`anon` ou `service_role`)

### Flags CLI

- `--url`, `-u` : URL Supabase (prioritaire sur `SUPABASE_URL`)
- `--key`, `-k` : clé API (prioritaire sur `SUPABASE_KEY`)
- `--rpc-name` : nom de la fonction RPC (défaut : `keepalive_ping`)
- `--timeout` : timeout en millisecondes (défaut raisonnable, ex. 5000)
- `--json` : sortie JSON (pour CI / parsing automatique)
- `--verbose` : sortie plus détaillée (sans jamais afficher la clé)

La **planification** (toutes les X heures) n'est **pas** gérée par ce package :

- vous utilisez votre propre cron / scheduler
- ce package ne fait qu'un ping ponctuel par exécution

---

## Sécurité

Ce projet suit les principes suivants :

- **Aucun SaaS** : tout se passe entre **votre environnement** et **Supabase**
- **Aucune collecte de données** : aucune métrique, aucun log externe
- **Aucun stockage de secrets** : les clés restent dans vos variables d'environnement
- **Usage backend-only** : Node.js, runtimes serverless, CI/CD, mais **jamais** dans un navigateur

Bonnes pratiques :

- Utiliser des **secrets** CI/CD (GitHub Actions, GitLab CI, etc.)
- Préférer la clé `service_role` uniquement si nécessaire (RLS strictes)
- Ne jamais commiter vos clés dans un repository
- Auditer et limiter les permissions associées à la clé utilisée

Une documentation sécurité plus détaillée pourra être fournie dans un fichier `SECURITY.md` et/ou dans le dépôt core du projet.

---

## Stratégies de planification

Quelques exemples d'orchestration possibles (côté utilisateur) :

- **cron Linux** :

  ```bash
  # Toutes les 6 heures
  0 */6 * * * SUPABASE_URL=... SUPABASE_KEY=... supabase-keepalive ping >> /var/log/supabase-keepalive.log 2>&1
  ```

- **GitHub Actions** :

  ```yaml
  name: Supabase Keepalive

  on:
    schedule:
      - cron: "0 */6 * * *"
    workflow_dispatch:

  jobs:
    keepalive:
      runs-on: ubuntu-latest
      steps:
        - name: Ping Supabase
          run: |
            npx supabase-keepalive ping \
              --url "${{ secrets.SUPABASE_URL }}" \
              --key "${{ secrets.SUPABASE_KEY }}"
  ```

- **Serverless / workers** :

  - Appel régulier depuis Vercel Cron, Netlify Scheduled Functions, Cloudflare Workers Cron, etc.

Dans tous les cas, ce package reste un **binaire simple** : 1 exécution = 1 ping.

---

## Licence

Ce projet est prévu pour être publié sous **licence MIT**.

Le fichier `LICENSE` du dépôt fera foi.
