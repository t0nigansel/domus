# Domus – Datenschutzunterlagen und Abschlussstand

Stand: 16.11.2026. Interne Arbeitsunterlage; keine Veröffentlichung oder Erklärung
gegenüber Dienstleistern. Die öffentlichen Bedingungen wurden recherchiert,
die tatsächlich im Betreiberkonto vereinbarten Fassungen damit nicht automatisch nachgewiesen.

## 1. Vorbereitete Unterlagen

- AVV.md: kundenspezifisch ausfüllbarer Vertragsentwurf mit Weisungen,
  Vertraulichkeit, Unterstützung, Vorfallmeldung, Unteraufträgen, Kontrolle und Rückgabe/Löschung.
- ANLAGEN.md: Verarbeitung, TOM, Anbieter-/Empfängerkette und Aufbewahrung mit
  belegtem technischen Stand und ausdrücklich gekennzeichneten Lücken.
- Datenschutzerklärung in src/pages/LegalPage.jsx: öffentliche Information über
  eigene Betreiberzwecke und Verarbeitung im Auftrag; sie ersetzt keinen AVV-Abschluss.

Ein Abschluss kann für den ersten Fremdnutzer manuell durch dokumentierte
Erklärungen beider Parteien erfolgen. Eine Checkout- oder Signaturplattform ist
dafür nicht bereits implementiert oder als Voraussetzung unterstellt.
Es werden keine Zahlungsverträge und keine automatische Preis-/Abovereinbarung eingeführt.

## 2. Status und noch benötigte konkrete Entscheidungen

| Punkt | Status / nächster Nachweis |
| --- | --- |
| Anbieter Cloudflare | Öffentlicher DPA recherchiert. Im eigenen Konto prüfen, welcher Vertragspartner und welche Fassungen gelten; Vertrags-/Annahmebeleg, Subprozessorliste und Übermittlungsgrundlage mit Abrufdatum sichern. |
| Anbieter Neon | Aktuelle öffentliche Neon-/Databricks-Vertragskette recherchiert. Eigene Vertragsfassung, Datenbankregion, tatsächliche Kopien-/Protokollfristen und Transfergrundlagen nachweisen; nicht allein ein älteres Neon-PDF übernehmen. |
| Supportpostfach | Nutzer bestätigt am 16.11.2026: privates Outlook-/Microsoft-365-Konto. Kein geeigneter geschäftlicher DPA nachgewiesen. Für Nutzung als Supportinfrastruktur ist ein passend vertraglich abgesicherter Dienst auszuwählen oder die zulässige Rollen-/Vertragsgrundlage des konkreten Produkts gesondert zu klären. Keine automatische Tarifbuchung vorgenommen. |
| KI-Anbieter | BYOK ist implementiert. Für den gewählten Anbieter den Vertragspartner, Rollen, Auftragsumfang, Aufbewahrung und Übermittlungen konkret festhalten. API-Schlüssel und Auftragscheckbox allein sind keine vollständige rechtliche Grundlage für sämtliche Mieterdaten. |
| Aufbewahrung | Technische Token-/Archiv-/Bereinigungszeiten sind erfasst. Anbieterfristen, Supportfristen und lokale Wartungskopien bleiben konkret zu bestimmen. |
| Betreiberzugriffe | Tatsächlich aktivierte MFA, Endgeräteschutz und Zugriff auf lokale Kopien sind noch zu bestätigen. Nur nachgewiesene Maßnahmen in die abschließende TOM-Fassung übernehmen. |
| Verfügbarkeit | Betreiber verzichtet vorerst auf eigenen Wiederherstellungstest und vertraut den Infrastruktur-Anbietern. Nicht als erfolgreich getestete Wiederherstellung dokumentiert. Keine neue Backup- oder Monitoring-Funktion beauftragt oder eingerichtet. |
| Kundenvertrag | Entwurf vollständig zur Durchsicht vorbereitet; noch keine Kundenpartei eingetragen und keine Annahme erfolgt. Auch bestehende Registrierungen nicht rückwirkend als Zustimmung behandeln. |

### Support mit dem bestätigten privaten Postfach

Bis zur Klärung keine Mietverträge, Mieterlisten, Rechnungen oder ungeschwärzten
Screenshots aktiv per E-Mail anfordern. Fehlermeldung, betroffene Funktion und
anonymisierte Beschreibung genügen für die erste Eingrenzung. Zugangsdaten und
API-Schlüssel werden niemals angefordert. Gehen trotzdem Auftragsdaten ein,
Zugriff begrenzen, Vorgang bewerten, weitere Verteilung vermeiden und die
erforderliche Bereinigung mit dem Auftraggeber abstimmen.

Auch Absender-/Kontaktdaten sind personenbezogene Daten. Diese Handhabung löst
die Vertragsfrage des privaten Postfachs nicht allein und wird nicht als
abschließende Datenschutzfreigabe ausgegeben.

## 3. Entwurf Verzeichnis der Verarbeitungstätigkeiten

Die folgenden Einträge sind ein Ausgangspunkt für die Dokumentation des
Betreibers. Rollen, erforderliche Zwecke und tatsächliche Aufbewahrung werden
bei Änderungen der Leistung oder Dienstleister aktualisiert.

### Eigene Verantwortlichkeit des Betreibers

| Tätigkeit | Zweck / Personen / Daten | Empfänger / Dauer / Grundlage |
| --- | --- | --- |
| Nutzerkonto | Bereitstellung des persönlichen Zugangs; Nutzer; Name, E-Mail, Passwort-Hash, Bestätigung und Sitzung | Cloudflare/Neon; während Nutzung, technische Token-/Sitzungsregeln gemäß Anlage 4; Vertragserfüllung und erforderliche Sicherheitsmaßnahmen |
| Betriebssicherheit | Zugriffsschutz und Bearbeitung technischer Fehler; Nutzer/Besucher; IP-/Verbindungsdaten, Fehlercode, Anfragelimits | Cloudflare/Neon; tatsächliche Diensteinstellungen und erforderliche Dauer noch konkret nachweisen; berechtigtes Interesse unter dokumentierter Interessenabwägung |
| Kontakt/Support | Beantwortung von Anliegen; Anfragende; Kontaktdaten, Nachricht und nötige technische Angaben | Cloudflare Email Routing / privates Microsoft-Postfach, Vertragsklärung offen; keine dauerhaft pauschale Aufbewahrung; vorvertragliche/vertragliche Bearbeitung bzw. berechtigte Interessen je Vorgang |
| Vertragsnachweise | Nachweis vereinbarter Rechte und Pflichten; Vermieter/Vertreter; Partei, Kontakt, Vertragsfassung, Annahme und Datum | Geschützte Vertragsablage noch festzulegen; Dauer nach erforderlichen Nachweiszwecken/gesetzlichen Vorgaben; keine unbefristete Speicherung aller Fachinhalte daraus ableiten |

### Verarbeitung im Auftrag der Vermieter

| Tätigkeit | Kategorien / Weisung | Empfänger und Schutz |
| --- | --- | --- |
| Bestands-/Mietverwaltung | Daten und Personen gemäß Anlage 1; Eingaben, Änderungen, Export und Löschung durch den jeweiligen Auftraggeber | Cloudflare und Neon; kontobezogene Zugriffskontrolle und TOM gemäß Anlage 2 |
| Dokumente und Auswertungen | Hochgeladene Inhalte, abgeleitete PDFs/ZIPs und Kosten-/Abrechnungsdaten; jeweils angeforderte Funktion | Cloudflare R2, Workflows und Browser Run; keine öffentliche Dateiablage |
| Optionale KI-Verarbeitung | Ausgewählte Fakten und Unterlagen; dokumentierter Einzelauftrag; Anbieter-/Vertragsmodell vor Nutzung konkretisieren | Gewählter persönlicher API-Anbieter gemäß Anlage 3; Zustimmung in UI ist nicht mit einer umfassenden datenschutzrechtlichen Rechtsgrundlage gleichzusetzen |
| Optionaler MCP-Lesezugriff | Eigene Daten und Dokumente des Kontos; OAuth-Freigabe des Nutzers | Vom Nutzer verbundener Empfänger; Widerruf in Domus, Behandlung bereits übermittelter Daten beim Empfänger gesondert |

Auftraggeber, Weisungs-/Kontaktadresse, bei ihm betroffene Datenkategorien und
gegebenenfalls weitere berechtigte Personen werden mit seiner Vertragsfassung
geführt. Ein verlinkter unveränderlicher Vertrag mit Anlagen ist dafür aufzubewahren.

## 4. Ablauf für Betroffenenanfragen

1. Eingang und gewünschte Maßnahme mit Datum erfassen; keine unnötigen Ausweis-
   oder Vertragskopien anfordern. Identität und Berechtigung angemessen prüfen.
2. Eigene Kontodaten des Betreibers von Mieterdaten im Auftrag unterscheiden.
   Für letztere den zuständigen Vermieter informieren; keine Daten an beliebige Anfragende herausgeben.
3. Erforderliche Suche, Export, Berichtigung, Einschränkung oder Löschung mit
   Auftraggeber und gegebenenfalls Dienstleistern abstimmen. Gesetzliche Antwortfristen beachten.
4. Anbieter-/Wartungskopien und dokumentierte Aufbewahrungsgründe berücksichtigen.
   Keine sofortige vollständige Löschung zusagen, wenn sie nicht nachgewiesen ist.
5. Maßnahme, Ausnahmen und Antwort nachvollziehbar dokumentieren; Nachweis auf
   erforderliche Angaben beschränken und nicht komplette Mieterakten in Tickets kopieren.

## 5. Ablauf bei Datenschutzvorfällen

1. Zeitpunkt der Kenntnisnahme, betroffene Komponenten und sichere Beweisinformationen
   festhalten; öffentlich zugängliche Daten und kompromittierte Zugänge soweit möglich sperren.
2. Umfang und Betroffene bestimmen, ohne durch Tests weitere Daten offenzulegen.
3. Betroffene Auftraggeber unverzüglich mit bekannten Fakten und Kontakt informieren;
   fehlende Angaben nachreichen. Eigene Verantwortlichkeit separat bewerten.
4. Erforderliche Meldungen an Aufsicht und Betroffene anhand der gesetzlichen
   Voraussetzungen und Fristen prüfen. Die Vorbereitung dieses Ablaufs ist kein Ersatz einer Vorfallbewertung.
5. Ursache beheben, Anbieter einbeziehen, Maßnahmen und weitere Kommunikation dokumentieren.

## 6. Manueller Vertragsabschluss für den ersten Fremdnutzer

1. Die offenen Angaben der Anlagen abschließen und Vertragsfassung ohne Entwurfsstatus
   mit eindeutiger Versionskennung fixieren. Rechtliche Prüfung der konkreten Konstellation einholen.
2. Name/Firma, Anschrift, Ansprechpartner und zugehöriges Domus-Konto des
   Auftraggebers eintragen. Vertrag inklusive Anlagen speicherbar übergeben.
3. Annahme beider Parteien dokumentieren; keine fremden Konten als bereits
   gebunden markieren. Zeitpunkt, Erklärung und exakt vereinbarte Fassungen geschützt archivieren.
4. Kopie für den Auftraggeber bereitstellen. Bei späterer automatischer Integration
   Annahme serverseitig mit Kontozuordnung und Versionsbezug erfassen; keine bloße UI-Checkbox ohne Nachweis.
5. Dienstleisteränderungen nach dem vereinbarten Informations-/Widerspruchsverfahren
   behandeln; Änderungen nicht stillschweigend in bereits angenommene Dateien überschreiben.

## 7. Quellen und Grenzen

Aktuelle öffentliche Quellen stehen in ANLAGEN.md. Zusätzlich:
[DSGVO](https://eur-lex.europa.eu/legal-content/DE/TXT/HTML/?uri=CELEX:32016R0679),
[Datenschutzaufsicht Sachsen zur Auftragsverarbeitung](https://www.datenschutz.sachsen.de/auftragsverarbeitung.html),
[Microsoft: Abgrenzung Verbrauchervertrag](https://www.microsoft.com/en-us/servicesagreement/faq).

Diese Bearbeitung führt keine Vertragsannahme bei Cloudflare, Neon, Microsoft oder
einem KI-Anbieter aus. Sie ändert keine Produktionseinstellungen, richtet keine
Alarme ein und führt weder Wiederherstellung noch den späteren Computeruse-Abnahmetest durch.
