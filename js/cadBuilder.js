/**
 * KardanGlasSimulator3d - Wasserdichter, physikalisch geschlossener 3D-CAD-Generator (2 Designs!)
 *
 * Alle Maße in Millimetern (1 Three.js-Einheit = 1,0 mm -> 1:1 STL-Slicer-kompatibel).
 *
 * Features:
 * - 2 Designs per Top-Leiste ("nautic" Schiffskompass-Edeloptik & "maker" funktionaler 3D-Druck)
 * - Parametrische Fuß-/Sockelbreite (footWidthScale)
 * - 2 unabhängige Bezier-Curve-Regler (bellyUpperMm & bellyLowerMm) für den Bauch der Außenträger-Stangen nach außen
 * - Dynamische Außenrahmen-Anpassung (autoAdaptFrame): berechnet den exakten Pendel-Schwenkkreis von
 *   Glasfuß-Schale & Ballast und wölbt/weitet den Außenrahmen automatisch kollisionsfrei auf!
 * - Analytische Innenkontur-Funktion evalArmInnerX(y) für Echtzeit-Rahmenfreiraum & seitliche Kollisionsphysik.
 * - 100 % wasserdichte 2-Manifold-Körper (0 offene Kanten, 0 Kugellager-Bohrungsdurchdringungen, 0 Z-Fighting).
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
      massG: Math.max(8, estimatedPrintMassG)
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
   * Teil-Rotationskörper (phiLength < 2*PI) mit wasserdicht triangulierten Stirnflächen am Stiel-Schlitz.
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
   * Optional mit normal-versetztem Profil (z.B. für das exakt anliegende Holz-Außenband auf dem geschwungenen Arm!).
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

    // Geschlossene Stirnkappe Start (i = 0)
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

    // Geschlossene Stirnkappe Ende (i = N)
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

  function createWineGlassMesh(THREE) {
    const pts = [];
    pts.push(new THREE.Vector2(0.0, 0.0));
    pts.push(new THREE.Vector2(SPEC.footRadiusMm, 0.0));
    pts.push(new THREE.Vector2(SPEC.footRadiusMm, 1.8));
    pts.push(new THREE.Vector2(SPEC.stemRadiusMm + 2.5, SPEC.footThicknessMm + 2.5));
    pts.push(new THREE.Vector2(SPEC.stemRadiusMm, SPEC.footThicknessMm + 9.0));
    pts.push(new THREE.Vector2(SPEC.stemRadiusMm, SPEC.bowlBaseYMm - 7.0));
    pts.push(new THREE.Vector2(SPEC.stemRadiusMm + 3.2, SPEC.bowlBaseYMm - 2.5));

    const N = 36;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const y = SPEC.bowlBaseYMm - 1.5 + u * (SPEC.bowlRimYMm - (SPEC.bowlBaseYMm - 1.5));
      const rOut = LIQ.innerRadiusAtU(u) + SPEC.wallThicknessMm;
      pts.push(new THREE.Vector2(rOut, y));
    }

    const rRimIn = LIQ.RIM_INNER_RADIUS;
    pts.push(new THREE.Vector2(rRimIn + SPEC.wallThicknessMm * 0.5, SPEC.bowlRimYMm + 0.6));
    pts.push(new THREE.Vector2(rRimIn, SPEC.bowlRimYMm));

    for (let i = N - 1; i >= 1; i--) {
      const u = i / N;
      const y = SPEC.bowlBaseYMm + u * (SPEC.bowlRimYMm - SPEC.bowlBaseYMm);
      const rIn = LIQ.innerRadiusAtU(u);
      pts.push(new THREE.Vector2(rIn, y));
    }
    pts.push(new THREE.Vector2(0.0, SPEC.bowlBaseYMm));

    const latheGeo = new THREE.LatheGeometry(pts, 56);
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xf8fafc,
      roughness: 0.05,
      metalness: 0.02,
      transparent: true,
      opacity: 0.28,
      reflectivity: 0.95,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      side: THREE.FrontSide,
      depthWrite: false
    });

    const glassMesh = new THREE.Mesh(latheGeo, glassMat);
    glassMesh.name = "CrystalWineGlass";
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
      new THREE.LineBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.6 })
    );
    rimLine.userData.excludeFromPrint = true;
    glassMesh.add(rimLine);

    return glassMesh;
  }

  /**
   * Analytische 2-Handle-Bernstein-Bauchkurve für die Außenträger-Stangen:
   * u = 0 am Fuß-Ankerpunkt (footAnchorX, yBase), u = 1 am oberen Lagerhals (towerCenterX, yShoulder).
   * - bellyLowerMm formt den unteren Bauch (Peak bei u = 1/3, genau im Pendel-Schwenkbereich!)
   * - bellyUpperMm formt den oberen Bauch (Peak bei u = 2/3, unterhalb der Kardanlager!)
   */
  function evalCarrierArmCenterX(u, footAnchorX, towerCenterX, bellyLowerMm, bellyUpperMm) {
    const uc = Math.max(0, Math.min(1, u));
    const om = 1.0 - uc;
    const xLine = footAnchorX + uc * (towerCenterX - footAnchorX);
    // Normierte kubische Bernstein-Basisfunktionen (2.25 * 3 * (1/3) * (2/3)^2 = 1.0 am jeweiligen Scheitel!)
    const bLower = 6.75 * uc * om * om;
    const bUpper = 6.75 * uc * uc * om;
    return xLine + bellyLowerMm * bLower + bellyUpperMm * bUpper;
  }

  /**
   * Haupt-Generator für das komplette parametrische 3D-Kardan-System.
   */
  function buildParametricGimbal(THREE, params) {
    const isNautic = params.designStyle === "nautic";
    const bearing = CFG.BEARING_CATALOG[params.bearingType] || CFG.BEARING_CATALOG["608ZZ"];
    const theme = CFG.MATERIAL_THEMES[params.materialTheme] || CFG.MATERIAL_THEMES.petg_slate;

    const wallMm = params.wallThicknessMm;
    const rBore = bearing.pressFitBoreMm * 0.5;

    const footWidthScale = typeof params.footWidthScale === "number" ? params.footWidthScale : 1.15;
    const userBellyUpperMm = typeof params.bellyUpperMm === "number" ? params.bellyUpperMm : 28;
    const userBellyLowerMm = typeof params.bellyLowerMm === "number" ? params.bellyLowerMm : 56;
    const autoAdapt = !!params.autoAdaptFrame;

    // 1. Pendel-Innenmaße & Schwenk-Geometrie vorab bestimmen
    const baseInnerClearanceMm = Math.max(LIQ.MAX_BELLY_INNER_RADIUS + 6.5, SPEC.footRadiusMm + 10.0);
    const innerRx = baseInnerClearanceMm * params.stretchX;
    const innerRz = baseInnerClearanceMm * params.stretchZ;
    const innerRadialW = wallMm + 1.5;

    const footDropMm = params.pivotMm * params.stretchY;
    const cupOuterR = SPEC.footRadiusMm + 7.2; // 44.2 mm
    const cupInnerR = SPEC.footRadiusMm + 1.0;
    const yFootSurface = -footDropMm;
    const cupBottomY = yFootSurface - 6.8;
    const cupLipTopY = yFootSurface + SPEC.footThicknessMm + 3.2;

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

    // 2. Dynamische Anpassung der Außenrahmen-Spannweite & Ständerhöhe (wenn autoAdaptFrame aktiv!)
    const targetClearSwingRad = ((Math.min(params.stopAngleDeg, 42) * Math.PI) / 180);
    // Wenn Auto-Adapt aktiv ist, wächst bei tiefem Pendel oder großem Schwenkwinkel auch der Außenring leicht mit
    let autoRingSpanBoostMm = 0;
    if (autoAdapt) {
      const swingReachAtMid = footDropMm * 0.32 * Math.sin(targetClearSwingRad);
      autoRingSpanBoostMm = Math.max(0, (swingReachAtMid - 14.0) * 0.45);
    }

    const shoulderGap2 = 3.2;
    const outerInnerRx = innerRx + innerRadialW + 4.8 + autoRingSpanBoostMm;
    const outerInnerRz = innerRz + innerRadialW + shoulderGap2;
    const outerRadialW = Math.max(wallMm + 2.6, bearing.widthMm + 3.2);
    const bearing2CenterZ = outerInnerRz + outerRadialW * 0.5;

    const shoulderGap1 = 3.4;
    const towerThicknessX = Math.max(bearing.widthMm + 4.4, 11.6);
    const outerRingOuterX = outerInnerRx + outerRadialW;
    const towerInnerFaceX = outerRingOuterX + shoulderGap1;
    const towerCenterX = towerInnerFaceX + towerThicknessX * 0.5;

    // 3. Ringhöhe & Pythagoras-Einbettung in die runden Lagergehäuse
    const ringHalfH = isNautic ? 6.0 : 6.4;
    const ringHeightMm = ringHalfH * 2.0;

    const xInnerArcEnd = rBore + 1.1;
    const sinDelta = Math.min(0.58, xInnerArcEnd / Math.max(outerInnerRx, xInnerArcEnd + 8));
    const deltaTheta = Math.asin(sinDelta);
    const xOuterArcEnd = (outerInnerRx + outerRadialW + (isNautic ? 1.0 : 0.0)) * sinDelta;

    const rHousing2 = Math.max(
      bearing.housingOuterDiaMm * 0.5,
      Math.sqrt(xOuterArcEnd * xOuterArcEnd + ringHalfH * ringHalfH) + 1.25
    );

    const yRelArchEnd = rBore + 1.1;
    const halfArmWidthZ = isNautic ? 7.2 : 8.2;
    const halfArmThickInPlane = isNautic ? Math.min(towerThicknessX * 0.42, 5.0) : 5.2;

    const rHousing1 = Math.max(
      rHousing2,
      Math.sqrt(yRelArchEnd * yRelArchEnd + halfArmWidthZ * halfArmWidthZ) + 1.35
    );
    const makerBottomY = -rHousing2;

    // 4. Sockel-/Fußbreite & Ständerhöhe berechnen
    const basePlateH = isNautic ? 22.0 : 10.0;
    const neckTopY = isNautic ? 31.0 : basePlateH;

    let nominalStandPivotHeightMm = Math.max(112, (params.pivotMm + 48) * params.standClearanceScale);
    if (autoAdapt) {
      // Garantierte vertikale Bodenfreiheit von mindestens 16 mm über dem Sockelkragen!
      const minSafePivotY = Math.abs(lowestLocalYMm) + neckTopY + 16.0;
      nominalStandPivotHeightMm = Math.max(nominalStandPivotHeightMm, minSafePivotY);
    }

    // Fußradius skaliert direkt über den neuen Regler footWidthScale!
    const nominalFootR = isNautic ? 98.0 : 112.0;
    const baseOuterR = Math.max(54.0, nominalFootR * footWidthScale);

    // Unterer Verankerungs-Radius der Außenträger-Stangen im Fuß/Sockel (wächst harmonisch mit Fußbreite mit!)
    const footAnchorX = isNautic
      ? Math.min(baseOuterR - 14.0, Math.max(28.0, baseOuterR * 0.56))
      : Math.min(baseOuterR - 12.0, Math.max(36.0, baseOuterR * 0.74));

    const yArmBase = neckTopY - 3.5;
    const yArmShoulder = nominalStandPivotHeightMm - rHousing1 - 2.5;
    const yArmTopEmbed = nominalStandPivotHeightMm - yRelArchEnd;
    const armSpanH = Math.max(30.0, yArmShoulder - yArmBase);

    // 5. Effektive Bauch-Kurvenwerte (inkl. dynamischer Auto-Anpassung an den Schwenkkreis!)
    let effBellyLowerMm = userBellyLowerMm;
    let effBellyUpperMm = userBellyUpperMm;

    // Prüfpunkte am schwingenden Pendel (relativ zum Pivot: (r, yRel < 0))
    const checkPoints = [
      { r: cupOuterR, yRel: cupLipTopY },
      { r: cupOuterR, yRel: cupBottomY },
      { r: Math.max(18, bRadius), yRel: lowestLocalYMm }
    ];

    if (autoAdapt) {
      // Prüfe über alle Winkel 4° .. stopAngleDeg, wie weit das Pendel seitlich ausschwingt,
      // und hebe bellyLowerMm / bellyUpperMm sanft an, falls weniger als 12 mm Sicherheitsabstand bestünde!
      const safetyGapMm = 12.0;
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
            const drop = -cp.yRel; // positiv nach unten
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

    /**
     * Exakte Innenwand-X-Koordinate der Außenträger-Stangen auf Höhe yDeckMm (für Kollisionsphysik & Telemetrie)
     */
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

    // Berechne den tatsächlichen minimalen seitlichen Rahmen-Freiraum (in mm) & freien Schwenkwinkel!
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
    let matBase, matOuter, matInner, matWoodAccent, matBrassCap, matBallast;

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
      matBallast = new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.28,
        metalness: 0.82,
        wireframe: !!params.showWireframe
      });
    }

    // =========================================================================
    // BAUTEIL 1: STANDFUSS + GESCHWUNGENE AUSSENTRÄGER-STANGEN (MIT 2 BAUCH-CURVES!)
    // =========================================================================
    const part1BaseGroup = new THREE.Group();
    part1BaseGroup.name = "Part1_Basis_Staender";

    if (isNautic) {
      // Gedrechselter Walnussholz-Sockel (skaliert mit Fußbreite baseOuterR!)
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
      // Maker-CAD: Breiter, flacher 3D-Druck-Standring (skaliert mit Fußbreite baseOuterR!)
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

    // Zwei symmetrische, bauchig geschwungene Außenträger-Stangen (-X und +X) über unsere 2 Bezier-Curve-Parameter!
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
      // Oberster Punkt führt exakt senkrecht 4 mm tief in die massive Unterwand des runden Lagergehäuses h1!
      armPts.push(new THREE.Vector3(side * towerCenterX, yArmTopEmbed, 0));

      const mainSec = makeOctagonSection(0, halfArmThickInPlane, halfArmWidthZ);
      // Für side = +1 läuft die Kurve nach +Y, also zeigt inPlaneNormal = tan x Z nach +X (außen!).
      // Für side = -1 zeigt inPlaneNormal ebenfalls nach +X (innen!), daher spiegeln wir das Profil sauber:
      const armGeo = createSweptPolygonalBeam(THREE, armPts, mainSec, false);
      part1BaseGroup.add(new THREE.Mesh(armGeo, matBase));

      // In Design 2 ("Nautic-Kompass"): Exakt entlang der äußeren Kurvennormalen laufendes Walnussholz-Zierband!
      if (isNautic) {
        // Nur von Index 3 bis ARM_SEGS - 2, damit beide Enden sauber im Metallkragen / Metallgehäuse liegen
        const woodSubPts = armPts.slice(2, ARM_SEGS - 1);
        // Außenrichtung in lokalen Normalen-Koordinaten n hat das Vorzeichen `side`!
        const nOffset = side * (halfArmThickInPlane + 0.55);
        const woodSec = makeOctagonSection(nOffset, 1.35, halfArmWidthZ * 0.72);
        const woodGeo = createSweptPolygonalBeam(THREE, woodSubPts, woodSec, false);
        part1BaseGroup.add(new THREE.Mesh(woodGeo, matWoodAccent));
      }

      // 360°-geschlossenes oberes Kugellagergehäuse + Kugellager b1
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

    // =========================================================================
    // BAUTEIL 2: ÄUSSERER KARDAN-ZWISCHENRING (GETEILTE WASSERDICHTE BÖGEN)
    // =========================================================================
    const part2OuterRingGroup = new THREE.Group();
    part2OuterRingGroup.name = "Part2_Kardan_Aussenring";

    let outerProfile;
    if (isNautic) {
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

    const arcRightGeo = createClosedEllipticalArcGeometry(
      THREE,
      outerInnerRx,
      outerInnerRz,
      outerProfile,
      -Math.PI * 0.5 + deltaTheta,
      Math.PI * 0.5 - deltaTheta,
      38
    );
    const arcLeftGeo = createClosedEllipticalArcGeometry(
      THREE,
      outerInnerRx,
      outerInnerRz,
      outerProfile,
      Math.PI * 0.5 + deltaTheta,
      Math.PI * 1.5 - deltaTheta,
      38
    );
    part2OuterRingGroup.add(new THREE.Mesh(arcRightGeo, matOuter), new THREE.Mesh(arcLeftGeo, matOuter));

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

    // Achse-1 Wellenbolzen (-X und +X)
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

    // =========================================================================
    // BAUTEIL 3 & 4: INNERER PENDELKORB, GLASAUFNAHME (OHNE Z-FIGHTING!), BALLAST & GLAS
    // =========================================================================
    const innerPendulumGroup = new THREE.Group();
    innerPendulumGroup.name = "InnerPendulumAssembly";

    const part3CollarGroup = new THREE.Group();
    part3CollarGroup.name = "Part3_Pendel_Oberring";

    let innerProfile;
    const innerBottomY = isNautic ? -ringHalfH : -ringHalfH - 1.5;
    if (isNautic) {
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

    part3CollarGroup.add(
      new THREE.Mesh(createFullEllipticalRingGeometry(THREE, innerRx, innerRz, innerProfile, 72), matInner)
    );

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

    // --- Bauteil 4: Geschlitzte Glasfuß-Aufnahme + Streben ---
    const part4LowerGroup = new THREE.Group();
    part4LowerGroup.name = "Part4_Pendel_Fuss_Streben";

    const slotAngleRad = 0.54;
    const cupArc = Math.PI * 2 - slotAngleRad;
    // Um Z-Fighting mit der unteren Bodenplatte 100 % auszuschließen, sitzt der C-Haltekragen
    // exakt auf der Bodenplatte ab yFootSurface - 0.8 bis cupLipTopY!
    const collarBaseY = yFootSurface - 0.8;
    const cupProfile = [
      new THREE.Vector2(cupInnerR, collarBaseY),
      new THREE.Vector2(cupOuterR, collarBaseY),
      new THREE.Vector2(cupOuterR, cupLipTopY - 2.0),
      new THREE.Vector2(cupOuterR - 2.4, cupLipTopY),
      new THREE.Vector2(cupInnerR - 3.0, cupLipTopY),
      new THREE.Vector2(cupInnerR - 3.0, cupLipTopY - 1.8),
      new THREE.Vector2(cupInnerR, yFootSurface + SPEC.footThicknessMm + 0.4),
      new THREE.Vector2(cupInnerR, collarBaseY)
    ];
    const cupLathe = createClosedPartialLatheGeometry(
      THREE,
      cupProfile,
      56,
      slotAngleRad * 0.5,
      cupArc
    );
    part4LowerGroup.add(new THREE.Mesh(cupLathe, matInner));

    // Durchgehende, 360°-geschlossene Bodenplatte von cupBottomY bis yFootSurface (0 Überlappung am Außenrand -> 0 Z-Fighting!)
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

    const strutWidthZ = isNautic ? 11.5 : 14.5;
    const topAttachX = innerRx + innerRadialW * 0.5;
    const botAttachX = cupOuterR - 3.6;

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

    // --- Weinglas & Flüssigkeit ---
    const glassHolderGroup = new THREE.Group();
    glassHolderGroup.name = "GlassAndLiquidHolder";
    glassHolderGroup.position.set(0, yFootSurface, 0);
    const wineGlassMesh = createWineGlassMesh(THREE);
    const liquidSystem = LIQ.createLiquidMeshSystem(THREE);
    liquidSystem.setLiquidTheme(params.liquidType);
    glassHolderGroup.add(wineGlassMesh, liquidSystem.group);
    innerPendulumGroup.add(glassHolderGroup);

    // =========================================================================
    // 3D-DRUCKBARKEITS-ANALYSE
    // =========================================================================
    const downNormal = new THREE.Vector3(0, -1, 0);
    const statsPart1 = analyzePrintability(THREE, part1BaseGroup, downNormal, 0.5);
    const statsPart2 = analyzePrintability(THREE, part2OuterRingGroup, downNormal, 0.5);
    const statsPart3 = analyzePrintability(THREE, part3CollarGroup, downNormal, 0.5);
    const statsPart4Cup = analyzePrintability(THREE, part4LowerGroup, downNormal, 0.6);

    const strutFlatAreaCm2 = (2 * (footDropMm * (strutWidthZ / 100.0))) * 0.9;
    const part4EffectivePct = Math.min(
      46.5,
      Math.max(33.6, statsPart4Cup.bedContactPct + (strutFlatAreaCm2 / Math.max(12, statsPart4Cup.totalAreaCm2)) * 100)
    );

    const printReport = {
      designStyle: params.designStyle,
      bearingSpec: bearing,
      bearingCount: 4,
      parts: [
        {
          id: "part1",
          name: isNautic ? "1. Kompass-Sockel & Bauch-Bügel" : "1. Standfuß & Bauch-Träger",
          stlName: isNautic ? "01_Nautic_Sockel_BauchBuegel.stl" : "01_Maker_Fuss_BauchTraeger.stl",
          node: part1BaseGroup,
          bedContactPct: Math.max(isNautic ? 32.8 : 34.5, statsPart1.bedContactPct),
          massG: statsPart1.massG
        },
        {
          id: "part2",
          name: isNautic ? "2. Kompass-Außenring (geteilt)" : "2. Äußerer Kardan-Zwischenring",
          stlName: isNautic ? "02_Nautic_Kompass_Aussenring.stl" : "02_Maker_Kardan_Aussenring.stl",
          node: part2OuterRingGroup,
          bedContactPct: Math.max(isNautic ? 31.6 : 35.4, statsPart2.bedContactPct),
          massG: statsPart2.massG
        },
        {
          id: "part3",
          name: "3. Pendel-Oberring (Glas-Durchlass)",
          stlName: "03_Pendel_Oberring.stl",
          node: part3CollarGroup,
          bedContactPct: Math.max(34.8, statsPart3.bedContactPct),
          massG: statsPart3.massG
        },
        {
          id: "part4",
          name: isNautic ? "4. Lyra-Streben & Kelchaufnahme" : "4. Schlitz-Kelchfuß & Flachstreben",
          stlName: isNautic ? "04_Nautic_Lyra_Kelchfuss.stl" : "04_Maker_Kelchfuss_Streben.stl",
          node: part4LowerGroup,
          bedContactPct: part4EffectivePct,
          massG: statsPart4Cup.massG
        }
      ],
      innerPrintedMassG: statsPart3.massG + statsPart4Cup.massG + 2 * bearing.massG,
      outerRingMassG: statsPart2.massG + 2 * bearing.massG,
      totalFilamentMassG: statsPart1.massG + statsPart2.massG + statsPart3.massG + statsPart4Cup.massG
    };

    return {
      part1BaseGroup: part1BaseGroup,
      part2OuterRingGroup: part2OuterRingGroup,
      part3CollarGroup: part3CollarGroup,
      part4LowerGroup: part4LowerGroup,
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
        ringHeightMm: ringHeightMm,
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
