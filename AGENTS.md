# AGENTS.md — 3D Kardan-Weinglashalter (Hochsee-Physik & 3D-Druck-Simulator)

Willkommen im Projekt! Diese Datei hilft KI-Assistenten (wie Antigravity) und Entwicklern dabei, schnell eigene Ideen, neue Gläser, andere Kugellager oder CAD-Varianten einzubauen, ohne die Physik oder die Offline-Portabilität zu brechen.

## 1. Wichtigste Projekt-Regeln (Unbedingt einhalten!)

1. **100 % Serverfrei & ZIP-Portabel (`file://`-kompatibel)**:
   - Die Anwendung muss nach dem Entpacken eines `.zip`-Archivs direkt per Doppelklick auf `index.html` im Browser starten — **ohne lokalen Webserver, ohne Node/Bundler und ohne Internetzwang**.
   - Verwende daher **keine** `<script type="module">`-Imports (diese werden unter `file://` durch Browser-CORS blockiert!), sondern klassische `<script src="...">`-Tags mit sauber gekapselten Modulen am `window`-Objekt (`window.KardanConfig`, `window.LiquidSolver`, `window.CADBuilder`, `window.PhysicsEngine`, `window.Scene3D`).
2. **3D-Druck-Prototyping (`>= 30 %` Druckbett-Auflagefläche & Stützfrei)**:
   - Alle CAD-Geometrien in `js/cadBuilder.js` sind im Maßstab **`1 Three.js-Einheit = 1,0 mm`** konstruiert, damit der integrierte `.STL`-Export 1:1 im Slicer (Bambu Studio, PrusaSlicer, OrcaSlicer, Cura) landet.
   - Jedes druckbare Einzelteil muss auf seiner Druckseite eine **plane Auflagefläche von mindestens 30 % seiner gesamten 3D-Oberfläche** besitzen und ohne Stützstrukturen (Fasen/Überhänge >= 45° gegen die Horizontale) druckbar sein.
   - Normteile (Stahl-Kugellager, Ballast, Weinglas) müssen `userData.excludeFromPrint = true` tragen, damit sie beim STL-Export und in der Druckbett-Vorschau automatisch ausgeblendet werden.
3. **Echte 3D-Pendelphysik & Volumenerhaltende Flüssigkeitsoberfläche**:
   - Der Drehpunkt (`z_Pivot`) muss für Seetauglichkeit deutlich **oberhalb** des Gesamtschwerpunkts (`z_CoM`) liegen (`d = z_Pivot - z_CoM > 0`), sonst entsteht ein inverses Pendel (wie im fehlerhaften KI-Werbebild).
   - `js/liquidSolver.js` berechnet das exakte Flüssigkeitsvolumen (0–400 ml), den 3D-Schwerpunktverschiebungs-Vektor (Freie-Oberflächen-Effekt!), die freie Oberfläche in `cm²` und den Freibord in `mm`.

## 2. Datei- & Modulübersicht

- `index.html` — Hauptanwendung mit Vollbild-3D-Bühne und semi-transparenten, zuklappbaren HUD-Blöcken links & rechts.
- `css/styles.css` — Maritimes Glassmorphism-UI (`backdrop-filter: blur`), Regler & Telemetrie-Karten.
- `js/config.js` — Beaufort-Seegangstabelle (0–10), Press-Fit-Kugellager-Katalog (`608ZZ`, `625ZZ`, `6700ZZ`), **5 Gläser-Katalog (`GLASS_CATALOG`)**, Getränke, Material-Themes & Presets.
- `js/liquidSolver.js` — Exakte numerische 3D-Schnittvolumen-, Schwerpunkt- und Oberflächenberechnung + dynamisches 3D-Wellen-Mesh für alle 5 Glasformen (`setGlassProfile`).
- `js/cadBuilder.js` — Parametrischer 3D-CAD-Generator für **3 Designs** (`nautic`, `maker`, `single_arm` Einarm C-Clip mit Fachwerk-Stützrippen, Doppel-Kugellager-Nabe, 10°-Twist-Lock-Kappen & Sand-Befüllbasis) sowie Druckbettanalyse.
- `js/stepExporter.js` — Client-seitiger ISO 10303-21 (AP214) `.STP`-Exporter (1:1 mm, Z-up).
- `js/physicsEngine.js` — 2-Achsen-Kardandynamik (12× Sub-Stepping) mit Welt-Trägheitskopplung, Scheinlot, 1. Bessel-Schwappmode und 3D-Spritztropfen.
- `js/scene3d.js` — Three.js WebGL-Szene, `OrbitControls`, Explosions- & Druckbettansicht sowie Binär-`.STL`-Exporter.
- `js/app.js` — Verbindet UI-Regler, Presets, CAD-Rebuilds und die 60-FPS-Simulationsschleife.
- `vendor/` — Lokal gebündeltes `three.min.js` (r147), `OrbitControls.js` und `STLExporter.js`.
- `kardan_weinglashalter_physik_seegang_simulator_3d.html` — Ursprünglicher 2D-Prototyp (nur als historische Referenz aufbewahrt).

## 3. Verfügbare Projekt-Skills in `.agents/skills/`

- **`extend-kardan-simulator`**: Anleitung zum Hinzufügen neuer Gläser (z. B. Bierglas, Tumbler, Cocktailglas), neuer Kugellager, Reling-Halterungen oder Physik-Features.
- **`pack-portable-zip`**: Baut per PowerShell-Skript das saubere, versandfertige `KardanGlasSimulator3d_Portable.zip`-Archiv.
