# Domus - Property Management System

Der [Styleguide](STYLEGUIDE.md) hält Designwerte, UI-Verhalten und vereinbarte
Gestaltungswünsche fest. Neue Oberflächen orientieren sich an diesen Regeln.

Der Lesezugang für KI-Assistenten ist in [MCP.md](MCP.md) dokumentiert,
einschließlich Werkzeugen, OAuth-Freigabe, Widerruf und Freischaltung nach Migration.

Vorbereitete Datenschutz- und Vertragsunterlagen liegen unter
[legal/AVV.md](legal/AVV.md), [legal/ANLAGEN.md](legal/ANLAGEN.md) und
[legal/BETRIEBSDATENSCHUTZ.md](legal/BETRIEBSDATENSCHUTZ.md). Sie sind als Entwürfe
mit belegtem Stand und offenen Nachweisen gekennzeichnet; daraus folgt kein
bereits erfolgter Vertragsabschluss oder eine Freigabe für Fremddaten.

AVV-Status, Abschlussnachweise und die bearbeitbare Mietervorlage liegen unter
**Einstellungen → Datenschutz**. Der vorhandene AVV ist weiterhin ein nicht
abschließbarer Entwurf; die Datensperre bleibt deaktiviert. Migration,
Schreibwegprüfung und Voraussetzungen für die Betreiberfreigabe sind in
[legal/PRIVACY-RELEASE.md](legal/PRIVACY-RELEASE.md) dokumentiert.
`npm run test:privacy` prüft Oberfläche, API, PostgreSQL-Kontentrennung und PDFs
mit isolierten Testdaten (Docker und Playwright-Chromium erforderlich).

[![CI Pipeline](https://github.com/t0nigansel/domus/actions/workflows/ci.yml/badge.svg)](https://github.com/t0nigansel/domus/actions/workflows/ci.yml)
[![Nightly Tests](https://github.com/t0nigansel/domus/actions/workflows/nightly-agents.yml/badge.svg)](https://github.com/t0nigansel/domus/actions/workflows/nightly-agents.yml)
[![License](https://img.shields.io/badge/license-GPL%203.0-blue.svg)](LICENSE)

A property management application for small landlords: properties, tenants, issues, documents, costs and contacts.

> This project was previously hosted at `github.com/tonileet/domus` and is now maintained here.

Die produktive Anwendung ist unter **https://domus.tgansel.com** erreichbar.
Die zwischenzeitliche Marke Zuloni und die Rückbenennung auf Domus sind in [ZULONI-MIGRATION.md](ZULONI-MIGRATION.md) dokumentiert.

## Architecture

| Part | Location | Tech |
|------|----------|------|
| Frontend | `src/` | React 19, React Router 7, Vite |
| Local API | `server/` | Express, lowdb (JSON file storage), Swagger docs |
| Cloud API | `server/cloud/` | Workers, Better Auth, PostgreSQL, private R2 |
| Test agents | `agents/` | Node scripts that run lint, unit, E2E and API tests and write reports |

The frontend calls the API under the same origin at `/api` (see `src/utils/api.js`); in development and preview, Vite forwards these requests to the API server.
The local API stores data in `server/db.json`, seeded from `server/initialData.js` if the file doesn't exist. The cloud API starts accounts empty and stores their data in PostgreSQL.

Both APIs use `server/entityOperations.js` for entity validation and mutations.
Legacy tenant changes adjust the related occupant counts in the same server
operation; the browser refreshes the property view instead of writing a second
record. Cloud read requests load only the tables needed by their response;
write operations retain the complete transactional snapshot.

Assistant jobs are recorded before workflow dispatch. Retrying the same queued
request uses the same workflow ID; a five-minute scheduled recovery also dispatches
orphaned queued jobs. Existing running or terminal workflows are not automatically
restarted, avoiding duplicate AI execution. Daily file cleanup stays on its own schedule.

The cloud application runs on Cloudflare Workers with verified email/password login, account-isolated PostgreSQL via Hyperdrive and private R2 files. The local development entrypoint continues to use lowdb. See [SaaS-Umbauplan.md](SaaS-Umbauplan.md) for deployment status and the remaining pilot operations work.

## Quick Start

Requires Node.js 22 or newer. The repository uses npm workspaces (`server/` is a workspace), so one install covers everything.

### Development

```bash
npm install
cp .env.example .env   # optional, defaults work locally
npm run dev            # API on http://localhost:3001, app on http://localhost:5173
```

`npm run dev:web` and `npm run dev:api` start only one side. Without the API server, the app shows "Error loading data".

### Cloudflare deployment

`wrangler.jsonc` targets the existing `domus-preview` Worker by default. Explicit
environments `preview` and `production` select `domus-preview` and `domus`, with
separate private EU R2 buckets bound as `FILES`. Deployments upload only the cloud
build under `dist-cloud/`, never local data directories or `server/db.json`.

```bash
npm run dev:cloud           # build and run locally with emulated storage
npm run test:cloud          # local Workers runtime, routing, R2 and auth checks
npm run test:cloud:integration # isolated Docker PostgreSQL, Workers, R2 and browser flows
npm run test:layout         # isolated UI fixtures: landing, setup and layout regression checks
npm run deploy:preview     # deploy to domus-preview
npm run deploy:production  # deploy to domus
```

The cloud build includes registration, verification, login, logout and password
reset. Domain routes require a verified session. The first verified access creates
one empty account with its owner membership. Account identifiers are determined
server-side. PostgreSQL RLS and composite foreign keys protect domain records and
relationships. Writes within an account are serialized while the existing rental
rules run, including idempotent rental completion. Read requests use a consistent,
read-only snapshot. The Worker does not import the local filesystem/lowdb API.

Better Auth uses PostgreSQL and database-backed rate limits. Registration is public
when `PUBLIC_REGISTRATION=true`; otherwise only addresses in `PILOT_EMAILS` can register.
Signup is limited to five attempts per IP per hour and requires email verification.
Password resets invalidate existing sessions. Team administration is
currently closed. Files use bounded multipart uploads, signature checks, private
downloads, a 20 MB upload limit and a 1 GB account quota. The one-time legacy import
also preserves historical file formats and larger files. A daily job removes R2
objects that have had no metadata reference for at least 24 hours.

The required runtime secret is `BETTER_AUTH_SECRET`; `PILOT_EMAILS` is additionally
required when public registration is disabled. Preview and production enable public
registration in Wrangler configuration. Transactional
mail uses the `EMAIL` Cloudflare binding, restricted to `MAIL_FROM`. The sender is `info@tgansel.com`, authenticated through Cloudflare Email Sending.
`RESEND_API_KEY` remains supported for environments using Resend instead of the
binding. `BETTER_AUTH_URL` is configured separately per environment. Each
environment now has its own Neon PostgreSQL 17 project in AWS Frankfurt
(`aws-eu-central-1`), connected as `HYPERDRIVE`. Query caching is disabled and TLS
uses `verify-full`. The Worker connects as `domus_runtime`, which has no ownership,
DDL, role-management or RLS-bypass privileges. The eight Better Auth tables are
created. Domain tables store relational identifiers, relationships, amounts and
dates, with JSONB retaining the existing application's record shape. Domain SQL
migrations use the existing `pg` dependency.

Never commit database credentials or provider keys to Wrangler configuration.
Local settings can be copied from `.dev.vars.example` to ignored `.dev.vars`.
Hyperdrive uses the local Docker database during local development, not Neon;
override its local URL with
`CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE` when needed.
Administrative and runtime connection files are stored only in the ignored
`data/` directory, separately for preview and production. Production credentials
must not be copied into CI or local runtime configuration.

Auth schema migration uses a separate administrative connection:

```bash
# Set DOMUS_MIGRATION_DATABASE_URL securely in your environment or ignored .env.
npm run db:migrate:auth             # print proposed SQL only
npm run db:migrate:auth -- --apply  # explicitly apply to that database
npm run db:migrate:domain          # print versioned domain SQL
npm run db:migrate:domain -- --apply

# After the owner registers and verifies their email, select the corresponding
# migration connection and explicit target account. The default is a dry run.
npm run db:import:cloud -- --environment production --email owner@example.com
npm run db:import:cloud -- --environment production --email owner@example.com --apply
```

Do not run migrations inside Worker requests. Use a non-owner runtime database
role for future RLS-protected domain data. Cloudflare Builds can deploy the
`saas/phase-0` branch to `domus-preview` after lint, unit and cloud runtime checks;
the production Worker is deployed separately. See the SaaS plan for the live setup
status and remaining release gates.

### Database (from phase 1 of the rebuild)

PostgreSQL runs in Docker for local development (requires Docker Desktop):

```bash
npm run db:up     # start PostgreSQL on 127.0.0.1:5432 and wait until it's ready
npm run db:down   # stop it (data stays in the Docker volume)
```

## Wohnungsakte und Dateien

Die Wohnungsdetailseite enthält eine Wohnungsakte mit Adresse, Fläche, Zimmern,
Ausstattung und Energieangaben. Leere Zahlenfelder bleiben unbekannt. Vorhandene
Miet- und Belegungsdaten werden beim Speichern dieser Stammdaten nicht verändert.

Fotos, Grundrisse und Dokumente können auf der Wohnungsseite oder unter Documents
hochgeladen werden (PDF, DOC/DOCX, JPG, PNG, WebP; maximal 20 MB pro Datei).
Unter Documents lassen sich auch zunächst nicht zugeordnete Dateien nachträglich
einer Wohnung zuordnen. Beschreibung, Kategorie, Reihenfolge, Titelbild und
Freigabe für Inserate sind bearbeitbar. Neue Dateien sind standardmäßig intern.

Mit **Rohdaten einlesen** werden unterstützte Dateien aus `rohdaten/` angezeigt.
Der anschließende Import kopiert die ausgewählte Datei; Originale bleiben erhalten.
Identische Inhalte werden je Wohnung nur einmal importiert. Eine geänderte Datei
aus demselben Rohdatenpfad erhält eine neue Version. Die Quellenliste
`rohdaten/informationsquellen.md` wird in diesem ersten Ausbauschritt noch nicht
ausgewertet.

| Einstellung | Standard | Zweck |
| --- | --- | --- |
| `DOMUS_RAW_DIR` | `rohdaten/` im Projekt | Eingangsordner für manuelle Importe |
| `DOMUS_FILES_DIR` | `data/files/` im Projekt | Verwaltete Kopien der Dateien |

Dateimetadaten und Zuordnungen liegen in der bestehenden Datenbank. Für ein
vollständiges Backup die Datenbank **und** den verwalteten Dateiordner sichern.
`rohdaten/` und `data/` sind von Git ausgeschlossen. Bei extern konfigurierten
Speicherorten den gleichen Schutz sicherstellen. Der Dateiimport ist für die
bestehende lokale Einzelbenutzerinstallation vorgesehen.

Datei-Endpunkte: `GET /api/files/raw-files`, `POST /api/files/import`,
`POST /api/files/upload`, `GET /api/files/:id/content` und
`PUT /api/files/:id/metadata`. Uploads verwenden JSON mit Base64-Inhalt;
die Dateiinhalte selbst werden als Dateien außerhalb der JSON-Datenbank gespeichert.

## Vermietungen und Mietverhältnisse

Unter **Vermietungen** oder über die Wohnungsdetailseite lässt sich ein eigener
Vorgang für eine Neuvermietung anlegen. Konditionen und ein manueller Inseratentwurf
bleiben vom aktuellen Mietverhältnis getrennt. Bewerbungen können mehrere
Vertragsparteien enthalten; Besichtigungen haben Datum, Ortszeit, Status und Notizen.
Vorgänge können archiviert werden und bleiben anschließend lesbar.

Nach Auswahl einer Bewerbung lässt sich ein extern unterschriebener Vertrag aus
der Wohnungsakte zuordnen (Kategorie `Leases` / Mietverträge). Nach ausdrücklicher
Bestätigung legt der Abschluss genau ein Mietverhältnis an, auch bei wiederholtem
Klick oder einer wiederholten API-Anfrage. Nachrichtenversand, Veröffentlichung,
LLM-Funktionen und Vertragsgenerierung sind noch nicht Teil dieses Ausbauschritts.

Mietverhältnisse unterstützen mehrere Vertragsparteien, einen Mietbeginn und ein
optionales Ende. Das Enddatum ist der letzte Miettag. Zeiträume für dieselbe Wohnung
oder dieselbe Person dürfen sich nicht überschneiden. Geplante Mietverhältnisse
verändern weder die heutige Belegung noch die heutige Miete. Der Server berechnet
den Status beim Lesen anhand seines lokalen Datums; nach einem Datumswechsel die
Ansicht neu laden. Mietenden lassen sich in der Übersicht festlegen oder korrigieren.
Kontaktdaten bleiben unter Tenants bearbeitbar; bestätigte Vertragsparteien können
nicht über die bisherige Mieter-Löschfunktion aus der Historie entfernt werden.

Beim ersten Serverstart mit dieser Version werden die zusätzlichen Sammlungen
angelegt. Vorher wird eine bestehende Datenbank einmalig nach
`<Datenbankdatei>.before-rentals-v1.bak` kopiert. Die bestehenden Datensätze werden
nicht automatisch zu Verträgen zusammengeführt. Unter **Bestandsmieter prüfen**
werden gemeinsame Parteien, Zeitraum und Konditionen ausdrücklich bestätigt.
Früher vorbelegte einjährige Laufzeiten sollten dabei am Originalvertrag geprüft
werden. Bei einer Anschlussvermietung müssen aktive Bestandsmieter dieser Wohnung
zuerst bestätigt und deren Enddatum gegebenenfalls eingetragen werden.

API: `GET/POST /api/rentals`, `PUT /api/rentals/:id`,
`POST /api/rentals/:id/applications`, `PUT /api/rentals/:id/applications/:applicationId`,
`POST /api/rentals/:id/viewings`, `PUT /api/rentals/:id/viewings/:viewingId`,
`POST /api/rentals/:id/complete`, `POST /api/rentals/leases/confirm` und
`PUT /api/rentals/leases/:id/end`. Die Übersicht liefert Vorgänge, Mietverhältnisse
und noch nicht bestätigte Bestandsmieter. Monatsbeträge werden intern in Cent gespeichert.

### Testing

```bash
npm run lint          # ESLint
npm test              # Vitest (frontend unit tests and server API tests)
npm run test:e2e      # Playwright (install browsers first: npx playwright install)
npm run test:agents   # Run all test agents and write a report to test-results/
```

### Build

```bash
npm run build
npm run preview
```

## Persönliche KI-Assistenten und Einstellungen

Über das Kontomenü unten links führt **Einstellungen** zu Darstellung, Sprache,
PDF-Absender und Logo, persönlichen OpenAI-/Anthropic-/Google-Verbindungen,
Passwort-/E-Mail-Änderung, vollständigem ZIP-Export und endgültiger Kontolöschung.
API-Schlüssel werden mit AES-256-GCM und an Konto/Nutzer/Anbieter gebundener
Authentifizierung verschlüsselt. Sie werden weder zurückgegeben noch exportiert.
Verbindungstests prüfen Dokumentenanalyse und belegte Webrecherche und können beim
Anbieter Kosten verursachen. Es gibt keinen gemeinsamen Anbieter-Schlüssel.

Unter **Wohnungen → Häuser** werden Wohnungen ausdrücklich einer gemeinsamen
Hausakte zugeordnet. Hausunterlagen und Kosten können dort verwaltet werden.
**Wohnung → Exposé erstellen** erzeugt einen bearbeitbaren Entwurf aus ausgewählten
freigegebenen Bildern, Energieunterlagen, Objektfakten und belegter Webrecherche.
Nach Prüfung wird ein PDF gespeichert. Keine automatische Veröffentlichung.

**Haus → Nebenkostenabrechnungen** erstellt einen Lauf je Haus und Zeitraum.
Dokumente werden unabhängig vom Upload-Datum geprüft. Die KI schlägt Positionen
vor; der Nutzer bestätigt Leistungszeiträume, Vertragsgrundlagen, Umlagefähigkeit,
Verteilerschlüssel und tatsächliche Vorauszahlungen. Die Berechnung erfolgt
deterministisch in Cent inklusive Leerstand, Mieterwechsel, Personenzahl-Verlauf,
Gutschriften und Cent-Restverteilung. Heiz-/Warmwasser-Einzelabrechnungen werden
extern übernommen; keine eigene Heizkosten-/CO₂-Berechnung. Finalisierte PDFs
bleiben unverändert; Korrekturen erzeugen neue Versionen. ZIP-Exporte sind sieben
Tage verfügbar. Für historische Belege ohne Originaldatei ist eine manuelle
Nachreichung erforderlich.

### Betrieb und Tests

Vor dem ersten Deployment dieser Version müssen **alle** SQL-Migrationen mit
`npm run db:migrate:domain -- --apply` gegen die jeweilige, ausdrücklich ausgewählte
Umgebung ausgeführt werden. Die bestehende Migration 001 bleibt unverändert.
Migration 002 ergänzt Haus-/Assistentendaten, persönliche Einstellungen,
Verbindungen, Aufträge und Kontolöschstatus einschließlich RLS.

Zusätzlich braucht jede Umgebung ein eigenes Cloudflare-Secret
`LLM_ENCRYPTION_KEY_V1` (32 zufällige Bytes, Base64-kodiert). Dies ist ein interner
Verschlüsselungsschlüssel und **kein** Anbieter-API-Schlüssel. Nicht in Git oder
Logs schreiben und für Wiederherstellungen gesichert aufbewahren. Bestehende
Schlüssel bei späterer Rotation bis zur Umschlüsselung erhalten.
Die in `wrangler.jsonc` getrennt konfigurierten Workflows und Browser-Bindings sind
für Verarbeitung und PDF-Erstellung erforderlich. Browser-/Workflow-Nutzung wird
über Cloudflare abgerechnet. Die neuen persönlichen Kontofunktionen stehen nur
in der angemeldeten Cloud-Anwendung bereit; lokale lowdb-Nutzung bleibt erhalten.

`npm run test:cloud:integration` verwendet ausschließlich einen kurzlebigen
Docker-PostgreSQL, lokalen R2-Speicher, einen lokalen Chromium-PDF-Dienst und
**simulierte** LLM-Antworten. `LLM_SIMULATION=true` wirkt nur zusammen mit
`DOMUS_ENV=test`; Preview und Produktion akzeptieren diese Simulation nicht.
Simulierte Entwürfe und PDFs sind unübersehbar markiert. Tests benötigen keine
echten Anbieter-Schlüssel. Live-Tests der drei Anbieter sind separat durchzuführen.
`npm run test:assistants:pdf` schreibt synthetische mehrseitige PDF-Muster nach
`test-results/assistant-pdfs/` zur visuellen Kontrolle.

Kontolöschung verlangt das aktuelle Passwort und die ausdrückliche Bestätigung.
Neue Zugriffe/Aufträge werden gesperrt, laufende Workflows beendet, alle privaten
Dateien und anschließend Fach- und Authentifizierungsdaten gelöscht. Fehlgeschlagene
Löschschritte werden wiederholt; der tägliche Wartungslauf nimmt fehlgeschlagene
Löschaufträge erneut auf. Technische Anbieterprotokolle und externe Backups folgen
ihren jeweiligen Aufbewahrungsfristen.

## CI/CD

GitHub Actions workflows:

- [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every push and pull request to `main`/`develop`: lint, unit tests with coverage, E2E tests and build.
- [`.github/workflows/nightly-agents.yml`](.github/workflows/nightly-agents.yml) runs all test agents at 02:00 UTC and opens a GitHub issue (label `nightly-test-failure`) when they fail.

To run the agent analysis on a push to another branch, include `[run-agents]` in the commit message.

## Data Privacy

This repository is public. Be careful where your real data ends up:

- Everything you enter is written to `server/db.json`, which is ignored by Git. To keep it outside the project, set `DOMUS_DB_FILE=/path/to/domus.json`.
- `server/initialData.js` is committed and must only contain fictional demo data.
- Put backups and exports in `data/` (ignored by Git) or outside the project directory.
- Watch out for real tenant or property details in screenshots.
- Tests use an in-memory database and never touch your data.

## API server security

The API has no authentication, so it's locked down to local use:

| Setting | Default | Purpose |
|---------|---------|---------|
| `HOST` | `127.0.0.1` | Only reachable from this machine. Don't set `0.0.0.0` on untrusted networks. |
| `PORT` | `3001` | |
| `CORS_ORIGINS` | `http://localhost:5173,http://localhost:4173` | Browser origins allowed to call the API. |
| `ALLOWED_HOSTS` | `localhost,127.0.0.1,[::1]` | Accepted `Host` headers (blocks DNS rebinding). |

Writes (`POST`/`PUT`) must be sent as `application/json`.

## Retrying creation requests

Normal JSON creation requests accept an optional `Idempotency-Key` header (8–200 letters, digits, `.`, `_`, `:`, or `-`). This covers properties, tenants, documents, issues, costs, contacts, buildings, exposes, utility statements (including copies), rentals, applications, viewings and lease confirmation/completion. Reuse the same key and request body when retrying a lost response. Cloud receipts are scoped to the account and user and committed in the same transaction as the created record; concurrent retries return the original response and status. Reusing a key for another path or payload returns HTTP 409. Requests without a key retain their existing behavior.

The browser stores pending keys and their original request bodies in the tab's `sessionStorage` before sending, so retries survive a full page reload, including navigation while the request is still in flight. Cloud requests are restored only for the verified user and account. It reuses the original body even if a hook regenerates `id` or `createdAt`. A successful response ends that intent, so another deliberate identical creation gets a new key. Pending requests are removed on logout, session expiry, account/user changes or definitive validation errors; closing the tab normally ends its storage. If browser storage is blocked or full, protection falls back to memory and only survives within the current page. Editing the submitted fields starts a new intent; check the overview first if the previous outcome is uncertain. Reloading does not automatically submit a request or restore its form: resubmitting the same fields reuses the saved intent.

Response snapshots can be replayed for 24 hours. After that, or after deleting the created entity, retries return HTTP 409 instead of creating it again. The cloud maintenance run removes expired response copies; minimal hashed receipts remain until account deletion. Local JSON storage discards expired copies on subsequent successful creates. Internal receipts are excluded from account data exports.

Before deploying this feature, apply domain migration `003_creation_receipts.sql` using the existing `db:migrate:domain` workflow. The migration and application change must be released together.

## License

[GPL-3.0](LICENSE)
