# Domus – Anlagen zur Auftragsverarbeitung

Version: ANLAGEN-2026-11-16-ENTWURF. Gehört zum Entwurf AVV-2026-11-16-ENTWURF.
Belegstatus: Anwendungscode und vorhandene Projektkonfiguration geprüft;
Anbieter-Kontoeinstellungen und tatsächlich vereinbarte Verträge nicht vollständig geprüft.

## Anlage 1: Verarbeitung und betroffene Personen

| Punkt | Beschreibung |
| --- | --- |
| Gegenstand | Immobilienverwaltung über Domus |
| Zwecke | Verwaltung von Bestand, Kontakten, Mietverhältnissen, Bewerbungen, Besichtigungen, Anliegen, Kosten und Unterlagen; Erstellung zugehöriger Entwürfe und Auswertungen |
| Vorgänge | Erfassen, Speichern, Ordnen, Suchen, Anzeigen, Ändern, Berechnen, Exportieren, Löschen; Übermitteln nur im vereinbarten Funktionsumfang |
| Personen | Mieter und Mitmieter, Mietbewerber, Ansprechpartner, Handwerker und Dienstleister; vom Auftraggeber berechtigt erfasste weitere Beteiligte |
| Stammdaten | Namen, E-Mail, Telefon, Anschrift, Vertragsparteien und Zuordnungen |
| Vertrags-/Finanzdaten | Mietzeiträume, Miete, Kaution, Zahlungsangaben, Kosten, Rechnungsdaten und Abrechnungsgrundlagen |
| Inhaltsdaten | Anliegen, Beschreibungen, Notizen, Bewerbungen, Termine, Fotos und hochgeladene Dokumente |
| Zugriffs-/Vorgangsdaten | Kontozuordnung, Nutzerkennung, Änderungsereignisse und Aufträge |
| Dauer | Während der vereinbarten Nutzung, danach Rückgabe/Löschung mit dokumentierten Ausnahmen gemäß Anlage 4 |

Die normale Leistung ist nicht auf besondere Kategorien nach Art. 9 oder Daten
über Straftaten nach Art. 10 DSGVO ausgerichtet. Freitexte und Dokumente können
solche Inhalte dennoch enthalten. Sie sollen ohne gesonderte Rechtsgrundlage und
abgestimmte Schutzmaßnahmen nicht eingestellt oder an optionale KI-Anbieter weitergegeben werden.
Die Anwendung erkennt solche Inhalte nicht zuverlässig automatisch.

## Anlage 2: Technische und organisatorische Maßnahmen

### Im Anwendungscode nachvollziehbar umgesetzt

| Bereich | Maßnahme / Beleg |
| --- | --- |
| Anmeldung | E-Mail-Bestätigung, Passwort-Hashing durch Better Auth, mindestens 12 Passwortzeichen, HTTPS-bezogene sichere Cookies; serverseitige Sitzungsprüfung. `server/cloud/auth.js` |
| Missbrauchsbegrenzung | Datenbankgestützte Anfragelimits; eigene Begrenzung für Registrierungen. Kein Nachweis einer darüber hinausgehenden Betriebsalarmierung. `auth.js` |
| Kontentrennung | Serverseitig bestimmte Konto-ID, PostgreSQL-RLS und kontobezogene Beziehungen/Transaktionen. Implementierung ist kein Zertifikat oder vollständiger Produktions-Sicherheitsnachweis. `database.js`, `migrations/001_domain.sql` |
| Dateien | Privater R2-Zugriff, Downloadprüfung, Typ-/Größenprüfung und Kontingent. Kein implementierter Virenscan behauptet. `files.js`, `domain-api.js` |
| Geheimnisse | Persönliche LLM-Schlüssel mit AES-256-GCM verschlüsselt und an Konto/Nutzer/Anbieter gebunden; keine Ausgabe im Export. Der Betreiber kann sie für autorisierte Aufträge serverseitig entschlüsseln. `llm.js`, `assistant-runner.js` |
| Übertragung | HTTPS für die produktive Domain; Datenbankverbindung über Hyperdrive. Die dokumentierte Produktionsrollen-/TLS-Konfiguration ist im tatsächlichen Anbieter-Konto nachzuweisen. `wrangler.jsonc`, `README.md` |
| Änderungsspuren | Audit-Ereignisse ohne vollständigen fachlichen Dokumentinhalt; Fehlerausgabe mit Fehlercode. Keine zugesagte laufende Auswertung oder Alarmierung. `store.js`, `worker.js` |
| Zugriffsentzug | Abmelden, Sitzungswiderruf bei Passwort-Reset; MCP-Verbindungen widerrufbar. `auth.js`, `mcp-auth.js` |
| Löschung/Export | Eigene Hintergrundaufträge, Kontosperre bei Löschauftrag, Datei-/Datenlöschung und wiederholbare Schritte. Nachweis des vollständigen aktuellen Ablaufs ist Teil der späteren Abnahme. `assistant-runner.js` |
| Trennung der Umgebungen | Separate Preview-/Produktionsressourcen laut Konfiguration; synthetische Testdaten. `wrangler.jsonc`, `scripts/cloud-integration.js` |

### Organisatorische Angaben mit noch benötigten Nachweisen

- Administrativer Zugriff: verantwortlicher Betreiber Toni Gansel. Weitere Personen
  dürfen erst nach dokumentierter Berechtigung und Vertraulichkeitsverpflichtung zugreifen.
- Kontosicherheit bei Cloudflare, Neon, Repository und Supportpostfach:
  tatsächlich aktivierte Mehrfaktorverfahren und Wiederherstellungszugänge noch bestätigen.
- Endgeräte: tatsächlich eingesetzte Gerätesperre, Datenträgerverschlüsselung,
  Patchpflege sowie Zugriff auf lokale Wartungskopien noch dokumentieren.
- Wartung und Fehlerbehebung anhand der vorhandenen Tests; keine externe Zertifizierung behauptet.
- Sicherheitsvorfälle und Betroffenenanfragen werden nach dem Ablauf in
  BETRIEBSDATENSCHUTZ.md bearbeitet. Dessen Vorbereitung ist kein Nachweis bereits geübter Abläufe.

### Verfügbarkeit und Wiederherstellung – tatsächlicher Stand

Der Betreiber möchte vorerst auf einen eigenen Wiederherstellungstest verzichten
und auf die eingesetzten Infrastruktur-Anbieter vertrauen. Die Datenbank liegt
bei Neon; Cloudflare betreibt unter anderem R2-Dateispeicherung und Anwendung.
Es ist kein dokumentierter gemeinsamer Wiederherstellungstest nachgewiesen.
Aktuelle Neon-Wiederherstellungsfenster, zusätzliche Dateikopien und die
Wiederherstellbarkeit bei versehentlicher Löschung sind nicht als geprüft zugesagt.
Es gibt keine vereinbarten Zahlenwerte für Wiederherstellungszeit oder maximalen
Datenverlust. Die bloße Nutzung von Cloudflare belegt diese Eigenschaften nicht.
Dies ist eine offene Bewertung des Schutzniveaus, keine Erfüllungsfiktion.

## Anlage 3: Dienstleister und Empfänger

Die nachfolgende Übersicht beschreibt die tatsächlich vorgesehene Kette.
**Für den Vertragsabschluss müssen konkrete Vertragsparteien, akzeptierte
Vertragsfassungen, Transfergrundlagen und die anwendbaren Anbieterlisten archiviert werden.**
Der Abruf öffentlicher Bedingungen ist noch kein Nachweis des eigenen Vertragsschlusses.

| Anbieter / Rolle | Zweck / Daten | Orte und Vertragsstand |
| --- | --- | --- |
| Cloudflare, Inc.; konkreten Vertragspartner im Konto bestätigen | Auslieferung/Workers, Hyperdrive, R2, Workflows, Browser Run für PDFs, Transaktionsmails; je nach Funktion auch Auftragsinhalte, Dateien, Verbindungs- und Zustelldaten | R2-Buckets laut Konfiguration mit EU-Jurisdiktion; übrige Dienste nicht als ausschließlich EU-beschränkt bestätigt. DPA und passende Unterauftragskette prüfen und sichern. |
| Databricks, Inc. / Neon, LLC; konkreten Vertragspartner im Konto bestätigen | PostgreSQL: Konto-, Verwaltungs-, Auftrags-, Protokoll- und verschlüsselte Schlüsseldaten | Frankfurt laut Projektdokumentation; nicht als ausschließlicher Ort sämtlicher Support-/Metadaten behaupten. Aktuelle Neon-Bedingungen beziehen Databricks-Vertragsunterlagen ein. |
| Microsoft; privates Outlook-/Microsoft-365-Konto vom Betreiber bestätigt | Outlook-Supportpostfach hinter info@faktio.net; Absender und Supportinhalte. Cloudflare Email Routing ist vorgeschaltet. | Kein geeigneter geschäftlicher DPA oder konkrete Regionen nachgewiesen. Als eigener Supportdienst zu betrachten; die zulässige Vertrags-/Rollenbasis und gegebenenfalls Auftragsverarbeitungskette sind noch zu klären. |
| OpenAI, Anthropic oder Google, jeweils nur bei optionalem KI-Auftrag | Ausgewählte Objektdaten, Texte/Belege; bei Recherche nötige Standortdaten und Suchanfragen | Persönlicher API-Zugang des Nutzers, Anbieter und Modell wählbar. Konkrete juristische Partei, Auftragsverarbeitung, weitere Empfänger, Aufbewahrung und Transfergrundlagen sind vor entsprechendem Einsatz zu konkretisieren. BYOK allein beantwortet die Rollenfrage nicht. |
| Vom Nutzer verbundener MCP-Assistent / dessen Anbieter | Vom Nutzer freigegebener Lesezugriff auf eigene Verwaltungsdaten und Dokumente | Empfänger bestimmt der Nutzer. Freigabe/Widerruf in Domus; Anbieterbedingungen und bereits übermittelte Kopien beim Empfänger gesondert beachten. |

Resend ist im Code als E-Mail-Ausweichanbieter unterstützt, in der vorliegenden
Produktionskonfiguration aber nicht als aktiver Versandweg belegt. Vor einer
Aktivierung muss die Dienstleisterübersicht entsprechend ergänzt werden.
Better Auth und die übrigen eingebundenen Bibliotheken sind nicht allein wegen
ihrer Verwendung eigenständige Datenempfänger.

### Öffentliche Prüfquellen, abgerufen am 16.11.2026

- [Cloudflare-DPA](https://www.cloudflare.com/cloudflare-customer-dpa/)
  und [Cloudflare-Unterauftragsverarbeiter](https://www.cloudflare.com/gdpr/subprocessors/cloudflare-services/).
- [R2-Datenstandort](https://developers.cloudflare.com/r2/reference/data-location/):
  EU-Jurisdiktion ist von einer bloßen Standortpräferenz zu unterscheiden.
- [Neon-Vertragsbedingungen](https://neon.com/platform-terms),
  [Databricks-DPA](https://www.databricks.com/legal/databricks-data-processing-addendum),
  [Databricks-Unterauftragsverarbeiter](https://www.databricks.com/legal/databricks-subprocessors).
- [Microsoft-Verbrauchervertrag](https://www.microsoft.com/en-us/servicesagreement)
  und [Microsoft-Datenschutz](https://www.microsoft.com/de-de/privacy/privacystatement).
  Der Verbrauchervertrag wird nicht als Ersatz eines passenden Geschäfts-DPA behandelt.

## Anlage 4: Aufbewahrung und Löschung

| Daten | Nachvollziehbarer aktueller Stand |
| --- | --- |
| Verwaltungsdaten, Originaldateien, abgeleitete Entwürfe/PDFs | Während der Nutzung; eigene Einzellöschfunktionen soweit vorhanden; aktive Kontolöschung entfernt die kontobezogenen Daten und Dateien. Keine Pflichtarchivierung für Vermieter zugesagt. |
| Sitzungen | Better-Auth-Standardkonfiguration; Abmelden und Passwort-Reset widerrufen Zugänge. Ablauf einer Sitzung ist nicht mit sofortiger physischer Bereinigung aller Protokolle gleichzusetzen. |
| Bestätigungs-/Reset-Token | Gültigkeit 24 Stunden bzw. 1 Stunde. Diese Gültigkeit wird nicht als physische Aufbewahrungsfrist aller Datensätze dargestellt. |
| Export-/Abrechnungsarchive | Bereinigung im täglichen Lauf nach Ablauf von sieben Tagen; kein sekundengenauer Löschtermin. |
| Nicht mehr referenzierte R2-Objekte | Bereinigung im täglichen Lauf, wenn mindestens 24 Stunden alt und ohne gültige Referenz; laufende Verarbeitung beachten. |
| Audit-Ereignisse und Auftragsmetadaten | Derzeit kein separater allgemeiner Ablauf im Anwendungscode. Kontobezogene Daten werden bei Kontolöschung entfernt. Erforderlichkeit und etwaige kürzere Fristen vor dem Start mit Fremddaten festlegen. |
| Wiederholungsabsicherung bei Anlagevorgängen | Antwortkopien mit den angelegten Fachdaten sind 24 Stunden erneut abrufbar; der Cloud-Wartungslauf entfernt abgelaufene Kopien. Danach bleiben gehashte Kennungen und Anfrage-Prüfsummen sowie technische Zuordnungsdaten bis zur Kontolöschung erhalten, damit Wiederholungen keinen zweiten Datensatz anlegen. Lokale JSON-Speicherung bereinigt alte Antwortkopien bei weiteren erfolgreichen Anlagevorgängen. Der Browser hält offene Kennungen und ursprüngliche Anfrageinhalte im tabbezogenen sessionStorage vor, damit Neuladen keine Doppelanlage verursacht. Erfolgreiche Antworten, definitive Validierungsfehler, Abmeldung, Sitzungsablauf oder ein Wechsel von Benutzer/Konto entfernen diese offenen Anfragen; beim Schließen des Tabs endet dessen Speicherung normalerweise. |
| Anbieterprotokolle und technische Kopien | Tatsächliche Dienste, Tarife, Einstellungen und Fristen in den Betreiberkonten prüfen. Keine beliebige Standardfrist oder sofortige Löschgarantie behauptet. |
| Lokale Wartungs-/Importkopien | Im ignorierten data/-Verzeichnis bestehen Kopien. Personenbezug, Zweck, Zugriff und konkrete Löschtermine müssen erfasst werden; kein automatischer Löschlauf hierfür nachgewiesen. |
| Supportkorrespondenz | Speicherung im Supportpostfach; noch keine verbindliche geprüfte Frist dokumentiert. Vorgeschlagene Regel: nach Abschluss löschen, soweit kein konkreter Nachweiszweck oder gesetzlicher Aufbewahrungsgrund besteht; Fristenentscheidung noch offen. |
| AVV-Abschlussnachweis | Nachweis der vereinbarten Parteien, Version und Annahme; getrennt von Fachinhalten. Zweck und Aufbewahrungsfrist sind mit den Vertragsunterlagen festzulegen. Ein automatischer Abschlussnachweis ist noch nicht implementiert. |

Die Tabellen unterscheiden bewusst den Ist-Stand von noch zu entscheidenden Regeln.
Vor Verwendung als verbindliche Vertragsanlage sind offene Punkte zu schließen;
eine Annahme dieses Entwurfs würde sie nicht technisch umsetzen.
