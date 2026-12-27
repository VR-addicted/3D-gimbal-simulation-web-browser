/**
 * KardanGlasSimulator3d - Exakter 3D-Flüssigkeitsvolumen- & Oberflächen-Solver (0 - 400 ml)
 *
 * Berechnet in Echtzeit:
 * 1. Volumenerhaltende geneigte Flüssigkeitsebene im rotationssymmetrischen Weinglas
 * 2. Freie Flüssigkeitsoberfläche in cm² (exakte Integration über die geneigte Schnittebene)
 * 3. Minimalen Freibord zum Glasrand in mm & exakte Überschwapp-Grenze
 * 4. 3D-Schwerpunktverschiebung der Flüssigkeit im geneigten Kelch (Freie-Oberflächen-Effekt!)
 * 5. Dynamisches, dreidimensionales Flüssigkeits-Mesh inkl. animierter Wellenoberfläche & Meniskus
 */
(function (global) {
  "use strict";

  const CFG = global.KardanConfig;
  const SPEC = CFG.GLASS_SPEC;

  const SLICE_COUNT = 72;
  const BOWL_Y0 = SPEC.bowlBaseYMm;
  const BOWL_Y1 = SPEC.bowlRimYMm;
  const BOWL_H = BOWL_Y1 - BOWL_Y0;

  // Unskalierte Tulpen-Kelchfunktion u in [0, 1] -> Bauch breiter als Mundrand
  function rawShape(u) {
    if (u <= 0) return 0;
    if (u >= 1) u = 1;
    return Math.pow(u, 0.36) * (1.28 - 0.54 * Math.pow(u, 1.35));
  }

  // Kalibriere Radius-Skalierung exakt auf SPEC.targetMaxCapacityMl (z.B. 438 ml > 400 ml Regler)
  let rawVolMm3 = 0;
  for (let i = 0; i < SLICE_COUNT; i++) {
    const u = (i + 0.5) / SLICE_COUNT;
    const r = rawShape(u);
    rawVolMm3 += Math.PI * r * r * (BOWL_H / SLICE_COUNT);
  }
  const RADIUS_SCALE = Math.sqrt((SPEC.targetMaxCapacityMl * 1000) / rawVolMm3);

  function innerRadiusAtU(u) {
    return RADIUS_SCALE * rawShape(u);
  }

  function innerRadiusAtY(yMm) {
    if (yMm <= BOWL_Y0) return 0;
    if (yMm >= BOWL_Y1) return innerRadiusAtU(1.0);
    return innerRadiusAtU((yMm - BOWL_Y0) / BOWL_H);
  }

  function outerRadiusAtY(yMm) {
    if (yMm < BOWL_Y0 - 3) {
      // Stiel & Fuß-Übergang
      if (yMm <= SPEC.footThicknessMm) {
        const t = Math.max(0, yMm / SPEC.footThicknessMm);
        return SPEC.footRadiusMm * (1 - 0.55 * t * t) + SPEC.stemRadiusMm * 0.55 * t * t;
      }
      return SPEC.stemRadiusMm;
    }
    const u = Math.max(0, Math.min(1, (yMm - (BOWL_Y0 - 2.2)) / (BOWL_H + 2.2)));
    return RADIUS_SCALE * rawShape(u) + SPEC.wallThicknessMm;
  }

  // Vorberechnete Stützstellen für superschnelle Volumen- & Schwerpunktintegration
  const slices = [];
  const dySlice = BOWL_H / SLICE_COUNT;
  for (let i = 0; i < SLICE_COUNT; i++) {
    const u = (i + 0.5) / SLICE_COUNT;
    const y = BOWL_Y0 + u * BOWL_H;
    const R = innerRadiusAtU(u);
    slices.push({ u: u, y: y, R: R, R2: R * R, fullArea: Math.PI * R * R });
  }

  const RIM_INNER_RADIUS = innerRadiusAtU(1.0);
  let MAX_BELLY_INNER_RADIUS = 0;
  for (let i = 0; i < slices.length; i++) {
    if (slices[i].R > MAX_BELLY_INNER_RADIUS) MAX_BELLY_INNER_RADIUS = slices[i].R;
  }

  /**
   * Integriert Volumen & 3D-Moment unter der geneigten Ebene:
   *   y * cos(alpha) - r1 * sin(alpha) <= c
   * d.h. auf Scheibe y ist r1 >= (y * cos(alpha) - c) / sin(alpha) = a(y) benetzt.
   */
  function integrateBelowPlane(c, cosA, sinA) {
    let vol = 0;
    let momY = 0;
    let momR1 = 0;

    if (sinA < 1e-4) {
      const yFlat = c / Math.max(1e-4, cosA);
      for (let i = 0; i < SLICE_COUNT; i++) {
        const sl = slices[i];
        const yLow = sl.y - 0.5 * dySlice;
        const yHigh = sl.y + 0.5 * dySlice;
        if (yFlat <= yLow) break;
        const frac = yFlat >= yHigh ? 1.0 : (yFlat - yLow) / dySlice;
        const dV = sl.fullArea * dySlice * frac;
        vol += dV;
        momY += dV * sl.y;
      }
      return { volMm3: vol, momY: momY, momR1: 0 };
    }

    const invSinA = 1.0 / sinA;
    for (let i = 0; i < SLICE_COUNT; i++) {
      const sl = slices[i];
      if (sl.R <= 1e-4) continue;
      const a = (sl.y * cosA - c) * invSinA;
      const xi = a / sl.R;
      if (xi >= 1.0) continue; // komplett trocken
      if (xi <= -1.0) {
        // komplette Kreisscheibe benetzt
        const dV = sl.fullArea * dySlice;
        vol += dV;
        momY += dV * sl.y;
      } else {
        // Kreissegment r1 in [a, R]
        const oneMinusXi2 = Math.max(0, 1.0 - xi * xi);
        const sqrtTerm = Math.sqrt(oneMinusXi2);
        const beta = Math.acos(xi);
        const area = sl.R2 * (beta - xi * sqrtTerm);
        const dV = area * dySlice;
        const intR1 = (2.0 / 3.0) * sl.R2 * sl.R * oneMinusXi2 * sqrtTerm;
        vol += dV;
        momY += dV * sl.y;
        momR1 += intR1 * dySlice;
      }
    }

    return { volMm3: vol, momY: momY, momR1: momR1 };
  }

  /**
   * Exakte Berechnung der freien Oberfläche A_surf (in mm²) durch Integration
   * direkt auf der geneigten Ebene (singularitätsfrei für alle Winkel alpha >= 0).
   */
  function computeFreeSurfaceAreaAndCentroid(c, cosA, sinA) {
    // s läuft entlang der geneigten Ebene nach oben: y(s) = c * cosA + s * sinA
    // Bei alpha ~ 0 ist y = c konstant und s läuft über [-R(c), +R(c)]
    let sMin = -MAX_BELLY_INNER_RADIUS - 5;
    let sMax = MAX_BELLY_INNER_RADIUS + 5;

    if (sinA > 0.02) {
      const s0 = (BOWL_Y0 - c * cosA) / sinA;
      const s1 = (BOWL_Y1 - c * cosA) / sinA;
      sMin = Math.min(s0, s1) - 1.0;
      sMax = Math.max(s0, s1) + 1.0;
    }

    const STEPS = 56;
    const ds = (sMax - sMin) / STEPS;
    let areaMm2 = 0;
    let sumS = 0;

    for (let i = 0; i < STEPS; i++) {
      const s = sMin + (i + 0.5) * ds;
      const y = c * cosA + s * sinA;
      if (y <= BOWL_Y0 || y >= BOWL_Y1) continue;
      const R = innerRadiusAtY(y);
      const r1 = -c * sinA + s * cosA;
      const rem = R * R - r1 * r1;
      if (rem > 0) {
        const chord = 2.0 * Math.sqrt(rem);
        const dA = chord * ds;
        areaMm2 += dA;
        sumS += dA * s;
      }
    }

    const meanS = areaMm2 > 1e-3 ? sumS / areaMm2 : 0;
    const centerY = c * cosA + meanS * sinA;
    const centerR1 = -c * sinA + meanS * cosA;

    return {
      areaMm2: areaMm2,
      centerY: Math.max(BOWL_Y0 + 1, Math.min(BOWL_Y1, centerY)),
      centerR1: centerR1
    };
  }

  /**
   * Hauptfunktion: Löst für gegebenes Füllvolumen (0..400 ml) und lokalen Oberflächen-Normalenvektor
   * im Glaskoordinatensystem (Y = Glasachse nach oben) alle physikalischen & geometrischen Größen.
   */
  function solveLiquidState(volumeMl, localNormal) {
    if (volumeMl <= 0.2) {
      return {
        volumeMl: 0,
        retainedMl: 0,
        overflowMl: 0,
        isSpilling: false,
        alphaRad: 0,
        alphaDeg: 0,
        psiRad: 0,
        planeC: BOWL_Y0,
        cosA: 1,
        sinA: 0,
        surfaceAreaCm2: 0,
        freeboardMm: BOWL_H,
        effectiveRadiusMm: 25,
        comLocalMm: { x: 0, y: BOWL_Y0 + 4, z: 0 },
        surfaceCenterMm: { x: 0, y: BOWL_Y0 + 1, z: 0 }
      };
    }

    // Normalisieren & numerisch sichern
    const len = Math.hypot(localNormal.x, localNormal.y, localNormal.z) || 1;
    const nx = localNormal.x / len;
    const ny = localNormal.y / len;
    const nz = localNormal.z / len;

    const capsized = ny <= 0.08;
    const clampedNy = Math.max(0.08, Math.min(1.0, ny));
    const alphaRad = Math.acos(clampedNy);
    const cosA = Math.cos(alphaRad);
    const sinA = Math.sin(alphaRad);

    // Azimut Richtung des höchsten Flüssigkeitsanstiegs an der Glaswand
    const psiRad = Math.atan2(-nz, -nx);
    const cosPsi = Math.cos(psiRad);
    const sinPsi = Math.sin(psiRad);

    const targetVolMm3 = volumeMl * 1000.0;

    // Kritischer Ebenen-Parameter c_rim, ab dem die Flüssigkeit den oberen Glasrand (BOWL_Y1) erreicht
    const cRim = BOWL_Y1 * cosA - RIM_INNER_RADIUS * sinA;
    const maxAtRim = integrateBelowPlane(cRim, cosA, sinA);
    const maxRetainedMl = maxAtRim.volMm3 / 1000.0;

    const isSpilling = capsized || volumeMl > maxRetainedMl + 0.35;
    const retainedMl = capsized ? Math.min(volumeMl, 12) : Math.min(volumeMl, maxRetainedMl);

    // Bisektionssuche für exaktes Ebenen-Offset c
    let cLow = BOWL_Y0 * cosA - MAX_BELLY_INNER_RADIUS * sinA - 5.0;
    let cHigh = BOWL_Y1 * cosA + RIM_INNER_RADIUS * sinA + 5.0;

    let planeC = cRim;
    let integ = maxAtRim;

    if (!isSpilling) {
      cHigh = cRim;
      const targetRetainedMm3 = retainedMl * 1000.0;
      for (let iter = 0; iter < 22; iter++) {
        const mid = 0.5 * (cLow + cHigh);
        const res = integrateBelowPlane(mid, cosA, sinA);
        if (res.volMm3 < targetRetainedMm3) {
          cLow = mid;
        } else {
          cHigh = mid;
        }
      }
      planeC = 0.5 * (cLow + cHigh);
      integ = integrateBelowPlane(planeC, cosA, sinA);
    }

    // 3D-Schwerpunkt der Flüssigkeit im Glaskoordinatensystem
    const vSafe = Math.max(1.0, integ.volMm3);
    const comY = integ.momY / vSafe;
    const comR1 = integ.momR1 / vSafe;
    const comLocalMm = {
      x: comR1 * cosPsi,
      y: comY,
      z: comR1 * sinPsi
    };

    // Freie Oberfläche in cm² & Mittelpunkt für Mesh-Triangulierung
    const surf = computeFreeSurfaceAreaAndCentroid(planeC, cosA, sinA);
    const surfaceAreaCm2 = surf.areaMm2 / 100.0;
    const effectiveRadiusMm = Math.max(14, Math.sqrt(surf.areaMm2 / Math.PI));

    // Freibord (vertikaler Abstand entlang der Glaswand auf der höchsten Schwappseite +psi)
    // Suche u_max in [0, 1], wo y(u)*cosA - R(u)*sinA = planeC
    let uHigh = 0;
    if (isSpilling) {
      uHigh = 1.0;
    } else {
      let uLo = 0.0;
      let uHi = 1.0;
      for (let k = 0; k < 18; k++) {
        const um = 0.5 * (uLo + uHi);
        const ym = BOWL_Y0 + um * BOWL_H;
        const Rm = innerRadiusAtU(um);
        if (ym * cosA - Rm * sinA <= planeC) {
          uLo = um;
        } else {
          uHi = um;
        }
      }
      uHigh = 0.5 * (uLo + uHi);
    }
    const maxWallYMm = BOWL_Y0 + uHigh * BOWL_H;
    const freeboardMm = isSpilling ? 0 : Math.max(0, BOWL_Y1 - maxWallYMm);

    return {
      volumeMl: volumeMl,
      retainedMl: retainedMl,
      overflowMl: Math.max(0, volumeMl - maxRetainedMl),
      maxRetainedMl: maxRetainedMl,
      isSpilling: isSpilling,
      alphaRad: alphaRad,
      alphaDeg: (alphaRad * 180) / Math.PI,
      psiRad: psiRad,
      planeC: planeC,
      cosA: cosA,
      sinA: sinA,
      cosPsi: cosPsi,
      sinPsi: sinPsi,
      surfaceAreaCm2: surfaceAreaCm2,
      freeboardMm: freeboardMm,
      effectiveRadiusMm: effectiveRadiusMm,
      comLocalMm: comLocalMm,
      surfaceCenterMm: {
        x: surf.centerR1 * cosPsi,
        y: surf.centerY,
        z: surf.centerR1 * sinPsi
      }
    };
  }

  /**
   * Erzeugt und aktualisiert das dynamische 3D-Flüssigkeits-Mesh (Volumenkörper + animierte Wellenoberfläche + Meniskus)
   */
  function createLiquidMeshSystem(THREE) {
    const N_ANG = 48;
    const N_WALL_RINGS = 20;
    const N_CAP_RINGS = 8;

    const group = new THREE.Group();
    group.name = "LiquidMeshSystem";

    // 1. Mantelfläche des Flüssigkeitskörpers: (N_WALL_RINGS + 1) * (N_ANG + 1) Vertices
    const wallVertCount = (N_WALL_RINGS + 1) * (N_ANG + 1);
    const wallPositions = new Float32Array(wallVertCount * 3);
    const wallIndices = [];
    for (let j = 0; j < N_WALL_RINGS; j++) {
      for (let i = 0; i < N_ANG; i++) {
        const a = j * (N_ANG + 1) + i;
        const b = a + 1;
        const c = (j + 1) * (N_ANG + 1) + i;
        const d = c + 1;
        wallIndices.push(a, b, d, a, d, c);
      }
    }
    const wallGeo = new THREE.BufferGeometry();
    wallGeo.setAttribute("position", new THREE.BufferAttribute(wallPositions, 3));
    wallGeo.setIndex(wallIndices);

    // 2. Freie Flüssigkeitsoberfläche oben (animierte Wellenkappe): 1 Zentrum + N_CAP_RINGS * (N_ANG + 1)
    const capVertCount = 1 + N_CAP_RINGS * (N_ANG + 1);
    const capPositions = new Float32Array(capVertCount * 3);
    const capIndices = [];
    // Innerer Fächer um Zentrum (Index 0)
    for (let i = 0; i < N_ANG; i++) {
      capIndices.push(0, 1 + i + 1, 1 + i);
    }
    for (let r = 0; r < N_CAP_RINGS - 1; r++) {
      const base0 = 1 + r * (N_ANG + 1);
      const base1 = 1 + (r + 1) * (N_ANG + 1);
      for (let i = 0; i < N_ANG; i++) {
        capIndices.push(base0 + i, base0 + i + 1, base1 + i + 1);
        capIndices.push(base0 + i, base1 + i + 1, base1 + i);
      }
    }
    const capGeo = new THREE.BufferGeometry();
    capGeo.setAttribute("position", new THREE.BufferAttribute(capPositions, 3));
    capGeo.setIndex(capIndices);

    // 3. Leuchtender Meniskus-Randring an der Glasinnenwand
    const meniscusPositions = new Float32Array(N_ANG * 3);
    const meniscusGeo = new THREE.BufferGeometry();
    meniscusGeo.setAttribute("position", new THREE.BufferAttribute(meniscusPositions, 3));

    const liqCfg = CFG.LIQUID_TYPES.white_wine;

    const wallMat = new THREE.MeshPhysicalMaterial({
      color: liqCfg.bodyColor,
      emissive: liqCfg.emissive,
      emissiveIntensity: 0.28,
      roughness: 0.14,
      metalness: 0.02,
      transparent: true,
      opacity: liqCfg.opacity,
      side: THREE.DoubleSide,
      depthWrite: false
    });

    const capMat = new THREE.MeshPhysicalMaterial({
      color: liqCfg.surfaceColor,
      emissive: liqCfg.emissive,
      emissiveIntensity: 0.35,
      roughness: 0.08,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      transparent: true,
      opacity: Math.min(0.95, liqCfg.opacity + 0.08),
      side: THREE.DoubleSide,
      depthWrite: true
    });

    const meniscusMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.65
    });

    const wallMesh = new THREE.Mesh(wallGeo, wallMat);
    const capMesh = new THREE.Mesh(capGeo, capMat);
    const meniscusLine = new THREE.LineLoop(meniscusGeo, meniscusMat);

    wallMesh.renderOrder = 2;
    capMesh.renderOrder = 3;
    meniscusLine.renderOrder = 4;

    group.add(wallMesh, capMesh, meniscusLine);

    const uTopArr = new Float32Array(N_ANG + 1);

    function setLiquidTheme(liquidId) {
      const t = CFG.LIQUID_TYPES[liquidId] || CFG.LIQUID_TYPES.white_wine;
      wallMat.color.setHex(t.bodyColor);
      wallMat.emissive.setHex(t.emissive);
      wallMat.opacity = t.opacity;
      capMat.color.setHex(t.surfaceColor);
      capMat.emissive.setHex(t.emissive);
      capMat.opacity = Math.min(0.95, t.opacity + 0.08);
    }

    /**
     * Aktualisiert alle Vertices exakt auf den aktuellen Flüssigkeitsspiegel + animierte 3D-Kapillarwellen
     */
    function updateMesh(liquidState, simTime, rippleAmpMm) {
      if (!liquidState || liquidState.retainedMl <= 0.3) {
        group.visible = false;
        return;
      }
      group.visible = true;

      const cosA = liquidState.cosA;
      const sinA = liquidState.sinA;
      const psi = liquidState.psiRad;
      const planeC = liquidState.planeC;
      const waveAmp = Math.min(3.5, Math.max(0.15, rippleAmpMm));

      // Für jeden Azimutwinkel phi den exakten Schnittpunkt u_top(phi) mit der Glasinnenwand finden
      for (let i = 0; i <= N_ANG; i++) {
        const idx = i === N_ANG ? 0 : i;
        if (i === N_ANG) {
          uTopArr[i] = uTopArr[0];
          break;
        }
        const phi = (idx / N_ANG) * Math.PI * 2;
        const cosRel = Math.cos(phi - psi);

        // Leichte dynamische Randwelle entlang des Glasumfangs
        const rimRipple =
          waveAmp *
          (0.65 * Math.sin(2 * phi - simTime * 5.4) +
            0.35 * Math.cos(3 * phi + simTime * 7.1));

        const localC = planeC + rimRipple * cosA;

        // Prüfe ob der Rand (u = 1) bei diesem Azimut überschritten wird
        if (BOWL_Y1 * cosA - RIM_INNER_RADIUS * cosRel * sinA <= localC) {
          uTopArr[i] = 1.0;
        } else if (BOWL_Y0 * cosA >= localC) {
          uTopArr[i] = 0.0;
        } else {
          let lo = 0.0;
          let hi = 1.0;
          for (let k = 0; k < 12; k++) {
            const mid = 0.5 * (lo + hi);
            const ym = BOWL_Y0 + mid * BOWL_H;
            const Rm = innerRadiusAtU(mid);
            if (ym * cosA - Rm * cosRel * sinA <= localC) {
              lo = mid;
            } else {
              hi = mid;
            }
          }
          uTopArr[i] = 0.5 * (lo + hi);
        }
      }

      const inset = 0.25; // Minimales Inset gegen Z-Fighting mit Glasinnenwand

      // 1. Mantelfläche aufbauen
      for (let j = 0; j <= N_WALL_RINGS; j++) {
        const vFrac = j / N_WALL_RINGS;
        for (let i = 0; i <= N_ANG; i++) {
          const phi = ((i % N_ANG) / N_ANG) * Math.PI * 2;
          const u = vFrac * uTopArr[i];
          const y = BOWL_Y0 + u * BOWL_H;
          const R = Math.max(0, innerRadiusAtU(u) - inset);
          const x = R * Math.cos(phi);
          const z = R * Math.sin(phi);

          const pIdx = (j * (N_ANG + 1) + i) * 3;
          wallPositions[pIdx] = x;
          wallPositions[pIdx + 1] = y;
          wallPositions[pIdx + 2] = z;

          if (j === N_WALL_RINGS && i < N_ANG) {
            meniscusPositions[i * 3] = x;
            meniscusPositions[i * 3 + 1] = y + 0.12;
            meniscusPositions[i * 3 + 2] = z;
          }
        }
      }

      // 2. Animierte freie Oberfläche (Kappe vom Flächenschwerpunkt bis zum Meniskusring)
      // Berechne mittleren Randpunkt als stabiles Zentrum auf der Oberfläche
      let cx = 0;
      let cy = 0;
      let cz = 0;
      for (let i = 0; i < N_ANG; i++) {
        const topIdx = (N_WALL_RINGS * (N_ANG + 1) + i) * 3;
        cx += wallPositions[topIdx];
        cy += wallPositions[topIdx + 1];
        cz += wallPositions[topIdx + 2];
      }
      cx /= N_ANG;
      cy /= N_ANG;
      cz /= N_ANG;

      const centerWave = waveAmp * 0.55 * Math.sin(simTime * 6.2);
      const nx = -sinA * Math.cos(psi);
      const ny = cosA;
      const nz = -sinA * Math.sin(psi);

      capPositions[0] = cx + nx * centerWave;
      capPositions[1] = cy + ny * centerWave;
      capPositions[2] = cz + nz * centerWave;

      for (let r = 0; r < N_CAP_RINGS; r++) {
        const rho = (r + 1) / N_CAP_RINGS; // 1/N .. 1.0
        // Konzentrische Wellenringe + Meniskus-Wölbung am Glasrand
        const ringWave =
          (1.0 - rho) *
          waveAmp *
          0.7 *
          Math.sin(rho * 7.5 - simTime * 6.4);
        const meniscusClimb = rho > 0.85 ? Math.pow((rho - 0.85) / 0.15, 2) * 0.65 : 0;

        for (let i = 0; i <= N_ANG; i++) {
          const topIdx = (N_WALL_RINGS * (N_ANG + 1) + i) * 3;
          const bx = wallPositions[topIdx];
          const by = wallPositions[topIdx + 1];
          const bz = wallPositions[topIdx + 2];

          const px = cx + (bx - cx) * rho;
          const py = cy + (by - cy) * rho;
          const pz = cz + (bz - cz) * rho;

          const disp = ringWave + meniscusClimb;
          const vIdx = (1 + r * (N_ANG + 1) + i) * 3;
          capPositions[vIdx] = px + nx * disp;
          capPositions[vIdx + 1] = py + ny * disp;
          capPositions[vIdx + 2] = pz + nz * disp;
        }
      }

      wallGeo.attributes.position.needsUpdate = true;
      capGeo.attributes.position.needsUpdate = true;
      meniscusGeo.attributes.position.needsUpdate = true;
      wallGeo.computeVertexNormals();
      capGeo.computeVertexNormals();
    }

    return {
      group: group,
      updateMesh: updateMesh,
      setLiquidTheme: setLiquidTheme
    };
  }

  global.LiquidSolver = {
    innerRadiusAtY: innerRadiusAtY,
    innerRadiusAtU: innerRadiusAtU,
    outerRadiusAtY: outerRadiusAtY,
    RIM_INNER_RADIUS: RIM_INNER_RADIUS,
    MAX_BELLY_INNER_RADIUS: MAX_BELLY_INNER_RADIUS,
    solveLiquidState: solveLiquidState,
    createLiquidMeshSystem: createLiquidMeshSystem
  };
})(window);
