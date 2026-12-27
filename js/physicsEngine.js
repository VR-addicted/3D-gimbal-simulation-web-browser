/**
 * KardanGlasSimulator3d - 2-Achsen 3D-Kardan- & Seegangs-Physik-Engine
 *
 * Simuliert:
 * - 3D-Hochsee-Schiffsbewegung (Roll + Pitch Kreuzsee, Quer-/Längsbeschleunigung & Heave)
 * - 2-Freiheitsgrade Kardan-Dynamik mit Welt-Trägheitskopplung, Achsen-Stretching-Trägheitstensor & Kugellager-Reibung
 * - Mechanische Ring-Anschläge (±stopAngleDeg) sowie Boden-/Sockel-Kollisionsprüfung
 * - 2D-Flüssigkeitsschwappen (1. Bessel-Eigenmode im Kelch) + echtes Auslaufen beim Überschwappen & Wiederbefüllen bei Reset
 * - 3D-Tropfen-Partikelsystem beim Überschwappen über den Glasrand
 */
(function (global) {
  "use strict";

  const CFG = global.KardanConfig;
  const SPEC = CFG.GLASS_SPEC;
  const LIQ = global.LiquidSolver;

  function createPhysicsEngine(THREE) {
    const state = {
      time: 0,
      paused: false,
      resetGraceTimer: 0,

      // Aktuell tatsächlich noch im Glas vorhandenes Flüssigkeitsvolumen (läuft bei Umkippen/Überschwappen aus!)
      currentFluidMl: 180,
      spilledTotalMl: 0,

      // Schiffsdeck-Zustand
      shipRollRad: 0,
      shipPitchRad: 0,
      shipRollOmega: 0,
      shipPitchOmega: 0,
      shipRollAlpha: 0,
      shipPitchAlpha: 0,
      shipAccWorld: { x: 0, y: 0, z: 0 },

      // Kardan-Relativwinkel
      phi1: 0,
      omega1: 0,
      phi2: 0,
      omega2: 0,

      // Weltwinkel des Glases
      glassTiltWorldDeg: 0,
      glassTiltApparentDeg: 0,

      // 2D-Schwapp-Oszillator
      sloshX: 0,
      sloshVx: 0,
      sloshZ: 0,
      sloshVz: 0,
      rippleEnergy: 0.2,

      // Gelöster 3D-Flüssigkeitszustand
      liquidState: null,

      // Status-Flags
      hittingStop: false,
      hittingFrame: false,
      hittingBottom: false,
      spilling: false,
      tippedOver: false,

      // 3D-Spritztropfen in Weltkoordinaten (mm)
      droplets: []
    };

    const eulerShip = new THREE.Euler(0, 0, 0, "ZXY");
    const matShip = new THREE.Matrix4();
    const matRotX = new THREE.Matrix4();
    const matRotZ = new THREE.Matrix4();
    const matOuter = new THREE.Matrix4();
    const matInner = new THREE.Matrix4();
    const matInnerInv = new THREE.Matrix4();

    const axisU1 = new THREE.Vector3();
    const axisU2 = new THREE.Vector3();
    const rComLocalM = new THREE.Vector3();
    const rComWorldM = new THREE.Vector3();
    const gEffWorld = new THREE.Vector3();
    const forceWorld = new THREE.Vector3();
    const tauWorld = new THREE.Vector3();
    const glassUpWorld = new THREE.Vector3();
    const apparentUpWorld = new THREE.Vector3();
    const targetNormalLocal = new THREE.Vector3();
    const shipAlphaVec = new THREE.Vector3();

    function computeSystemProperties(params, cadData, currentLiquidState) {
      const dims = cadData.dimensions;
      const report = cadData.printReport;
      const liqCfg = CFG.LIQUID_TYPES[params.liquidType] || CFG.LIQUID_TYPES.white_wine;
      const bearing = report.bearingSpec;

      const effectivePivotMm = dims.footDropMm;
      const activeVolMl = currentLiquidState ? currentLiquidState.retainedMl : state.currentFluidMl;
      const mWineG = activeVolMl * liqCfg.densityGPerMl;
      const mGlassG = SPEC.massG;
      const mCradleG = report.innerPrintedMassG;
      const mOuterRingG = report.outerRingMassG;
      const mBallastG = params.ballastG;

      const totalPendulumMassG = mGlassG + mWineG + mCradleG + mBallastG;
      const totalPendulumMassKg = totalPendulumMassG / 1000.0;

      const zGlassMm = SPEC.zComEmptyMm;
      const zWineMm =
        currentLiquidState && activeVolMl > 0.5
          ? currentLiquidState.comLocalMm.y
          : SPEC.bowlBaseYMm + 10 + 0.22 * activeVolMl;
      const xWineMm = currentLiquidState && activeVolMl > 0.5 ? currentLiquidState.comLocalMm.x : 0;
      const zLatWineMm = currentLiquidState && activeVolMl > 0.5 ? currentLiquidState.comLocalMm.z : 0;

      const zCradleMm = effectivePivotMm * 0.52;
      const zBallastMm = dims.zBallastRelFootMm;

      const zComMm =
        (mGlassG * zGlassMm +
          mWineG * zWineMm +
          mCradleG * zCradleMm +
          mBallastG * zBallastMm) /
        totalPendulumMassG;

      const xComMm = (mWineG * xWineMm) / totalPendulumMassG;
      const zLatComMm = (mWineG * zLatWineMm) / totalPendulumMassG;

      const leverMm = effectivePivotMm - zComMm;
      const leverM = leverMm / 1000.0;

      const dGlassM = (zGlassMm - effectivePivotMm) / 1000.0;
      const dWineM = (zWineMm - effectivePivotMm) / 1000.0;
      const dCradleM = (zCradleMm - effectivePivotMm) / 1000.0;
      const dBallastM = (zBallastMm - effectivePivotMm) / 1000.0;

      const rxInM = dims.innerRx / 1000.0;
      const rzInM = dims.innerRz / 1000.0;
      const rxOutM = (dims.outerInnerRx + params.wallThicknessMm * 0.5) / 1000.0;
      const rzOutM = (dims.outerInnerRz + params.wallThicknessMm * 0.5) / 1000.0;

      const basePendulumI =
        (mGlassG / 1000) * (dGlassM * dGlassM + 0.0019) +
        (mWineG / 1000) * (dWineM * dWineM + 0.0009) +
        (mBallastG / 1000) * (dBallastM * dBallastM + 0.0005);

      const I2_roll =
        basePendulumI +
        (mCradleG / 1000) * (dCradleM * dCradleM + 0.55 * rxInM * rxInM);

      const I_outerRingX = (mOuterRingG / 1000) * (0.55 * rzOutM * rzOutM + 0.15 * rxOutM * rxOutM);
      const I1_pitch =
        basePendulumI +
        (mCradleG / 1000) * (dCradleM * dCradleM + 0.55 * rzInM * rzInM) +
        I_outerRingX;

      const torque15Nmm =
        totalPendulumMassKg * CFG.G * leverMm * Math.sin((15 * Math.PI) / 180);

      let periodRollS = Infinity;
      let periodPitchS = Infinity;
      if (leverM > 0.001) {
        periodRollS = 2 * Math.PI * Math.sqrt(I2_roll / (totalPendulumMassKg * CFG.G * leverM));
        periodPitchS = 2 * Math.PI * Math.sqrt(I1_pitch / (totalPendulumMassKg * CFG.G * leverM));
      }

      const bottomClearanceStraightMm =
        dims.nominalStandPivotHeightMm - (dims.neckTopY || dims.basePlateH) * 0.85 - Math.abs(dims.lowestLocalYMm);
      const effectiveFreeAngleDeg = Math.min(
        params.stopAngleDeg,
        typeof dims.firstCollisionAngleDeg === "number" ? dims.firstCollisionAngleDeg : params.stopAngleDeg
      );

      let maxStableBft = -1;
      if (leverMm > 6 && bottomClearanceStraightMm > 4 && effectiveFreeAngleDeg > 8) {
        const leverFactor = Math.min(1.0, leverMm / 68.0);
        const maxSliderMl = SPEC.maxFillMl || 400;
        const threshMl = maxSliderMl * 0.78;
        const fillPenaltyDeg =
          params.fillMl > threshMl
            ? ((params.fillMl - threshMl) / Math.max(20, maxSliderMl - threshMl)) * 7.5
            : 0;

        for (let i = 0; i < CFG.BEAUFORT_DATA.length; i++) {
          const sea = CFG.BEAUFORT_DATA[i];
          const apparentTiltDeg = (Math.atan(sea.latG) * 180) / Math.PI;
          const dynamicMargin = 3.2 + (1 - leverFactor) * 11.5 + fillPenaltyDeg;
          const peakRelDeg = sea.rollDeg + dynamicMargin - apparentTiltDeg * 0.35;

          const maxSwingRad = (Math.min(effectiveFreeAngleDeg, sea.rollDeg + 4) * Math.PI) / 180;
          const swungDropMm =
            Math.abs(dims.lowestLocalYMm) * Math.cos(maxSwingRad) + 38 * Math.sin(maxSwingRad);
          const clearsBase = swungDropMm < dims.nominalStandPivotHeightMm - dims.basePlateH * 0.5;

          if (peakRelDeg <= effectiveFreeAngleDeg - 1.5 && leverMm >= 12 && clearsBase) {
            maxStableBft = i;
          } else if (i === 0 && leverMm > 6 && clearsBase) {
            maxStableBft = 0;
          }
        }
      }

      return {
        effectivePivotMm: effectivePivotMm,
        totalPendulumMassG: totalPendulumMassG,
        totalSystemMassG: totalPendulumMassG + mOuterRingG + report.parts[0].massG,
        totalPendulumMassKg: totalPendulumMassKg,
        zComMm: zComMm,
        xComMm: xComMm,
        zLatComMm: zLatComMm,
        leverMm: leverMm,
        leverM: leverM,
        I1_pitch: I1_pitch,
        I2_roll: I2_roll,
        torque15Nmm: torque15Nmm,
        periodRollS: periodRollS,
        periodPitchS: periodPitchS,
        bottomClearanceMm: bottomClearanceStraightMm,
        bearingFriction: bearing.frictionCoeff * params.dampingScale,
        maxStableBft: maxStableBft
      };
    }

    function applyImpulse(strength) {
      const s = strength || 1.0;
      state.resetGraceTimer = 0;
      state.omega2 += 2.35 * s;
      state.omega1 += 1.45 * s;
      state.sloshVx += 0.85 * s;
      state.sloshVz -= 0.65 * s;
      state.rippleEnergy = Math.min(3.5, state.rippleEnergy + 2.2 * s);
    }

    function setFillMl(targetMl) {
      state.currentFluidMl = Math.max(0, targetMl);
      state.spilledTotalMl = 0;
      state.liquidState = LIQ.solveLiquidState(state.currentFluidMl, {
        x: state.sloshX,
        y: 1.0,
        z: state.sloshZ
      });
    }

    /**
     * Richtet Schiffsdeck, Kardan und Glas sofort wieder senkrecht auf und füllt das Glas frisch bis targetMl!
     */
    function resetState(targetMl) {
      state.time = 0;
      state.paused = false;
      state.resetGraceTimer = 0.65; // Kurze Aufricht-Ruhephase nach Reset, damit man den senkrechten Start klar sieht

      if (typeof targetMl === "number") {
        state.currentFluidMl = Math.max(0, targetMl);
      }
      state.spilledTotalMl = 0;

      state.shipRollRad = 0;
      state.shipPitchRad = 0;
      state.shipRollOmega = 0;
      state.shipPitchOmega = 0;
      state.shipRollAlpha = 0;
      state.shipPitchAlpha = 0;
      state.shipAccWorld.x = 0;
      state.shipAccWorld.y = 0;
      state.shipAccWorld.z = 0;

      state.phi1 = 0;
      state.omega1 = 0;
      state.phi2 = 0;
      state.omega2 = 0;
      state.glassTiltWorldDeg = 0;
      state.glassTiltApparentDeg = 0;

      state.sloshX = 0;
      state.sloshVx = 0;
      state.sloshZ = 0;
      state.sloshVz = 0;
      state.rippleEnergy = 0.2;

      state.hittingStop = false;
      state.hittingFrame = false;
      state.hittingBottom = false;
      state.spilling = false;
      state.tippedOver = false;
      state.droplets.length = 0;

      state.liquidState = LIQ.solveLiquidState(state.currentFluidMl, { x: 0, y: 1, z: 0 });
    }

    function step(dt, params, cadData) {
      if (state.paused || params.viewMode !== "sim") {
        if (!state.liquidState) {
          state.liquidState = LIQ.solveLiquidState(state.currentFluidMl, { x: 0, y: 1, z: 0 });
        }
        return computeSystemProperties(params, cadData, state.liquidState);
      }

      const dtClamp = Math.min(0.04, dt);

      // Sanftes Einblenden des Seegangs nach einem Reset (0.65 s), damit das frische Glas erst ruhig steht
      let waveRamp = 1.0;
      if (state.resetGraceTimer > 0) {
        state.resetGraceTimer = Math.max(0, state.resetGraceTimer - dtClamp);
        waveRamp = 1.0 - state.resetGraceTimer / 0.65;
        waveRamp = waveRamp * waveRamp;
      }

      const sea = CFG.BEAUFORT_DATA[params.bft] || CFG.BEAUFORT_DATA[0];
      const props = computeSystemProperties(params, cadData, state.liquidState);
      const dims = cadData.dimensions;

      const rollScale = Math.cos(params.waveMix * Math.PI * 0.5);
      const pitchScale = Math.sin(params.waveMix * Math.PI * 0.5) * 1.25;

      const rollAmpRad = ((sea.rollDeg * Math.PI) / 180) * rollScale * waveRamp;
      const pitchAmpRad = ((sea.pitchDeg * Math.PI) / 180) * Math.min(1.35, pitchScale + 0.15) * waveRamp;

      const w1 = (2 * Math.PI) / sea.period;
      const w2 = w1 * 1.618;
      const wPitch1 = w1 * 1.19;
      const wPitch2 = w1 * 1.87;

      const stopRad = (params.stopAngleDeg * Math.PI) / 180;

      const SUBSTEPS = 12;
      const h = dtClamp / SUBSTEPS;

      let hitStopNow = false;
      let hitFrameNow = false;
      let hitBottomNow = false;
      let stopImpactKick = 0;

      rComLocalM.set(
        props.xComMm / 1000.0,
        -props.leverM,
        props.zLatComMm / 1000.0
      );

      for (let s = 0; s < SUBSTEPS; s++) {
        state.time += h;
        const t = state.time;

        const rSin = 0.78 * Math.sin(w1 * t) + 0.22 * Math.sin(w2 * t + 1.1);
        const rCos = 0.78 * w1 * Math.cos(w1 * t) + 0.22 * w2 * Math.cos(w2 * t + 1.1);
        const rAcc = -0.78 * w1 * w1 * Math.sin(w1 * t) - 0.22 * w2 * w2 * Math.sin(w2 * t + 1.1);

        const pSin = 0.76 * Math.sin(wPitch1 * t + 0.7) + 0.24 * Math.sin(wPitch2 * t + 2.0);
        const pCos = 0.76 * wPitch1 * Math.cos(wPitch1 * t + 0.7) + 0.24 * wPitch2 * Math.cos(wPitch2 * t + 2.0);
        const pAcc = -0.76 * wPitch1 * wPitch1 * Math.sin(wPitch1 * t + 0.7) - 0.24 * wPitch2 * wPitch2 * Math.sin(wPitch2 * t + 2.0);

        state.shipRollRad = rollAmpRad * rSin;
        state.shipRollOmega = rollAmpRad * rCos;
        state.shipRollAlpha = rollAmpRad * rAcc;

        state.shipPitchRad = pitchAmpRad * pSin;
        state.shipPitchOmega = pitchAmpRad * pCos;
        state.shipPitchAlpha = pitchAmpRad * pAcc;

        state.shipAccWorld.x =
          sea.latG * CFG.G * rollScale * waveRamp * (0.78 * Math.sin(w1 * t + 0.35) + 0.22 * Math.sin(w2 * t + 1.45));
        state.shipAccWorld.z =
          sea.latG * 0.75 * CFG.G * Math.min(1.2, pitchScale + 0.15) * waveRamp *
          (0.76 * Math.sin(wPitch1 * t + 1.05) + 0.24 * Math.sin(wPitch2 * t + 2.3));
        state.shipAccWorld.y =
          sea.heaveG * CFG.G * waveRamp * Math.sin(w1 * 1.08 * t + 0.9);

        // Nach Ablauf der kurzen Reset-Ruhephase kippt ein inverses Pendel (leverM <= 0) realistisch aus dem Totpunkt
        if (
          state.resetGraceTimer <= 0 &&
          props.leverM <= 0 &&
          Math.hypot(state.phi1, state.phi2) < 0.008 &&
          Math.hypot(state.omega1, state.omega2) < 0.01
        ) {
          state.phi2 += 0.014;
          state.phi1 += 0.009;
        }

        eulerShip.set(state.shipPitchRad, 0, state.shipRollRad, "ZXY");
        matShip.makeRotationFromEuler(eulerShip);

        matRotX.makeRotationX(state.phi1);
        matOuter.multiplyMatrices(matShip, matRotX);

        matRotZ.makeRotationZ(state.phi2);
        matInner.multiplyMatrices(matOuter, matRotZ);

        axisU1.set(1, 0, 0).applyMatrix4(matShip).normalize();
        axisU2.set(0, 0, 1).applyMatrix4(matOuter).normalize();

        rComWorldM.copy(rComLocalM).applyMatrix4(matInner);
        gEffWorld.set(
          -state.shipAccWorld.x,
          -(CFG.G + state.shipAccWorld.y),
          -state.shipAccWorld.z
        );
        forceWorld.copy(gEffWorld).multiplyScalar(props.totalPendulumMassKg);
        tauWorld.crossVectors(rComWorldM, forceWorld);

        shipAlphaVec.set(state.shipPitchAlpha, 0, state.shipRollAlpha);
        const baseAlpha1 = shipAlphaVec.dot(axisU1);
        const baseAlpha2 = shipAlphaVec.dot(axisU2);

        const c1 = props.bearingFriction * 1.15;
        const c2 = props.bearingFriction;

        const tau1 = tauWorld.dot(axisU1) - c1 * state.omega1;
        const tau2 = tauWorld.dot(axisU2) - c2 * state.omega2;

        const alpha1 = tau1 / Math.max(1e-5, props.I1_pitch) - baseAlpha1;
        const alpha2 = tau2 / Math.max(1e-5, props.I2_roll) - baseAlpha2;

        state.omega1 += alpha1 * h;
        state.phi1 += state.omega1 * h;

        state.omega2 += alpha2 * h;
        state.phi2 += state.omega2 * h;

        if (state.phi1 > stopRad) {
          stopImpactKick = Math.max(stopImpactKick, Math.abs(state.omega1));
          state.phi1 = stopRad;
          if (state.omega1 > 0) state.omega1 *= -0.24;
          hitStopNow = true;
        } else if (state.phi1 < -stopRad) {
          stopImpactKick = Math.max(stopImpactKick, Math.abs(state.omega1));
          state.phi1 = -stopRad;
          if (state.omega1 < 0) state.omega1 *= -0.24;
          hitStopNow = true;
        }

        if (state.phi2 > stopRad) {
          stopImpactKick = Math.max(stopImpactKick, Math.abs(state.omega2));
          state.phi2 = stopRad;
          if (state.omega2 > 0) state.omega2 *= -0.24;
          hitStopNow = true;
        } else if (state.phi2 < -stopRad) {
          stopImpactKick = Math.max(stopImpactKick, Math.abs(state.omega2));
          state.phi2 = -stopRad;
          if (state.omega2 < 0) state.omega2 *= -0.24;
          hitStopNow = true;
        }

        // Seitliche Kollisionsprüfung des unteren Pendels gegen die geschwungenen Außenträger (beim Einarm nur auf der -X-Seite: phi2 < 0!)
        const swingsTowardArm = cadData.isSingleArm ? state.phi2 < -0.03 : Math.abs(state.phi2) > 0.03;
        if (cadData.evalArmInnerX && swingsTowardArm) {
          const dropCup = Math.abs(dims.cupBottomY || dims.footDropMm);
          const zSwingMm = dropCup * Math.abs(Math.sin(state.phi1));
          if (zSwingMm < (dims.cupOuterR || 44) * 0.85 + 9.0) {
            const absPhi2 = Math.abs(state.phi2);
            const sinP2 = Math.sin(absPhi2);
            const cosP2 = Math.cos(absPhi2);
            const rCup = (dims.cupOuterR || 44.2) + (cadData.isSingleArm ? 8.5 : 0.0);
            const xReachCup = dropCup * sinP2 + rCup * cosP2;
            const yDeckCup =
              dims.nominalStandPivotHeightMm - (dropCup * cosP2 * Math.cos(state.phi1) - rCup * sinP2);
            const armLimitX = cadData.evalArmInnerX(yDeckCup);

            if (xReachCup > armLimitX) {
              hitFrameNow = true;
              stopImpactKick = Math.max(stopImpactKick, Math.abs(state.omega2) * 1.1 + 0.35);
              // Elastischer Rückprall am Außenrahmen-Träger
              const dir2 = Math.sign(state.phi2) || 1;
              if (Math.sign(state.omega2) === dir2) {
                state.omega2 *= -0.32;
              }
              // Winkel exakt an der Rahmeninnenwand begrenzen
              const freeRad = ((dims.firstCollisionAngleDeg || 5) * Math.PI) / 180;
              if (absPhi2 > freeRad) {
                state.phi2 = dir2 * freeRad;
              }
            }
          }
        }

        const combinedRelTilt = Math.hypot(state.phi1, state.phi2);
        const lowestInShipMm =
          -Math.abs(dims.lowestLocalYMm) * Math.cos(combinedRelTilt) -
          36.0 * Math.sin(Math.min(1.3, combinedRelTilt));
        const deckSurfaceInPivotMm = -(dims.nominalStandPivotHeightMm - (dims.neckTopY || dims.basePlateH) * 0.85);

        if (lowestInShipMm < deckSurfaceInPivotMm) {
          hitBottomNow = true;
          if (combinedRelTilt > 0.04) {
            state.omega1 *= -0.2;
            state.omega2 *= -0.2;
            stopImpactKick = Math.max(stopImpactKick, 1.2);
          }
        }
      }

      state.hittingStop = hitStopNow;
      state.hittingFrame = hitFrameNow;
      state.hittingBottom = hitBottomNow;

      eulerShip.set(state.shipPitchRad, 0, state.shipRollRad, "ZXY");
      matShip.makeRotationFromEuler(eulerShip);
      matOuter.multiplyMatrices(matShip, matRotX.makeRotationX(state.phi1));
      matInner.multiplyMatrices(matOuter, matRotZ.makeRotationZ(state.phi2));
      matInnerInv.copy(matInner).invert();

      glassUpWorld.set(0, 1, 0).applyMatrix4(matInner).normalize();
      apparentUpWorld
        .set(state.shipAccWorld.x * 0.65, CFG.G + state.shipAccWorld.y, state.shipAccWorld.z * 0.65)
        .normalize();

      state.glassTiltWorldDeg =
        (Math.acos(Math.max(-1, Math.min(1, glassUpWorld.y))) * 180) / Math.PI;
      state.glassTiltApparentDeg =
        (Math.acos(Math.max(-1, Math.min(1, glassUpWorld.dot(apparentUpWorld)))) * 180) / Math.PI;

      state.tippedOver = props.leverMm <= 0 && state.glassTiltWorldDeg > 18;

      // 2D-Flüssigkeitsschwappen
      const liqCfg = CFG.LIQUID_TYPES[params.liquidType] || CFG.LIQUID_TYPES.white_wine;
      targetNormalLocal.copy(apparentUpWorld).applyMatrix4(matInnerInv).normalize();

      const nySafe = Math.max(0.18, targetNormalLocal.y);
      const targetSx = targetNormalLocal.x / nySafe;
      const targetSz = targetNormalLocal.z / nySafe;

      if (stopImpactKick > 0.25) {
        state.sloshVx += (Math.sign(state.phi2) || 1) * stopImpactKick * 0.55;
        state.sloshVz -= (Math.sign(state.phi1) || 1) * stopImpactKick * 0.45;
        state.rippleEnergy = Math.min(3.8, state.rippleEnergy + stopImpactKick * 0.9);
      }

      const rSurfM = ((state.liquidState ? state.liquidState.effectiveRadiusMm : 32) / 1000.0);
      const omegaSlosh2 = (1.841 * CFG.G) / Math.max(0.015, rSurfM);
      const dampSlosh = liqCfg.viscosityDamp * 2.2;

      const axSlosh = omegaSlosh2 * (targetSx - state.sloshX) - dampSlosh * state.sloshVx;
      const azSlosh = omegaSlosh2 * (targetSz - state.sloshZ) - dampSlosh * state.sloshVz;

      state.sloshVx += axSlosh * dtClamp;
      state.sloshVz += azSlosh * dtClamp;
      state.sloshX = Math.max(-3.5, Math.min(3.5, state.sloshX + state.sloshVx * dtClamp));
      state.sloshZ = Math.max(-3.5, Math.min(3.5, state.sloshZ + state.sloshVz * dtClamp));

      const sloshSpeed = Math.hypot(state.sloshVx, state.sloshVz);
      const targetRipple = 0.18 + sea.bft * 0.08 * waveRamp + sloshSpeed * 1.15;
      state.rippleEnergy += (targetRipple - state.rippleEnergy) * Math.min(1, dtClamp * 3.5);

      const curNormalLocal = {
        x: targetNormalLocal.y > 0.08 ? state.sloshX : targetNormalLocal.x,
        y: targetNormalLocal.y > 0.08 ? 1.0 : Math.max(0.05, targetNormalLocal.y),
        z: targetNormalLocal.y > 0.08 ? state.sloshZ : targetNormalLocal.z
      };

      // Löse aktuellen Flüssigkeitszustand mit der momentan noch im Glas befindlichen Menge!
      let solved = LIQ.solveLiquidState(state.currentFluidMl, curNormalLocal);

      // Echtes Auslaufen am Glasrand (bei Überschwappen oder Umkippen des inversen Pendels)
      const activelySpilling =
        state.currentFluidMl > 2.0 &&
        (solved.isSpilling || (state.tippedOver && state.glassTiltWorldDeg > 24));

      if (activelySpilling) {
        const excess = solved.isSpilling
          ? Math.max(8.0, state.currentFluidMl - solved.maxRetainedMl)
          : state.currentFluidMl * 0.45;
        const drainMl = Math.min(state.currentFluidMl, excess * Math.min(0.45, dtClamp * 2.8));
        state.currentFluidMl = Math.max(0, state.currentFluidMl - drainMl);
        state.spilledTotalMl = Math.max(0, params.fillMl - state.currentFluidMl);
        solved = LIQ.solveLiquidState(state.currentFluidMl, curNormalLocal);
      }

      state.liquidState = solved;
      state.spilling = activelySpilling;

      // 3D-Spritztropfen beim Überschwappen
      if (activelySpilling && state.droplets.length < 95 && Math.random() < 0.78) {
        const psi = solved.psiRad;
        const rRim = LIQ.RIM_INNER_RADIUS;
        const localRimPos = new THREE.Vector3(
          rRim * Math.cos(psi),
          dims.yFootSurface + SPEC.bowlRimYMm,
          rRim * Math.sin(psi)
        );
        const pivotInShip = new THREE.Vector3(0, dims.nominalStandPivotHeightMm, 0).applyMatrix4(matShip);
        const rimOffsetWorld = localRimPos.applyMatrix4(matInner);
        const spawnWorld = pivotInShip.add(rimOffsetWorld);

        const outDir = new THREE.Vector3(Math.cos(psi), 0.15, Math.sin(psi))
          .applyMatrix4(matInner)
          .normalize();
        const speed = 220 + Math.random() * 260;

        state.droplets.push({
          x: spawnWorld.x + (Math.random() - 0.5) * 6,
          y: spawnWorld.y + (Math.random() - 0.5) * 4,
          z: spawnWorld.z + (Math.random() - 0.5) * 6,
          vx: outDir.x * speed + (Math.random() - 0.5) * 90,
          vy: outDir.y * speed + 40 + Math.random() * 80,
          vz: outDir.z * speed + (Math.random() - 0.5) * 90,
          life: 1.0
        });
      }

      for (let i = state.droplets.length - 1; i >= 0; i--) {
        const d = state.droplets[i];
        d.vy -= 9810 * 0.18 * dtClamp;
        d.x += d.vx * dtClamp;
        d.y += d.vy * dtClamp;
        d.z += d.vz * dtClamp;
        d.life -= dtClamp * 1.15;
        if (d.life <= 0 || d.y < -120) {
          state.droplets.splice(i, 1);
        }
      }

      return computeSystemProperties(params, cadData, state.liquidState);
    }

    return {
      state: state,
      step: step,
      applyImpulse: applyImpulse,
      setFillMl: setFillMl,
      resetState: resetState,
      computeSystemProperties: computeSystemProperties
    };
  }

  global.PhysicsEngine = {
    createPhysicsEngine: createPhysicsEngine
  };
})(window);
