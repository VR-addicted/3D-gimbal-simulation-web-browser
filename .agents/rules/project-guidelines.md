# Projekt-Richtlinien: 3D-Druck & Serverfreie Architektur

- Bewahre bei jeder Änderung die direkte Ausführbarkeit von `index.html` über das `file://`-Protokoll (keine ES-Module mit `import`/`export` im Browser-Code, keine externen CDN-Pflichtabhängigkeiten).
- Halte im CAD-Builder (`js/cadBuilder.js`) den Maßstab `1 Einheit = 1 mm` ein.
- Prüfe bei neuen 3D-Druck-Bauteilen über `analyzePrintability()`, dass die plane Druckbett-Auflagefläche mindestens **30 %** der Gesamtoberfläche beträgt und alle Überhänge stützfrei druckbar sind.
- Halte die UI-Blöcke links und rechts semi-transparent und zuklappbar (`<details class="hud-block">`), damit die 3D-Simulation in der Mitte stets frei sichtbar und per Maus-Orbit drehbar bleibt.
