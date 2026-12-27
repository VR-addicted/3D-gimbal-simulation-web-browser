---
name: pack-portable-zip
description: >-
  Erstellt das komplett serverfreie, direkt per Doppelklick startbare ZIP-Archiv
  (KardanGlasSimulator3d_Portable.zip) zur Weitergabe an Freunde, Familie oder 3D-Druck-Kollegen.
---

# Skill: Portables ZIP-Archiv schnüren

## Schritte

1. Führe das PowerShell-Packskript aus:
   `powershell -ExecutionPolicy Bypass -File .agents/skills/pack-portable-zip/scripts/build-zip.ps1`
2. Prüfe, dass `KardanGlasSimulator3d_Portable.zip` im Projektstammverzeichnis erzeugt wurde und alle Laufzeitdateien (`index.html`, `css/`, `js/`, `vendor/`, `assets/`, `README.md`) enthält.
