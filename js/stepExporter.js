/**
 * KardanGlasSimulator3d - Clientseitiger ISO 10303-21 (AP214) STEP-Exporter (.stp)
 *
 * Exportiert parametrische 3D-Bauteile (100 % serverfrei, file://-kompatibel) als
 * FACETED_BREP Festkörper im Maßstab 1:1 mm (Z-up), wahlweise als Einzelteil
 * oder als Mehrkörper-STEP-Paket (ohne Normteile wie Kugellager, Ballast oder Glas).
 */
(function (global) {
  "use strict";

  function sanitizeStepString(str) {
    return String(str || "Part")
      .replace(/[^\x20-\x7E]/g, "_")
      .replace(/'/g, "''");
  }

  function fmtNum(v) {
    const n = Math.abs(v) < 1e-9 ? 0 : v;
    return Number(n.toFixed(6)).toString();
  }

  /**
   * @param {Array<{name: string, group: THREE.Object3D}>} bodies
   * @param {{title?: string}} [options]
   * @returns {string} ISO 10303-21 STEP ASCII text
   */
  function exportBodiesToSTEP(bodies, options) {
    const opts = options || {};
    const title = sanitizeStepString(opts.title || "KardanGlasSimulator3D_STEP");
    const timestamp = new Date().toISOString().replace(/\.\d+Z$/, "");

    let nextId = 1;
    const lines = [];
    function addEntity(expr) {
      const id = nextId++;
      lines.push("#" + id + "=" + expr + ";");
      return "#" + id;
    }

    // --- AP214 Produkt- & Einheiten-Grundstruktur (Millimeter!) ---
    const appCtx = addEntity("APPLICATION_CONTEXT('automotive design')");
    addEntity("APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000," + appCtx + ")");
    const prodCtx = addEntity("PRODUCT_CONTEXT(''," + appCtx + ",'mechanical')");
    const product = addEntity("PRODUCT('" + title + "','" + title + "','',(" + prodCtx + "))");
    const prodDefForm = addEntity("PRODUCT_DEFINITION_FORMATION('','', " + product + ")");
    const prodDefCtx = addEntity("PRODUCT_DEFINITION_CONTEXT('part definition'," + appCtx + ",'design')");
    const prodDef = addEntity("PRODUCT_DEFINITION('design',''," + prodDefForm + "," + prodDefCtx + ")");
    const prodDefShape = addEntity("PRODUCT_DEFINITION_SHAPE('',''," + prodDef + ")");

    const lenUnit = addEntity("(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))");
    const angUnit = addEntity("(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.))");
    const solUnit = addEntity("(NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT())");
    const uncert = addEntity("UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(0.01)," + lenUnit + ",'distance_accuracy_value','confusion accuracy')");
    const geomCtx = addEntity(
      "(GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((" +
        uncert +
        ")) GLOBAL_UNIT_ASSIGNED_CONTEXT((" +
        lenUnit +
        "," +
        angUnit +
        "," +
        solUnit +
        ")) REPRESENTATION_CONTEXT('Context #1','3D Context with UNIT and UNCERTAINTY'))"
    );

    const originPt = addEntity("CARTESIAN_POINT('',(0.,0.,0.))");
    const dirZ = addEntity("DIRECTION('',(0.,0.,1.))");
    const dirX = addEntity("DIRECTION('',(1.,0.,0.))");
    const originAxis = addEntity("AXIS2_PLACEMENT_3D(''," + originPt + "," + dirZ + "," + dirX + ")");

    // Deduplizierung von Punkten und Richtungsvektoren für kompakte STEP-Dateien
    const pointCache = new Map();
    function getPoint(x, y, z) {
      const kx = Math.round(x * 1000);
      const ky = Math.round(y * 1000);
      const kz = Math.round(z * 1000);
      const key = kx + "," + ky + "," + kz;
      let ref = pointCache.get(key);
      if (!ref) {
        ref = addEntity("CARTESIAN_POINT('',(" + fmtNum(x) + "," + fmtNum(y) + "," + fmtNum(z) + "))");
        pointCache.set(key, ref);
      }
      return ref;
    }

    const dirCache = new Map();
    function getDir(dx, dy, dz) {
      const kx = Math.round(dx * 1e5);
      const ky = Math.round(dy * 1e5);
      const kz = Math.round(dz * 1e5);
      const key = kx + "," + ky + "," + kz;
      let ref = dirCache.get(key);
      if (!ref) {
        ref = addEntity("DIRECTION('',(" + fmtNum(dx) + "," + fmtNum(dy) + "," + fmtNum(dz) + "))");
        dirCache.set(key, ref);
      }
      return ref;
    }

    const brepItems = [originAxis];

    for (let b = 0; b < bodies.length; b++) {
      const body = bodies[b];
      const bodyName = sanitizeStepString(body.name || "Body_" + (b + 1));
      body.group.updateMatrixWorld(true);

      const faceRefs = [];

      body.group.traverse(function (node) {
        if (!node.isMesh || !node.geometry || (node.userData && node.userData.excludeFromPrint)) return;
        const geo = node.geometry;
        const pos = geo.attributes.position;
        const idx = geo.index;
        if (!pos) return;

        const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
        const mat = node.matrixWorld;

        for (let t = 0; t < triCount; t++) {
          const i0 = idx ? idx.getX(t * 3) : t * 3;
          const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
          const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;

          // Weltkoordinaten berechnen (ohne THREE-Abhängigkeit direkt über Matrix-Elemente)
          const e = mat.elements;
          const ax = pos.getX(i0), ay = pos.getY(i0), az = pos.getZ(i0);
          const bx = pos.getX(i1), by = pos.getY(i1), bz = pos.getZ(i1);
          const cx = pos.getX(i2), cy = pos.getY(i2), cz = pos.getZ(i2);

          const vAx = e[0] * ax + e[4] * ay + e[8] * az + e[12];
          const vAy = e[1] * ax + e[5] * ay + e[9] * az + e[13];
          const vAz = e[2] * ax + e[6] * ay + e[10] * az + e[14];

          const vBx = e[0] * bx + e[4] * by + e[8] * bz + e[12];
          const vBy = e[1] * bx + e[5] * by + e[9] * bz + e[13];
          const vBz = e[2] * bx + e[6] * by + e[10] * bz + e[14];

          const vCx = e[0] * cx + e[4] * cy + e[8] * cz + e[12];
          const vCy = e[1] * cx + e[5] * cy + e[9] * cz + e[13];
          const vCz = e[2] * cx + e[6] * cy + e[10] * cz + e[14];

          const e1x = vBx - vAx, e1y = vBy - vAy, e1z = vBz - vAz;
          const e2x = vCx - vAx, e2y = vCy - vAy, e2z = vCz - vAz;

          const nx = e1y * e2z - e1z * e2y;
          const ny = e1z * e2x - e1x * e2z;
          const nz = e1x * e2y - e1y * e2x;
          const nLen = Math.hypot(nx, ny, nz);
          if (nLen <= 1e-7) continue; // Entartetes Dreieck überspringen

          const invN = 1.0 / nLen;
          const unx = nx * invN, uny = ny * invN, unz = nz * invN;

          const e1Len = Math.hypot(e1x, e1y, e1z);
          if (e1Len <= 1e-7) continue;
          const rx = e1x / e1Len, ry = e1y / e1Len, rz = e1z / e1Len;

          const pA = getPoint(vAx, vAy, vAz);
          const pB = getPoint(vBx, vBy, vBz);
          const pC = getPoint(vCx, vCy, vCz);

          const nDir = getDir(unx, uny, unz);
          const rDir = getDir(rx, ry, rz);

          const ax3d = addEntity("AXIS2_PLACEMENT_3D(''," + pA + "," + nDir + "," + rDir + ")");
          const plane = addEntity("PLANE(''," + ax3d + ")");
          const loop = addEntity("POLY_LOOP('',(" + pA + "," + pB + "," + pC + "))");
          const bound = addEntity("FACE_OUTER_BOUND(''," + loop + ",.T.)");
          const face = addEntity("FACE_SURFACE('',(" + bound + ")," + plane + ",.T.)");
          faceRefs.push(face);
        }
      });

      if (faceRefs.length > 0) {
        const shell = addEntity("CLOSED_SHELL('',(" + faceRefs.join(",") + "))");
        const brep = addEntity("FACETED_BREP('" + bodyName + "'," + shell + ")");
        brepItems.push(brep);
      }
    }

    const shapeRep = addEntity(
      "FACETED_BREP_SHAPE_REPRESENTATION('" + title + "',(" + brepItems.join(",") + ")," + geomCtx + ")"
    );
    addEntity("SHAPE_DEFINITION_REPRESENTATION(" + prodDefShape + "," + shapeRep + ")");

    const header = [
      "ISO-10303-21;",
      "HEADER;",
      "FILE_DESCRIPTION(('KardanGlasSimulator3D Parametric CAD Export (1:1 mm, Z-up)'),'2;1');",
      "FILE_NAME('" + title + ".stp','" + timestamp + "',('KardanGlasSimulator3D'),('KardanGlasSimulator3D'),'KardanGlasSimulator3D StepExporter','KardanGlasSimulator3D','');",
      "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));",
      "ENDSEC;",
      "DATA;"
    ];

    return header.join("\n") + "\n" + lines.join("\n") + "\nENDSEC;\nEND-ISO-10303-21;\n";
  }

  global.StepExporter = {
    exportBodiesToSTEP: exportBodiesToSTEP
  };
})(window);
