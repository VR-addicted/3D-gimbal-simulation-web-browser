---
name: extend-kardan-simulator
description: >-
  Erweitert den 3D Kardan-Weinglashalter-Simulator um neue Gläserformen, neue Press-Fit-Kugellager,
  zusätzliche 3D-Druck-Halterungen (z. B. Bootsreling-Klemme, Saugnapf-Sockel) oder neue Seegangs-Presets.
  Nutze diesen Skill immer dann, wenn neue Ideen, Maße oder Bauteile in die Simulation eingebaut werden sollen.
---

# Skill: Kardan-Simulator erweitern

Folge dieser Checkliste, um neue Ideen sauber in die bestehende 3D-Architektur zu integrieren:

## 1. Neues Kugellager oder Getränk ergänzen
1. Öffne `js/config.js`.
2. Ergänze unter `BEARING_CATALOG` einen neuen Eintrag mit `innerDiaMm`, `outerDiaMm`, `widthMm`, `pressFitBoreMm` (typisch `outerDiaMm + 0.15` mm für PETG Press-Fit) und `pressFitPinMm` (`innerDiaMm - 0.06` mm).
3. Füge die `<option>` im `<select id="selectBearing">` in `index.html` hinzu. `js/cadBuilder.js` passt Lagersitze, Wellenbolzen und Kugellager-3D-Meshes automatisch an!

## 2. Neue Glasform (z. B. Whisky-Tumbler oder Weizenglas) einbauen
1. Passe in `js/config.js` (`GLASS_SPEC`) die Höhen (`totalHeightMm`, `bowlBaseYMm`, `bowlRimYMm`, `footRadiusMm`, `targetMaxCapacityMl`) an oder lege ein `GLASS_PROFILES`-Objekt für mehrere auswählbare Gläser an.
2. Passe in `js/liquidSolver.js` die Funktion `rawShape(u)` (`u` läuft von `0` am Kelchboden bis `1` am Glasrand) an. Der Solver kalibriert das Volumen automatisch exakt auf `targetMaxCapacityMl` und aktualisiert sowohl das 3D-Glas in `cadBuilder.js` als auch die 3D-Flüssigkeitsoberfläche!

## 3. Neues 3D-druckbares Bauteil hinzufügen
1. Konstruiere das Mesh in `js/cadBuilder.js` im Maßstab `1 Einheit = 1 mm`.
2. Achte auf eine breite, plane Unterseite und gefaste Oberkanten (45°–55°), sodass `analyzePrintability()` **>= 30 % Druckbett-Auflagefläche** meldet.
3. Falls ein Mesh ein Normteil ist (Schraube, Magnet, Stahlgewicht, Lager), setze `mesh.userData.excludeFromPrint = true`, damit der `.STL`-Export nur druckbares Filament exportiert.
4. Registriere das Bauteil in `printReport.parts` und in der Druckbett-Ansicht (`applyViewModeLayout` in `js/scene3d.js`).

## 4. Validierung nach Änderungen
1. Öffne die Seite im Browser und prüfe, dass keine Konsolenfehler auftreten.
2. Teste alle drei Ansichtsmodi (`3D Seegang`, `Explosion`, `Druckbett`), das X/Y/Z-Achsen-Stretching sowie den `.STL`-Download.
3. Führe bei Bedarf den Skill `pack-portable-zip` aus, um das verteilbare `.zip`-Archiv zu aktualisieren.
