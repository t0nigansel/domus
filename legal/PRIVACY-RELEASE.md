# Datenschutzfunktionen: Implementierung und Freigabe

Stand: 18. November 2026. **Keine rechtliche oder produktive AVV-Freigabe.**

## Drei eigenständige Dokumente

- Die öffentliche Erklärung (`src/pages/LegalPage.jsx`) beschreibt die Verarbeitung durch den Betreiber.
- Der AVV einschließlich Anlagen betrifft die Verarbeitung im Auftrag des Vermieters (Art. 28 DSGVO).
- Die bearbeitbare Mietervorlage betrifft die Direkterhebung durch den Vermieter (Art. 13 DSGVO). Bei anderen Datenquellen muss er Art. 14 zusätzlich prüfen. Es gibt keinen automatischen Versand und keine pauschale Mieter-Einwilligungscheckbox.

Rechtsquelle: [DSGVO, insbesondere Art. 13, 28 Abs. 3 und 9](https://eur-lex.europa.eu/eli/reg/2016/679/oj?locale=de).
Die technische Prüfung der Vollständigkeit ersetzt nicht die inhaltliche Prüfung.

## Aktueller Zustand und produktive Freigabe

`server/cloud/avv-catalog.js` enthält ein eingefrorenes Paket des vorhandenen Entwurfs
`AVV-2026-11-16-ENTWURF` einschließlich `ANLAGEN.md`. Es hat `approval: null` und
`complete: false`. Der Abschluss wird serverseitig abgewiesen. Die AVV-Datensperre
bleibt deaktiviert. Bestandsdaten und Bestandskonten werden weder verändert noch
automatisch als zustimmend behandelt. Ein Entwurf bleibt auch als PDF ein Entwurf.

Vor einer Freigabe muss der Betreiber insbesondere:

1. Die offenen Nachweise in `BETRIEBSDATENSCHUTZ.md` und `ANLAGEN.md` abschließen:
   konkrete Vertragspartner und tatsächlich akzeptierte Anbieter-DPAs,
   Unterauftragsketten, tatsächliche Verarbeitungsorte und Drittlandgarantien,
   Supportpostfach und optionale KI-/MCP-Verarbeitung. Keine Anbieterlisten allein
   aus Codekonfiguration als vereinbart ausgeben.
2. TOMs mit tatsächlicher Betriebspraxis abgleichen: Zugriffsrechte,
   Vertraulichkeitsverpflichtungen, Kontosicherheit, Vorfall-/Betroffenenprozesse,
   Wiederherstellung und Löschung einschließlich Anbieter-/Wartungskopien.
   Fristen und Fähigkeiten nur auf Basis belegter Betriebsdaten zusagen.
3. Den AVV vollständig auf Art. 28 Abs. 3 prüfen: Gegenstand, Dauer, Art/Zweck,
   Datenarten, betroffene Personen, Rechte/Pflichten des Verantwortlichen,
   Weisungen, Vertraulichkeit, Sicherheit, Unterauftragsvergabe, Unterstützung,
   Rückgabe/Löschung, Nachweise/Kontrollen und Hinweis auf rechtswidrige Weisungen.
   Anlagen vollständig beifügen; Platzhalter und Entwurfskennzeichen entfernen.
4. Einen elektronisch annehmbaren, verbindlichen Betreiber-Vertragsantrag samt
   Vertretungsbefugnis und Abschlussverfahren rechtlich freigeben (Art. 28 Abs. 9).
   Die dynamischen Auftraggeberangaben stehen im eingefrorenen Abschlussnachweis.
5. **Eine neue, eindeutige Version** im Katalog hinzufügen, niemals veröffentlichte
   Fassungen überschreiben. `complete: true` und `approval` mit `approvedBy`,
   `approvedAt` und `providerOffer: true` nur nach tatsächlicher Freigabe setzen;
   `current` auf diese Fassung setzen. Es gibt keinen öffentlichen Freigabe-Endpunkt
   und keinen Umgebungsparameter, der einen Entwurf freischaltet.
6. Die Migration zuerst ausrollen, dann den Code. In Preview mit synthetischen
   Daten Abschluss, Downloads und alle Sperren nachtesten, erst dann die
   freigegebene Fassung produktiv anbieten. Bestandskunden vorab informieren.

Die bewusste Freigabe einer vollständigen aktuellen Fassung aktiviert die Sperre
für Konten ohne bisherigen Abschluss. Ein späterer Versionswechsel erzwingt nicht
automatisch einen erneuten Abschluss bestehender Verträge; die Notwendigkeit
einer Vertragsänderung ist separat zu bewerten. Neue Abschlüsse verwenden immer
die aktuell angebotene Fassung. Alte Abschlussnachweise bleiben unverändert abrufbar.

## Speicherung, Rollen und Zugriff

Migration `004_privacy.sql` legt zwei kontogebundene Tabellen mit erzwungener RLS an.
`privacy_acceptances` hält Konto, abschließenden Benutzer, Datenbankzeit,
Vertragsversion, Auftraggeber, vollständigen Vertrag samt Anlagen und
Abschlusserklärung sowie SHA-256 fest. Die Laufzeitrolle darf diese Nachweise nur
lesen und anlegen, nicht ändern oder einzeln löschen. Eine Kontolöschung entfernt
sie über den Fremdschlüssel. Eine davon abweichende Aufbewahrung aus gesetzlichen
Gründen muss vor Freigabe rechtlich festgelegt und gegebenenfalls implementiert werden;
hier wird keine feste Nachweis-Aufbewahrungsfrist behauptet.

Die Konto-ID und der Benutzer werden aus der verifizierten Sitzung abgeleitet.
Die derzeitige Anwendung ordnet ein eigenes Konto je Inhaber zu; Teamverwaltung
ist geschlossen. Die Abschlussroute prüft zusätzlich die Mitgliedschaft und Rolle
`owner`. Gleichzeitige oder wiederholte Abschlüsse derselben Version liefern den
ursprünglichen Nachweis. Der Textdownload liefert den eingefrorenen Inhalt exakt;
das PDF wird daraus neu gesetzt und kann abweichende technische PDF-Metadaten haben.
Der Kontogesamtexport enthält Nachweise und Vorlage in `privacy.json`.

`privacy_templates` speichert den bearbeitbaren Entwurf auf Kontoebene. Absenderdaten
werden nur beim ersten Vorschlag übernommen, gespeicherte Änderungen nicht damit
überschrieben. PDF-Export erfordert Pflichtfelder, Angaben zu DSB, Drittländern und
automatisierten Entscheidungen sowie die ausdrückliche Prüfung durch den Vermieter.
Die bedingten Angaben zu Garantien/Bezugsweg und Entscheidungslogik werden bei
zutreffender Auswahl verpflichtend. Neue Bearbeitung setzt die Prüfbestätigung zurück.

## Geprüfte Schreib- und Übertragungswege

- `domainRequest`: zentrale Prüfung vor fachlichen POST/PUT/PATCH-Aufrufen,
  einschließlich Mieter, Kontakte, Wohnungen/Freitexte, Vermietung/Bewerbungen,
  Dokumentmetadaten, Uploads, Kosten, Anliegen, Exposés und Abrechnungen.
  Schnellaktionen benutzen diese gleichen APIs. Auch unbekannte spätere fachliche
  Schreibressourcen fallen zunächst unter diese Prüfung.
- `scripts/cloud-import.js`: Prüfung vor Übertragung und erneut in Import- und
  Datei-Schreibtransaktionen. Keine Umgehung durch den privilegierten Importzugang.
- MCP: Prüfung vor dem externen Zugriff auf Verwaltungsdaten.
- Assistenten: Prüfung bei Auftragsausführung, auch für vor Aktivierung eingereihte
  Aufträge. Administrativer Kontogesamtexport und Kontolöschung bleiben verfügbar.
- Lesen eigener Bestandsdaten und DELETE bleiben verfügbar. Einstellungen,
  Vertragsabschluss und Vorlagenbearbeitung sind unabhängig erreichbar.
- Die lokale Express/lowdb-Entwicklungsanwendung hat weder Vermieterkonten noch
  Cloud-Anmeldung und bietet diesen elektronischen Vertragsschluss nicht an.
  Sie darf nicht als öffentliches Mehrkontensystem bereitgestellt werden.

## Prüfung

```powershell
npx.cmd vitest run server/tests/privacy.test.js server/tests/privacy-transfers.test.js src/__tests__/PrivacySettings.test.jsx
node scripts/privacy-check.js
npm.cmd run test:cloud
```

`privacy-check.js` erstellt eine isolierte Docker-PostgreSQL-Datenbank mit tatsächlicher
Laufzeitrolle und RLS, verwendet ausschließlich synthetische freigegebene Testangebote
im Testprozess und erstellt PDFs mit Chromium. Es verbindet sich nicht mit einer
konfigurierten Produktivdatenbank. PDF-Prüfdateien liegen unter `test-results/privacy/`.
Die produktive Cloudflare-Browser-Bindung muss nach Deployment zusätzlich geprüft werden.
