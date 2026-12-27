/**
 * KardanGlasSimulator3d - Konfiguration, Normteile (Kugellager), 5 Gläser-Katalog & Seegangstabelle
 * Komplett offline-fähig (kein ES-Module-Serverzwang für file://).
 */
(function (global) {
  "use strict";

  // Beaufort 0 - 10 Seegangstabelle (Roll- & Pitch-Wellen auf hoher See)
  const BEAUFORT_DATA = [
    { bft: 0,  name: "Windstille (spiegelglatt)",       rollDeg: 0.0,  pitchDeg: 0.0,  period: 8.0, latG: 0.000, heaveG: 0.000 },
    { bft: 1,  name: "Leiser Zug (Kräuselwellen)",      rollDeg: 2.0,  pitchDeg: 1.2,  period: 6.5, latG: 0.012, heaveG: 0.008 },
    { bft: 2,  name: "Leichte Brise (kleine Wellen)",   rollDeg: 4.5,  pitchDeg: 2.6,  period: 5.8, latG: 0.026, heaveG: 0.018 },
    { bft: 3,  name: "Schwache Brise (Schaumköpfe)",    rollDeg: 7.5,  pitchDeg: 4.2,  period: 5.5, latG: 0.048, heaveG: 0.030 },
    { bft: 4,  name: "Mäßige Brise (bewegte See)",      rollDeg: 11.0, pitchDeg: 6.5,  period: 5.2, latG: 0.075, heaveG: 0.045 },
    { bft: 5,  name: "Frische Brise (mäßige Wellen)",   rollDeg: 15.0, pitchDeg: 9.0,  period: 5.0, latG: 0.105, heaveG: 0.065 },
    { bft: 6,  name: "Starker Wind (große Wellen)",     rollDeg: 19.5, pitchDeg: 11.5, period: 4.8, latG: 0.140, heaveG: 0.088 },
    { bft: 7,  name: "Steifer Wind (grobe See)",        rollDeg: 24.0, pitchDeg: 14.0, period: 4.6, latG: 0.180, heaveG: 0.115 },
    { bft: 8,  name: "Stürmischer Wind (sehr grob)",    rollDeg: 28.5, pitchDeg: 16.8, period: 4.5, latG: 0.225, heaveG: 0.145 },
    { bft: 9,  name: "Sturm (hohe Wellen)",             rollDeg: 33.5, pitchDeg: 19.5, period: 4.3, latG: 0.275, heaveG: 0.180 },
    { bft: 10, name: "Schwerer Sturm (sehr hoch)",      rollDeg: 39.0, pitchDeg: 23.0, period: 4.1, latG: 0.335, heaveG: 0.220 }
  ];

  // Leicht verfügbare, günstige Standard-Rillenkugellager für 3D-Druck Press-Fit
  const BEARING_CATALOG = {
    "608ZZ": {
      id: "608ZZ",
      label: "608ZZ (8×22×7 mm · Standard Skate/3D-Druck)",
      innerDiaMm: 8.0,
      outerDiaMm: 22.0,
      widthMm: 7.0,
      pressFitBoreMm: 22.16,   // PETG/PLA Press-Fit mit Crush-Ribs
      pressFitPinMm: 7.94,     // Druckbolzen / M8 Passsitz
      shoulderDiaMm: 11.6,
      housingOuterDiaMm: 29.0,
      massG: 12.0,
      frictionCoeff: 0.0042,
      priceHint: "~0,35 € / Stk."
    },
    "625ZZ": {
      id: "625ZZ",
      label: "625ZZ (5×16×5 mm · Kompakt V-Slot/Maker)",
      innerDiaMm: 5.0,
      outerDiaMm: 16.0,
      widthMm: 5.0,
      pressFitBoreMm: 16.15,
      pressFitPinMm: 4.94,
      shoulderDiaMm: 8.2,
      housingOuterDiaMm: 22.5,
      massG: 5.0,
      frictionCoeff: 0.0035,
      priceHint: "~0,40 € / Stk."
    },
    "6700ZZ": {
      id: "6700ZZ",
      label: "6700ZZ (10×15×4 mm · Dünnring Leichtbau)",
      innerDiaMm: 10.0,
      outerDiaMm: 15.0,
      widthMm: 4.0,
      pressFitBoreMm: 15.14,
      pressFitPinMm: 9.94,
      shoulderDiaMm: 11.8,
      housingOuterDiaMm: 21.0,
      massG: 2.5,
      frictionCoeff: 0.0032,
      priceHint: "~0,55 € / Stk."
    }
  };

  // Getränke-Optik & Dichte (passend zu Wein, Sekt, Whiskey, Limonade & Cocktails)
  const LIQUID_TYPES = {
    white_wine: {
      id: "white_wine",
      label: "Weißwein (Riesling · Goldgelb)",
      bodyColor: 0xeab308,
      surfaceColor: 0xfef08a,
      emissive: 0x422006,
      opacity: 0.82,
      densityGPerMl: 0.995,
      viscosityDamp: 2.6
    },
    champagne: {
      id: "champagne",
      label: "Sekt / Champagner (Hellgold · Brut)",
      bodyColor: 0xfacc15,
      surfaceColor: 0xfef9c3,
      emissive: 0x3f2b05,
      opacity: 0.76,
      densityGPerMl: 0.992,
      viscosityDamp: 2.3
    },
    red_wine: {
      id: "red_wine",
      label: "Rotwein (Bordeaux · Rubinrot)",
      bodyColor: 0x881337,
      surfaceColor: 0xbe123c,
      emissive: 0x2a0410,
      opacity: 0.91,
      densityGPerMl: 0.998,
      viscosityDamp: 2.8
    },
    whiskey: {
      id: "whiskey",
      label: "Whiskey (Single Malt · Bernstein)",
      bodyColor: 0xb45309,
      surfaceColor: 0xf59e0b,
      emissive: 0x451a03,
      opacity: 0.88,
      densityGPerMl: 0.945,
      viscosityDamp: 3.1
    },
    lemonade: {
      id: "lemonade",
      label: "Citrus-Limonade (Frisch · Limette)",
      bodyColor: 0xd9f99d,
      surfaceColor: 0xfef08a,
      emissive: 0x365314,
      opacity: 0.75,
      densityGPerMl: 1.035,
      viscosityDamp: 2.5
    },
    cocktail_blue: {
      id: "cocktail_blue",
      label: "Blue Lagoon Cocktail (Curaçao-Türkis)",
      bodyColor: 0x0284c7,
      surfaceColor: 0x38bdf8,
      emissive: 0x082f49,
      opacity: 0.84,
      densityGPerMl: 1.020,
      viscosityDamp: 2.8
    },
    cocktail_cosmo: {
      id: "cocktail_cosmo",
      label: "Cosmopolitan Cocktail (Cranberry-Pink)",
      bodyColor: 0xe11d48,
      surfaceColor: 0xfb7185,
      emissive: 0x4c0519,
      opacity: 0.85,
      densityGPerMl: 1.012,
      viscosityDamp: 2.7
    },
    water: {
      id: "water",
      label: "Seewasser / Testlauf (Klarblau)",
      bodyColor: 0x0ea5e9,
      surfaceColor: 0x7dd3fc,
      emissive: 0x082f49,
      opacity: 0.72,
      densityGPerMl: 1.000,
      viscosityDamp: 2.2
    }
  };

  // CAD Material-Themes für die 3D-Druckteile
  const MATERIAL_THEMES = {
    petg_slate: {
      id: "petg_slate",
      label: "PETG Anthrazit & Carbon-Silber",
      baseColor: 0x263244,
      outerRingColor: 0x3b4d66,
      innerCradleColor: 0x64748b,
      accentColor: 0x38bdf8,
      roughness: 0.42,
      metalness: 0.14
    },
    nautical_teak: {
      id: "nautical_teak",
      label: "Holz-PLA Nussbaum & Matt-Titan",
      baseColor: 0x6d4527,
      outerRingColor: 0x8c5832,
      innerCradleColor: 0x576574,
      accentColor: 0xf59e0b,
      roughness: 0.55,
      metalness: 0.18
    },
    proto_orange: {
      id: "proto_orange",
      label: "Prototyp-PETG Signalorange & Dunkelgrau",
      baseColor: 0x1e293b,
      outerRingColor: 0xea580c,
      innerCradleColor: 0x94a3b8,
      accentColor: 0x38bdf8,
      roughness: 0.38,
      metalness: 0.10
    }
  };

  // Katalog aus 5 auswählbaren Gläsern (Stielgläser & schwere Tumbler/Highballs)
  const GLASS_CATALOG = {
    wine_goblet: {
      id: "wine_goblet",
      label: "🍷 Weinglas / Bordeaux-Kelch (435 ml)",
      shortLabel: "🍷 Weinglas (435 ml)",
      shapeType: "wine",
      hasStem: true,
      totalHeightMm: 225,
      footRadiusMm: 37.0,
      footThicknessMm: 4.5,
      stemRadiusMm: 4.2,
      bowlBaseYMm: 96.0,
      bowlRimYMm: 225.0,
      wallThicknessMm: 1.4,
      massG: 165,
      zComEmptyMm: 115.0,
      targetMaxCapacityMl: 438,
      maxFillMl: 400,
      defaultFillMl: 180,
      recommendedPivotMm: 160,
      recommendedLiquid: "white_wine"
    },
    champagne_flute: {
      id: "champagne_flute",
      label: "🥂 Sektglas / Champagner-Flöte (240 ml)",
      shortLabel: "🥂 Sektglas (240 ml)",
      shapeType: "flute",
      hasStem: true,
      totalHeightMm: 232,
      footRadiusMm: 34.5,
      footThicknessMm: 4.2,
      stemRadiusMm: 3.8,
      bowlBaseYMm: 96.0,
      bowlRimYMm: 232.0,
      wallThicknessMm: 1.35,
      massG: 142,
      zComEmptyMm: 118.0,
      targetMaxCapacityMl: 245,
      maxFillMl: 220,
      defaultFillMl: 135,
      recommendedPivotMm: 162,
      recommendedLiquid: "champagne"
    },
    whiskey_tumbler: {
      id: "whiskey_tumbler",
      label: "🥃 Whiskey-Tumbler / Eisboden (320 ml)",
      shortLabel: "🥃 Whiskey-Glas (320 ml)",
      shapeType: "whiskey",
      hasStem: false,
      totalHeightMm: 102,
      footRadiusMm: 37.2,
      footThicknessMm: 16.0,
      stemRadiusMm: 37.2,
      bowlBaseYMm: 16.0,
      bowlRimYMm: 102.0,
      wallThicknessMm: 2.8,
      massG: 295,
      zComEmptyMm: 34.0,
      targetMaxCapacityMl: 340,
      maxFillMl: 300,
      defaultFillMl: 120,
      recommendedPivotMm: 115,
      recommendedLiquid: "whiskey"
    },
    lemonade_highball: {
      id: "lemonade_highball",
      label: "🍋 Limonadenglas / Highball (420 ml)",
      shortLabel: "🍋 Limo-Glas (420 ml)",
      shapeType: "highball",
      hasStem: false,
      totalHeightMm: 158,
      footRadiusMm: 31.0,
      footThicknessMm: 11.5,
      stemRadiusMm: 31.0,
      bowlBaseYMm: 11.5,
      bowlRimYMm: 158.0,
      wallThicknessMm: 2.2,
      massG: 235,
      zComEmptyMm: 62.0,
      targetMaxCapacityMl: 438,
      maxFillMl: 400,
      defaultFillMl: 250,
      recommendedPivotMm: 142,
      recommendedLiquid: "lemonade"
    },
    cocktail_martini: {
      id: "cocktail_martini",
      label: "🍸 Cocktailglas / Martini-Coupe (250 ml)",
      shortLabel: "🍸 Cocktailglas (250 ml)",
      shapeType: "cocktail",
      hasStem: true,
      totalHeightMm: 184,
      footRadiusMm: 38.0,
      footThicknessMm: 4.5,
      stemRadiusMm: 4.2,
      bowlBaseYMm: 104.0,
      bowlRimYMm: 184.0,
      wallThicknessMm: 1.5,
      massG: 158,
      zComEmptyMm: 118.0,
      targetMaxCapacityMl: 258,
      maxFillMl: 225,
      defaultFillMl: 135,
      recommendedPivotMm: 158,
      recommendedLiquid: "cocktail_blue"
    }
  };

  // Aktives Glas-Spezifikationsobjekt (wird bei Glaswechsel in-place aktualisiert)
  const GLASS_SPEC = Object.assign({}, GLASS_CATALOG.wine_goblet);

  // Standard-Parameter der Simulation
  const DEFAULT_PARAMS = {
    // Glas, Seegang & Flüssigkeit
    glassType: "wine_goblet",
    bft: 4,
    waveMix: 0.42,           // 0 = nur Roll (Quersee), 0.42 = Kreuzsee (Roll+Pitch), 1 = nur Pitch
    fillMl: 180,             // 0 .. SPEC.maxFillMl
    liquidType: "white_wine",

    // Pendel-Physik & Geometrie
    pivotMm: 160,            // Drehpunkthöhe über Glasfuß (30 .. 195 mm)
    ballastG: 300,           // Zusatzballast unter dem Glasfuß (0 .. 600 g)
    stopAngleDeg: 38,        // Mechanischer Anschlagwinkel (±25° .. ±52°)
    dampingScale: 1.0,       // Kugellager-Reibungsfaktor (0.3x .. 4.0x)

    // 3D-Achsen-Stretching & CAD-Druckparameter
    stretchX: 1.00,          // X-Achse Stretch (Roll-Spannweite: 0.80 .. 1.45)
    stretchZ: 1.00,          // Z-Achse Stretch (Pitch-Spannweite: 0.80 .. 1.45)
    stretchY: 1.00,          // Y-Achse Stretch (Pendel-Ballasttiefe: 0.80 .. 1.40)
    standClearanceScale: 1.08, // Ständerhöhe / Bodenfreiheit (0.70 .. 1.50)
    wallThicknessMm: 8.5,    // Ring-Wandstärke für 3D-Druck (6 .. 14 mm)
    bearingType: "608ZZ",    // Press-Fit Kugellager-Typ

    // Außenrahmen, Fußbreite & 2 Bauch-Kurvenregler für die Außenträger-Stangen
    autoAdaptFrame: true,    // Passt Außenrahmen-Bauch & Höhe dynamisch an den Pendel-Schwenkkreis an
    footWidthScale: 1.18,    // Breite des Standfußes / Sockels (0.65 .. 1.85)
    bellyUpperMm: 44,        // Curve-Regler 1: Oberer Bauch nach außen (-25 .. +135 mm)
    bellyLowerMm: 72,        // Curve-Regler 2: Unterer Bauch im Pendel-Schwenkbereich (-25 .. +150 mm)

    // Ansicht & Hilfen
    designStyle: "nautic",   // "nautic" | "maker" | "single_arm" (Einarm C-Clip mit Doppel-Lager & Sandbasis)
    viewMode: "sim",         // "sim" | "exploded" | "printbed"
    cameraFrame: "world",    // "world" | "deck"
    materialTheme: "petg_slate",
    showVectors: true,
    showWireframe: false
  };

  // Schnell-Presets zum direkten Vergleichen
  const PRESETS = {
    bad_ai: {
      name: "KI-Bild (Fehlkonstruktion)",
      bft: 3,
      waveMix: 0.35,
      fillMl: 200,
      pivotMm: 55,
      ballastG: 0,
      stretchX: 0.92,
      stretchZ: 0.92,
      stretchY: 0.88,
      standClearanceScale: 0.76,
      stopAngleDeg: 32,
      autoAdaptFrame: false,
      footWidthScale: 0.82,
      bellyUpperMm: 4,
      bellyLowerMm: 6,
      viewMode: "sim"
    },
    good_v2: {
      name: "3D-Druck V2 (Seetauglich)",
      bft: 5,
      waveMix: 0.42,
      fillMl: 180,
      pivotMm: 160,
      ballastG: 300,
      stretchX: 1.00,
      stretchZ: 1.00,
      stretchY: 1.00,
      standClearanceScale: 1.08,
      stopAngleDeg: 40,
      autoAdaptFrame: true,
      footWidthScale: 1.18,
      bellyUpperMm: 44,
      bellyLowerMm: 72,
      viewMode: "sim"
    },
    storm_400: {
      name: "Hochsee-Sturm (Volltest)",
      bft: 8,
      waveMix: 0.48,
      fillMl: 400,
      pivotMm: 176,
      ballastG: 450,
      stretchX: 1.15,
      stretchZ: 1.15,
      stretchY: 1.12,
      standClearanceScale: 1.18,
      stopAngleDeg: 46,
      autoAdaptFrame: true,
      footWidthScale: 1.32,
      bellyUpperMm: 42,
      bellyLowerMm: 78,
      viewMode: "sim"
    }
  };

  global.KardanConfig = {
    G: 9.81,
    PETG_DENSITY_G_CM3: 1.27,
    BEAUFORT_DATA: BEAUFORT_DATA,
    BEARING_CATALOG: BEARING_CATALOG,
    LIQUID_TYPES: LIQUID_TYPES,
    MATERIAL_THEMES: MATERIAL_THEMES,
    GLASS_CATALOG: GLASS_CATALOG,
    GLASS_SPEC: GLASS_SPEC,
    DEFAULT_PARAMS: DEFAULT_PARAMS,
    PRESETS: PRESETS
  };
})(window);
