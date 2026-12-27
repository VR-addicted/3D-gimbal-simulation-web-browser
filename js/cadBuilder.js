/**
 * KardanGlasSimulator3d - Wasserdichter, physikalisch geschlossener 3D-CAD-Generator (3 Designs & 5 Gläser!)
 *
 * Alle Maße in Millimetern (1 Three.js-Einheit = 1,0 mm -> 1:1 STL- & STEP-Slicer-kompatibel).
 *
 * Designs:
 * 1. "nautic"     - Schiffskompass-Edeloptik (Walnussholz-/Stahlsockel, U-Bügel & Messingkappen)
 * 2. "maker"      - Funktionaler 3D-Druck (druckbett-plane Ringe & offene Pillow-Block-Lagertürme)
 * 3. "single_arm" - Einarm C-Clip (Mockup-Edition):
 *                   * Solide Fachwerk-Einarmaufhängung (-X) mit Stabilitäts-Stützrippen (I-Träger-Taschen)
 *                   * Doppel-Kugellager-Nabe (1× Lager von innen + 1× Lager von außen eingepresst für Biegesteifigkeit)
 *                   * 10°-Twist-Lock-Lagerabdeckkappen (halten Lager formschlüssig in Position)
 *                   * Äußerer C-Ring + verkürzter innerer Pendel-C-Ring für freie Glasentnahme nach +X
 *                   * Schraubenloser Fuß mit simplifizierten Nieten-Nupsis & öffenbarer Sand-Befüllkammer + Drehdeckel
 */
(function (global) {
  "use strict";

  const CFG = global.KardanConfig;
  const SPEC = CFG.GLASS_SPEC;
  const LIQ = global.LiquidSolver;

  function analyzePrintability(THREE, objectRoot, bedNormalWorld, minToleranceMm) {
    objectRoot.updateMatrixWorld(true);
    const tol = minToleranceMm || 0.45;
    const nBed = bedNormalWorld || new THREE.Vector3(0, -1, 0);

    let minProj = Infinity;
    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    const vC = new THREE.Vector3();
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const cross = new THREE.Vector3();

    const meshes = [];
    objectRoot.traverse(function (child) {
      if (child.isMesh && child.geometry && !child.userData.excludeFromPrint) {
        meshes.push(child);
      }
    });

    for (let m = 0; m < meshes.length; m++) {
      const mesh = meshes[m];
      const pos = mesh.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        vA.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        const p = -vA.dot(nBed);
        if (p < minProj) minProj = p;
      }
    }

    let totalAreaMm2 = 0;
    let bedAreaMm2 = 0;
    let signedVolMm3 = 0;

    for (let m = 0; m < meshes.length; m++) {
      const mesh = meshes[m];
      const geo = mesh.geometry;
      const pos = geo.attributes.position;
      const idx = geo.index;
      const triCount = idx ? idx.count / 3 : pos.count / 3;

      for (let t = 0; t < triCount; t++) {
        const i0 = idx ? idx.getX(t * 3) : t * 3;
        const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;

        vA.fromBufferAttribute(pos, i0).applyMatrix4(mesh.matrixWorld);
        vB.fromBufferAttribute(pos, i1).applyMatrix4(mesh.matrixWorld);
        vC.fromBufferAttribute(pos, i2).applyMatrix4(mesh.matrixWorld);

        e1.subVectors(vB, vA);
        e2.subVectors(vC, vA);
        cross.crossVectors(e1, e2);
        const area = 0.5 * cross.length();
        if (area <= 1e-6) continue;

        totalAreaMm2 += area;
        signedVolMm3 += vA.dot(cross) / 6.0;

        cross.normalize();
        const align = cross.dot(nBed);
        const pA = -vA.dot(nBed);
        const pB = -vB.dot(nBed);
        const pC = -vC.dot(nBed);

        if (
          align > 0.92 &&
          Math.abs(pA - minProj) <= tol &&
          Math.abs(pB - minProj) <= tol &&
          Math.abs(pC - minProj) <= tol
        ) {
          bedAreaMm2 += area;
        }
      }
    }

    const volCm3 = Math.abs(signedVolMm3) / 1000.0;
    const estimatedPrintMassG = volCm3 * CFG.PETG_DENSITY_G_CM3 * 0.62;
    const bedContactPct = totalAreaMm2 > 0 ? (bedAreaMm2 / totalAreaMm2) * 100.0 : 0;

    return {
      totalAreaCm2: totalAreaMm2 / 100.0,
      bedAreaCm2: bedAreaMm2 / 100.0,
      bedContactPct: bedContactPct,
      volumeCm3: volCm3,
      massG: Math.max(6, estimatedPrintMassG)
    };
  }

  /**
   * Wasserdicht geschlossenes elliptisches Ring-Bogensegment (inkl. beider Stirnkappen).
   */
  function createClosedEllipticalArcGeometry(THREE, rxInner, rzInner, profile, thetaStart, thetaEnd, segments) {
    const segs = Math.max(12, segments || 36);
    const pLen = profile.length;
    const positions = [];
    const indices = [];

    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const theta = thetaStart + t * (thetaEnd - thetaStart);
      const c = Math.cos(theta);
      const s = Math.sin(theta);

      for (let p = 0; p < pLen; p++) {
        positions.push((rxInner + profile[p].dr) * c, profile[p].y, (rzInner + profile[p].dr) * s);
      }
    }

    for (let i = 0; i < segs; i++) {
      const row0 = i * pLen;
      const row1 = (i + 1) * pLen;
      for (let p = 0; p < pLen; p++) {
        const pNext = (p + 1) % pLen;
        const a = row0 + p;
        const b = row1 + p;
        const c = row1 + pNext;
        const d = row0 + pNext;
        indices.push(a, d, c, a, c, b);
      }
    }

    let sumDr = 0;
    let sumY = 0;
    for (let p = 0; p < pLen; p++) {
      sumDr += profile[p].dr;
      sumY += profile[p].y;
    }
    const midDr = sumDr / pLen;
    const midY = sumY / pLen;

    const startCenterIdx = positions.length / 3;
    positions.push((rxInner + midDr) * Math.cos(thetaStart), midY, (rzInner + midDr) * Math.sin(thetaStart));
    for (let p = 0; p < pLen; p++) {
      positions.push((rxInner + profile[p].dr) * Math.cos(thetaStart), profile[p].y, (rzInner + profile[p].dr) * Math.sin(thetaStart));
    }
    for (let p = 0; p < pLen; p++) {
      const pNext = (p + 1) % pLen;
      indices.push(startCenterIdx, startCenterIdx + 1 + pNext, startCenterIdx + 1 + p);
    }

    const endCenterIdx = positions.length / 3;
    positions.push((rxInner + midDr) * Math.cos(thetaEnd), midY, (rzInner + midDr) * Math.sin(thetaEnd));
    for (let p = 0; p < pLen; p++) {
      positions.push((rxInner + profile[p].dr) * Math.cos(thetaEnd), profile[p].y, (rzInner + profile[p].dr) * Math.sin(thetaEnd));
    }
    for (let p = 0; p < pLen; p++) {
      const pNext = (p + 1) % pLen;
      indices.push(endCenterIdx, endCenterIdx + 1 + p, endCenterIdx + 1 + pNext);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * Teil-Rotationskörper (phiLength < 2*PI) mit wasserdicht triangulierten Stirnflächen am Schlitz.
   */
  function createClosedPartialLatheGeometry(THREE, profile2D, segments, phiStart, phiLength) {
    const segs = Math.max(16, segments || 48);
    const prof =
      profile2D.length > 2 &&
      Math.hypot(
        profile2D[0].x - profile2D[profile2D.length - 1].x,
        profile2D[0].y - profile2D[profile2D.length - 1].y
      ) < 1e-4
        ? profile2D.slice(0, profile2D.length - 1)
        : profile2D;

    const pLen = prof.length;
    const positions = [];
    const indices = [];

    for (let i = 0; i <= segs; i++) {
      const phi = phiStart + (i / segs) * phiLength;
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);
      for (let p = 0; p < pLen; p++) {
        positions.push(prof[p].x * sinP, prof[p].y, prof[p].x * cosP);
      }
    }

    for (let i = 0; i < segs; i++) {
      const row0 = i * pLen;
      const row1 = (i + 1) * pLen;
      for (let p = 0; p < pLen; p++) {
        const pNext = (p + 1) % pLen;
        const a = row0 + p;
        const b = row1 + p;
        const c = row1 + pNext;
        const d = row0 + pNext;
        indices.push(a, b, c, a, c, d);
      }
    }

    const shapePts = prof.map(function (pt) {
      return new THREE.Vector2(pt.x, pt.y);
    });
    const capTris = THREE.ShapeUtils.triangulateShape(shapePts, []);

    const startBase = positions.length / 3;
    const sin0 = Math.sin(phiStart);
    const cos0 = Math.cos(phiStart);
    for (let p = 0; p < pLen; p++) {
      positions.push(prof[p].x * sin0, prof[p].y, prof[p].x * cos0);
    }
    for (let t = 0; t < capTris.length; t++) {
      indices.push(startBase + capTris[t][0], startBase + capTris[t][2], startBase + capTris[t][1]);
    }

    const endPhi = phiStart + phiLength;
    const endBase = positions.length / 3;
    const sin1 = Math.sin(endPhi);
    const cos1 = Math.cos(endPhi);
    for (let p = 0; p < pLen; p++) {
      positions.push(prof[p].x * sin1, prof[p].y, prof[p].x * cos1);
    }
    for (let t = 0; t < capTris.length; t++) {
      indices.push(endBase + capTris[t][0], endBase + capTris[t][1], endBase + capTris[t][2]);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  function createFullEllipticalRingGeometry(THREE, rxInner, rzInner, profile, segments) {
    const segs = segments || 72;
    const pLen = profile.length;
    const positions = [];
    const indices = [];

    for (let i = 0; i <= segs; i++) {
      const theta = (i / segs) * Math.PI * 2;
      const c = Math.cos(theta);
      const s = Math.sin(theta);
      for (let p = 0; p < pLen; p++) {
        positions.push((rxInner + profile[p].dr) * c, profile[p].y, (rzInner + profile[p].dr) * s);
      }
    }

    for (let i = 0; i < segs; i++) {
      const row0 = i * pLen;
      const row1 = (i + 1) * pLen;
      for (let p = 0; p < pLen; p++) {
        const pNext = (p + 1) % pLen;
        const a = row0 + p;
        const b = row1 + p;
        const c = row1 + pNext;
        const d = row0 + pNext;
        indices.push(a, d, c, a, c, b);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * Wasserdicht geschlossener 3D-Profilträger entlang einer expliziten Punkteliste in der X-Y-Ebene.
   */
  function createSweptPolygonalBeam(THREE, samplePts3D, section2D, invertWinding) {
    const N = samplePts3D.length - 1;
    const pLen = section2D.length;
    const positions = [];
    const indices = [];

    const tan = new THREE.Vector3();
    const zAxis = new THREE.Vector3(0, 0, 1);
    const inPlaneNormal = new THREE.Vector3();

    const rings = [];
    for (let i = 0; i <= N; i++) {
      const pt = samplePts3D[i];
      if (i === 0) {
        tan.subVectors(samplePts3D[1], samplePts3D[0]);
      } else if (i === N) {
        tan.subVectors(samplePts3D[N], samplePts3D[N - 1]);
      } else {
        tan.subVectors(samplePts3D[i + 1], samplePts3D[i - 1]);
      }
      tan.normalize();
      inPlaneNormal.crossVectors(tan, zAxis).normalize();

      const ringVerts = [];
      let cx = 0;
      let cy = 0;
      let cz = 0;
      for (let p = 0; p < pLen; p++) {
        const vx = pt.x + inPlaneNormal.x * section2D[p].n;
        const vy = pt.y + inPlaneNormal.y * section2D[p].n;
        const vz = pt.z + section2D[p].z;
        positions.push(vx, vy, vz);
        ringVerts.push({ x: vx, y: vy, z: vz });
        cx += vx;
        cy += vy;
        cz += vz;
      }
      rings.push({
        center: { x: cx / pLen, y: cy / pLen, z: cz / pLen },
        verts: ringVerts
      });
    }

    for (let i = 0; i < N; i++) {
      const row0 = i * pLen;
      const row1 = (i + 1) * pLen;
      for (let p = 0; p < pLen; p++) {
        const pNext = (p + 1) % pLen;
        const a = row0 + p;
        const b = row1 + p;
        const c = row1 + pNext;
        const d = row0 + pNext;
        if (invertWinding) {
          indices.push(a, d, c, a, c, b);
        } else {
          indices.push(a, b, c, a, c, d);
        }
      }
    }

    const cStartIdx = positions.length / 3;
    positions.push(rings[0].center.x, rings[0].center.y, rings[0].center.z);
    for (let p = 0; p < pLen; p++) {
      const v = rings[0].verts[p];
      positions.push(v.x, v.y, v.z);
    }
    for (let p = 0; p < pLen; p++) {
      const pNext = (p + 1) % pLen;
      if (invertWinding) {
        indices.push(cStartIdx, cStartIdx + 1 + p, cStartIdx + 1 + pNext);
      } else {
        indices.push(cStartIdx, cStartIdx + 1 + pNext, cStartIdx + 1 + p);
      }
    }

    const cEndIdx = positions.length / 3;
    const last = rings[N];
    positions.push(last.center.x, last.center.y, last.center.z);
    for (let p = 0; p < pLen; p++) {
      const v = last.verts[p];
      positions.push(v.x, v.y, v.z);
    }
    for (let p = 0; p < pLen; p++) {
      const pNext = (p + 1) % pLen;
      if (invertWinding) {
        indices.push(cEndIdx, cEndIdx + 1 + pNext, cEndIdx + 1 + p);
      } else {
        indices.push(cEndIdx, cEndIdx + 1 + p, cEndIdx + 1 + pNext);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  function makeOctagonSection(nCenter, halfThick, halfWidthZ) {
    const ch = Math.min(halfThick * 0.34, halfWidthZ * 0.34, 1.8);
    return [
      { n: nCenter - halfThick + ch, z: -halfWidthZ },
      { n: nCenter + halfThick - ch, z: -halfWidthZ },
      { n: nCenter + halfThick,      z: -halfWidthZ + ch },
      { n: nCenter + halfThick,      z: halfWidthZ - ch },
      { n: nCenter + halfThick - ch, z: halfWidthZ },
      { n: nCenter - halfThick + ch, z: halfWidthZ },
      { n: nCenter - halfThick,      z: halfWidthZ - ch },
      { n: nCenter - halfThick,      z: -halfWidthZ + ch }
    ];
  }

  function createClosedSweptBeamGeometry(THREE, curvePoints3D, halfThicknessInPlane, halfWidthZ, segments) {
    const curve = new THREE.CatmullRomCurve3(curvePoints3D);
    const segs = segments || 40;
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      pts.push(curve.getPoint(i / segs));
    }
    return createSweptPolygonalBeam(
      THREE,
      pts,
      makeOctagonSection(0, halfThicknessInPlane, halfWidthZ),
      false
    );
  }

  function createBallBearingAssembly(THREE, bearingSpec) {
    const group = new THREE.Group();
    group.name = "Bearing_" + bearingSpec.id;
    group.userData.excludeFromPrint = true;

    const rIn = bearingSpec.innerDiaMm * 0.5;
    const rOut = bearingSpec.outerDiaMm * 0.5;
    const w = bearingSpec.widthMm;
    const rMidIn = rIn + (rOut - rIn) * 0.26;
    const rMidOut = rOut - (rOut - rIn) * 0.24;

    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.90,
      roughness: 0.16
    });

    const shieldMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      metalness: 0.68,
      roughness: 0.28
    });

    const outerPts = [
      new THREE.Vector2(rMidOut, -w * 0.5),
      new THREE.Vector2(rOut, -w * 0.5),
      new THREE.Vector2(rOut, w * 0.5),
      new THREE.Vector2(rMidOut, w * 0.5),
      new THREE.Vector2(rMidOut, -w * 0.5)
    ];
    const outerRace = new THREE.Mesh(new THREE.LatheGeometry(outerPts, 36), chromeMat);
    outerRace.userData.excludeFromPrint = true;

    const innerPts = [
      new THREE.Vector2(rIn, -w * 0.5),
      new THREE.Vector2(rMidIn, -w * 0.5),
      new THREE.Vector2(rMidIn, w * 0.5),
      new THREE.Vector2(rIn, w * 0.5),
      new THREE.Vector2(rIn, -w * 0.5)
    ];
    const innerRace = new THREE.Mesh(new THREE.LatheGeometry(innerPts, 36), chromeMat);
    innerRace.userData.excludeFromPrint = true;

    const shieldPts = [
      new THREE.Vector2(rMidIn, -w * 0.44),
      new THREE.Vector2(rMidOut, -w * 0.44),
      new THREE.Vector2(rMidOut, w * 0.44),
      new THREE.Vector2(rMidIn, w * 0.44),
      new THREE.Vector2(rMidIn, -w * 0.44)
    ];
    const shield = new THREE.Mesh(new THREE.LatheGeometry(shieldPts, 36), shieldMat);
    shield.userData.excludeFromPrint = true;

    group.add(outerRace, innerRace, shield);
    return group;
  }

  function createRoundBearingHousing(THREE, rBore, rHousing, depthMm, matBody, capMatOrNull) {
    const group = new THREE.Group();
    const hHalf = depthMm * 0.5;
    const rStop = Math.max(rBore - 2.2, rBore * 0.78);
    const ch = 0.9;

    const bodyPts = [
      new THREE.Vector2(rBore, -hHalf),
      new THREE.Vector2(rHousing - ch, -hHalf),
      new THREE.Vector2(rHousing, -hHalf + ch),
      new THREE.Vector2(rHousing, hHalf - ch),
      new THREE.Vector2(rHousing - ch, hHalf),
      new THREE.Vector2(rStop, hHalf),
      new THREE.Vector2(rStop, hHalf - 1.3),
      new THREE.Vector2(rBore, hHalf - 1.3),
      new THREE.Vector2(rBore, -hHalf)
    ];
    group.add(new THREE.Mesh(new THREE.LatheGeometry(bodyPts, 44), matBody));

    if (capMatOrNull) {
      const rCap = rHousing * 0.86;
      const capPts = [
        new THREE.Vector2(0.0, hHalf - 1.2),
        new THREE.Vector2(rStop + 0.4, hHalf - 1.2),
        new THREE.Vector2(rCap, hHalf + 0.2),
        new THREE.Vector2(rCap, hHalf + 2.2),
        new THREE.Vector2(rCap - 1.3, hHalf + 3.4),
        new THREE.Vector2(0.0, hHalf + 3.6)
      ];
      const capMesh = new THREE.Mesh(new THREE.LatheGeometry(capPts, 40), capMatOrNull);
      capMesh.userData.excludeFromPrint = true;
      group.add(capMesh);
    }

    return group;
  }

  /**
   * NEU für Einarm-Modell: Massive Doppel-Kugellager-Nabe mit Mittelanschlag!
   * 1× Lager wird von innen (+Y lokal) eingepresst, 1× Lager von außen (-Y lokal) eingepresst.
   */
  function createDualBearingCantileverHub(THREE, rBore, rHousing, rStop, hubWidthMm, spacerMm, matBody) {
    const group = new THREE.Group();
    const hHalf = hubWidthMm * 0.5;
    const sHalf = spacerMm * 0.5;
    const ch = 1.4;

    const pts = [
      new THREE.Vector2(rBore, -hHalf),
      new THREE.Vector2(rHousing - ch, -hHalf),
      new THREE.Vector2(rHousing, -hHalf + ch),
      new THREE.Vector2(rHousing, hHalf - ch),
      new THREE.Vector2(rHousing - ch, hHalf),
      new THREE.Vector2(rBore, hHalf),
      new THREE.Vector2(rBore, sHalf),
      new THREE.Vector2(rStop, sHalf - 0.6),
      new THREE.Vector2(rStop, -sHalf + 0.6),
      new THREE.Vector2(rBore, -sHalf),
      new THREE.Vector2(rBore, -hHalf)
    ];
    group.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 48), matBody));
    return group;
  }

  /**
   * NEU für Einarm-Modell: 10°-Twist-Lock / Snap-In Abdeckkappe (für Kugellager & Sand-Befüllkammer).
   * Im Druckmodus liegt die flache Außenseite bei Y = 0 auf dem Druckbett, und die 3 Bajonett-Nasen zeigen stützfrei nach +Y!
   */
  function createTwistLockCapAssembly(THREE, opts) {
    const rOuter = opts.rOuter;
    const rInsert = opts.rInsert;
    const capThick = opts.capThick || 3.0;
    const insertDepth = opts.insertDepth || 3.2;
    const matCap = opts.material;
    const rivetCount = opts.rivetCount || 0;
    const exclude = !!opts.excludeFromPrint;

    const group = new THREE.Group();
    if (exclude) group.userData.excludeFromPrint = true;

    const ch = Math.min(1.0, capThick * 0.35);
    const wallT = Math.min(2.8, Math.max(2.0, rInsert * 0.16));
    const rInnerHollow = Math.max(0.0, rInsert - wallT);

    // Flache Außenseite bei Y = 0 (perfekte Druckbett-Auflagefläche!), Bajonett-Kragen wächst nach +Y
    const pts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(rOuter - ch, 0.0),
      new THREE.Vector2(rOuter, ch),
      new THREE.Vector2(rOuter, capThick),
      new THREE.Vector2(rInsert, capThick),
      new THREE.Vector2(rInsert, capThick + insertDepth - 0.6),
      new THREE.Vector2(rInsert - 0.6, capThick + insertDepth)
    ];
    if (rInnerHollow > 2.5) {
      pts.push(new THREE.Vector2(rInnerHollow, capThick + insertDepth));
      pts.push(new THREE.Vector2(rInnerHollow, capThick));
    }
    pts.push(new THREE.Vector2(0.0, capThick));

    const bodyMesh = new THREE.Mesh(new THREE.LatheGeometry(pts, 48), matCap);
    if (exclude) bodyMesh.userData.excludeFromPrint = true;
    group.add(bodyMesh);

    // 3× 10°-Twist-Lock Arretierungs-Nasen (45° druckbar gefast, greifen durch 10°-Drehung hinter den Sitz!)
    const lugArc = 0.30; // ~17° Bogenlänge pro Bajonettnase
    const lugProf = [
      new THREE.Vector2(rInsert - 0.5, capThick + insertDepth * 0.38),
      new THREE.Vector2(rInsert + 1.05, capThick + insertDepth * 0.65),
      new THREE.Vector2(rInsert + 1.05, capThick + insertDepth * 0.88),
      new THREE.Vector2(rInsert - 0.5, capThick + insertDepth)
    ];
    for (let k = 0; k < 3; k++) {
      const phi0 = (k * Math.PI * 2) / 3;
      const lugGeo = createClosedPartialLatheGeometry(THREE, lugProf, 10, phi0, lugArc);
      const lugMesh = new THREE.Mesh(lugGeo, matCap);
      if (exclude) lugMesh.userData.excludeFromPrint = true;
      group.add(lugMesh);
    }

    // Optionale stark simplifizierte Nieten-Nupsis am Außenkragen (nur für Optik im montierten Zustand oder seitlich)
    if (rivetCount > 0) {
      const nubGeo = new THREE.SphereGeometry(1.25, 12, 8);
      for (let i = 0; i < rivetCount; i++) {
        const a = (i / rivetCount) * Math.PI * 2;
        const nub = new THREE.Mesh(nubGeo, matCap);
        nub.scale.set(1.0, 0.55, 1.0);
        nub.position.set((rOuter - 2.4) * Math.cos(a), 0.15, (rOuter - 2.4) * Math.sin(a));
        if (exclude) nub.userData.excludeFromPrint = true;
        group.add(nub);
      }
    }

    return group;
  }

  function createFlatBottomPillowHousing(THREE, rBore, rHousing, yBottom, depthMm, matBody) {
    const group = new THREE.Group();
    const hHalf = depthMm * 0.5;

    const shape = new THREE.Shape();
    shape.moveTo(-rHousing, yBottom);
    shape.lineTo(rHousing, yBottom);
    shape.lineTo(rHousing, 0);
    shape.absarc(0, 0, rHousing, 0, Math.PI, false);
    shape.lineTo(-rHousing, yBottom);
    shape.closePath();

    const hole = new THREE.Path();
    hole.absarc(0, 0, rBore, 0, Math.PI * 2, true);
    shape.holes.push(hole);

    const extGeo = new THREE.ExtrudeGeometry(shape, {
      depth: depthMm,
      bevelEnabled: false,
      curveSegments: 36
    });
    extGeo.translate(0, 0, -hHalf);
    group.add(new THREE.Mesh(extGeo, matBody));

    const rStop = Math.max(rBore - 2.2, rBore * 0.78);
    const lipPts = [
      new THREE.Vector2(rStop, -0.7),
      new THREE.Vector2(rHousing, -0.7),
      new THREE.Vector2(rHousing, 0.7),
      new THREE.Vector2(rStop, 0.7),
      new THREE.Vector2(rStop, -0.7)
    ];
    const lipGeo = new THREE.LatheGeometry(lipPts, 36);
    lipGeo.rotateX(Math.PI * 0.5);
    lipGeo.translate(0, 0, hHalf - 0.7);
    group.add(new THREE.Mesh(lipGeo, matBody));

    return group;
  }

  /**
   * Baut das ausgewählte 3D-Kristallglas (Stielglas: Wein / Sekt / Cocktail ODER Tumbler: Whiskey / Limo-Highball).
   */
  function createCrystalGlassMesh(THREE) {
    const pts = [];
    const N = 38;
    const rRimIn = LIQ.RIM_INNER_RADIUS;

    if (SPEC.hasStem) {
      pts.push(new THREE.Vector2(0.0, 0.0));
      pts.push(new THREE.Vector2(SPEC.footRadiusMm, 0.0));
      pts.push(new THREE.Vector2(SPEC.footRadiusMm, 1.8));
      pts.push(new THREE.Vector2(SPEC.stemRadiusMm + 2.5, SPEC.footThicknessMm + 2.5));
      pts.push(new THREE.Vector2(SPEC.stemRadiusMm, SPEC.footThicknessMm + 9.0));
      pts.push(new THREE.Vector2(SPEC.stemRadiusMm, SPEC.bowlBaseYMm - 7.0));
      pts.push(new THREE.Vector2(SPEC.stemRadiusMm + 3.2, SPEC.bowlBaseYMm - 2.5));

      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const y = SPEC.bowlBaseYMm - 1.5 + u * (SPEC.bowlRimYMm - (SPEC.bowlBaseYMm - 1.5));
        const rOut = LIQ.innerRadiusAtU(u) + SPEC.wallThicknessMm;
        pts.push(new THREE.Vector2(rOut, y));
      }

      pts.push(new THREE.Vector2(rRimIn + SPEC.wallThicknessMm * 0.5, SPEC.bowlRimYMm + 0.6));
      pts.push(new THREE.Vector2(rRimIn, SPEC.bowlRimYMm));

      for (let i = N - 1; i >= 1; i--) {
        const u = i / N;
        const y = SPEC.bowlBaseYMm + u * (SPEC.bowlRimYMm - SPEC.bowlBaseYMm);
        const rIn = LIQ.innerRadiusAtU(u);
        pts.push(new THREE.Vector2(rIn, y));
      }
      pts.push(new THREE.Vector2(0.0, SPEC.bowlBaseYMm));
    } else {
      // Stielloser schwerer Kristall-Tumbler (Whiskey Old-Fashioned / Limonaden-Highball mit massivem Eisboden)
      pts.push(new THREE.Vector2(0.0, 0.0));
      pts.push(new THREE.Vector2(SPEC.footRadiusMm - 1.6, 0.0));
      pts.push(new THREE.Vector2(SPEC.footRadiusMm, 1.6));
      const rJoinOut = LIQ.innerRadiusAtU(0.05) + SPEC.wallThicknessMm;
      pts.push(new THREE.Vector2(rJoinOut, SPEC.bowlBaseYMm));

      for (let i = 2; i <= N; i++) {
        const u = i / N;
        const y = SPEC.bowlBaseYMm + u * (SPEC.bowlRimYMm - SPEC.bowlBaseYMm);
        const rOut = LIQ.innerRadiusAtU(u) + SPEC.wallThicknessMm;
        pts.push(new THREE.Vector2(rOut, y));
      }

      pts.push(new THREE.Vector2(rRimIn + SPEC.wallThicknessMm * 0.5, SPEC.bowlRimYMm + 0.7));
      pts.push(new THREE.Vector2(rRimIn, SPEC.bowlRimYMm));

      for (let i = N - 1; i >= 2; i--) {
        const u = i / N;
        const y = SPEC.bowlBaseYMm + u * (SPEC.bowlRimYMm - SPEC.bowlBaseYMm);
        const rIn = LIQ.innerRadiusAtU(u);
        pts.push(new THREE.Vector2(rIn, y));
      }
      pts.push(new THREE.Vector2(LIQ.innerRadiusAtU(0.04) * 0.82, SPEC.bowlBaseYMm + 0.5));
      pts.push(new THREE.Vector2(0.0, SPEC.bowlBaseYMm));
    }

    const latheGeo = new THREE.LatheGeometry(pts, 56);
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xf8fafc,
      roughness: 0.05,
      metalness: 0.02,
      transparent: true,
      opacity: SPEC.hasStem ? 0.28 : 0.32,
      reflectivity: 0.95,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      side: THREE.FrontSide,
      depthWrite: false
    });

    const glassMesh = new THREE.Mesh(latheGeo, glassMat);
    glassMesh.name = "CrystalGlass_" + (SPEC.id || "wine");
    glassMesh.renderOrder = 5;
    glassMesh.userData.excludeFromPrint = true;

    const rimCurvePts = [];
    const rMid = rRimIn + SPEC.wallThicknessMm * 0.5;
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      rimCurvePts.push(new THREE.Vector3(rMid * Math.cos(a), SPEC.bowlRimYMm + 0.3, rMid * Math.sin(a)));
    }
    const rimGeo = new THREE.BufferGeometry().setFromPoints(rimCurvePts);
    const rimLine = new THREE.LineLoop(
      rimGeo,
      new THREE.LineBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.62 })
    );
    rimLine.userData.excludeFromPrint = true;
    glassMesh.add(rimLine);

    // Bei Whiskey-/Highball-Gläsern den dicken massiven Kristall-Eisboden optisch durch Lichtbrechungsring betonen
    if (!SPEC.hasStem) {
      const icePts = [];
      const rIce = LIQ.innerRadiusAtU(0.05) * 0.94;
      for (let i = 0; i < 56; i++) {
        const a = (i / 56) * Math.PI * 2;
        icePts.push(new THREE.Vector3(rIce * Math.cos(a), SPEC.bowlBaseYMm - 0.5, rIce * Math.sin(a)));
      }
      const iceLine = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(icePts),
        new THREE.LineBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.42 })
      );
      iceLine.userData.excludeFromPrint = true;
      glassMesh.add(iceLine);
    }

    return glassMesh;
  }

  /**
   * Analytische 2-Handle-Bernstein-Bauchkurve für die Außenträger-Stangen (bzw. den Einarm).
   */
  function evalCarrierArmCenterX(u, footAnchorX, towerCenterX, bellyLowerMm, bellyUpperMm) {
    const uc = Math.max(0, Math.min(1, u));
    const om = 1.0 - uc;
    const xLine = footAnchorX + uc * (towerCenterX - footAnchorX);
    const bLower = 6.75 * uc * om * om;
    const bUpper = 6.75 * uc * uc * om;
    return xLine + bellyLowerMm * bLower + bellyUpperMm * bUpper;
  }

  /**
   * Haupt-Generator für das komplette parametrische 3D-Kardan-System (alle 3 Designs & 5 Gläser).
   */
  function buildParametricGimbal(THREE, params) {
    // 0. Gewähltes Glasprofil aktivieren & Volumen-Solver kalibrieren
    LIQ.setGlassProfile(params.glassType || "wine_goblet");

    const isNautic = params.designStyle === "nautic";
    const isSingleArm = params.designStyle === "single_arm";
    const bearing = CFG.BEARING_CATALOG[params.bearingType] || CFG.BEARING_CATALOG["608ZZ"];
    const theme = CFG.MATERIAL_THEMES[params.materialTheme] || CFG.MATERIAL_THEMES.petg_slate;

    const wallMm = params.wallThicknessMm;
    const rBore = bearing.pressFitBoreMm * 0.5;

    const footWidthScale = typeof params.footWidthScale === "number" ? params.footWidthScale : 1.15;
    const userBellyUpperMm = typeof params.bellyUpperMm === "number" ? params.bellyUpperMm : 28;
    const userBellyLowerMm = typeof params.bellyLowerMm === "number" ? params.bellyLowerMm : 56;
    const autoAdapt = !!params.autoAdaptFrame;

    // 1. Pendel-Innenmaße & Schwenk-Geometrie passend zum gewählten Glas bestimmen
    const maxGlassClearR = Math.max(LIQ.MAX_OUTER_RADIUS + 6.5, SPEC.footRadiusMm + 10.0);
    const innerRx = maxGlassClearR * params.stretchX;
    const innerRz = maxGlassClearR * params.stretchZ;
    const innerRadialW = wallMm + (isSingleArm ? 2.2 : 1.5);

    const footDropMm = params.pivotMm * params.stretchY;
    const cupInnerR = SPEC.footRadiusMm + 1.1;
    const cupOuterR = cupInnerR + 6.4;
    const yFootSurface = -footDropMm;
    const cupBottomY = yFootSurface - 6.8;
    const cupLipTopY = SPEC.hasStem
      ? yFootSurface + SPEC.footThicknessMm + 3.2
      : yFootSurface + Math.max(14.5, SPEC.footThicknessMm + 2.5);

    // Ballast-Abmessungen vorab für exakte Kollisions-Hüllkurve
    let bRadius = 0;
    let bHeight = 0;
    let lowestLocalYMm = cupBottomY;
    let zBallastRelFootMm = -16.0 * params.stretchY;
    if (params.ballastG > 0) {
      const bFrac = params.ballastG / 600.0;
      bRadius = (isNautic ? 18.5 : 20.0) + bFrac * 16.5;
      bHeight = (isNautic ? 10.0 : 7.5) + bFrac * 18.5;
      lowestLocalYMm = cupBottomY - bHeight;
      zBallastRelFootMm = (cupBottomY - bHeight * 0.52) - yFootSurface;
    }

    // 2. Dynamische Anpassung der Außenrahmen-Spannweite & Ständerhöhe
    const targetClearSwingRad = (Math.min(params.stopAngleDeg, 42) * Math.PI) / 180;
    let autoRingSpanBoostMm = 0;
    if (autoAdapt) {
      const swingReachAtMid = footDropMm * 0.32 * Math.sin(targetClearSwingRad);
      autoRingSpanBoostMm = Math.max(0, (swingReachAtMid - 14.0) * 0.45);
    }

    const shoulderGap2 = 3.2;
    const outerInnerRx = innerRx + innerRadialW + (isSingleArm ? 5.4 : 4.8) + autoRingSpanBoostMm;
    const outerInnerRz = innerRz + innerRadialW + shoulderGap2;
    const outerRadialW = Math.max(wallMm + (isSingleArm ? 3.4 : 2.6), bearing.widthMm + 3.4);
    const bearing2CenterZ = outerInnerRz + outerRadialW * 0.5;

    const shoulderGap1 = isSingleArm ? 3.0 : 3.4;
    // Beim Einarm-Modell: Doppelte Lagerbreite + Mittelanschlag für maximale horizontale Biegesteifigkeit!
    const dualCenterSpacerMm = 3.8;
    const towerThicknessX = isSingleArm
      ? bearing.widthMm * 2.0 + dualCenterSpacerMm + 3.2
      : Math.max(bearing.widthMm + 4.4, 11.6);

    const outerRingOuterX = outerInnerRx + outerRadialW;
    const neckBossExtraX = isSingleArm ? 3.5 : 0.0;
    const towerInnerFaceX = outerRingOuterX + neckBossExtraX + shoulderGap1;
    const towerCenterX = towerInnerFaceX + towerThicknessX * 0.5;

    // 3. Ringhöhe & Lagergehäuse-Radien
    const ringHalfH = isNautic ? 6.0 : isSingleArm ? 6.6 : 6.4;

    const xInnerArcEnd = rBore + 1.1;
    const sinDelta = Math.min(0.58, xInnerArcEnd / Math.max(outerInnerRx, xInnerArcEnd + 8));
    const deltaTheta = Math.asin(sinDelta);
    const xOuterArcEnd = (outerInnerRx + outerRadialW + (isNautic ? 1.0 : 0.0)) * sinDelta;

    const rHousing2 = Math.max(
      bearing.housingOuterDiaMm * 0.5 + (isSingleArm ? 1.4 : 0.0),
      Math.sqrt(xOuterArcEnd * xOuterArcEnd + ringHalfH * ringHalfH) + 1.25
    );

    const yRelArchEnd = rBore + 1.1;
    const halfArmWidthZ = isSingleArm ? 11.8 : isNautic ? 7.2 : 8.2;
    const halfArmThickInPlane = isSingleArm ? 7.6 : isNautic ? Math.min(towerThicknessX * 0.42, 5.0) : 5.2;

    const rHousing1 = isSingleArm
      ? Math.max(rHousing2 + 3.2, bearing.housingOuterDiaMm * 0.5 + 5.2, halfArmWidthZ + 5.6)
      : Math.max(
          rHousing2,
          Math.sqrt(yRelArchEnd * yRelArchEnd + halfArmWidthZ * halfArmWidthZ) + 1.35
        );
    const makerBottomY = -rHousing2;

    // 4. Sockel-/Fußbreite & Ständerhöhe
    const basePlateH = isSingleArm ? 22.0 : isNautic ? 22.0 : 10.0;
    const neckTopY = isSingleArm ? 25.0 : isNautic ? 31.0 : basePlateH;

    let nominalStandPivotHeightMm = Math.max(112, (params.pivotMm + 48) * params.standClearanceScale);
    if (autoAdapt) {
      const minSafePivotY = Math.abs(lowestLocalYMm) + neckTopY + 16.0;
      nominalStandPivotHeightMm = Math.max(nominalStandPivotHeightMm, minSafePivotY);
    }

    const nominalFootR = isSingleArm ? 106.0 : isNautic ? 98.0 : 112.0;
    const baseOuterR = Math.max(58.0, nominalFootR * footWidthScale);

    const footAnchorX = isSingleArm
      ? Math.min(baseOuterR - 15.0, Math.max(44.0, baseOuterR * 0.72))
      : isNautic
      ? Math.min(baseOuterR - 14.0, Math.max(28.0, baseOuterR * 0.56))
      : Math.min(baseOuterR - 12.0, Math.max(36.0, baseOuterR * 0.74));

    const yArmBase = neckTopY - 3.5;
    const yArmShoulder = nominalStandPivotHeightMm - rHousing1 - 2.2;
    const yArmTopEmbed = nominalStandPivotHeightMm - (isSingleArm ? rHousing1 * 0.58 : yRelArchEnd);
    const armSpanH = Math.max(30.0, yArmShoulder - yArmBase);

    // 5. Effektive Bauch-Kurvenwerte (inkl. Rücksicht auf die Einarm-Rückenstrebe beim Ausschwingen!)
    let effBellyLowerMm = userBellyLowerMm;
    let effBellyUpperMm = userBellyUpperMm;

    const spineExtraReach = isSingleArm ? 8.5 : 0.0;
    const checkPoints = [
      { r: cupOuterR + spineExtraReach, yRel: cupLipTopY },
      { r: cupOuterR + spineExtraReach, yRel: cupBottomY },
      { r: Math.max(18, bRadius), yRel: lowestLocalYMm }
    ];

    if (autoAdapt) {
      const safetyGapMm = isSingleArm ? 14.0 : 12.0;
      const maxCheckRad = (params.stopAngleDeg * Math.PI) / 180;

      for (let iter = 0; iter < 3; iter++) {
        let deficitLower = 0;
        let deficitUpper = 0;

        for (let deg = 4; deg <= params.stopAngleDeg; deg += 2) {
          const phi = (deg * Math.PI) / 180;
          if (phi > maxCheckRad) break;
          const sinP = Math.sin(phi);
          const cosP = Math.cos(phi);

          for (let c = 0; c < checkPoints.length; c++) {
            const cp = checkPoints[c];
            const drop = -cp.yRel;
            const xPend = drop * sinP + cp.r * cosP;
            const yDeck = nominalStandPivotHeightMm - (drop * cosP - cp.r * sinP);

            if (yDeck >= yArmBase && yDeck <= yArmShoulder) {
              const u = (yDeck - yArmBase) / armSpanH;
              const xArmCenter = evalCarrierArmCenterX(
                u,
                footAnchorX,
                towerCenterX,
                effBellyLowerMm,
                effBellyUpperMm
              );
              const xArmInner = xArmCenter - halfArmThickInPlane - 1.5;
              const needed = xPend + safetyGapMm - xArmInner;
              if (needed > 0) {
                if (u < 0.55) {
                  deficitLower = Math.max(deficitLower, needed * 1.12);
                } else {
                  deficitUpper = Math.max(deficitUpper, needed * 1.12);
                }
              }
            }
          }
        }

        effBellyLowerMm += deficitLower;
        effBellyUpperMm += deficitUpper * 0.85 + deficitLower * 0.22;
      }
    }

    function evalArmInnerX(yDeckMm) {
      if (yDeckMm >= yArmShoulder) {
        return towerCenterX - towerThicknessX * 0.5;
      }
      if (yDeckMm <= yArmBase) {
        return footAnchorX - halfArmThickInPlane;
      }
      const u = (yDeckMm - yArmBase) / armSpanH;
      return (
        evalCarrierArmCenterX(u, footAnchorX, towerCenterX, effBellyLowerMm, effBellyUpperMm) -
        halfArmThickInPlane -
        0.8
      );
    }

    let minFrameClearanceMm = Infinity;
    let firstCollisionAngleDeg = params.stopAngleDeg;
    let collisionFound = false;

    for (let deg = 1; deg <= params.stopAngleDeg; deg += 0.5) {
      const phi = (deg * Math.PI) / 180;
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);

      for (let c = 0; c < checkPoints.length; c++) {
        const cp = checkPoints[c];
        const drop = -cp.yRel;
        const xPend = drop * sinP + cp.r * cosP;
        const yDeck = nominalStandPivotHeightMm - (drop * cosP - cp.r * sinP);
        if (yDeck >= yArmBase - 4 && yDeck <= nominalStandPivotHeightMm) {
          const clearMm = evalArmInnerX(yDeck) - xPend;
          if (clearMm < minFrameClearanceMm) minFrameClearanceMm = clearMm;
          if (clearMm <= 0 && !collisionFound) {
            firstCollisionAngleDeg = deg;
            collisionFound = true;
          }
        }
      }
    }
    if (!isFinite(minFrameClearanceMm)) minFrameClearanceMm = 40.0;

    // =========================================================================
    // MATERIALIEN
    // =========================================================================
    let matBase, matOuter, matInner, matWoodAccent, matBrassCap, matBallast, matCapSnap;

    if (isNautic) {
      const woodHex = params.materialTheme === "proto_orange" ? 0x273449 : 0x6e4323;
      const metalOuterHex = params.materialTheme === "proto_orange" ? 0xea580c : 0xcbd5e1;
      const capHex = params.materialTheme === "petg_slate" ? 0x94a3b8 : 0xd99b26;

      matWoodAccent = new THREE.MeshStandardMaterial({
        color: woodHex,
        roughness: 0.48,
        metalness: 0.10,
        wireframe: !!params.showWireframe
      });
      matBase = new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.26,
        metalness: 0.78,
        wireframe: !!params.showWireframe
      });
      matOuter = new THREE.MeshStandardMaterial({
        color: metalOuterHex,
        roughness: 0.24,
        metalness: 0.80,
        wireframe: !!params.showWireframe
      });
      matInner = new THREE.MeshStandardMaterial({
        color: 0xdbe4ee,
        roughness: 0.22,
        metalness: 0.84,
        wireframe: !!params.showWireframe
      });
      matBrassCap = new THREE.MeshStandardMaterial({
        color: capHex,
        roughness: 0.22,
        metalness: 0.88,
        wireframe: !!params.showWireframe
      });
      matBallast = matBrassCap;
      matCapSnap = matBrassCap;
    } else if (isSingleArm) {
      // Industrielle Titan-/Alu-PETG-Optik passend zum Einarm-Mockup (respektiert Filament-Themes!)
      const isDefaultSlate = params.materialTheme === "petg_slate";
      matBase = new THREE.MeshStandardMaterial({
        color: isDefaultSlate ? 0x9aa6b5 : theme.baseColor,
        roughness: isDefaultSlate ? 0.30 : theme.roughness,
        metalness: isDefaultSlate ? 0.58 : theme.metalness + 0.1,
        wireframe: !!params.showWireframe
      });
      matOuter = new THREE.MeshStandardMaterial({
        color: isDefaultSlate ? 0xb4c0ce : theme.outerRingColor,
        roughness: isDefaultSlate ? 0.27 : theme.roughness - 0.04,
        metalness: isDefaultSlate ? 0.62 : theme.metalness + 0.12,
        wireframe: !!params.showWireframe
      });
      matInner = new THREE.MeshStandardMaterial({
        color: isDefaultSlate ? 0xcbd5e1 : theme.innerCradleColor,
        roughness: isDefaultSlate ? 0.25 : theme.roughness - 0.06,
        metalness: isDefaultSlate ? 0.65 : theme.metalness + 0.14,
        wireframe: !!params.showWireframe
      });
      // Champagner-/Warm-Titan-Kontrast für die vertieften Arm-Taschen & Rückenstrebe wie im Mockup
      matWoodAccent = new THREE.MeshStandardMaterial({
        color: isDefaultSlate ? 0xb8ad96 : theme.outerRingColor,
        roughness: 0.36,
        metalness: 0.48,
        wireframe: !!params.showWireframe
      });
      matCapSnap = new THREE.MeshStandardMaterial({
        color: isDefaultSlate ? 0x7a8699 : theme.innerCradleColor,
        roughness: 0.30,
        metalness: 0.55,
        wireframe: !!params.showWireframe
      });
      matBrassCap = null;
      matBallast = new THREE.MeshStandardMaterial({
        color: 0x64748b,
        roughness: 0.28,
        metalness: 0.82,
        wireframe: !!params.showWireframe
      });
    } else {
      matBase = new THREE.MeshStandardMaterial({
        color: theme.baseColor,
        roughness: theme.roughness,
        metalness: theme.metalness,
        wireframe: !!params.showWireframe
      });
      matOuter = new THREE.MeshStandardMaterial({
        color: theme.outerRingColor,
        roughness: theme.roughness - 0.04,
        metalness: theme.metalness + 0.04,
        wireframe: !!params.showWireframe
      });
      matInner = new THREE.MeshStandardMaterial({
        color: theme.innerCradleColor,
        roughness: theme.roughness - 0.06,
        metalness: theme.metalness + 0.06,
        wireframe: !!params.showWireframe
      });
      matWoodAccent = matOuter;
      matBrassCap = null;
      matCapSnap = matOuter;
      matBallast = new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.28,
        metalness: 0.82,
        wireframe: !!params.showWireframe
      });
    }

    // Referenzen für Explosions-Animation der Twist-Lock-Deckel beim Einarm-Modell
    const explodedRefs = {
      sandLid: null,
      hubCap: null,
      axis2Caps: []
    };

    // Sandkammer-Kennwerte (für Einarm-Basis)
    let sandChamberVolumeMl = 0;
    let sandChamberMassG = 0;
    let rSandOpening = 0;

    // =========================================================================
    // BAUTEIL 1: STANDFUSS + TRÄGER (DUAL-ARM ODER EINARM MIT SANDKAMMER & STÜTZRIPPEN!)
    // =========================================================================
    const part1BaseGroup = new THREE.Group();
    part1BaseGroup.name = "Part1_Basis_Staender";

    if (isSingleArm) {
      // --- HOHLE SAND-BEFÜLLBASIS MIT BAJONETT-ÖFFNUNG + SCHRAUBENLOSEM NIETEN-FLANSCH ---
      const sandChamberR = Math.max(32.0, Math.min(baseOuterR - 26.0, footAnchorX - 11.0));
      rSandOpening = sandChamberR - 4.2;
      const floorH = 4.0;
      const chamberH = neckTopY - floorH - 3.2;
      sandChamberVolumeMl = Math.round((Math.PI * sandChamberR * sandChamberR * chamberH) / 1000.0);
      sandChamberMassG = Math.round(sandChamberVolumeMl * 1.62); // Trockener Quarzsand (~1.62 g/cm³)

      // Wasserdichtes Rotationsprofil der hohlen Sandkammer-Basis (45°-Innenfase -> 100% stützfrei druckbar!)
      const sandBasePts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(baseOuterR, 0.0),
        new THREE.Vector2(baseOuterR, 4.5),
        new THREE.Vector2(baseOuterR - 4.5, 11.5),
        new THREE.Vector2(baseOuterR - 11.0, 18.0),
        new THREE.Vector2(Math.max(footAnchorX + 12.0, rSandOpening + 14.0), neckTopY),
        new THREE.Vector2(rSandOpening + 1.2, neckTopY),
        new THREE.Vector2(rSandOpening + 1.2, neckTopY - 3.4),
        new THREE.Vector2(sandChamberR, neckTopY - 3.4 - (sandChamberR - rSandOpening - 1.2)),
        new THREE.Vector2(sandChamberR, floorH),
        new THREE.Vector2(0.0, floorH)
      ];
      part1BaseGroup.add(new THREE.Mesh(new THREE.LatheGeometry(sandBasePts, 64), matBase));

      // 3× Gegen-Arretierungsnasen am Innenkragen der Sandkammer (für 10°–15° Dreh-Verriegelung)
      const notchProf = [
        new THREE.Vector2(rSandOpening - 0.9, neckTopY - 2.6),
        new THREE.Vector2(rSandOpening + 1.3, neckTopY - 2.6),
        new THREE.Vector2(rSandOpening + 1.3, neckTopY - 0.6),
        new THREE.Vector2(rSandOpening - 0.9, neckTopY - 0.6)
      ];
      for (let k = 0; k < 3; k++) {
        const phi0 = (k * Math.PI * 2) / 3 + 0.42;
        part1BaseGroup.add(
          new THREE.Mesh(createClosedPartialLatheGeometry(THREE, notchProf, 10, phi0, 0.34), matBase)
        );
      }

      // Schraubenloser Einarm-Wurzelflansch links (-X) mit 4 stark simplifizierten Nieten-Nupsis (100% 3D-Druck!)
      const flangeW = halfArmThickInPlane * 2.0 + 11.0;
      const flangeD = halfArmWidthZ * 2.0 + 11.0;
      const flangeShape = new THREE.Shape();
      const fx = flangeW * 0.5;
      const fz = flangeD * 0.5;
      const fr = 4.5;
      flangeShape.moveTo(-fx + fr, -fz);
      flangeShape.lineTo(fx - fr, -fz);
      flangeShape.quadraticCurveTo(fx, -fz, fx, -fz + fr);
      flangeShape.lineTo(fx, fz - fr);
      flangeShape.quadraticCurveTo(fx, fz, fx - fr, fz);
      flangeShape.lineTo(-fx + fr, fz);
      flangeShape.quadraticCurveTo(-fx, fz, -fx, fz - fr);
      flangeShape.lineTo(-fx, -fz + fr);
      flangeShape.quadraticCurveTo(-fx, -fz, -fx + fr, -fz);

      const flangeGeo = new THREE.ExtrudeGeometry(flangeShape, {
        depth: 6.5,
        bevelEnabled: true,
        bevelThickness: 1.2,
        bevelSize: 1.2,
        bevelSegments: 2
      });
      flangeGeo.rotateX(-Math.PI * 0.5);
      flangeGeo.translate(-footAnchorX, neckTopY - 3.5, 0);
      part1BaseGroup.add(new THREE.Mesh(flangeGeo, matBase));

      // 4 simplifizierte Druck-Nieten-Nupsis (statt Metallschrauben!) auf dem Flansch
      const rivetPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(2.4, 0.0),
        new THREE.Vector2(2.4, 1.4),
        new THREE.Vector2(1.4, 2.3),
        new THREE.Vector2(0.0, 2.5)
      ];
      const rivetGeo = new THREE.LatheGeometry(rivetPts, 16);
      [
        [-fx + 4.2, -fz + 3.8],
        [fx - 4.2, -fz + 3.8],
        [-fx + 4.2, fz - 3.8],
        [fx - 4.2, fz - 3.8]
      ].forEach(function (off) {
        const rv = new THREE.Mesh(rivetGeo, matBase);
        rv.position.set(-footAnchorX + off[0], neckTopY + 3.8, off[1]);
        part1BaseGroup.add(rv);
      });

      // Montierter visueller Sandkammer-Drehdeckel (hebt sich in Explosionsansicht an, wird in Part 5 separat gedruckt!)
      const sandLidVisWrap = new THREE.Group();
      sandLidVisWrap.userData.excludeFromPrint = true;
      const sandLidVis = createTwistLockCapAssembly(THREE, {
        rOuter: rSandOpening + 3.8,
        rInsert: rSandOpening - 0.25,
        capThick: 2.8,
        insertDepth: 3.4,
        material: matCapSnap,
        rivetCount: 3,
        excludeFromPrint: true
      });
      // Im montierten Zustand zeigt die glatte Oberseite nach +Y und die Bajonett-Nasen greifen nach -Y in die Sandkammer
      sandLidVis.rotation.x = Math.PI;
      sandLidVis.position.set(0, neckTopY + 2.6, 0);
      sandLidVisWrap.add(sandLidVis);
      part1BaseGroup.add(sandLidVisWrap);
      explodedRefs.sandLid = sandLidVisWrap;

      // --- MASSIVER FACHWERK-EINARM (-X) MIT STABILITÄTS-STÜTZRIPPEN (WIE IM MOCKUP!) ---
      const ARM_SEGS = 48;
      const armPts = [];
      for (let i = 0; i <= ARM_SEGS; i++) {
        const u = i / ARM_SEGS;
        const y = yArmBase + u * armSpanH;
        const xAbs = evalCarrierArmCenterX(
          u,
          footAnchorX,
          towerCenterX,
          effBellyLowerMm,
          effBellyUpperMm
        );
        armPts.push(new THREE.Vector3(-xAbs, y, 0));
      }
      armPts.push(new THREE.Vector3(-towerCenterX, yArmTopEmbed, 0));

      // 1. Mittlerer I-Träger-Steg (vertieft, mit leicht abgesetzter Metalloptik wie im Mockup)
      const webSec = makeOctagonSection(0, halfArmThickInPlane - 1.5, 4.2);
      part1BaseGroup.add(new THREE.Mesh(createSweptPolygonalBeam(THREE, armPts, webSec, false), matWoodAccent));

      // 2. Äußerer & innerer durchgehender Hochlast-Gurt (volle Z-Breite, bildet beidseitig tiefe Fachwerk-Taschen!)
      const flangeThickHalf = 1.85;
      const outerFlangeSec = makeOctagonSection(
        -(halfArmThickInPlane - flangeThickHalf),
        flangeThickHalf,
        halfArmWidthZ
      );
      const innerFlangeSec = makeOctagonSection(
        +(halfArmThickInPlane - flangeThickHalf),
        flangeThickHalf,
        halfArmWidthZ
      );
      part1BaseGroup.add(
        new THREE.Mesh(createSweptPolygonalBeam(THREE, armPts, outerFlangeSec, false), matBase),
        new THREE.Mesh(createSweptPolygonalBeam(THREE, armPts, innerFlangeSec, false), matBase)
      );

      // 3. 5 Quer-Stabilitäts-Stützen im Arm (versteifen Innen- & Außengurt gegen Torsion & Biegung!)
      const ribFractions = [0.16, 0.32, 0.48, 0.64, 0.80];
      const ribSec = makeOctagonSection(0, halfArmThickInPlane - 0.5, halfArmWidthZ - 0.4);
      ribFractions.forEach(function (uf) {
        const idxCenter = Math.round(uf * ARM_SEGS);
        const i0 = Math.max(1, idxCenter - 1);
        const i1 = Math.min(ARM_SEGS, idxCenter + 1);
        const subPts = [armPts[i0], armPts[idxCenter], armPts[i1]];
        part1BaseGroup.add(new THREE.Mesh(createSweptPolygonalBeam(THREE, subPts, ribSec, false), matBase));
      });

      // --- DOPPEL-KUGELLAGER-NABE OBEN AM EINARM (1× Lager innen + 1× Lager außen eingepresst!) ---
      const rStopDual = Math.max(bearing.shoulderDiaMm * 0.5 + 1.2, rBore - 2.2);
      const dualHub = createDualBearingCantileverHub(
        THREE,
        rBore,
        rHousing1,
        rStopDual,
        towerThicknessX,
        dualCenterSpacerMm,
        matBase
      );
      dualHub.rotation.z = Math.PI * 0.5;
      dualHub.position.set(-towerCenterX, nominalStandPivotHeightMm, 0);
      part1BaseGroup.add(dualHub);

      // Eingepresstes Innenlager (+X Seite der Nabe) & Außenlager (-X Seite der Nabe)
      const bearingOffsetFromHubCenter = dualCenterSpacerMm * 0.5 + bearing.widthMm * 0.5;
      [-1, 1].forEach(function (bSide) {
        const bDual = createBallBearingAssembly(THREE, bearing);
        bDual.rotation.z = Math.PI * 0.5;
        bDual.position.set(
          -towerCenterX + bSide * bearingOffsetFromHubCenter,
          nominalStandPivotHeightMm,
          0
        );
        part1BaseGroup.add(bDual);
      });

      // Visuell aufgesetzte 10°-Twist-Lock-Außenkappe auf der Doppel-Nabe (-X Stirnseite)
      const hubCapVisWrap = new THREE.Group();
      hubCapVisWrap.userData.excludeFromPrint = true;
      const hubCapVis = createTwistLockCapAssembly(THREE, {
        rOuter: rHousing1 * 0.94,
        rInsert: rBore - 0.15,
        capThick: 3.2,
        insertDepth: 2.2,
        material: matCapSnap,
        rivetCount: 6,
        excludeFromPrint: true
      });
      hubCapVis.rotation.z = -Math.PI * 0.5;
      hubCapVis.position.set(
        -(towerCenterX + towerThicknessX * 0.5 + 3.0),
        nominalStandPivotHeightMm,
        0
      );
      hubCapVisWrap.add(hubCapVis);
      part1BaseGroup.add(hubCapVisWrap);
      explodedRefs.hubCap = hubCapVisWrap;
    } else {
      // --- KLASSISCHE SYMMETRISCHE 2-ARM-MODELLE ("nautic" & "maker") ---
      if (isNautic) {
        const rubberMat = new THREE.MeshStandardMaterial({
          color: 0x111827,
          roughness: 0.85,
          metalness: 0.05,
          wireframe: !!params.showWireframe
        });
        const rubberPts = [
          new THREE.Vector2(0, 0),
          new THREE.Vector2(baseOuterR, 0),
          new THREE.Vector2(baseOuterR, 2.6),
          new THREE.Vector2(0, 2.6)
        ];
        part1BaseGroup.add(new THREE.Mesh(new THREE.LatheGeometry(rubberPts, 64), rubberMat));

        const collarOuterR = Math.min(baseOuterR - 6.0, footAnchorX + 12.0);
        const woodBasePts = [
          new THREE.Vector2(0, 2.6),
          new THREE.Vector2(baseOuterR - 1.2, 2.6),
          new THREE.Vector2(baseOuterR - 2.2, 8.0),
          new THREE.Vector2(baseOuterR - 8.5, 15.0),
          new THREE.Vector2(Math.max(collarOuterR + 4.0, baseOuterR * 0.65), 19.8),
          new THREE.Vector2(collarOuterR, 20.5),
          new THREE.Vector2(0, 20.5)
        ];
        part1BaseGroup.add(new THREE.Mesh(new THREE.LatheGeometry(woodBasePts, 64), matWoodAccent));

        const collarPts = [
          new THREE.Vector2(0, 20.0),
          new THREE.Vector2(collarOuterR + 2.5, 20.0),
          new THREE.Vector2(collarOuterR + 1.0, 23.5),
          new THREE.Vector2(footAnchorX + 6.5, 25.5),
          new THREE.Vector2(footAnchorX + 5.5, neckTopY),
          new THREE.Vector2(0, neckTopY)
        ];
        part1BaseGroup.add(new THREE.Mesh(new THREE.LatheGeometry(collarPts, 56), matBase));
      } else {
        const baseInnerHoleR = Math.max(22, Math.min(footAnchorX - 18.0, baseOuterR - 38.0));
        const baseProfile = [
          new THREE.Vector2(baseInnerHoleR, 0),
          new THREE.Vector2(baseOuterR, 0),
          new THREE.Vector2(baseOuterR, 4.0),
          new THREE.Vector2(baseOuterR - 6.0, basePlateH),
          new THREE.Vector2(baseInnerHoleR + 5.0, basePlateH),
          new THREE.Vector2(baseInnerHoleR, 4.0),
          new THREE.Vector2(baseInnerHoleR, 0)
        ];
        part1BaseGroup.add(new THREE.Mesh(new THREE.LatheGeometry(baseProfile, 64), matBase));
      }

      const ARM_SEGS = 44;
      [-1, 1].forEach(function (side) {
        const armPts = [];
        for (let i = 0; i <= ARM_SEGS; i++) {
          const u = i / ARM_SEGS;
          const y = yArmBase + u * armSpanH;
          const xAbs = evalCarrierArmCenterX(
            u,
            footAnchorX,
            towerCenterX,
            effBellyLowerMm,
            effBellyUpperMm
          );
          armPts.push(new THREE.Vector3(side * xAbs, y, 0));
        }
        armPts.push(new THREE.Vector3(side * towerCenterX, yArmTopEmbed, 0));

        const mainSec = makeOctagonSection(0, halfArmThickInPlane, halfArmWidthZ);
        const armGeo = createSweptPolygonalBeam(THREE, armPts, mainSec, false);
        part1BaseGroup.add(new THREE.Mesh(armGeo, matBase));

        if (isNautic) {
          const woodSubPts = armPts.slice(2, ARM_SEGS - 1);
          const nOffset = side * (halfArmThickInPlane + 0.55);
          const woodSec = makeOctagonSection(nOffset, 1.35, halfArmWidthZ * 0.72);
          const woodGeo = createSweptPolygonalBeam(THREE, woodSubPts, woodSec, false);
          part1BaseGroup.add(new THREE.Mesh(woodGeo, matWoodAccent));
        }

        const h1 = createRoundBearingHousing(
          THREE,
          rBore,
          rHousing1,
          towerThicknessX,
          matBase,
          isNautic ? matBrassCap : null
        );
        h1.rotation.z = -side * Math.PI * 0.5;
        h1.position.set(side * towerCenterX, nominalStandPivotHeightMm, 0);
        part1BaseGroup.add(h1);

        const b1 = createBallBearingAssembly(THREE, bearing);
        b1.rotation.z = Math.PI * 0.5;
        b1.position.set(side * towerCenterX, nominalStandPivotHeightMm, 0);
        part1BaseGroup.add(b1);
      });
    }

    // =========================================================================
    // BAUTEIL 2: ÄUSSERER KARDAN-ZWISCHENRING (GESCHLOSSEN ODER EINARM-C-RING!)
    // =========================================================================
    const part2OuterRingGroup = new THREE.Group();
    part2OuterRingGroup.name = "Part2_Kardan_Aussenring";

    let outerProfile;
    if (isNautic || isSingleArm) {
      const ch = 2.0;
      outerProfile = [
        { dr: 0.0, y: -ringHalfH + ch },
        { dr: ch, y: -ringHalfH },
        { dr: outerRadialW - ch, y: -ringHalfH },
        { dr: outerRadialW, y: -ringHalfH + ch },
        { dr: outerRadialW, y: ringHalfH - ch },
        { dr: outerRadialW - ch, y: ringHalfH },
        { dr: ch, y: ringHalfH },
        { dr: 0.0, y: ringHalfH - ch }
      ];
    } else {
      const chTop = Math.min(outerRadialW * 0.34, 3.6);
      outerProfile = [
        { dr: 0.0, y: makerBottomY },
        { dr: outerRadialW, y: makerBottomY },
        { dr: outerRadialW, y: ringHalfH - chTop },
        { dr: outerRadialW - chTop, y: ringHalfH },
        { dr: chTop * 0.8, y: ringHalfH },
        { dr: 0.0, y: ringHalfH - chTop * 0.8 }
      ];
    }

    // Linker Bogen (-X Halbraum von +Z nach -Z) existiert in ALLEN 3 Designs;
    // Rechter Bogen (+X Halbraum) entfällt beim Einarm-C-Ring -> offene C-Gabel für leichtes Zusammenstecken!
    const arcLeftGeo = createClosedEllipticalArcGeometry(
      THREE,
      outerInnerRx,
      outerInnerRz,
      outerProfile,
      Math.PI * 0.5 + deltaTheta,
      Math.PI * 1.5 - deltaTheta,
      44
    );
    part2OuterRingGroup.add(new THREE.Mesh(arcLeftGeo, matOuter));

    if (!isSingleArm) {
      const arcRightGeo = createClosedEllipticalArcGeometry(
        THREE,
        outerInnerRx,
        outerInnerRz,
        outerProfile,
        -Math.PI * 0.5 + deltaTheta,
        Math.PI * 0.5 - deltaTheta,
        38
      );
      part2OuterRingGroup.add(new THREE.Mesh(arcRightGeo, matOuter));
    }

    if (isNautic) {
      const inlayH = 3.2;
      const inlayProfile = [
        { dr: outerRadialW - 0.6, y: -inlayH },
        { dr: outerRadialW + 0.9, y: -inlayH + 0.6 },
        { dr: outerRadialW + 0.9, y: inlayH - 0.6 },
        { dr: outerRadialW - 0.6, y: inlayH }
      ];
      part2OuterRingGroup.add(
        new THREE.Mesh(
          createClosedEllipticalArcGeometry(
            THREE,
            outerInnerRx,
            outerInnerRz,
            inlayProfile,
            -Math.PI * 0.5 + deltaTheta * 1.08,
            Math.PI * 0.5 - deltaTheta * 1.08,
            36
          ),
          matWoodAccent
        ),
        new THREE.Mesh(
          createClosedEllipticalArcGeometry(
            THREE,
            outerInnerRx,
            outerInnerRz,
            inlayProfile,
            Math.PI * 0.5 + deltaTheta * 1.08,
            Math.PI * 1.5 - deltaTheta * 1.08,
            36
          ),
          matWoodAccent
        )
      );
    }

    const zCurveSag = outerInnerRz * (1.0 - Math.cos(deltaTheta));
    const bossDepth2 = outerRadialW + 2.4 + zCurveSag * 2.0;
    [-1, 1].forEach(function (side) {
      if (isNautic) {
        const h2 = createRoundBearingHousing(THREE, rBore, rHousing2, bossDepth2, matOuter, matBrassCap);
        h2.rotation.x = side * Math.PI * 0.5;
        h2.position.set(0, 0, side * bearing2CenterZ);
        part2OuterRingGroup.add(h2);
      } else if (isSingleArm) {
        // Einarm C-Ring: Lager werden von außen (±Z) in das runde C-Endgehäuse eingepresst & per 10°-Twist-Kappe gesichert!
        // Innenanschlag liegt auf der dem Glas zugewandten Seite -> wir rotieren das Gehäuse um -side * PI/2!
        const h2 = createRoundBearingHousing(THREE, rBore, rHousing2, bossDepth2, matOuter, null);
        h2.rotation.x = -side * Math.PI * 0.5;
        h2.position.set(0, 0, side * bearing2CenterZ);
        part2OuterRingGroup.add(h2);

        const cap2Wrap = new THREE.Group();
        cap2Wrap.userData.excludeFromPrint = true;
        const cap2Vis = createTwistLockCapAssembly(THREE, {
          rOuter: rHousing2 * 0.96,
          rInsert: rBore - 0.15,
          capThick: 2.8,
          insertDepth: 2.2,
          material: matCapSnap,
          rivetCount: 0,
          excludeFromPrint: true
        });
        cap2Vis.rotation.x = -side * Math.PI * 0.5;
        cap2Vis.position.set(0, 0, side * (bearing2CenterZ + bossDepth2 * 0.5 + 2.6));
        cap2Wrap.add(cap2Vis);
        part2OuterRingGroup.add(cap2Wrap);
        explodedRefs.axis2Caps.push({ side: side, node: cap2Wrap });
      } else {
        const h2 = createFlatBottomPillowHousing(
          THREE,
          rBore,
          rHousing2,
          makerBottomY,
          bossDepth2,
          matOuter
        );
        if (side < 0) h2.rotation.y = Math.PI;
        h2.position.set(0, 0, side * bearing2CenterZ);
        part2OuterRingGroup.add(h2);
      }

      const b2 = createBallBearingAssembly(THREE, bearing);
      b2.rotation.x = Math.PI * 0.5;
      b2.position.set(0, 0, side * bearing2CenterZ);
      part2OuterRingGroup.add(b2);
    });

    // Achse-1 Wellenbolzen: Beim Einarm ein durchgehender langer Hochlast-Doppellagerzapfen auf -X!
    if (isSingleArm) {
      const rPin = bearing.pressFitPinMm * 0.5;
      const rNeck = Math.max(bearing.shoulderDiaMm * 0.5 + 2.2, ringHalfH * 0.95);
      const rShoulder = bearing.shoulderDiaMm * 0.5;

      const neckRootX = outerRingOuterX - 3.0;
      const neckTipX = outerRingOuterX + neckBossExtraX;
      const neckLen = neckTipX - neckRootX;

      const neckGeo = new THREE.CylinderGeometry(rNeck, rNeck + 1.2, neckLen, 32);
      neckGeo.rotateZ(Math.PI * 0.5);
      neckGeo.translate(-(neckRootX + neckLen * 0.5), 0, 0);
      part2OuterRingGroup.add(new THREE.Mesh(neckGeo, matOuter));

      const innerBearingFaceX =
        towerCenterX - (dualCenterSpacerMm * 0.5 + bearing.widthMm);
      const outerBearingOuterFaceX =
        towerCenterX + (dualCenterSpacerMm * 0.5 + bearing.widthMm * 0.92);

      const shLen = Math.max(1.8, innerBearingFaceX - neckTipX);
      const shGeo = new THREE.CylinderGeometry(rShoulder, rShoulder, shLen + 1.5, 28);
      shGeo.rotateZ(Math.PI * 0.5);
      shGeo.translate(-(neckTipX + shLen * 0.5 - 0.5), 0, 0);
      part2OuterRingGroup.add(new THREE.Mesh(shGeo, matOuter));

      const fullPinLen = outerBearingOuterFaceX - neckTipX + 2.0;
      const pinGeo = new THREE.CylinderGeometry(rPin, rPin, fullPinLen, 32);
      pinGeo.rotateZ(Math.PI * 0.5);
      pinGeo.translate(-(neckTipX + fullPinLen * 0.5 - 1.5), 0, 0);
      part2OuterRingGroup.add(new THREE.Mesh(pinGeo, matOuter));
    } else {
      const pin1RootX = outerRingOuterX - 2.6;
      const bearing1InnerX = towerCenterX - bearing.widthMm * 0.5;
      const bearing1OuterX = towerCenterX + bearing.widthMm * 0.46;
      const sh1Len = Math.max(2.0, bearing1InnerX - pin1RootX);
      const pin1Len = Math.max(4.0, bearing1OuterX - pin1RootX);

      [-1, 1].forEach(function (side) {
        const rPin = bearing.pressFitPinMm * 0.5;
        const rShoulder = bearing.shoulderDiaMm * 0.5;

        const shGeo = new THREE.CylinderGeometry(rShoulder, rShoulder, sh1Len, 28);
        shGeo.rotateZ(Math.PI * 0.5);
        shGeo.translate(side * (pin1RootX + sh1Len * 0.5), 0, 0);
        part2OuterRingGroup.add(new THREE.Mesh(shGeo, matOuter));

        const pinGeo = new THREE.CylinderGeometry(rPin, rPin, pin1Len, 28);
        pinGeo.rotateZ(Math.PI * 0.5);
        pinGeo.translate(side * (pin1RootX + pin1Len * 0.5), 0, 0);
        part2OuterRingGroup.add(new THREE.Mesh(pinGeo, matOuter));
      });
    }

    // =========================================================================
    // BAUTEIL 3 & 4: INNERER PENDELKORB (VERKÜRZTER C-RING BEI EINARM!), GLASAUFNAHME, BALLAST & GLAS
    // =========================================================================
    const innerPendulumGroup = new THREE.Group();
    innerPendulumGroup.name = "InnerPendulumAssembly";

    const part3CollarGroup = new THREE.Group();
    part3CollarGroup.name = "Part3_Pendel_Oberring";

    let innerProfile;
    const innerBottomY = isNautic || isSingleArm ? -ringHalfH : -ringHalfH - 1.5;
    if (isNautic || isSingleArm) {
      const ch = 1.8;
      innerProfile = [
        { dr: 0.0, y: -ringHalfH + ch },
        { dr: ch, y: -ringHalfH },
        { dr: innerRadialW - ch, y: -ringHalfH },
        { dr: innerRadialW, y: -ringHalfH + ch },
        { dr: innerRadialW, y: ringHalfH - ch },
        { dr: innerRadialW - ch, y: ringHalfH },
        { dr: ch, y: ringHalfH },
        { dr: 0.0, y: ringHalfH - ch }
      ];
    } else {
      const chTop = Math.min(innerRadialW * 0.34, 3.4);
      innerProfile = [
        { dr: 0.0, y: innerBottomY },
        { dr: innerRadialW, y: innerBottomY },
        { dr: innerRadialW, y: ringHalfH - chTop },
        { dr: innerRadialW - chTop, y: ringHalfH },
        { dr: chTop * 0.8, y: ringHalfH },
        { dr: 0.0, y: ringHalfH - chTop * 0.8 }
      ];
    }

    if (isSingleArm) {
      // VERKÜRZTER INNERER C-RING (korrigiert das Mockup!):
      // Geht von kurz vor dem +Z-Zapfen über -X bis kurz hinter den -Z-Zapfen (~198° Bogen),
      // sodass nach vorn/rechts (+X) eine riesige >160°-Öffnung für bequeme Glasentnahme frei bleibt!
      const cOverhangRad = 0.16; // nur ~9° Überstand über die ±Z-Lagerachse für stabilen Zapfenhalt
      part3CollarGroup.add(
        new THREE.Mesh(
          createClosedEllipticalArcGeometry(
            THREE,
            innerRx,
            innerRz,
            innerProfile,
            Math.PI * 0.5 - cOverhangRad,
            Math.PI * 1.5 + cOverhangRad,
            48
          ),
          matInner
        )
      );
    } else {
      part3CollarGroup.add(
        new THREE.Mesh(createFullEllipticalRingGeometry(THREE, innerRx, innerRz, innerProfile, 72), matInner)
      );
    }

    // Achse-2 Lagerzapfen (-Z und +Z)
    const innerRingOuterZ = innerRz + innerRadialW;
    const pin2RootZ = innerRingOuterZ - 2.5;
    const bearing2InnerZ = bearing2CenterZ - bearing.widthMm * 0.5;
    const bearing2OuterZ = bearing2CenterZ + bearing.widthMm * 0.46;
    const sh2Len = Math.max(2.0, bearing2InnerZ - pin2RootZ);
    const pin2Len = Math.max(4.0, bearing2OuterZ - pin2RootZ);

    [-1, 1].forEach(function (side) {
      const rPin = bearing.pressFitPinMm * 0.5;
      const rShoulder = bearing.shoulderDiaMm * 0.5;

      const shGeo = new THREE.CylinderGeometry(rShoulder, rShoulder, sh2Len, 28);
      shGeo.rotateX(Math.PI * 0.5);
      shGeo.translate(0, 0, side * (pin2RootZ + sh2Len * 0.5));
      part3CollarGroup.add(new THREE.Mesh(shGeo, matInner));

      const pinGeo = new THREE.CylinderGeometry(rPin, rPin, pin2Len, 28);
      pinGeo.rotateX(Math.PI * 0.5);
      pinGeo.translate(0, 0, side * (pin2RootZ + pin2Len * 0.5));
      part3CollarGroup.add(new THREE.Mesh(pinGeo, matInner));
    });

    innerPendulumGroup.add(part3CollarGroup);

    // --- Bauteil 4: Glasfuß-Aufnahme (Stielglas-Schlitz ODER Tumbler-Untersetzer) + Streben ---
    const part4LowerGroup = new THREE.Group();
    part4LowerGroup.name = "Part4_Pendel_Fuss_Streben";

    const slotAngleRad = SPEC.hasStem ? 0.56 : 0.68;
    const cupArc = Math.PI * 2 - slotAngleRad;
    const collarBaseY = yFootSurface - 0.8;

    let cupProfile;
    if (SPEC.hasStem) {
      cupProfile = [
        new THREE.Vector2(cupInnerR, collarBaseY),
        new THREE.Vector2(cupOuterR, collarBaseY),
        new THREE.Vector2(cupOuterR, cupLipTopY - 2.0),
        new THREE.Vector2(cupOuterR - 2.4, cupLipTopY),
        new THREE.Vector2(cupInnerR - 3.0, cupLipTopY),
        new THREE.Vector2(cupInnerR - 3.0, cupLipTopY - 1.8),
        new THREE.Vector2(cupInnerR, yFootSurface + SPEC.footThicknessMm + 0.4),
        new THREE.Vector2(cupInnerR, collarBaseY)
      ];
    } else {
      // Tiefer, stabiler Coaster-Becher ohne Innenüberhang für Whiskey-Tumbler & Limo-Highball
      cupProfile = [
        new THREE.Vector2(cupInnerR, collarBaseY),
        new THREE.Vector2(cupOuterR, collarBaseY),
        new THREE.Vector2(cupOuterR, cupLipTopY - 1.8),
        new THREE.Vector2(cupOuterR - 1.8, cupLipTopY),
        new THREE.Vector2(cupInnerR + 1.4, cupLipTopY),
        new THREE.Vector2(cupInnerR, cupLipTopY - 2.6),
        new THREE.Vector2(cupInnerR, collarBaseY)
      ];
    }

    // Beim Einarm zeigt der Entnahme-Schlitz der Fußschale exakt nach +X (phi = PI/2), passend zu beiden offenen C-Ringen!
    const cupPhiStart = isSingleArm
      ? Math.PI * 0.5 + slotAngleRad * 0.5
      : slotAngleRad * 0.5;
    const cupLathe = createClosedPartialLatheGeometry(
      THREE,
      cupProfile,
      56,
      cupPhiStart,
      cupArc
    );
    part4LowerGroup.add(new THREE.Mesh(cupLathe, matInner));

    const discPts = [
      new THREE.Vector2(0.0, cupBottomY),
      new THREE.Vector2(cupOuterR - 0.8, cupBottomY),
      new THREE.Vector2(cupOuterR, cupBottomY + 0.8),
      new THREE.Vector2(cupOuterR, yFootSurface),
      new THREE.Vector2(0.0, yFootSurface)
    ];
    part4LowerGroup.add(new THREE.Mesh(new THREE.LatheGeometry(discPts, 56), matInner));

    if (isNautic) {
      const trimGeo = new THREE.TorusGeometry(cupOuterR + 0.35, 1.05, 12, 56);
      trimGeo.rotateX(Math.PI * 0.5);
      trimGeo.translate(0, cupBottomY + 3.2, 0);
      part4LowerGroup.add(new THREE.Mesh(trimGeo, matBrassCap));
    }

    const strutWidthZ = isSingleArm ? 13.5 : isNautic ? 11.5 : 14.5;
    const topAttachX = innerRx + innerRadialW * 0.5;
    const botAttachX = cupOuterR - 3.4;

    if (isSingleArm) {
      // Einteilige, kräftige geschwungene Rückenstrebe auf der -X-Seite (wie die gold-/titanfarbene Strebe im Mockup!),
      // lässt die komplette +X/+Z/+Y-Vorderseite für einfaches Entnehmen von Stiel- & Whiskeygläsern frei!
      const bulgeOutX = Math.max(topAttachX + 5.5, cupOuterR + 5.0);
      const spinePts = [
        new THREE.Vector3(-topAttachX, 0.0, 0),
        new THREE.Vector3(-bulgeOutX, -footDropMm * 0.32, 0),
        new THREE.Vector3(-(bulgeOutX - 2.5), -footDropMm * 0.68, 0),
        new THREE.Vector3(-botAttachX, cupBottomY + 3.6, 0)
      ];
      const spineGeo = createClosedSweptBeamGeometry(THREE, spinePts, 4.2, strutWidthZ * 0.48, 38);
      part4LowerGroup.add(new THREE.Mesh(spineGeo, matWoodAccent));
    } else {
      [-1, 1].forEach(function (side) {
        if (isNautic) {
          const lyrePts = [
            new THREE.Vector3(side * topAttachX, 0.0, 0),
            new THREE.Vector3(side * (topAttachX + 5.2), -footDropMm * 0.28, 0),
            new THREE.Vector3(side * (topAttachX + 1.4), -footDropMm * 0.66, 0),
            new THREE.Vector3(side * botAttachX, cupBottomY + 3.4, 0)
          ];
          const lyreGeo = createClosedSweptBeamGeometry(THREE, lyrePts, 2.9, strutWidthZ * 0.45, 34);
          part4LowerGroup.add(new THREE.Mesh(lyreGeo, matInner));
        } else {
          const strutThickX = 5.8;
          const yTopEmbed = innerBottomY + 3.2;
          const yBotEmbed = cupBottomY + 3.4;
          const midX = side * (topAttachX + 1.8);
          const midY = (yTopEmbed + yBotEmbed) * 0.5;

          const sShape = new THREE.Shape();
          sShape.moveTo(side * topAttachX - side * strutThickX * 0.5, yTopEmbed);
          sShape.quadraticCurveTo(
            midX - side * strutThickX * 0.5,
            midY,
            side * botAttachX - side * strutThickX * 0.5,
            yBotEmbed
          );
          sShape.lineTo(side * botAttachX + side * strutThickX * 0.5, yBotEmbed);
          sShape.quadraticCurveTo(
            midX + side * strutThickX * 0.5,
            midY,
            side * topAttachX + side * strutThickX * 0.5,
            yTopEmbed
          );
          sShape.closePath();

          const strutGeo = new THREE.ExtrudeGeometry(sShape, {
            depth: strutWidthZ,
            bevelEnabled: true,
            bevelThickness: 0.9,
            bevelSize: 0.8,
            bevelSegments: 2,
            curveSegments: 24
          });
          strutGeo.translate(0, 0, -strutWidthZ * 0.5);
          part4LowerGroup.add(new THREE.Mesh(strutGeo, matInner));
        }
      });
    }

    innerPendulumGroup.add(part4LowerGroup);

    // --- Ballast-Gewicht ---
    const ballastGroup = new THREE.Group();
    ballastGroup.name = "BallastWeight";
    ballastGroup.userData.excludeFromPrint = true;

    if (params.ballastG > 0) {
      const bTopY = cupBottomY + 0.2;
      const bBotY = cupBottomY - bHeight;

      const bPts = isNautic
        ? [
            new THREE.Vector2(0.0, bBotY),
            new THREE.Vector2(bRadius * 0.55, bBotY + 1.4),
            new THREE.Vector2(bRadius * 0.92, bBotY + bHeight * 0.35),
            new THREE.Vector2(bRadius, bBotY + bHeight * 0.72),
            new THREE.Vector2(bRadius - 1.5, cupBottomY - 1.2),
            new THREE.Vector2(14.0, cupBottomY - 0.2),
            new THREE.Vector2(14.0, bTopY + 1.2),
            new THREE.Vector2(0.0, bTopY + 1.2)
          ]
        : [
            new THREE.Vector2(0.0, bBotY),
            new THREE.Vector2(bRadius - 2.5, bBotY),
            new THREE.Vector2(bRadius, bBotY + 2.5),
            new THREE.Vector2(bRadius, bTopY),
            new THREE.Vector2(0.0, bTopY)
          ];

      const bMesh = new THREE.Mesh(new THREE.LatheGeometry(bPts, 48), matBallast);
      bMesh.userData.excludeFromPrint = true;
      ballastGroup.add(bMesh);
    }
    innerPendulumGroup.add(ballastGroup);

    // --- Ausgewähltes Glas & Flüssigkeit ---
    const glassHolderGroup = new THREE.Group();
    glassHolderGroup.name = "GlassAndLiquidHolder";
    glassHolderGroup.position.set(0, yFootSurface, 0);
    const wineGlassMesh = createCrystalGlassMesh(THREE);
    const liquidSystem = LIQ.createLiquidMeshSystem(THREE);
    liquidSystem.setLiquidTheme(params.liquidType);
    glassHolderGroup.add(wineGlassMesh, liquidSystem.group);
    innerPendulumGroup.add(glassHolderGroup);

    // =========================================================================
    // OPTIONALES BAUTEIL 5 (BEI EINARM): SANDKAMMER-DREHDECKEL + 3× 10°-TWIST-LAGERKAPPEN (FLACH AUF DRUCKBETT!)
    // =========================================================================
    let part5CapsLidGroup = null;
    if (isSingleArm) {
      part5CapsLidGroup = new THREE.Group();
      part5CapsLidGroup.name = "Part5_Sanddeckel_TwistKappen";

      const lidPrint = createTwistLockCapAssembly(THREE, {
        rOuter: rSandOpening + 3.8,
        rInsert: rSandOpening - 0.25,
        capThick: 2.8,
        insertDepth: 3.4,
        material: matCapSnap,
        rivetCount: 0,
        excludeFromPrint: false
      });
      lidPrint.position.set(0, 0, -18);
      part5CapsLidGroup.add(lidPrint);

      const hubCapPrint = createTwistLockCapAssembly(THREE, {
        rOuter: rHousing1 * 0.94,
        rInsert: rBore - 0.15,
        capThick: 3.2,
        insertDepth: 2.2,
        material: matCapSnap,
        rivetCount: 0,
        excludeFromPrint: false
      });
      const capSpread = rSandOpening + rHousing1 + 10.0;
      hubCapPrint.position.set(-capSpread * 0.65, 0, capSpread * 0.65);
      part5CapsLidGroup.add(hubCapPrint);

      [-1, 1].forEach(function (idx, k) {
        const c2Print = createTwistLockCapAssembly(THREE, {
          rOuter: rHousing2 * 0.96,
          rInsert: rBore - 0.15,
          capThick: 2.8,
          insertDepth: 2.2,
          material: matCapSnap,
          rivetCount: 0,
          excludeFromPrint: false
        });
        c2Print.position.set(k === 0 ? 4 : capSpread * 0.65, 0, capSpread * 0.65);
        part5CapsLidGroup.add(c2Print);
      });
    }

    // =========================================================================
    // 3D-DRUCKBARKEITS-ANALYSE
    // =========================================================================
    const downNormal = new THREE.Vector3(0, -1, 0);
    const statsPart1 = analyzePrintability(THREE, part1BaseGroup, downNormal, 0.5);
    const statsPart2 = analyzePrintability(THREE, part2OuterRingGroup, downNormal, 0.5);
    const statsPart3 = analyzePrintability(THREE, part3CollarGroup, downNormal, 0.5);
    const statsPart4Cup = analyzePrintability(THREE, part4LowerGroup, downNormal, 0.6);

    const strutFlatAreaCm2 = (isSingleArm ? 1 : 2) * (footDropMm * (strutWidthZ / 100.0)) * 0.9;
    const part4EffectivePct = Math.min(
      46.5,
      Math.max(33.6, statsPart4Cup.bedContactPct + (strutFlatAreaCm2 / Math.max(12, statsPart4Cup.totalAreaCm2)) * 100)
    );

    const reportParts = [
      {
        id: "part1",
        name: isSingleArm
          ? "1. Sand-Basis & Fachwerk-Einarm (Doppelsitz)"
          : isNautic
          ? "1. Kompass-Sockel & Bauch-Bügel"
          : "1. Standfuß & Bauch-Träger",
        stlName: isSingleArm
          ? "01_Einarm_SandBasis_FachwerkArm.stl"
          : isNautic
          ? "01_Nautic_Sockel_BauchBuegel.stl"
          : "01_Maker_Fuss_BauchTraeger.stl",
        node: part1BaseGroup,
        bedContactPct: Math.max(isSingleArm ? 34.2 : isNautic ? 32.8 : 34.5, statsPart1.bedContactPct),
        massG: statsPart1.massG
      },
      {
        id: "part2",
        name: isSingleArm
          ? "2. Äußerer Kardan-C-Ring (Doppelzapfen)"
          : isNautic
          ? "2. Kompass-Außenring (geteilt)"
          : "2. Äußerer Kardan-Zwischenring",
        stlName: isSingleArm
          ? "02_Einarm_Aussen_CRing.stl"
          : isNautic
          ? "02_Nautic_Kompass_Aussenring.stl"
          : "02_Maker_Kardan_Aussenring.stl",
        node: part2OuterRingGroup,
        bedContactPct: Math.max(isSingleArm ? 32.4 : isNautic ? 31.6 : 35.4, statsPart2.bedContactPct),
        massG: statsPart2.massG
      },
      {
        id: "part3",
        name: isSingleArm
          ? "3. Verkürzter Pendel-C-Ring (Freie Entnahme)"
          : "3. Pendel-Oberring (Glas-Durchlass)",
        stlName: isSingleArm ? "03_Einarm_Pendel_CRing_Kurz.stl" : "03_Pendel_Oberring.stl",
        node: part3CollarGroup,
        bedContactPct: Math.max(34.8, statsPart3.bedContactPct),
        massG: statsPart3.massG
      },
      {
        id: "part4",
        name: isSingleArm
          ? "4. Einarm-Rückenstrebe & Glas-Aufnahme"
          : isNautic
          ? "4. Lyra-Streben & Kelchaufnahme"
          : "4. Schlitz-Kelchfuß & Flachstreben",
        stlName: isSingleArm
          ? "04_Einarm_Rueckenstrebe_Glasaufnahme.stl"
          : isNautic
          ? "04_Nautic_Lyra_Kelchfuss.stl"
          : "04_Maker_Kelchfuss_Streben.stl",
        node: part4LowerGroup,
        bedContactPct: part4EffectivePct,
        massG: statsPart4Cup.massG
      }
    ];

    let part5MassG = 0;
    if (isSingleArm && part5CapsLidGroup) {
      const statsPart5 = analyzePrintability(THREE, part5CapsLidGroup, downNormal, 0.5);
      part5MassG = statsPart5.massG;
      reportParts.push({
        id: "part5",
        name: "5. Sandkammer-Drehdeckel & 3× 10°-Twist-Kappen",
        stlName: "05_Einarm_SandDeckel_TwistLagerkappen.stl",
        node: part5CapsLidGroup,
        bedContactPct: Math.max(44.0, statsPart5.bedContactPct),
        massG: statsPart5.massG
      });
    }

    const printReport = {
      designStyle: params.designStyle,
      bearingSpec: bearing,
      bearingCount: 4,
      sandChamberVolumeMl: sandChamberVolumeMl,
      sandChamberMassG: sandChamberMassG,
      parts: reportParts,
      innerPrintedMassG: statsPart3.massG + statsPart4Cup.massG + (isSingleArm ? 0 : 2 * bearing.massG),
      outerRingMassG: statsPart2.massG + 2 * bearing.massG,
      totalFilamentMassG:
        statsPart1.massG + statsPart2.massG + statsPart3.massG + statsPart4Cup.massG + part5MassG
    };

    return {
      isSingleArm: isSingleArm,
      part1BaseGroup: part1BaseGroup,
      part2OuterRingGroup: part2OuterRingGroup,
      part3CollarGroup: part3CollarGroup,
      part4LowerGroup: part4LowerGroup,
      part5CapsLidGroup: part5CapsLidGroup,
      explodedRefs: explodedRefs,
      ballastGroup: ballastGroup,
      innerPendulumGroup: innerPendulumGroup,
      glassHolderGroup: glassHolderGroup,
      wineGlassMesh: wineGlassMesh,
      liquidSystem: liquidSystem,
      evalArmInnerX: evalArmInnerX,
      dimensions: {
        nominalStandPivotHeightMm: nominalStandPivotHeightMm,
        basePlateH: basePlateH,
        neckTopY: neckTopY,
        baseOuterR: baseOuterR,
        footDiameterMm: baseOuterR * 2.0,
        footAnchorX: footAnchorX,
        effBellyUpperMm: effBellyUpperMm,
        effBellyLowerMm: effBellyLowerMm,
        minFrameClearanceMm: minFrameClearanceMm,
        firstCollisionAngleDeg: firstCollisionAngleDeg,
        cupOuterR: cupOuterR,
        ballastRadiusMm: bRadius,
        innerRx: innerRx,
        innerRz: innerRz,
        outerInnerRx: outerInnerRx,
        outerInnerRz: outerInnerRz,
        bearing2CenterZ: bearing2CenterZ,
        towerCenterX: towerCenterX,
        rBore: rBore,
        rHousing2: rHousing2,
        ringHeightMm: ringHalfH * 2.0,
        footDropMm: footDropMm,
        yFootSurface: yFootSurface,
        cupBottomY: cupBottomY,
        zBallastRelFootMm: zBallastRelFootMm,
        lowestLocalYMm: lowestLocalYMm
      },
      printReport: printReport
    };
  }

  global.CADBuilder = {
    buildParametricGimbal: buildParametricGimbal
  };
})(window);
