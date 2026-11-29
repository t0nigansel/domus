# Upcoming Features

Ideen, die noch nicht entschieden oder eingeplant sind.

---

## E-Mail in Domus (einfacher Mailclient)

**Stand:** Idee, noch nicht entschieden (Notiz vom 15.11.2026)

### Idee
Vermieter schreiben regelmäßig E-Mails an Mieter und Handwerksfirmen. Das soll direkt in Domus gehen.

- Jeder Nutzer bekommt eine Standard-Adresse, die Domus bereitstellt.
- Unter *Einstellungen* kann er stattdessen einen eigenen Mailanbieter anbinden (IMAP).
- Der Client soll bewusst sehr einfach bleiben.

### Mehrwert gegenüber einem normalen Mailprogramm
Mails werden mit dem Kontext in Domus verknüpft: Mieter, Wohnung, Schadensmeldung, Handwerker. Dazu kommen Vorlagen (z. B. Nebenkostenabrechnung, Terminankündigung) und Anhänge direkt aus den Dokumenten.

### Offene Grundsatzfrage
Sollen Mieter Domus als **eigenen Kanal** erleben (neue Adresse) oder soll Domus **unsichtbar** bleiben (Antworten gehen an die gewohnte Adresse des Vermieters)?

### Was zu bedenken ist

**IMAP allein reicht nicht**
- IMAP ist nur zum Empfangen. Zum Senden braucht es zusätzlich SMTP.
- Gmail und Microsoft 365 verlangen praktisch OAuth2. Basic Auth ist bei Microsoft abgeschaltet, bei Gmail gehen nur noch App-Passwörter mit 2FA. Nötig sind also OAuth-Apps bei Google und Microsoft. Google prüft Apps mit Zugriff auf Mails aufwendig (Security Assessment).
- Zugangsdaten verschlüsselt speichern, mit Schlüssel außerhalb der Datenbank. Dazu Token-Refresh und eine Fehleranzeige, wenn die Verbindung abläuft.

**Laufzeitumgebung**
- Cloudflare Workers sind zustandslos, IMAP braucht lange Verbindungen (IDLE). Realistisch: Abruf per Cron Trigger oder ein Durable Object pro Postfach.
- Ob IMAP-Bibliotheken (z. B. imapflow) auf Workers laufen, ist ungeklärt und muss mit einem Prototyp geprüft werden. Das ist das größte technische Risiko.

**Eigene Standard-Adresse heißt: selbst Mailanbieter sein**
- Empfang z. B. über Cloudflare Email Routing in einen Worker, Anhänge in R2.
- Versand über einen Dienst (Postmark, SES, Resend o. ä.), dazu SPF, DKIM, DMARC und Bounce-Handling.
- Missbrauchsschutz und Versandlimits, damit die Domain nicht auf Sperrlisten landet.
- Spamfilter für eingehende Mails.

**Sicherheit**
- Fremdes HTML konsequent bereinigen (Sanitizing) und in einem abgeschotteten iframe anzeigen, sonst droht XSS.
- Externe Bilder standardmäßig blockieren (Tracking-Pixel).
- Größenlimits für Anhänge, möglichst ein Virenscan.

**Recht (DSGVO / Mietrecht)**
- Personenbezogene Daten Dritter: Auftragsverarbeitungsverträge (AVV) mit allen Dienstleistern, Lösch- und Aufbewahrungsregeln, auch nach dem Auszug eines Mieters.
- E-Mail genügt nicht jeder Form. Eine Kündigung braucht Schriftform (§ 568 BGB), eine E-Mail ist dafür unwirksam. Ein Mieterhöhungsverlangen geht in Textform, der Zugang ist aber schwer nachzuweisen. Bei solchen Vorlagen einen Hinweis zeigen.

**Funktionen, die auch ein einfacher Client braucht**
- Threads: Antworten über die Header Message-ID und In-Reply-To zuordnen.
- Gesendete Mails per IMAP auch im echten „Gesendet“-Ordner ablegen.
- Nur Mails von bekannten Kontakten synchronisieren, nicht das ganze Postfach.
- Mehrere Nutzer: Gehört das Postfach dem Nutzer oder der Organisation? Was passiert, wenn jemand das Team verlässt?

### Vorschlag für die Umsetzung in Phasen
1. **Nur Versand:** Mails aus Domus senden, über einen Versanddienst. Absender „Name via Domus“, Reply-To ist die echte Adresse des Nutzers. Jede Mail wird beim Mieter oder Vorgang abgelegt. Bringt den größten Nutzen bei kleinem Risiko.
2. **Antworten empfangen:** Jede Unterhaltung bekommt eine eigene Antwortadresse (z. B. `reply+<id>@mail.<domain>`). Antworten landen automatisch beim richtigen Vorgang, ohne IMAP.
3. **Eigenes Postfach anbinden:** IMAP/SMTP mit OAuth für Gmail und Microsoft. Erst wenn Nutzer es wirklich vermissen.

Mit Phase 1 und 2 wäre ein volles Standard-Postfach pro Nutzer womöglich gar nicht nötig.

---

## MCP-Server für Domus

**Stand:** Idee, noch nicht entschieden (Notiz vom 15.11.2026)

### Idee
Domus bekommt einen MCP-Server, damit ein Vermieter seine Daten aus einem KI-Assistenten heraus abfragen kann. Zugriff hat ausschließlich der jeweilige Vermieter auf seine eigenen Daten.

### Gut geeignet: Lesen und Auswerten
- **Fragen zum Bestand:** leerstehende Wohnungen, auslaufende Mietverträge, Kaltmieten je Mieter.
- **Wohnungsdossier:** alle Daten zu einer Wohnung als Zusammenfassung (Mieter, Vertrag, Kosten, offene Schäden, Dokumente).
- **Kosten und Finanzen:** Kosten je Wohnung und Jahr, Vergleich mit dem Vorjahr, Zuarbeit für Nebenkostenabrechnung oder Anlage V.
- **Dokumentensuche:** Dokumente finden und nach Inhalt befragen (z. B. „Was steht im Vertrag zu Schönheitsreparaturen?“). Hier ist der Nutzen am größten.
- **Schadensmeldungen:** offene Vorgänge, Verlauf, was am längsten liegt.

### Gut geeignet: Entwürfe ohne Risiko
- **Texte vorbereiten:** Schreiben an Mieter, Auftrag an Handwerker, Terminankündigung, gefüllt mit echten Daten aus Domus. Nur als Entwurf, ohne Versand. Passt zur E-Mail-Idee oben.
- **Prüfungen:** fehlender unterschriebener Vertrag, nicht erfasste Kaution und ähnliche Lücken.

### Später und mit Vorsicht: Schreiben
- **Unkritisch:** Schadensmeldung anlegen, Notiz hinzufügen, Kostenposition erfassen (z. B. aus einer ausgelesenen Rechnung).
- **Besser nicht über MCP:** Mietverhältnisse anlegen oder beenden, Daten löschen, E-Mails versenden. Fehler sind teuer, und über eingeschleuste Anweisungen in Dokumenten oder Mails (Prompt Injection) könnte der Assistent zu so einer Aktion verleitet werden. Das gehört in die Oberfläche, mit bewusster Bestätigung.

### Zugriff nur für den jeweiligen Vermieter
- **Anmeldung per OAuth:** entfernter MCP-Server, der Nutzer meldet sich mit seinem Domus-Konto an. Passt zur Cloudflare-Umgebung.
- **Dieselbe Rechteprüfung wie die App:** Die MCP-Werkzeuge rufen die bestehende Domain-API auf und machen keine eigenen Datenbankabfragen. So gilt die Trennung zwischen den Vermietern automatisch auch hier.
- **Getrennte Berechtigungen (Scopes):** Lesen und Schreiben getrennt, Lesen als Standard.
- **Widerruf und Protokoll:** verbundene Assistenten unter Einstellungen anzeigen und trennen können, schreibende Zugriffe protokollieren.
- **Datenschutz:** Über MCP gehen Mieterdaten an den KI-Anbieter des Nutzers. Beim Verbinden klar darauf hinweisen.

### Vorschlag für den Start
Eine erste Version mit fünf bis acht reinen Lesewerkzeugen: Wohnungen, Mietverhältnisse, Mieter, Kosten, Schäden, Dokumentensuche und Dossier. Schreibzugriffe erst später und einzeln freigeben.
