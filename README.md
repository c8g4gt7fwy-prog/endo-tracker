# Mein Endo-Tracker

Symptom- und Zyklustracker bei Endometriose, auch mit Hormonspirale nutzbar.
Läuft als Web-App auf dem iPhone. **Alle Einträge bleiben nur auf dem Gerät**, in diesem Repository liegt nur der Code.

## Funktionen
- **Heute:** Energie, Stimmung, Anspannung, 10 Symptome (0–10), Blutung, Zyklus-Hinweise, Arbeit (Office/Homeoffice, Stress, Arbeitsmenge), Schlaf, Bewegung, Medikamente, Notizen
- **Zyklusphase:** wird mit Mirena geschätzt (mit Angabe, wie sicher die Schätzung ist) und lässt sich jederzeit manuell festlegen
- **Tageshelfer:** Tages-Akku und Empfehlungen zu Bewegung, Atmung, Essen und Tagesplanung; Hinweise, wann etwas ärztlich abgeklärt werden sollte
- **Mit Claude besprechen:** kopiert eine Zusammenfassung der letzten Tage zum Einfügen in die Claude-App
- **Übersicht:** Woche / Monat / 3 Monate: Symptom-Heatmap, Verlauf von Energie und Stimmung mit Zyklusphasen, Durchschnittswerte, Vergleich der Phasen, Zusammenhänge
- **Daten:** Sicherung herunterladen und wiederherstellen, CSV-Export (z. B. für die Ärztin)

## Sicherheit & Datenschutz
- **Kein Server, kein Konto, kein Tracking:** Alle Einträge bleiben im Browser-Speicher des Geräts. In diesem Repository liegt nur der Code.
- **Strenge Content-Security-Policy:** Die App darf nur ihre eigenen Dateien laden und keine Verbindungen zu anderen Adressen aufbauen. Fremder Code kann nicht nachgeladen werden.
- **Keine fremden Bibliotheken:** keine npm-Pakete, keine CDNs. Der gesamte Code liegt hier und lässt sich prüfen.
- **Optionale PIN-Sperre:** Die Daten werden mit AES-GCM (256 Bit) verschlüsselt. Der Schlüssel wird per PBKDF2-SHA-256 mit 600.000 Runden aus der PIN abgeleitet und nie gespeichert. Die App sperrt sich automatisch, wenn sie im Hintergrund war, und nach mehreren Fehlversuchen gibt es eine Wartezeit.
- **Verschlüsselte Sicherungen,** wenn die PIN-Sperre aktiv ist. Der CSV-Export ist bewusst unverschlüsselt (für Ärztin/Excel).
- **Geprüfte Importe:** Jede importierte Datei wird streng geprüft. Unbekannte Felder werden verworfen, Texte werden nie als HTML ausgeführt.
- **Schutz vor Einbettung** in fremde Seiten, kein Referrer, keine Suchmaschinen-Indexierung.

**Empfehlungen für das GitHub-Konto:** Zwei-Faktor-Authentifizierung aktivieren und niemandem Schreibrechte für das Repository geben.

## Auf dem iPhone installieren
1. Die GitHub-Pages-Adresse in **Safari** öffnen
2. **Teilen → Zum Home-Bildschirm**
3. Die App immer über das Symbol auf dem Home-Bildschirm öffnen. Sonst kann Safari die Daten nach längerer Nichtnutzung löschen.
4. Regelmäßig unter *Einstellungen → Sicherung herunterladen* sichern

## Anpassen
| Was | Datei |
|---|---|
| Symptome, Skalen, Phasen | `js/config.js` |
| Regeln für Empfehlungen | `js/recommend.js` |
| Zyklus-Schätzung | `js/cycle.js` |
| Diagramme | `js/charts.js` |
| Aussehen | `css/style.css` |

Nach Änderungen in `sw.js` die Versionsnummer (`CACHE`) erhöhen, damit das iPhone die neue Version lädt.

## Lokal testen
```bash
python3 -m http.server 8000
```
Dann http://localhost:8000 öffnen.

*Allgemeine Alltagstipps, kein ärztlicher Rat.*
