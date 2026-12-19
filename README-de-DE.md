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

- **Budgets und Export** — setze Tages- oder Monatsbudgets, aktiviere optionale Hinweise, sichere Einstellungen und exportiere CSV/JSON aller indizierten Sitzungen im Zeitraum für Claude, Codex und Antigravity (inkl. qualifizierter Codex-Aliase). Der Vergleich trennt Anbieterschätzungen. Codex unterstützt GPT-6.3 Astra und qualifiziertes `customModelPricing`; Antigravity unterstützt Gemini Helium bei Schätzungen und Erfolgen, ältere Abzeichen behalten ihr Preisbuch.
- **Claude-Index und Analyse** — ein Hintergrundprozess pflegt einen komprimierten, inkrementellen Index mit geringerem Speicher-/I/O-Bedarf und automatischer Worker-Freigabe. Zeigt Denk-Tokens, Cache-Laufzeiten, Aufwand und Subagenten, sofern protokolliert. Codex und Antigravity nutzen das Claude-Analyselayout mit rein lokalen Kennzahlen.
- **Erfolge und Quoten** — neue Erfolge für Antigravity, mehrere Anbieter und Claude-Arbeitsweisen; Abgleich umfasst lokalen Antigravity-Verlauf. `{5h.eta}` schätzt die Restzeit der Claude-5h-Quote, die Prognose ist aufklappbar, und wöchentliche Schätzungen zeigen kurze Zeitraum- und Preislabels.
- **Statusleiste und Seitenleiste** — optionale Hover-Aktionen, Anbieterübersicht und Usage-Companion-Seitenleiste. Zeige zwei oder alle drei aktiven Anbieter (z. B. Codex + Antigravity) nach Wochen-/5h-Quote oder Nutzungskennzahl; „Automatisch“ bleibt Standard.
- **Zeitraum und Teilen** — wähle den gemeinsamen Zeitraum direkt über den Daten. Vergleich vor den Freigaben mit lokalem SVG- und PNG-Export. Bei fehlenden Preisen nennen Heatmaps die bepreiste Zwischensumme ohne gestrichelte Rahmen.
- **Sitzungen und Einstellungen** — springe von Datum, Modell, Projekt oder Branch zu Sitzungen und lies Claude-Transkripte im Einschub. Durchsuche Einstellungen, prüfe Statusformate, pflege Modellpreise (inkl. Codex-Aliase) und kopiere eine bereinigte Setup-Übersicht. Antigravity kennzeichnet eindeutig abgeleitete Projekte.

Weitere Informationen stehen im [Changelog](CHANGELOG.md) und unter [lokale Daten und Datenschutz](LOCAL-DATA.md).

## Projektaktivität und Rückblicke

### Projektverlauf

Öffne den Verlauf unter **Arbeitsbereiche → Projekte** oder mit **Claude Code Usage: Projektverlauf** in VS Code. Wähle einen Zeitraum und öffne an einem aktiven Tag die Sitzungsübersicht. Esc führt zum selben Tag zurück. Das erste und letzte Datum stammen aus dem lokalen Index. Die Projektzuordnung von Antigravity ist abgeleitet. Ein separat aufgeführtes Codex-Repository kannst du im Verlauf auswählen. Git ist optional.

Die Schaltflächen zeigen die Anzahl der Meilensteine und der aktiven Tage im gewählten Zeitraum. Springe zu einem Datum oder zur letzten Aktivität im Zeitraum. Bei fehlenden Sitzungskennungen werden nur verknüpfte Sitzungen angezeigt. Die Gesamtzahl bleibt unbekannt. Ein Ordnerhinweis aus dem Claude-Cache allein belegt keine Projektaktivität.

### Projektaktivität auf der Zeitachse

Führen Sie in VS Code ab 1.145 mit stabiler Timeline-API den Befehl **KI-Aktivität im Projekt auf der Zeitachse ein- oder ausblenden** in der Befehlspalette aus. Die Anzeige ist standardmäßig aus, gilt nur im aktuellen Fenster und wird beim Neuladen deaktiviert.

Klicken Sie im Explorer mit der rechten Maustaste auf einen lokalen Stammordner und wählen Sie **Open Timeline** oder im Zeitachsenmenü **Pin Workspace Timeline**. Wählen Sie einen Tag aus, um die Sitzungen dieses Projektordners zu sehen. Drücken Sie bei einer Sitzung **Enter**, um die Nutzung an diesem Tag lokal einzusehen. Wählen Sie anschließend **Zurück zur Sitzungsliste**. Gespräche bleiben geschlossen. Sichtbar sind nur Tage mit einer indizierten Sitzung und einer erfassten Aktivitätszeit. Nummern unterscheiden gleichnamige Stammordner. Siehe [Abdeckung und Datenschutz](LOCAL-DATA.md).

### Jahresrückblick

Rufe **Jahresrückblick** über die Befehlspalette auf. Wenn das Teilen
aktiviert ist, findest du die Schaltfläche bei mehreren Tools unter
**Teilen & vergleichen**, bei einem Tool unter **Übersicht → Seit Aufzeichnungsbeginn**.

Wähle ein Jahr. Das laufende Jahr umfasst in der eingestellten Zeitzone
auch den heutigen Tag. Du kannst die Abschnitte zu aktiven Tagen und
Modellfamilien durchblättern oder überspringen. Öffne einen Monat, um die
aktiven Tage und die Zahl der erfassten Tools je Tag zu sehen. Jeder Tag
zählt einmal. Ob die Tools gleichzeitig liefen, lässt sich daraus nicht ablesen.

Wechsle zwischen **3 visuellen Themes** (*Obsidian Telemetry*, *Editorial Paper*, *Aurora Bento*)
und **4 Layouts** — **Vollprofil** (Standard; kann Kennzahlen, freigegebene Modellbezeichnungen,
Spitzendaten und gekennzeichnete API-Schätzwerte enthalten), **Engineering** (blendet Beträge aus),
**GitHub-Banner** (16:9 mit 52-Wochen-Heatmap) und strengem **Anonym**-Modus (nur Zählwerte, optional
Namen der aktivsten Monate) — und speichere oder kopiere lokal 2×-PNG, speichere SVG oder kopiere
zum Layout passendes README-Markdown. Die Erweiterung lädt nichts hoch.
[Inhalt der Karte](LOCAL-DATA.md#annual-review)

### Versionsrückblick und Abspann

Öffne die Befehlspalette in einem vertrauenswürdigen lokalen Arbeitsbereich
und rufe **Versionsrückblick und Abspann** auf. Wähle das Stammverzeichnis eines
Repositorys und zwei Git-Tags aus. Der Rückblick zeigt neue Commits, Tage mit
Commits und Tage mit KI-Nutzung im Projekt getrennt an. Für die KI-Nutzung
zählen nur Kalendertage, die ganz im gewählten Zeitraum liegen. Wer den Code
geschrieben hat, lässt sich daraus nicht ableiten.

Lies den Abspann als Liste oder starte und pausiere die Wiedergabe. Prüfe die
[standardmäßig anonyme Vorschau](LOCAL-DATA.md#release-recap-and-credits),
bevor du Markdown für ein GitHub-Release kopierst oder eine statische SVG-Karte
speicherst. Die Erweiterung lädt nichts hoch.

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
- **Integrierte & eigene Modellpreise** — enthält Google-Standardpreise für Gemini Helium (`gemini-helium`, inkl. `low`/`medium`/`high`/`xhigh`) und das Google-Erfolgsreferenzbuch vom Dezember 2026 (bisherige Auszeichnungen bleiben erhalten); über optionales `customModelPricing`-JSON lassen sich weitere Modelle bepreisen, ohne Eintrag bleibt „Unpriced“ (`—`).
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
