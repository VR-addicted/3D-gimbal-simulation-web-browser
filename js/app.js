/**
 * KardanGlasSimulator3d - Haupt-Controller (UI-Bindings, Echtzeit-Loop, Presets & STL-Export)
 */
(function (global) {
  "use strict";

  const CFG = global.KardanConfig;

  function initApp() {
    const viewportEl = document.getElementById("viewport3d");
    if (!global.THREE || !viewportEl) {
      console.error("Three.js oder Viewport nicht gefunden.");
      return;
    }

    const params = Object.assign({}, CFG.DEFAULT_PARAMS, CFG.PRESETS.good_v2);

    const sceneMgr = global.Scene3D.createSceneManager(global.THREE, viewportEl);
    const physics = global.PhysicsEngine.createPhysicsEngine(global.THREE);

    let cadData = sceneMgr.rebuildCAD(params);
    physics.resetState(params.fillMl);

    const el = {
      badgeBearingTop: document.getElementById("badgeBearingTop"),
      btnPresetBad: document.getElementById("btnPresetBad"),
      btnPresetGood: document.getElementById("btnPresetGood"),
      btnPresetStorm: document.getElementById("btnPresetStorm"),
      btnImpulse: document.getElementById("btnImpulse"),
      btnReset: document.getElementById("btnReset"),
      designBtns: document.querySelectorAll("[data-design]"),
      viewModeBtns: document.querySelectorAll("[data-viewmode]"),
      camBtns: document.querySelectorAll("[data-cam]"),
      btnTogglePause: document.getElementById("btnTogglePause"),

      sliderBft: document.getElementById("sliderBft"),
      sliderWaveMix: document.getElementById("sliderWaveMix"),
      selectGlassTop: document.getElementById("selectGlassTop"),
      selectGlass: document.getElementById("selectGlass"),
      sliderFill: document.getElementById("sliderFill"),
      subFillMid: document.getElementById("subFillMid"),
      subFillMax: document.getElementById("subFillMax"),
      selectLiquid: document.getElementById("selectLiquid"),

      sliderPivot: document.getElementById("sliderPivot"),
      sliderBallast: document.getElementById("sliderBallast"),
      sliderStopAngle: document.getElementById("sliderStopAngle"),
      sliderDamping: document.getElementById("sliderDamping"),

      chkAutoFrame: document.getElementById("chkAutoFrame"),
      sliderFootWidth: document.getElementById("sliderFootWidth"),
      sliderBellyUpper: document.getElementById("sliderBellyUpper"),
      sliderBellyLower: document.getElementById("sliderBellyLower"),
      sumFrameClear: document.getElementById("sumFrameClear"),
      valFootWidth: document.getElementById("valFootWidth"),
      valBellyUpper: document.getElementById("valBellyUpper"),
      valBellyLower: document.getElementById("valBellyLower"),
      valFrameClearance: document.getElementById("valFrameClearance"),

      sliderStretchX: document.getElementById("sliderStretchX"),
      sliderStretchZ: document.getElementById("sliderStretchZ"),
      sliderStretchY: document.getElementById("sliderStretchY"),
      sliderStandScale: document.getElementById("sliderStandScale"),
      sliderWall: document.getElementById("sliderWall"),
      selectBearing: document.getElementById("selectBearing"),

      selectCamFrame: document.getElementById("selectCamFrame"),
      selectTheme: document.getElementById("selectTheme"),
      chkVectors: document.getElementById("chkVectors"),
      chkWireframe: document.getElementById("chkWireframe"),

      sumBft: document.getElementById("sumBft"),
      valBft: document.getElementById("valBft"),
      metaSeaName: document.getElementById("metaSeaName"),
      metaSeaAngles: document.getElementById("metaSeaAngles"),
      valWaveMix: document.getElementById("valWaveMix"),
      valFill: document.getElementById("valFill"),

      sumPivot: document.getElementById("sumPivot"),
      valPivot: document.getElementById("valPivot"),
      valBallast: document.getElementById("valBallast"),
      valStopAngle: document.getElementById("valStopAngle"),
      valDamping: document.getElementById("valDamping"),

      sumStretch: document.getElementById("sumStretch"),
      valStretchX: document.getElementById("valStretchX"),
      valStretchZ: document.getElementById("valStretchZ"),
      valStretchY: document.getElementById("valStretchY"),
      valStandScale: document.getElementById("valStandScale"),
      valWall: document.getElementById("valWall"),

      statusBadge: document.getElementById("statusBadge"),
      valLimit: document.getElementById("valLimit"),
      valLimitSub: document.getElementById("valLimitSub"),
      valCom: document.getElementById("valCom"),
      valLever: document.getElementById("valLever"),
      valMassTorque: document.getElementById("valMassTorque"),
      valPeriods: document.getElementById("valPeriods"),
      valLiveTilt: document.getElementById("valLiveTilt"),
      valDeckTiltSub: document.getElementById("valDeckTiltSub"),

      sumSurfaceArea: document.getElementById("sumSurfaceArea"),
      valSurfArea: document.getElementById("valSurfArea"),
      valSurfTilt: document.getElementById("valSurfTilt"),
      valFreeboard: document.getElementById("valFreeboard"),
      valRetainedVol: document.getElementById("valRetainedVol"),
      valMaxCapSub: document.getElementById("valMaxCapSub"),

      bearingBomInfo: document.getElementById("bearingBomInfo"),
      printPartsList: document.getElementById("printPartsList"),
      btnExportAllStl: document.getElementById("btnExportAllStl"),
      btnExportAllStep: document.getElementById("btnExportAllStep"),
      centerAlert: document.getElementById("centerAlert")
    };

    function syncControlsFromParams() {
      const gProf =
        (CFG.GLASS_CATALOG && CFG.GLASS_CATALOG[params.glassType]) || CFG.GLASS_SPEC;
      const maxFill = gProf.maxFillMl || 400;

      if (el.selectGlass) el.selectGlass.value = params.glassType;
      if (el.selectGlassTop) el.selectGlassTop.value = params.glassType;

      el.sliderFill.max = maxFill;
      if (params.fillMl > maxFill) {
        params.fillMl = maxFill;
      }
      if (el.subFillMid) el.subFillMid.textContent = (gProf.defaultFillMl || 150) + " ml (typ.)";
      if (el.subFillMax) el.subFillMax.textContent = maxFill + " ml (max)";
      if (el.valMaxCapSub) {
        el.valMaxCapSub.textContent = "Max. Randvoll: " + Math.round(gProf.targetMaxCapacityMl) + " ml";
      }

      el.sliderBft.value = params.bft;
      el.sliderWaveMix.value = Math.round(params.waveMix * 100);
      el.sliderFill.value = params.fillMl;
      el.selectLiquid.value = params.liquidType;

      el.sliderPivot.value = params.pivotMm;
      el.sliderBallast.value = params.ballastG;
      el.sliderStopAngle.value = params.stopAngleDeg;
      el.sliderDamping.value = params.dampingScale;

      if (el.chkAutoFrame) el.chkAutoFrame.checked = !!params.autoAdaptFrame;
      if (el.sliderFootWidth) el.sliderFootWidth.value = params.footWidthScale;
      if (el.sliderBellyUpper) el.sliderBellyUpper.value = params.bellyUpperMm;
      if (el.sliderBellyLower) el.sliderBellyLower.value = params.bellyLowerMm;

      el.sliderStretchX.value = params.stretchX;
      el.sliderStretchZ.value = params.stretchZ;
      el.sliderStretchY.value = params.stretchY;
      el.sliderStandScale.value = params.standClearanceScale;
      el.sliderWall.value = params.wallThicknessMm;
      el.selectBearing.value = params.bearingType;

      el.selectCamFrame.value = params.cameraFrame;
      el.selectTheme.value = params.materialTheme;
      el.chkVectors.checked = params.showVectors;
      el.chkWireframe.checked = params.showWireframe;

      el.designBtns.forEach(function (b) {
        b.classList.toggle("active", b.getAttribute("data-design") === params.designStyle);
      });
      el.viewModeBtns.forEach(function (b) {
        b.classList.toggle("active", b.getAttribute("data-viewmode") === params.viewMode);
      });
      el.btnTogglePause.textContent = physics.state.paused ? "▶ Weiter" : "⏸ Pause";
    }

    function updatePrintabilityPanel() {
      const rep = cadData.printReport;
      const b = rep.bearingSpec;
      el.badgeBearingTop.textContent = rep.bearingCount + "× " + b.id + " Press-Fit";
      if (rep.designStyle === "single_arm") {
        el.bearingBomInfo.textContent =
          "Normteile: 4× " +
          b.id +
          " (2× Doppelnabe innen+außen + 2× C-Ring · 10°-Twist-Kappen) · Sandbasis: ~" +
          rep.sandChamberVolumeMl +
          " ml (~" +
          rep.sandChamberMassG +
          " g Sand)";
      } else {
        el.bearingBomInfo.textContent =
          "Normteile: " +
          rep.bearingCount +
          "× " +
          b.id +
          " (" +
          b.innerDiaMm +
          "×" +
          b.outerDiaMm +
          "×" +
          b.widthMm +
          " mm · Sitz Ø " +
          b.pressFitBoreMm.toFixed(2) +
          " mm · " +
          b.priceHint +
          ")";
      }

      el.printPartsList.innerHTML = "";
      rep.parts.forEach(function (part) {
        const row = document.createElement("div");
        row.className = "print-part-item";

        const info = document.createElement("div");
        info.className = "pp-info";

        const nameSpan = document.createElement("span");
        nameSpan.className = "pp-name";
        nameSpan.textContent = part.name;

        const metaSpan = document.createElement("span");
        metaSpan.className = "pp-meta";
        const ok = part.bedContactPct >= 30.0;
        metaSpan.style.color = ok ? "var(--emerald)" : "var(--amber)";
        metaSpan.textContent =
          (ok ? "✓ " : "⚠ ") +
          part.bedContactPct.toFixed(1) +
          "% Bettauflage · ~" +
          part.massG.toFixed(0) +
          " g PETG";

        info.appendChild(nameSpan);
        info.appendChild(metaSpan);

        const actions = document.createElement("div");
        actions.className = "pp-actions";

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "stl-btn";
        btn.textContent = "⬇ .STL";
        btn.title = part.stlName + " herunterladen (1:1 mm, Z-up)";
        btn.addEventListener("click", function () {
          triggerCADRebuild();
          sceneMgr.exportPartSTL(part.id);
        });

        const stepBtn = document.createElement("button");
        stepBtn.type = "button";
        stepBtn.className = "stl-btn step";
        stepBtn.textContent = "⬇ .STEP";
        stepBtn.title = part.stlName.replace(/\.stl$/i, ".stp") + " herunterladen (1:1 mm, ohne Lager)";
        stepBtn.addEventListener("click", function () {
          triggerCADRebuild();
          sceneMgr.exportPartSTEP(part.id);
        });

        actions.appendChild(btn);
        actions.appendChild(stepBtn);

        row.appendChild(info);
        row.appendChild(actions);
        el.printPartsList.appendChild(row);
      });
    }

    function triggerCADRebuild() {
      cadData = sceneMgr.rebuildCAD(params);
      updatePrintabilityPanel();
    }

    function clearPresetHighlight() {
      el.btnPresetBad.classList.remove("active");
      el.btnPresetGood.classList.remove("active");
      el.btnPresetStorm.classList.remove("active");
    }

    function applyPreset(presetKey, btnEl) {
      const p = CFG.PRESETS[presetKey];
      if (!p) return;
      const gProf =
        (CFG.GLASS_CATALOG && CFG.GLASS_CATALOG[params.glassType]) || CFG.GLASS_SPEC;
      const maxFill = gProf.maxFillMl || 400;
      Object.assign(params, p);
      if (presetKey === "storm_400") {
        params.fillMl = maxFill;
      } else if (presetKey === "good_v2") {
        params.fillMl = gProf.defaultFillMl || Math.min(p.fillMl, maxFill);
        params.pivotMm = gProf.recommendedPivotMm || p.pivotMm;
      } else {
        params.fillMl = Math.min(p.fillMl, maxFill);
      }
      clearPresetHighlight();
      if (btnEl) btnEl.classList.add("active");
      physics.resetState(params.fillMl);
      syncControlsFromParams();
      triggerCADRebuild();
    }

    // =========================================================================
    // EVENT-LISTENER
    // =========================================================================
    el.btnPresetBad.addEventListener("click", function () {
      applyPreset("bad_ai", el.btnPresetBad);
    });
    el.btnPresetGood.addEventListener("click", function () {
      applyPreset("good_v2", el.btnPresetGood);
    });
    el.btnPresetStorm.addEventListener("click", function () {
      applyPreset("storm_400", el.btnPresetStorm);
    });

    el.btnImpulse.addEventListener("click", function () {
      if (params.viewMode !== "sim") {
        params.viewMode = "sim";
        syncControlsFromParams();
        sceneMgr.applyViewModeLayout(params);
      }
      physics.applyImpulse(1.0);
    });

    // Reset richtet Kardan & Glas sofort senkrecht auf, füllt verschütteten Wein nach und baut das Glas garantiert frisch auf
    el.btnReset.addEventListener("click", function () {
      if (params.viewMode !== "sim") {
        params.viewMode = "sim";
      }
      physics.resetState(params.fillMl);
      syncControlsFromParams();
      triggerCADRebuild();
    });

    el.designBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        params.designStyle = btn.getAttribute("data-design");
        el.designBtns.forEach(function (b) {
          b.classList.toggle("active", b === btn);
        });
        triggerCADRebuild();
      });
    });

    el.viewModeBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        params.viewMode = btn.getAttribute("data-viewmode");
        el.viewModeBtns.forEach(function (b) {
          b.classList.toggle("active", b === btn);
        });
        sceneMgr.applyViewModeLayout(params);
        if (params.viewMode === "printbed") {
          sceneMgr.setCameraPreset("printbed");
        } else if (params.viewMode === "exploded") {
          sceneMgr.setCameraPreset("exploded");
        } else {
          sceneMgr.setCameraPreset("iso");
        }
      });
    });

    el.camBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        const mode = btn.getAttribute("data-cam");
        if (mode === "printbed" && params.viewMode !== "printbed") {
          params.viewMode = "printbed";
          syncControlsFromParams();
          sceneMgr.applyViewModeLayout(params);
        } else if (mode !== "printbed" && params.viewMode === "printbed") {
          params.viewMode = "sim";
          syncControlsFromParams();
          sceneMgr.applyViewModeLayout(params);
        }
        sceneMgr.setCameraPreset(mode);
      });
    });

    el.btnTogglePause.addEventListener("click", function () {
      physics.state.paused = !physics.state.paused;
      el.btnTogglePause.textContent = physics.state.paused ? "▶ Weiter" : "⏸ Pause";
    });

    el.sliderBft.addEventListener("input", function (e) {
      params.bft = parseInt(e.target.value, 10);
    });

    el.sliderWaveMix.addEventListener("input", function (e) {
      params.waveMix = parseInt(e.target.value, 10) / 100.0;
    });

    function handleGlassChange(nextGlassId) {
      const gProf = CFG.GLASS_CATALOG && CFG.GLASS_CATALOG[nextGlassId];
      if (!gProf) return;
      params.glassType = nextGlassId;
      global.LiquidSolver.setGlassProfile(nextGlassId);
      if (gProf.recommendedLiquid && CFG.LIQUID_TYPES[gProf.recommendedLiquid]) {
        params.liquidType = gProf.recommendedLiquid;
      }
      params.fillMl = gProf.defaultFillMl || Math.min(params.fillMl, gProf.maxFillMl || 400);
      if (params.pivotMm > 90 && gProf.recommendedPivotMm) {
        params.pivotMm = gProf.recommendedPivotMm;
      }
      syncControlsFromParams();
      triggerCADRebuild();
      physics.resetState(params.fillMl);
    }

    if (el.selectGlass) {
      el.selectGlass.addEventListener("change", function (e) {
        handleGlassChange(e.target.value);
      });
    }
    if (el.selectGlassTop) {
      el.selectGlassTop.addEventListener("change", function (e) {
        handleGlassChange(e.target.value);
      });
    }

    el.sliderFill.addEventListener("input", function (e) {
      params.fillMl = parseInt(e.target.value, 10);
      physics.setFillMl(params.fillMl);
      clearPresetHighlight();
    });

    el.selectLiquid.addEventListener("change", function (e) {
      params.liquidType = e.target.value;
      triggerCADRebuild();
    });

    el.sliderPivot.addEventListener("input", function (e) {
      params.pivotMm = parseInt(e.target.value, 10);
      clearPresetHighlight();
      triggerCADRebuild();
    });

    el.sliderBallast.addEventListener("input", function (e) {
      params.ballastG = parseInt(e.target.value, 10);
      clearPresetHighlight();
      triggerCADRebuild();
    });

    el.sliderStopAngle.addEventListener("input", function (e) {
      params.stopAngleDeg = parseInt(e.target.value, 10);
      if (params.autoAdaptFrame) {
        triggerCADRebuild();
      }
    });

    el.sliderDamping.addEventListener("input", function (e) {
      params.dampingScale = parseFloat(e.target.value);
    });

    if (el.chkAutoFrame) {
      el.chkAutoFrame.addEventListener("change", function (e) {
        params.autoAdaptFrame = e.target.checked;
        clearPresetHighlight();
        triggerCADRebuild();
      });
    }

    if (el.sliderFootWidth) {
      el.sliderFootWidth.addEventListener("input", function (e) {
        params.footWidthScale = parseFloat(e.target.value);
        clearPresetHighlight();
        triggerCADRebuild();
      });
    }

    if (el.sliderBellyUpper) {
      el.sliderBellyUpper.addEventListener("input", function (e) {
        const nextVal = parseInt(e.target.value, 10);
        // Wenn der Nutzer den Bauch-Regler manuell enger zieht, schaltet Auto-Rahmen auf manuell um,
        // damit der Schieberegler über den kompletten Bereich (-25 .. +140 mm) sofort 1:1 greift!
        if (params.autoAdaptFrame && nextVal < cadData.dimensions.effBellyUpperMm - 1) {
          params.autoAdaptFrame = false;
          if (el.chkAutoFrame) el.chkAutoFrame.checked = false;
        }
        params.bellyUpperMm = nextVal;
        clearPresetHighlight();
        triggerCADRebuild();
      });
    }

    if (el.sliderBellyLower) {
      el.sliderBellyLower.addEventListener("input", function (e) {
        const nextVal = parseInt(e.target.value, 10);
        if (params.autoAdaptFrame && nextVal < cadData.dimensions.effBellyLowerMm - 1) {
          params.autoAdaptFrame = false;
          if (el.chkAutoFrame) el.chkAutoFrame.checked = false;
        }
        params.bellyLowerMm = nextVal;
        clearPresetHighlight();
        triggerCADRebuild();
      });
    }

    el.sliderStretchX.addEventListener("input", function (e) {
      params.stretchX = parseFloat(e.target.value);
      clearPresetHighlight();
      triggerCADRebuild();
    });

    el.sliderStretchZ.addEventListener("input", function (e) {
      params.stretchZ = parseFloat(e.target.value);
      clearPresetHighlight();
      triggerCADRebuild();
    });

    el.sliderStretchY.addEventListener("input", function (e) {
      params.stretchY = parseFloat(e.target.value);
      clearPresetHighlight();
      triggerCADRebuild();
    });

    el.sliderStandScale.addEventListener("input", function (e) {
      params.standClearanceScale = parseFloat(e.target.value);
      clearPresetHighlight();
      triggerCADRebuild();
    });

    el.sliderWall.addEventListener("input", function (e) {
      params.wallThicknessMm = parseFloat(e.target.value);
      triggerCADRebuild();
    });

    el.selectBearing.addEventListener("change", function (e) {
      params.bearingType = e.target.value;
      triggerCADRebuild();
    });

    el.selectCamFrame.addEventListener("change", function (e) {
      params.cameraFrame = e.target.value;
    });

    el.selectTheme.addEventListener("change", function (e) {
      params.materialTheme = e.target.value;
      triggerCADRebuild();
    });

    el.chkVectors.addEventListener("change", function (e) {
      params.showVectors = e.target.checked;
    });

    el.chkWireframe.addEventListener("change", function (e) {
      params.showWireframe = e.target.checked;
      triggerCADRebuild();
    });

    el.btnExportAllStl.addEventListener("click", function () {
      triggerCADRebuild();
      sceneMgr.exportPartSTL("all");
    });

    if (el.btnExportAllStep) {
      el.btnExportAllStep.addEventListener("click", function () {
        triggerCADRebuild();
        sceneMgr.exportPartSTEP("all");
      });
    }

    function updateHUD(props) {
      const sea = CFG.BEAUFORT_DATA[params.bft] || CFG.BEAUFORT_DATA[0];
      const st = physics.state;
      const liq = st.liquidState;

      el.sumBft.textContent = "Bft " + sea.bft;
      el.valBft.textContent = "Bft " + sea.bft;
      el.metaSeaName.textContent = sea.name;
      el.metaSeaAngles.textContent = "±" + sea.rollDeg.toFixed(1) + "° · T=" + sea.period.toFixed(1) + "s";

      const mixPct = Math.round(params.waveMix * 100);
      const mixLabel =
        mixPct < 15 ? "Quersee " + mixPct + "%" : mixPct > 85 ? "Stampfen " + mixPct + "%" : "Kreuzsee " + mixPct + "%";
      el.valWaveMix.textContent = mixLabel;
      el.valFill.textContent = params.fillMl + " ml";

      el.sumPivot.textContent = Math.round(props.effectivePivotMm) + " mm";
      el.valPivot.textContent = params.pivotMm + " mm";
      el.valBallast.textContent = params.ballastG + " g";
      el.valStopAngle.textContent = "±" + params.stopAngleDeg + "°";
      el.valDamping.textContent = params.dampingScale.toFixed(1) + "×";

      // Rahmen, Fußbreite & 2 Bauch-Kurvenregler Labels
      const dims = cadData.dimensions;
      if (el.valFootWidth) {
        el.valFootWidth.textContent =
          "Ø " + Math.round(dims.footDiameterMm) + " mm (" + params.footWidthScale.toFixed(2) + "×)";
      }
      if (el.valBellyUpper) {
        const effUp = Math.round(dims.effBellyUpperMm);
        const rawUp = Math.round(params.bellyUpperMm);
        el.valBellyUpper.textContent =
          (rawUp >= 0 ? "+" : "") + rawUp + " mm" + (params.autoAdaptFrame && effUp > rawUp + 1 ? " (Auto +" + effUp + ")" : "");
      }
      if (el.valBellyLower) {
        const effLo = Math.round(dims.effBellyLowerMm);
        const rawLo = Math.round(params.bellyLowerMm);
        el.valBellyLower.textContent =
          (rawLo >= 0 ? "+" : "") + rawLo + " mm" + (params.autoAdaptFrame && effLo > rawLo + 1 ? " (Auto +" + effLo + ")" : "");
      }
      if (el.valFrameClearance && el.sumFrameClear) {
        const clr = dims.minFrameClearanceMm;
        if (clr > 0.5) {
          el.sumFrameClear.textContent = "+" + Math.round(clr) + " mm";
          el.sumFrameClear.style.color = "var(--emerald)";
          el.valFrameClearance.textContent =
            "+" + clr.toFixed(1) + " mm frei (bis ±" + params.stopAngleDeg + "°)";
          el.valFrameClearance.className = "m-val c-emerald";
        } else {
          el.sumFrameClear.textContent = "±" + dims.firstCollisionAngleDeg.toFixed(0) + "°!";
          el.sumFrameClear.style.color = "var(--rose)";
          el.valFrameClearance.textContent =
            "⚠ Schlägt ab ±" + dims.firstCollisionAngleDeg.toFixed(1) + "° am Rahmen an!";
          el.valFrameClearance.className = "m-val c-rose";
        }
      }

      el.sumStretch.textContent =
        params.stretchX.toFixed(2) + "/" + params.stretchZ.toFixed(2) + "/" + params.stretchY.toFixed(2);
      el.valStretchX.textContent = params.stretchX.toFixed(2) + "×";
      el.valStretchZ.textContent = params.stretchZ.toFixed(2) + "×";
      el.valStretchY.textContent = params.stretchY.toFixed(2) + "×";
      el.valStandScale.textContent = params.standClearanceScale.toFixed(2) + "×";
      el.valWall.textContent = params.wallThicknessMm.toFixed(1) + " mm";

      el.valCom.textContent = props.zComMm.toFixed(1) + " mm";
      const dSign = props.leverMm >= 0 ? "+" : "";
      el.valLever.textContent = dSign + props.leverMm.toFixed(1) + " mm";
      el.valLever.className =
        "m-val " + (props.leverMm > 18 ? "c-emerald" : props.leverMm > 0 ? "c-amber" : "c-rose");

      el.valMassTorque.textContent =
        props.totalPendulumMassG.toFixed(0) + " g · " + props.torque15Nmm.toFixed(0) + " Nmm";

      if (isFinite(props.periodRollS) && isFinite(props.periodPitchS)) {
        el.valPeriods.textContent =
          props.periodRollS.toFixed(2) + "s / " + props.periodPitchS.toFixed(2) + "s";
      } else {
        el.valPeriods.textContent = "∞ (Instabil)";
      }

      el.valLiveTilt.textContent =
        st.glassTiltWorldDeg.toFixed(1) + "° Welt · " + st.glassTiltApparentDeg.toFixed(1) + "° Scheinlot";

      const deckRollDeg = (st.shipRollRad * 180) / Math.PI;
      const deckPitchDeg = (st.shipPitchRad * 180) / Math.PI;
      el.valDeckTiltSub.textContent =
        "Schiffsdeck: Roll " +
        (deckRollDeg >= 0 ? "+" : "") +
        deckRollDeg.toFixed(1) +
        "° · Pitch " +
        (deckPitchDeg >= 0 ? "+" : "") +
        deckPitchDeg.toFixed(1) +
        "°";

      if (props.bottomClearanceMm <= 2) {
        el.valLimit.textContent = "Boden-Kollision im Ständer!";
        el.valLimit.className = "m-val c-rose";
        el.valLimitSub.textContent = "Ständer-Höhe vergrößern oder Y-Stretch reduzieren";
      } else if (props.maxStableBft < 0) {
        el.valLimit.textContent = "0 Bft — kippt sofort um!";
        el.valLimit.className = "m-val c-rose";
        el.valLimitSub.textContent = "Inverses Pendel: Schwerpunkt liegt über dem Drehpunkt";
      } else {
        const limSea = CFG.BEAUFORT_DATA[props.maxStableBft];
        el.valLimit.textContent =
          "Stabil bis Bft " + limSea.bft + " (±" + limSea.rollDeg.toFixed(0) + "° Roll)";
        el.valLimit.className = "m-val " + (props.maxStableBft >= 6 ? "c-emerald" : "c-amber");
        el.valLimitSub.textContent =
          props.maxStableBft >= 7
            ? "Hochseetauglich: Pendel & Freibord im sicheren Bereich"
            : "Begrenzte Reserve: Mehr Ballast oder höheren Drehpunkt wählen";
      }

      if (liq) {
        const areaStr = liq.surfaceAreaCm2.toFixed(1) + " cm²";
        el.sumSurfaceArea.textContent = areaStr;
        el.valSurfArea.textContent = areaStr;
        el.valSurfTilt.textContent = liq.alphaDeg.toFixed(1) + "°";

        el.valFreeboard.textContent = liq.freeboardMm.toFixed(1) + " mm";
        el.valFreeboard.className =
          "m-val " +
          (liq.isSpilling
            ? "c-rose"
            : liq.freeboardMm < 14
            ? "c-amber"
            : "c-emerald");

        const curMl = Math.round(st.currentFluidMl);
        const startMl = Math.round(params.fillMl);
        el.valRetainedVol.textContent = curMl + " / " + startMl + " ml";
        el.valRetainedVol.className = "m-val " + (curMl < startMl - 2 ? "c-orange" : "");
      }

      let alertMsg = "";
      let alertColor = "var(--rose)";

      if (props.leverMm <= 0) {
        el.statusBadge.textContent = "INVERSES PENDEL";
        el.statusBadge.className = "status-pill status-unstable";
        alertMsg =
          st.spilledTotalMl > 5
            ? "⚠ GLAS GEKIPPT (" + Math.round(st.spilledTotalMl) + " ml verschüttet) — '↺ Reset & Füllen' oder '3D-Druck V2' klicken!"
            : "⚠ KIPPT UM — INVERSES PENDEL (Schwerpunkt liegt über Drehpunkt!)";
      } else if (st.hittingBottom || props.bottomClearanceMm <= 2) {
        el.statusBadge.textContent = "BODEN-ANSCHLAG";
        el.statusBadge.className = "status-pill status-unstable";
        alertMsg = "⚠ PENDEL SCHLÄGT UNTEN AM SOCKEL AN — Ständer-Höhe erhöhen!";
      } else if (st.hittingFrame) {
        el.statusBadge.textContent = "RAHMEN-KOLLISION";
        el.statusBadge.className = "status-pill status-unstable";
        alertMsg = "⚠ PENDEL KNALLT GEGEN AUSSENRAHMEN — Bauch-Kurve oder Fußbreite erhöhen!";
      } else if (st.spilling) {
        el.statusBadge.textContent = "SCHWAPPT ÜBER";
        el.statusBadge.className = "status-pill status-spill";
        alertColor = "var(--orange)";
        alertMsg = "⚠ FLÜSSIGKEIT SCHWAPPT ÜBER DEN GLASRAND (" + Math.round(st.spilledTotalMl) + " ml verloren)";
      } else if (st.hittingStop) {
        el.statusBadge.textContent = "RING-ANSCHLAG";
        el.statusBadge.className = "status-pill status-spill";
        alertColor = "var(--amber)";
        alertMsg = "⚠ MECHANISCHER KARDAN-ANSCHLAG (±" + params.stopAngleDeg + "°) ERREICHT";
      } else if (props.leverMm < 25 || params.bft > props.maxStableBft) {
        el.statusBadge.textContent = "GRENZWERTIG";
        el.statusBadge.className = "status-pill status-borderline";
      } else {
        el.statusBadge.textContent = "STABIL";
        el.statusBadge.className = "status-pill status-stable";
      }

      if (alertMsg && params.viewMode === "sim") {
        el.centerAlert.textContent = alertMsg;
        el.centerAlert.style.borderColor = alertColor;
        el.centerAlert.style.color = alertColor;
        el.centerAlert.classList.remove("hidden");
      } else {
        el.centerAlert.classList.add("hidden");
      }
    }

    syncControlsFromParams();
    updatePrintabilityPanel();

    let lastTs = 0;
    let hudFrameCounter = 0;

    function animate(ts) {
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000.0));
      lastTs = ts;

      const props = physics.step(dt, params, cadData);
      sceneMgr.renderFrame(params, physics.state, props);

      if ((hudFrameCounter++ & 1) === 0) {
        updateHUD(props);
      }

      requestAnimationFrame(animate);
    }

    requestAnimationFrame(animate);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initApp);
  } else {
    initApp();
  }
})(window);
