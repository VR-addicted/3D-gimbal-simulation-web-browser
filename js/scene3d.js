/**
 * KardanGlasSimulator3d - 3D-Szene, Kamera-Orbit, Ansichtsmodi (Simulation / Explosion / 3D-Druckbett) & STL-Export
 */
(function (global) {
  "use strict";

  const CFG = global.KardanConfig;

  function createSceneManager(THREE, containerEl) {
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance"
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(containerEl.clientWidth, containerEl.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    containerEl.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070d19);
    scene.fog = new THREE.FogExp2(0x070d19, 0.00052);

    const camera = new THREE.PerspectiveCamera(
      40,
      containerEl.clientWidth / Math.max(1, containerEl.clientHeight),
      2,
      5000
    );
    camera.position.set(285, 250, 395);

    const controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.minDistance = 110;
    controls.maxDistance = 1350;
    controls.maxPolarAngle = Math.PI * 0.88;
    controls.target.set(0, 145, 0);
    controls.update();

    // =========================================================================
    // BELEUCHTUNG
    // =========================================================================
    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 0.85));

    const dirLight = new THREE.DirectionalLight(0xfffbeb, 1.35);
    dirLight.position.set(240, 460, 290);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 1024;
    dirLight.shadow.mapSize.height = 1024;
    dirLight.shadow.camera.near = 60;
    dirLight.shadow.camera.far = 1100;
    const dCam = 280;
    dirLight.shadow.camera.left = -dCam;
    dirLight.shadow.camera.right = dCam;
    dirLight.shadow.camera.top = dCam;
    dirLight.shadow.camera.bottom = -dCam;
    scene.add(dirLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.75);
    rimLight.position.set(-300, 210, -260);
    scene.add(rimLight);

    const warmFill = new THREE.PointLight(0xf59e0b, 0.45, 900);
    warmFill.position.set(-160, 120, 240);
    scene.add(warmFill);

    // =========================================================================
    // ANIMIERTES 3D-HOCHSEE-WASSER & SCHIFFSTISCH
    // =========================================================================
    const oceanGeo = new THREE.PlaneGeometry(2800, 2800, 56, 56);
    oceanGeo.rotateX(-Math.PI * 0.5);
    const oceanBasePos = oceanGeo.attributes.position.array.slice();
    const oceanMat = new THREE.MeshStandardMaterial({
      color: 0x0c4a6e,
      emissive: 0x041e30,
      roughness: 0.26,
      metalness: 0.55,
      transparent: true,
      opacity: 0.82,
      flatShading: true
    });
    const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    oceanMesh.position.y = -58;
    scene.add(oceanMesh);

    const horizonRingGeo = new THREE.RingGeometry(245, 248, 80);
    horizonRingGeo.rotateX(-Math.PI * 0.5);
    const horizonRing = new THREE.Mesh(
      horizonRingGeo,
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide
      })
    );
    horizonRing.position.y = 2;
    scene.add(horizonRing);

    // =========================================================================
    // SZENEN-HIERARCHIE FÜR DIE KARDAN-SIMULATION
    // WICHTIG: Getrennte Mesh-Holder pro Gelenk, damit .clear() niemals Untergelenke abhängt!
    // =========================================================================
    const simRootGroup = new THREE.Group();
    scene.add(simRootGroup);

    const shipDeckGroup = new THREE.Group();
    shipDeckGroup.rotation.order = "ZXY";
    simRootGroup.add(shipDeckGroup);

    const deckTableGroup = new THREE.Group();
    const tableRadius = 215;
    const tableGeo = new THREE.CylinderGeometry(tableRadius, tableRadius - 8, 16, 64);
    tableGeo.translate(0, -8, 0);
    const tableMesh = new THREE.Mesh(
      tableGeo,
      new THREE.MeshStandardMaterial({ color: 0x4a2e1b, roughness: 0.62, metalness: 0.08 })
    );
    tableMesh.receiveShadow = true;
    deckTableGroup.add(tableMesh);

    const brassRimGeo = new THREE.TorusGeometry(tableRadius - 1, 2.2, 12, 64);
    brassRimGeo.rotateX(Math.PI * 0.5);
    brassRimGeo.translate(0, -0.5, 0);
    deckTableGroup.add(
      new THREE.Mesh(
        brassRimGeo,
        new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.3, metalness: 0.78 })
      )
    );

    const deckGrid = new THREE.PolarGridHelper(tableRadius - 12, 8, 5, 48, 0x64748b, 0x334155);
    deckGrid.position.y = 0.25;
    deckGrid.material.transparent = true;
    deckGrid.material.opacity = 0.24;
    deckTableGroup.add(deckGrid);

    shipDeckGroup.add(deckTableGroup);

    // Bauteil 1 Container (Ständer auf Schiffsdeck)
    const baseMountGroup = new THREE.Group();
    baseMountGroup.name = "BaseMountHolder";
    shipDeckGroup.add(baseMountGroup);

    // Gelenk 1 (rotiert um X um phi1)
    const outerRingPivot = new THREE.Group();
    outerRingPivot.name = "OuterRingJointX";
    shipDeckGroup.add(outerRingPivot);

    // Eigener Mesh-Holder für Bauteil 2 (Außenring), damit innerCradlePivot NIEMALS gelöscht wird!
    const outerRingMeshHolder = new THREE.Group();
    outerRingMeshHolder.name = "OuterRingMeshHolder";
    outerRingPivot.add(outerRingMeshHolder);

    // Gelenk 2 (rotiert um Z um phi2) als dauerhaftes Kind von outerRingPivot
    const innerCradlePivot = new THREE.Group();
    innerCradlePivot.name = "InnerCradleJointZ";
    outerRingPivot.add(innerCradlePivot);

    // Eigener Mesh-Holder für Bauteil 3 + 4 + Ballast + Weinglas + Flüssigkeit
    const innerCradleMeshHolder = new THREE.Group();
    innerCradleMeshHolder.name = "InnerCradleMeshHolder";
    innerCradlePivot.add(innerCradleMeshHolder);

    // =========================================================================
    // 3D-DRUCKBETT-ANSICHT
    // =========================================================================
    const printBedRootGroup = new THREE.Group();
    printBedRootGroup.visible = false;
    scene.add(printBedRootGroup);

    const bedSize = 440;
    const plateGeo = new THREE.BoxGeometry(bedSize, 4, bedSize);
    plateGeo.translate(0, -2, 0);
    const plateMesh = new THREE.Mesh(
      plateGeo,
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.35 })
    );
    plateMesh.receiveShadow = true;
    printBedRootGroup.add(plateMesh);

    const bedGrid = new THREE.GridHelper(bedSize, 22, 0x10b981, 0x334155);
    bedGrid.position.y = 0.2;
    printBedRootGroup.add(bedGrid);

    const printPartsContainer = new THREE.Group();
    printBedRootGroup.add(printPartsContainer);

    // =========================================================================
    // TECHNISCHE 3D-VEKTOREN & OVERLAYS
    // =========================================================================
    const overlayGroup = new THREE.Group();
    scene.add(overlayGroup);

    const comSphereMat = new THREE.MeshBasicMaterial({ color: 0x10b981 });
    const comSphere = new THREE.Mesh(new THREE.SphereGeometry(5.2, 20, 20), comSphereMat);
    const comRing = new THREE.Mesh(
      new THREE.RingGeometry(7.2, 9.0, 28),
      new THREE.MeshBasicMaterial({ color: 0x10b981, side: THREE.DoubleSide })
    );
    comSphere.add(comRing);
    overlayGroup.add(comSphere);

    const pivotMarker = new THREE.Mesh(
      new THREE.SphereGeometry(3.8, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    overlayGroup.add(pivotMarker);

    const leverLineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(0, -50, 0)
    ]);
    const leverLineMat = new THREE.LineBasicMaterial({ color: 0x10b981, linewidth: 2 });
    const leverLine = new THREE.Line(leverLineGeo, leverLineMat);
    overlayGroup.add(leverLine);

    const apparentArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, -1, 0),
      new THREE.Vector3(0, 160, 0),
      85,
      0x38bdf8,
      14,
      8
    );
    overlayGroup.add(apparentArrow);

    const MAX_DROPS = 100;
    const dropGeo = new THREE.SphereGeometry(2.6, 10, 10);
    const dropMat = new THREE.MeshPhysicalMaterial({
      color: 0xfacc15,
      roughness: 0.1,
      transparent: true,
      opacity: 0.88
    });
    const dropInstanced = new THREE.InstancedMesh(dropGeo, dropMat, MAX_DROPS);
    dropInstanced.count = 0;
    scene.add(dropInstanced);
    const dummyMatrix = new THREE.Matrix4();

    let currentCad = null;

    function disposeHierarchy(node) {
      node.traverse(function (child) {
        if (child.geometry) child.geometry.dispose();
      });
    }

    /**
     * Hilfsfunktion: Schiebt eine geklonte Druckteil-Gruppe exakt mit ihrer tiefsten Unterseite auf Y = 0.0 mm!
     */
    function placeFlushOnBed(group, targetX, targetZ) {
      group.position.set(0, 0, 0);
      group.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(group);
      const minY = isFinite(box.min.y) ? box.min.y : 0;
      group.position.set(targetX, -minY, targetZ);
    }

    /**
     * Baut die komplette 3D-CAD-Baugruppe neu auf, ohne Gelenkknoten zu verlieren.
     */
    function rebuildCAD(params) {
      if (currentCad) {
        disposeHierarchy(baseMountGroup);
        disposeHierarchy(outerRingMeshHolder);
        disposeHierarchy(innerCradleMeshHolder);
        if (currentCad.part5CapsLidGroup) {
          disposeHierarchy(currentCad.part5CapsLidGroup);
        }
        baseMountGroup.clear();
        outerRingMeshHolder.clear();
        innerCradleMeshHolder.clear();
        printPartsContainer.clear();
      }

      // Sicherstellen, dass die Gelenkkette stets vollständig eingehängt ist
      if (outerRingMeshHolder.parent !== outerRingPivot) outerRingPivot.add(outerRingMeshHolder);
      if (innerCradlePivot.parent !== outerRingPivot) outerRingPivot.add(innerCradlePivot);
      if (innerCradleMeshHolder.parent !== innerCradlePivot) innerCradlePivot.add(innerCradleMeshHolder);

      currentCad = global.CADBuilder.buildParametricGimbal(THREE, params);
      const dims = currentCad.dimensions;

      [
        currentCad.part1BaseGroup,
        currentCad.part2OuterRingGroup,
        currentCad.innerPendulumGroup
      ].forEach(function (grp) {
        grp.traverse(function (c) {
          if (c.isMesh && !c.material.transparent) {
            c.castShadow = true;
            c.receiveShadow = true;
          }
        });
      });

      baseMountGroup.add(currentCad.part1BaseGroup);

      // Schiffstisch & Horizontring dynamisch mitwachsen lassen, falls ein sehr breiter Standfuß eingestellt wird
      const tableScale = Math.max(1.0, (dims.baseOuterR + 36) / tableRadius);
      deckTableGroup.scale.set(tableScale, 1.0, tableScale);
      horizonRing.scale.set(tableScale, tableScale, 1.0);

      outerRingPivot.position.set(0, dims.nominalStandPivotHeightMm, 0);
      outerRingMeshHolder.add(currentCad.part2OuterRingGroup);

      innerCradlePivot.position.set(0, 0, 0);
      innerCradleMeshHolder.add(currentCad.innerPendulumGroup);

      const liqCfg = CFG.LIQUID_TYPES[params.liquidType] || CFG.LIQUID_TYPES.white_wine;
      dropMat.color.setHex(liqCfg.surfaceColor);

      applyViewModeLayout(params);
      return currentCad;
    }

    /**
     * Schaltet zwischen Live-Seegang-Simulation, Explosionsansicht und flacher 3D-Druckbett-Anordnung um.
     */
    function applyViewModeLayout(params) {
      if (!currentCad) return;
      const dims = currentCad.dimensions;

      if (params.viewMode === "printbed") {
        simRootGroup.visible = false;
        overlayGroup.visible = false;
        oceanMesh.visible = false;
        horizonRing.visible = false;
        printBedRootGroup.visible = true;

        printPartsContainer.clear();

        function clonePrintableOnly(srcGroup) {
          const g = new THREE.Group();
          srcGroup.updateMatrixWorld(true);
          const invSrc = new THREE.Matrix4().copy(srcGroup.matrixWorld).invert();
          const relMat = new THREE.Matrix4();

          function visit(node) {
            if (node.userData && node.userData.excludeFromPrint) return;
            if (node.isMesh && node.geometry) {
              relMat.multiplyMatrices(invSrc, node.matrixWorld);
              const m = new THREE.Mesh(node.geometry, node.material);
              m.matrixAutoUpdate = false;
              m.matrix.copy(relMat);
              m.matrixWorldNeedsUpdate = true;
              m.castShadow = true;
              m.receiveShadow = true;
              g.add(m);
            }
            for (let i = 0; i < node.children.length; i++) {
              visit(node.children[i]);
            }
          }
          visit(srcGroup);
          return g;
        }

        const spreadX = Math.max(96, dims.baseOuterR * 0.84);
        const spreadZ = Math.max(92, dims.baseOuterR * 0.82);
        const reportParts = currentCad.printReport.parts;
        const bedSlots =
          reportParts.length >= 5
            ? [
                [-spreadX * 1.05, -spreadZ * 0.96],
                [spreadX * 1.05, -spreadZ * 0.96],
                [-spreadX * 1.12, spreadZ * 0.96],
                [0, spreadZ * 1.05],
                [spreadX * 1.15, spreadZ * 0.96]
              ]
            : [
                [-spreadX, -spreadZ],
                [spreadX, -spreadZ],
                [-spreadX, spreadZ],
                [spreadX, spreadZ]
              ];

        reportParts.forEach(function (part, idx) {
          const slot = bedSlots[idx] || [0, 0];
          const cloned = clonePrintableOnly(part.node);
          placeFlushOnBed(cloned, slot[0], slot[1]);
          printPartsContainer.add(cloned);
        });
      } else {
        printBedRootGroup.visible = false;
        simRootGroup.visible = true;
        oceanMesh.visible = true;
        horizonRing.visible = true;
        overlayGroup.visible = !!params.showVectors && params.viewMode === "sim";

        const refs = currentCad.explodedRefs;

        if (params.viewMode === "exploded") {
          // Sauber gestaffelte Explosionsansicht aller Bauteile + Sandkammer-Deckel + 10°-Twist-Lagerkappen + Glas
          currentCad.part2OuterRingGroup.position.set(0, 65, 0);
          currentCad.part3CollarGroup.position.set(0, 130, 0);
          currentCad.part4LowerGroup.position.set(0, 55, 0);
          if (currentCad.ballastGroup) currentCad.ballastGroup.position.set(0, 10, 0);
          currentCad.glassHolderGroup.position.set(0, dims.yFootSurface + 220, 0);
          if (refs) {
            if (refs.sandLid) refs.sandLid.position.set(0, 44, 0);
            if (refs.hubCap) refs.hubCap.position.set(-28, 0, 0);
            if (refs.axis2Caps) {
              refs.axis2Caps.forEach(function (c) {
                c.node.position.set(0, 0, c.side * 26);
              });
            }
          }
        } else {
          // Exakt montierte Seegangs-Simulation
          currentCad.part2OuterRingGroup.position.set(0, 0, 0);
          currentCad.part3CollarGroup.position.set(0, 0, 0);
          currentCad.part4LowerGroup.position.set(0, 0, 0);
          if (currentCad.ballastGroup) currentCad.ballastGroup.position.set(0, 0, 0);
          currentCad.glassHolderGroup.position.set(0, dims.yFootSurface, 0);
          if (refs) {
            if (refs.sandLid) refs.sandLid.position.set(0, 0, 0);
            if (refs.hubCap) refs.hubCap.position.set(0, 0, 0);
            if (refs.axis2Caps) {
              refs.axis2Caps.forEach(function (c) {
                c.node.position.set(0, 0, 0);
              });
            }
          }
        }
      }
    }

    function setCameraPreset(presetName) {
      const yTarget = currentCad ? currentCad.dimensions.nominalStandPivotHeightMm * 0.85 : 145;
      if (presetName === "front") {
        camera.position.set(0, yTarget + 15, 460);
        controls.target.set(0, yTarget, 0);
      } else if (presetName === "side") {
        camera.position.set(460, yTarget + 15, 0);
        controls.target.set(0, yTarget, 0);
      } else if (presetName === "top") {
        camera.position.set(0, 560, 25);
        controls.target.set(0, yTarget * 0.5, 0);
      } else if (presetName === "printbed") {
        camera.position.set(0, 360, 350);
        controls.target.set(0, 15, 10);
      } else if (presetName === "exploded") {
        camera.position.set(340, 330, 480);
        controls.target.set(0, yTarget + 70, 0);
      } else {
        camera.position.set(285, 255, 395);
        controls.target.set(0, yTarget, 0);
      }
      controls.update();
    }

    const tmpPivotWorld = new THREE.Vector3();
    const tmpComWorld = new THREE.Vector3();
    const tmpAppDir = new THREE.Vector3();

    function renderFrame(params, physState, props) {
      if (!currentCad) return;

      if (params.viewMode !== "printbed") {
        if (params.viewMode === "exploded") {
          // In der Explosionsansicht ruhig und senkrecht ausrichten, damit alle Lagersitze klar inspizierbar sind
          shipDeckGroup.rotation.set(0, 0, 0);
          horizonRing.rotation.set(0, 0, 0);
          outerRingPivot.rotation.set(0, 0, 0);
          innerCradlePivot.rotation.set(0, 0, 0);
        } else if (params.cameraFrame === "deck") {
          shipDeckGroup.rotation.set(0, 0, 0);
          horizonRing.rotation.set(-physState.shipPitchRad, 0, -physState.shipRollRad);
          outerRingPivot.rotation.set(physState.phi1, 0, 0);
          innerCradlePivot.rotation.set(0, 0, physState.phi2);
        } else {
          shipDeckGroup.rotation.set(physState.shipPitchRad, 0, physState.shipRollRad, "ZXY");
          horizonRing.rotation.set(0, 0, 0);
          outerRingPivot.rotation.set(physState.phi1, 0, 0);
          innerCradlePivot.rotation.set(0, 0, physState.phi2);
        }

        shipDeckGroup.updateMatrixWorld(true);

        currentCad.liquidSystem.updateMesh(
          physState.liquidState,
          physState.time,
          params.viewMode === "exploded" ? 0.15 : physState.rippleEnergy
        );

        const sea = CFG.BEAUFORT_DATA[params.bft] || CFG.BEAUFORT_DATA[0];
        const waveH = 2.0 + sea.bft * 3.2;
        const posAttr = oceanGeo.attributes.position;
        const arr = posAttr.array;
        const t = physState.time;
        for (let i = 0; i < arr.length; i += 3) {
          const ox = oceanBasePos[i];
          const oz = oceanBasePos[i + 2];
          arr[i + 1] =
            Math.sin(ox * 0.008 + t * 1.9) * waveH +
            Math.cos(oz * 0.009 - t * 1.45) * waveH * 0.7;
        }
        posAttr.needsUpdate = true;
        oceanGeo.computeVertexNormals();

        overlayGroup.visible = !!params.showVectors && params.viewMode === "sim";
        if (overlayGroup.visible && props) {
          outerRingPivot.getWorldPosition(tmpPivotWorld);
          pivotMarker.position.copy(tmpPivotWorld);

          tmpComWorld.set(props.xComMm, -props.leverMm, props.zLatComMm);
          innerCradlePivot.localToWorld(tmpComWorld);

          const isStable = props.leverMm > 0;
          const col = isStable ? 0x10b981 : 0xf43f5e;
          comSphereMat.color.setHex(col);
          comRing.material.color.setHex(col);
          leverLineMat.color.setHex(col);

          comSphere.position.copy(tmpComWorld);
          comRing.lookAt(camera.position);

          const lPos = leverLineGeo.attributes.position.array;
          lPos[0] = tmpPivotWorld.x;
          lPos[1] = tmpPivotWorld.y;
          lPos[2] = tmpPivotWorld.z;
          lPos[3] = tmpComWorld.x;
          lPos[4] = tmpComWorld.y;
          lPos[5] = tmpComWorld.z;
          leverLineGeo.attributes.position.needsUpdate = true;

          tmpAppDir
            .set(-physState.shipAccWorld.x, -(CFG.G + physState.shipAccWorld.y), -physState.shipAccWorld.z)
            .normalize();
          apparentArrow.position.copy(tmpPivotWorld);
          apparentArrow.setDirection(tmpAppDir);
        }

        const drops = physState.droplets;
        const count = params.viewMode === "sim" ? Math.min(MAX_DROPS, drops.length) : 0;
        dropInstanced.count = count;
        for (let i = 0; i < count; i++) {
          const d = drops[i];
          const s = Math.max(0.25, d.life);
          dummyMatrix.makeScale(s, s, s);
          dummyMatrix.setPosition(d.x, d.y, d.z);
          dropInstanced.setMatrixAt(i, dummyMatrix);
        }
        if (count > 0) {
          dropInstanced.instanceMatrix.needsUpdate = true;
        }
      } else {
        dropInstanced.count = 0;
      }

      controls.update();
      renderer.render(scene, camera);
    }

    /**
     * Entfernt entartete Dreiecke (Fläche ~ 0, z. B. Pol-Kappen bei LatheGeometry),
     * damit Slicer & STEP-Exporter keine (0,0,0)-Normalen erhalten.
     */
    function createCleanNonIndexedGeometry(srcGeo, matrix) {
      const geo = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
      if (matrix) geo.applyMatrix4(matrix);

      const pos = geo.attributes.position;
      const cleanPos = [];
      const vA = new THREE.Vector3();
      const vB = new THREE.Vector3();
      const vC = new THREE.Vector3();
      const e1 = new THREE.Vector3();
      const e2 = new THREE.Vector3();
      const cross = new THREE.Vector3();

      for (let i = 0; i + 2 < pos.count; i += 3) {
        vA.fromBufferAttribute(pos, i);
        vB.fromBufferAttribute(pos, i + 1);
        vC.fromBufferAttribute(pos, i + 2);
        e1.subVectors(vB, vA);
        e2.subVectors(vC, vA);
        cross.crossVectors(e1, e2);
        if (cross.lengthSq() > 1e-10) {
          cleanPos.push(vA.x, vA.y, vA.z, vB.x, vB.y, vB.z, vC.x, vC.y, vC.z);
        }
      }

      geo.dispose();
      const out = new THREE.BufferGeometry();
      out.setAttribute("position", new THREE.Float32BufferAttribute(cleanPos, 3));
      out.computeVertexNormals();
      return out;
    }

    /**
     * Sammelt alle druckbaren Meshes eines Bauteils inkl. exakter Relativ-Transformation
     * und dreht sie in das Slicer-Koordinatensystem (Z-up, Unterseite auf Z = 0).
     */
    function buildZUpPrintableGroup(src, targetX, targetY) {
      const sub = new THREE.Group();
      src.updateMatrixWorld(true);
      const invSrc = new THREE.Matrix4().copy(src.matrixWorld).invert();
      const relMat = new THREE.Matrix4();
      const rotZUp = new THREE.Matrix4().makeRotationX(Math.PI * 0.5);
      const finalMat = new THREE.Matrix4();

      function visit(node) {
        if (node.userData && node.userData.excludeFromPrint) return;
        if (node.isMesh && node.geometry) {
          relMat.multiplyMatrices(invSrc, node.matrixWorld);
          finalMat.multiplyMatrices(rotZUp, relMat);
          const cleanGeo = createCleanNonIndexedGeometry(node.geometry, finalMat);
          if (cleanGeo.attributes.position.count > 0) {
            sub.add(new THREE.Mesh(cleanGeo));
          } else {
            cleanGeo.dispose();
          }
        }
        for (let i = 0; i < node.children.length; i++) {
          visit(node.children[i]);
        }
      }
      visit(src);

      sub.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(sub);
      const minZ = isFinite(box.min.z) ? box.min.z : 0;
      const cx = isFinite(box.min.x) && isFinite(box.max.x) ? (box.min.x + box.max.x) * 0.5 : 0;
      const cy = isFinite(box.min.y) && isFinite(box.max.y) ? (box.min.y + box.max.y) * 0.5 : 0;

      sub.traverse(function (c) {
        if (c.isMesh) {
          c.geometry.translate(targetX - cx, targetY - cy, -minZ);
        }
      });
      sub.updateMatrixWorld(true);
      return sub;
    }

    function triggerDownload(blob, filename) {
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 1500);
    }

    /**
     * Exportiert Einzelteil oder Komplettset als 1:1 mm Binär-STL exakt auf Druckbett-Ebene Z = 0 (Z-up).
     */
    function exportPartSTL(partId) {
      if (!currentCad || !THREE.STLExporter) return;
      const exporter = new THREE.STLExporter();
      const exportGroup = new THREE.Group();
      let filename = "Kardan_3D_Druck_Komplettset.stl";

      const reportParts = currentCad.printReport.parts;
      const dims = currentCad.dimensions;
      const spreadX = Math.max(105, dims.baseOuterR * 0.92);
      const spreadY = Math.max(98, dims.baseOuterR * 0.88);

      if (partId === "all") {
        const offsets =
          reportParts.length >= 5
            ? [
                [-spreadX * 1.05, -spreadY * 0.96],
                [spreadX * 1.05, -spreadY * 0.96],
                [-spreadX * 1.12, spreadY * 0.96],
                [0, spreadY * 1.05],
                [spreadX * 1.15, spreadY * 0.96]
              ]
            : [
                [-spreadX, -spreadY],
                [spreadX, -spreadY],
                [-spreadX, spreadY],
                [spreadX, spreadY]
              ];
        reportParts.forEach(function (part, idx) {
          const off = offsets[idx] || [0, 0];
          exportGroup.add(buildZUpPrintableGroup(part.node, off[0], off[1]));
        });
      } else {
        const found = reportParts.find(function (p) {
          return p.id === partId;
        });
        if (!found) return;
        filename = found.stlName;
        exportGroup.add(buildZUpPrintableGroup(found.node, 0, 0));
      }

      exportGroup.updateMatrixWorld(true);
      const stlBuffer = exporter.parse(exportGroup, { binary: true });
      const blob = new Blob([stlBuffer], { type: "application/octet-stream" });
      triggerDownload(blob, filename);

      disposeHierarchy(exportGroup);
    }

    /**
     * Exportiert Einzelteil oder das komplette 4-teilige Druckset (ohne Kugellager/Ballast/Glas)
     * als ISO 10303-21 STEP (.stp) Paket im Maßstab 1:1 mm (Z-up).
     */
    function exportPartSTEP(partId) {
      if (!currentCad || !global.StepExporter) return;
      const reportParts = currentCad.printReport.parts;
      const dims = currentCad.dimensions;
      const spreadX = Math.max(105, dims.baseOuterR * 0.92);
      const spreadY = Math.max(98, dims.baseOuterR * 0.88);

      const bodies = [];
      let filename = "Kardan_3D_Druck_STEP_Paket.stp";

      if (partId === "all") {
        const offsets =
          reportParts.length >= 5
            ? [
                [-spreadX * 1.05, -spreadY * 0.96],
                [spreadX * 1.05, -spreadY * 0.96],
                [-spreadX * 1.12, spreadY * 0.96],
                [0, spreadY * 1.05],
                [spreadX * 1.15, spreadY * 0.96]
              ]
            : [
                [-spreadX, -spreadY],
                [spreadX, -spreadY],
                [-spreadX, spreadY],
                [spreadX, spreadY]
              ];
        reportParts.forEach(function (part, idx) {
          const off = offsets[idx] || [0, 0];
          const grp = buildZUpPrintableGroup(part.node, off[0], off[1]);
          bodies.push({
            name: part.stlName.replace(/\.stl$/i, ""),
            group: grp
          });
        });
      } else {
        const found = reportParts.find(function (p) {
          return p.id === partId;
        });
        if (!found) return;
        filename = found.stlName.replace(/\.stl$/i, ".stp");
        bodies.push({
          name: found.stlName.replace(/\.stl$/i, ""),
          group: buildZUpPrintableGroup(found.node, 0, 0)
        });
      }

      const stepText = global.StepExporter.exportBodiesToSTEP(bodies, {
        title: filename.replace(/\.stp$/i, "")
      });
      const blob = new Blob([stepText], { type: "application/step" });
      triggerDownload(blob, filename);

      bodies.forEach(function (b) {
        disposeHierarchy(b.group);
      });
    }

    function handleResize() {
      const w = Math.max(300, containerEl.clientWidth);
      const h = Math.max(240, containerEl.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }

    window.addEventListener("resize", handleResize);

    return {
      rebuildCAD: rebuildCAD,
      applyViewModeLayout: applyViewModeLayout,
      setCameraPreset: setCameraPreset,
      renderFrame: renderFrame,
      exportPartSTL: exportPartSTL,
      exportPartSTEP: exportPartSTEP,
      handleResize: handleResize,
      getCurrentCad: function () {
        return currentCad;
      }
    };
  }

  global.Scene3D = {
    createSceneManager: createSceneManager
  };
})(window);
