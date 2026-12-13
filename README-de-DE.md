# Claude Code Usage

🌐 **Sprache**: [Hauptseite](README.md) · [English](README-en.md) · **Deutsch** · [繁體中文](README-zh-TW.md) · [简体中文](README-zh-CN.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [Português (Brasil)](README-pt-BR.md) · [Bahasa Indonesia](README-id.md) · [Türkçe](README-tr.md) · [Français](README-fr.md)

**Lokale Nutzungsübersicht für Claude Code und Codex in der VS-Code-Statusleiste.**
Die Erweiterung liest lokale Nutzungsprotokolle und zeigt Anbieter-Daten mit
jeweils passender Bedeutung an. Sie ist **kein Abrechnungswerkzeug**.

## Visualisierungs- und Quotenupdates

Wähle `tr` für Türkisch oder `auto` für die VS-Code-Sprache. Unter den gängigen Zeitzonen findest du **(UTC+03:00) İstanbul** (`Europe/Istanbul`).

- Die Auszeichnungsseiten von Claude und Codex verwenden ein klareres gemeinsames Layout. Grafiken behalten ihre volle Größe mit Rangverzierungen am Rand; Freigabekarten stellen die Grafiken in zentrierten Abzeichenreihen heraus. Vergabekriterien bleiben erhalten.
- Projektdiagramme bündeln den gewählten 30/90-Tage-Zeitraum, die indizierte Token-Teilsumme und die Abdeckung über ausgerichteten Legenden und Diagrammen. Zuerst erscheinen aktuelle Daten; die gewählte Scrollposition bleibt erhalten. Tages-, Wochen- und Monatsansichten, Projektfilter sowie unbekannte Werte, Nullen und Teilsummen bleiben verfügbar.
- Für Beträge gibt es ein optionales kompaktes Layout; Standard bleibt voreingestellt. Die Beträge erscheinen getrennt nach Anbieter. Änderungen erfordern eine neue bestätigte Vorschau; gespeicherte SVG-Bytes werden zurückgelesen und mit ihr verglichen.
- Siebentägige Mengen- und anbieterbezogene Betragsauszeichnungen verwenden abgeschlossene rollierende Fenster aus sieben Kalendertagen. Vorhandene Auszeichnungen behalten ihre Aufzeichnungen und werden als frühere Regeln gekennzeichnet; fehlende Evidenz erzeugt keine Daten. Tatsächliche Quoten-Resetzyklen bleiben unverändert.
- Codex berücksichtigt GPT-6.3 Astra bei Auszeichnungen für API-Gegenwerte und bei den Kosten pro Denkstufe. Bereits verdiente Abzeichen behalten ihre ursprüngliche Preisgrundlage.
- Die Analyse für Claude, Codex und Antigravity zeigt zuerst die Kennzahlen des gewählten Zeitraums, danach Beobachtungen, Belege und Hinweise. Ausgabe pro verstrichener Stunde und beobachtete Nutzungsänderungen bleiben standardmäßig aus; Teilabdeckung bleibt sichtbar. Stundenausgabe ist keine Generierungs-TPS, Änderungen belegen keine Ursachen.
- Codex kann Eingabe, Ausgabe und Cache gemeinsam über das optionale `codex.statusBarUsageFormat` anzeigen; leer bleibt die bisherige Metrik. Siehe [Formatdetails](CHANGELOG.md).
- Die Claude-Quotenabfrage nutzt den aktuellen OAuth-Endpunkt und speichert erneuerte Zugangsdaten. Siehe [lokale Daten](LOCAL-DATA.md).

Diese Updates bewahren die lokale Nutzungsverarbeitung. Claude nutzt den bestehenden OAuth-Erneuerungsablauf. Siehe [lokale Daten und Löschung](LOCAL-DATA.md).

## Auf einen Blick

- **Ruhigere Aktualisierung und klare Wiederherstellung:** Die Pause gilt für beide
  Seiten, nicht für Hintergrunderfassung und Statusleiste. Fehler behalten geprüfte
  Daten; Nachindizierung und Wiederholungswartezeit sind getrennt. Unveränderte,
  ausgeblendete Panels verwenden begrenzte Caches.
  Vollständig indizierte Codex-Historien bleiben bei neuen Protokolldaten ruhig;
  mehrdeutige Sitzungen bleiben ein Qualitätshinweis, kein wiederholter Nachlauf.
- **Genaue Vorschauen und sichere Einstellungen:** KI-Ziel, Format und Modell sind
  sichtbar, ohne stillen Anbieterwechsel. Share Cards exportieren das bestätigte SVG;
  geänderte Optionen verlangen eine neue Vorschau. Zurücksetzen behält den API-Schlüssel,
  und das Codex-Verzeichnis lässt sich auf beiden Einstellungsseiten korrigieren.
- **Begrenzte Preisdiagnosen:** Warnungen zu unbekannten Modellen werden pro
  Extension-Host-Lauf dedupliziert und insgesamt begrenzt ([#122](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/issues/122)).
  Abgelaufene Analysebeiträge
  bleiben leer, ohne laufende inkrementelle Aktualisierungen zu stören.
- **Neue Modelle und sichere Aktualisierung:** eigene Standard-/Cachepreise für
  Opus 5.5, Sonnet 5.5, GPT-6.1 Sol, GPT-6 Sol und GPT-6 Luna. Ungültige Modellfelder
  blockieren nicht den gesamten Index; Aggregate werden nur einmal pro Aktualisierung
  kopiert. Hintergrundresultate und Preisabrufe sind begrenzt. Unbekannte Codex-IDs
  bleiben ohne geschätzten Preis.
- **Große Historien:** unveränderte Inhaltszuordnung nutzt den Cache, KI-Steuerelemente
  bleiben aktuell. Anzeigeänderungen wiederholen keinen abgeschlossenen Kaltaufbau;
  verspätete Indexresultate können aktualisierte Preise nicht überschreiben.
  Die heutige Zuordnung wird pro Kalendertag zwischengespeichert: unveränderte
  Minutenabfragen innerhalb einer Stunde aktualisieren den Countdown ohne die gesamte
  Historie zu durchlaufen. Die stündliche Aktualisierung verborgener Bereiche berechnet
  die Inhaltszuordnung weiterhin einmal neu.
- **Sicheres Upgrade:** unveränderte Abfragen erhalten bestätigte Vorschauen; ein Wechsel
  des Claude-Verzeichnisses verwirft alte Daten auch bei pausierter Aktualisierung. Bestehende
  API-Schlüssel ohne explizites Format behalten Anthropic. Bei einem Konflikt Format und URL
  in den Einstellungen bewusst wählen und erneut prüfen. Neue Installationen verwenden
  OpenAI-kompatible Vorgaben, ohne alte Schlüssel still an einen anderen Host umzuleiten.
- **Claude Code:** geschätzte Token-Kosten und, bei gültiger Anmeldung, die
  offiziellen 5-Stunden- und Wochenquoten des aktiven Claude-Profils.
- **Codex:** heute verarbeitete Token und die zuletzt beobachtete
  verbleibende Wochenquote. Die Quote ist kein garantierter Live-Kontostand.
- **Dashboard:** Tages-, 30-Tage- und Gesamtansicht sowie Sitzungen, Projekte
  und aufbereitete lokale Empfehlungen. Diagramme lassen sich nach Monat,
  Tag und Stunde aufklappen, ohne beim Klick die Protokolle erneut zu lesen.
- **Teilen:** Ein gemeinsamer Arbeitsbereich mit Vorschau vor dem Export.
  Lokaler SVG-/Markdown-Export bleibt lokal; eine Veröffentlichung auf GitHub
  erfordert eine gesonderte Bestätigung. Die Funktion ist standardmäßig an
  und lässt sich in den Einstellungen ausschalten.

![Codex-Übersicht, synthetische Daten](images/v2.3.1/codex-overview-zh-CN-dark.png)

Das Bild nutzt synthetische Daten, nicht das Konto einer Person. Weitere
Abbildungen und Details stehen in der [ausführlichen englischen Hauptseite](README.md).

## Neu in v2.6

- **Budgets und Export** – Lege Tages- oder Monatsbudgets fest, aktiviere bei Bedarf Benachrichtigungen, exportiere Nutzungsdaten als CSV oder JSON und sichere die Dashboard-Einstellungen. Der Sitzungsexport umfasst alle indizierten Sitzungen im gewählten Zeitraum. Der Vergleich zeigt geschätzte Kosten je Anbieter. Die Codex-Schätzung berücksichtigt GPT-6.3 Astra.
- **Claude-Index und Analyse** — ein Hintergrundprozess speichert den lokalen Nutzungsindex für den nächsten Start. Sind die Daten vorhanden, zeigt das Dashboard Denk-Tokens, Cache-Laufzeiten, Aufwand und Subagenten an. Die Analyse für Codex und Antigravity folgt dem Aufbau von Claude und nutzt nur lokal belegte Kennzahlen des jeweiligen Anbieters.
- **Erfolge und Quoten** — entdecke Auszeichnungen für Antigravity, für mehrere Anbieter und für die Arbeitsweise mit Claude. Beim erneuten Abgleich wird auch der lokale Antigravity-Verlauf berücksichtigt. Mit `{5h.eta}` zeigt die Statusleiste bei ausreichender Datenlage die geschätzte Zeit bis zur Ausschöpfung der Claude-Fünf-Stunden-Quote. Die Claude-Prognose lässt sich unter der Nutzungsübersicht aufklappen. Beim wöchentlichen API-Gegenwert zeigen kurze Angaben Zeitraum und Preisabdeckung.
- **Statusleiste und Seitenleiste** — aktiviere Schnellaktionen beim Überfahren der Statusleiste, eine Anbieterübersicht oder die Seitenleiste „Usage Companion“ für Nutzung, Quoten und Sitzungen. Zeige in der Statusleiste zwei beliebige oder alle drei aktivierten Anbieter nebeneinander an, etwa Codex + Antigravity. Wähle den verbrauchten Anteil der Wochen- oder Fünf-Stunden-Quote oder die jeweilige Nutzungskennzahl. „Automatisch“ bleibt voreingestellt.
- **Zeitraum und Teilen** — wähle den gemeinsamen Zeitraum direkt über den Daten. Der Vergleich steht vor den Freigabeoptionen. Fehlen Preise, zeigen geteilte Heatmaps die Zwischensumme der bepreisten Nutzung. Die gestrichelten Rahmen entfallen.
- **Sitzungen und Einstellungen** — springe von Datum, Modell, Projekt oder Branch zu passenden Sitzungen und öffne Claude-Transkripte in einem Einschub. Durchsuche Einstellungen, prüfe Statusleistenformate in der Vorschau und bearbeite Modellpreise in einer Tabelle. Wenn Dateizugriffe zu genau einem registrierten Ordner passen, kennzeichnet Antigravity die Projektzuordnung als abgeleitet.

Weitere Informationen stehen im [Changelog](CHANGELOG.md) und unter [lokale Daten und Datenschutz](LOCAL-DATA.md).

## Neu in v2.5

<details>
<summary>v2.5 · lokale Erfolge, Quotentempo und komprimierte Historie</summary>

- **Lokale Erfolge** — Abzeichen, Fortschritt und nächste Ziele im Überblick. Standardmäßig
  aktiv; in den Einstellungen unter „Local achievements“ abschaltbar (`enableAchievements`).
  Daten beruhen auf vorhandenen Logs, nicht auf der gesamten Kontohistorie; manuelle
  Kalibrierung aktualisiert unterstützte Datumsangaben.
- **Erfolgskarten teilen** — verdiente Abzeichen wählen, die Karte prüfen und ausdrücklich
  als lokale SVG-Datei exportieren. Ohne GitHub-Anmeldung oder automatischen Upload.
- **Heatmaps teilen** — Claude, Codex oder beide sowie Token oder optionale API-Äquivalenzbeträge
  wählen. Beträge sind Schätzungen, keine Rechnungen; Anbieterbeträge bleiben getrennt.
- **Wöchentliches Quotentempo** — optionale Prognose aus vorhandenen Wochenquoten-Beobachtungen,
  standardmäßig aus. Sie braucht aktuelle, verlässliche Daten; für aktuelle Codex-Logs
  ist keine Prognose verfügbar.
- **Komprimierte Codex-Historie** — `.jsonl.zst` neben `.jsonl` lokal lesen, ohne Quelllogs
  zu ändern, entpackte Kopien zu speichern oder dieselbe Historie doppelt zu zählen.

Details zu Datumsabdeckung, Export, Speicherung und Quoten stehen im
[Changelog](CHANGELOG.md) und unter [lokale Daten und Datenschutz](LOCAL-DATA.md).

</details>

## Antigravity (Beta)

- **Schreibgeschützte lokale Transkript-Indizierung** — liest optional `~/.gemini/antigravity/brain/*/.system_generated/logs/transcript.jsonl` und `~/.gemini/antigravity-cli/...` (oder `antigravity.dataDirectory`) inkrementell über Byte-Offsets, ohne Antigravity-SQLite-Dateien anzufassen.
- **Optionale offizielle `agy`-Quotenabfrage** — standardmäßig aus (`antigravity.quota.enabled`); startet bei Aktivierung schreibgeschützt `agy -p /usage --output-format json` für Modellpool-Quoten und den wöchentlichen Gegenwert.
- **Optionale `customModelPricing`-Preise** — eigene JSON-Preise für unbepreiste Modelle; ohne Eintrag bleibt „Unpriced“ (`—`).
- **Drei-Anbieter-Ansicht & Vergleich** — ergänzt `Antigravity (Beta)`- und `Compare`-Tabs sowie 3-Anbieter-Heatmaps (`claude`, `codex`, `antigravity`, `both`, `all`). Siehe [lokale Daten und Datenschutz](LOCAL-DATA.md).

## Daten richtig lesen

Bei Codex gilt **verarbeitet = Eingabe + Ausgabe** und **nicht gecachte Nutzung
= nicht gecachte Eingabe + Ausgabe**. Gecachte Eingabe ist bereits Teil der
Eingabe; Reasoning ist bereits Teil der Ausgabe. Diese Werte dürfen nicht
nochmals addiert werden. Angezeigte API-Äquivalentkosten sind Schätzungen
anhand bekannter Modellpreise, **keine Rechnung oder Abo-Belastung**.
Claude- und Codex-Kosten oder Quoten werden nicht zusammengerechnet.
Fehlende oder noch nicht indizierte Protokolle können die Anzeige verkleinern;
die Codex-Quote bleibt die letzte lokale Beobachtung.

## Installation und Datenschutz

Im Dashboard lassen sich über **Einstellungen exportieren** und **Einstellungen importieren** übertragbare Einstellungen als JSON-Datei sichern und einlesen. Zugangsdaten, lokale Pfade, Freitext und Nutzungsdaten bleiben auf der ursprünglichen Installation.

In VS Code unter **Erweiterungen** nach `Claude Code Usage` suchen oder
`ext install GrowthJack.claude-code-usage` ausführen. Das Dashboard öffnet
sich über die Statusleiste oder den Befehl **Show Usage Details**.
Sprache, Datenverzeichnis und Anzeigeoptionen können in den Einstellungen
angepasst werden. Claude-Protokolle werden lokal gelesen; der Codex-Index
speichert abgeleitete, pseudonyme Nutzungsdaten statt Gesprächsinhalten.
Die Indizes sind nach Protokollverzeichnis, Profil-Salt und Zeitzone getrennt.
Ein Neuaufbau betrifft nur den aktiven Index; „Alle löschen“ umfasst alle exakt
zugehörigen Indexdateien in diesem Erweiterungsspeicher.
Ein Zeitzonenwechsel kann einen vollständigen, nachweislich quellengleichen
Checkpoint schreibgeschützt wiederverwenden; nur Tages-/Stundenwerte werden
migriert, ohne die Haupthistorie neu aufzubauen.
KI-Beratung ist optional und sendet erst nach Vorschau und ausdrücklichem
Senden mit einem eigenen API-Schlüssel. Einzelheiten und Löschwege:
[Lokale Daten und Datenschutz](LOCAL-DATA.md).

Die vollständige Funktionsbeschreibung steht auf [Englisch](README.md)
und [vereinfachtem Chinesisch](README-zh-CN.md). Fehler und Vorschläge sind
unter [Issues](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/issues) willkommen.

## Credits und Lizenz

Vielen Dank an [@ramazansancar](https://github.com/ramazansancar) für die türkische Übersetzung,
historische Modellpreise und die Sicherung der Dashboard-Einstellungen ([#153](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/pull/153)).
Die [Credits im Haupt-README](README.md#credits) führen die Mitwirkenden nach
übernommenen PRs, gemeldeten Problemen und nicht übernommenen Vorschlägen auf.

MIT-Lizenz. Die Pflege verwendet [Claude Code](https://claude.com/claude-code)
und [OpenAI Codex](https://developers.openai.com/codex/) als Werkzeuge;
menschliche Beiträge stehen im [Changelog](CHANGELOG.md).

[MIT-Lizenz](LICENSE)
