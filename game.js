/* ==========================================================================
   G1715: CONDUIT BIMETALLIC — Level 1 · Phases 1 & 2 Engine
   Pure HTML5 Canvas + CSS3 + Vanilla JavaScript (Zero external libraries)
   ========================================================================== */

(() => {
  "use strict";

  // --------------------------------------------------------------------------
  // 1. Extensible Architecture Registry (Designed for 5 Levels / 20 Phases)
  // --------------------------------------------------------------------------
  const GAME_META = {
    title: "CONDUIT BIMETALLIC",
    totalLevels: 5,
    phasesPerLevel: 4,
    totalPhases: 20,
    canvasWidth: 1200,
    canvasHeight: 600,
    floorY: 492,
    wallThickness: 48
  };

  // Phase configuration table allows future phases (3..20) to plug in new
  // thermal targets, dual strips, or conduit layouts without altering core loop.
  const PHASE_REGISTRY = {
    "1-1": {
      level: 1,
      phase: 1,
      name: "Substation Introduction",
      subtitle: "",
      implemented: true,
      unlocked: true,
      targetTemp: 75,
      matchMinTemp: 73,
      matchMaxTemp: 77,
      ambientTemp: 24,
      maxTemp: 112,
      minAngle: -15,
      maxAngle: 60,
      startAngle: 0
    },
    "1-2": {
      level: 1,
      phase: 2,
      name: "Basic Bimetallic Bending",
      subtitle: "Phase 2: Basic Bimetallic Bending",
      implemented: true,
      unlocked: true,
      startTemp: 25,
      neutralTemp: 25,
      minTemp: -10,
      maxTemp: 110,
      anglePerDegC: 0.6, // +0.6° per °C above 25°C; negative when cooled below 25°C
      tempAdjustSpeed: 22, // °C per second while holding UP or DOWN arrow
      targetAngle: 30,
      matchMinAngle: 27.5,
      matchMaxAngle: 32.5,
      minAngle: -21,
      maxAngle: 51,
      startAngle: 0
    },
    "1-3": {
      level: 1,
      phase: 3,
      name: "Phase 3 Coming Next",
      subtitle: "",
      implemented: false,
      unlocked: false
    }
  };

  // Tutorial messages keyed by phase so each phase delivers tailored onboarding
  const TUTORIAL_BY_PHASE = {
    "1-1": [
      "Welcome to Conduit Bimetallic!",
      "Your mission is to activate the electrical circuit.",
      "Use A and D to bend the thermal strip.",
      "Watch the temperature meter carefully.",
      "Reach 75°C to unlock the circuit.",
      "Press SPACE to activate the circuit."
    ],
    "1-2": [
      "Phase 2: Basic Bimetallic Bending!",
      "Heating expands copper faster than steel, bending the strip right.",
      "Cooling contracts the strip, bending it in the opposite direction (left).",
      "Press UP ARROW to increase temperature and DOWN ARROW to decrease it.",
      "Bend the strip smoothly to the 30.0° target marker.",
      "When aligned, press SPACE to verify the strip's position!"
    ]
  };

  // --------------------------------------------------------------------------
  // 2. Procedural Web Audio Synthesizer (Zero External Sound Assets Needed)
  // --------------------------------------------------------------------------
  const AudioEngine = {
    ctx: null,

    // Lazily initializes Web Audio context on first user interaction
    ensureContext() {
      if (!state.soundEnabled) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    },

    // Plays a short synthesized tone with frequency sweep and envelope
    playTone(freqStart, freqEnd, duration, type = "sine", gainPeak = 0.08) {
      const audioCtx = this.ensureContext();
      if (!audioCtx || !state.soundEnabled) return;

      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + duration);
    },

    click() {
      this.playTone(540, 720, 0.07, "triangle", 0.06);
    },

    stripTick(angle) {
      // Pitch rises subtly as the bimetallic strip bends positively
      const base = 190 + Math.max(-25, angle) * 4.2;
      this.playTone(base, base + 35, 0.045, "sawtooth", 0.024);
    },

    scan() {
      this.playTone(440, 880, 0.14, "sine", 0.06);
    },

    matchLock() {
      this.playTone(523.25, 783.99, 0.18, "triangle", 0.08);
    },

    errorBuzz() {
      this.playTone(170, 95, 0.24, "sawtooth", 0.09);
    },

    circuitActivate() {
      // Layered power-up chord signaling successful phase completion
      this.playTone(220, 440, 0.35, "triangle", 0.09);
      setTimeout(() => this.playTone(330, 660, 0.4, "sine", 0.08), 80);
      setTimeout(() => this.playTone(523.25, 1046.5, 0.5, "sine", 0.08), 160);
    }
  };

  // --------------------------------------------------------------------------
  // 3. Central Mutable Game State & DOM References
  // --------------------------------------------------------------------------
  let canvas, ctx;
  let animationFrameId = null;
  let lastTimestamp = 0;

  const dom = {};

  // Input state tracks held keys cleanly for smooth frame-rate-independent motion
  const keys = {
    left: false,
    right: false,
    bendCool: false, // A key (Phase 1)
    bendHeat: false, // D key (Phase 1)
    tempUp: false,   // Up Arrow (Phase 2)
    tempDown: false  // Down Arrow (Phase 2)
  };

  // Core simulation state isolated in one object for deterministic restarts
  const state = {
    mode: "START", // START | PLAYING | PAUSED | ACTIVATING | COMPLETED | PHASE3
    previousModeBeforeHowTo: "START",
    activePhaseKey: "1-1",
    completedPhaseKey: "1-1",
    soundEnabled: true,
    elapsedTime: 0,
    phaseTime: 0,
    cumulativeScore: 0,

    // Player character kinematics & animation state (used in Phase 1)
    player: {
      x: 130,
      y: GAME_META.floorY - 86,
      width: 44,
      height: 86,
      vx: 0,
      speed: 270,
      facing: 1,
      walkCycle: 0,
      isMoving: false,
      nearbyStation: null
    },

    // Bimetallic strip & thermal simulation state (shared across Phases 1 & 2)
    stripAngle: 0,
    stripAngularSpeed: 34, // degrees per second when holding A or D in Phase 1
    lastTickAngle: 0,
    currentTemperature: 24,
    wasInMatchRange: false,
    phase2Checks: 0,

    // Circuit / verification & visual feedback state
    circuitActivated: false,
    activationTimer: 0,
    incorrectFlashTimer: 0,
    alertMessage: "",
    alertType: "", // "match" | "error" | ""
    alertTimeout: 0,
    interactToastTimer: 0,
    cameraShake: 0,

    // Tutorial & scoring progress
    tutorialIndex: 0,
    inspectedStations: new Set(),
    scoreBreakdown: {
      precision: 0,
      inspection: 0,
      time: 0,
      total: 0
    },

    // Particle pools for plasma flow, thermal vapor, and activation sparks
    plasmaNodes: [],
    sparks: []
  };

  // Phase 1 substation interactive stations (rendering, proximity & collision)
  const stations = {
    controlPanel: {
      id: "controlPanel",
      label: "Electrical Control Panel",
      x: 175,
      y: GAME_META.floorY - 122,
      width: 112,
      height: 122,
      solid: false
    },
    bimetallicStrip: {
      id: "bimetallicStrip",
      label: "Bimetallic Thermal Strip",
      x: 520,
      y: GAME_META.floorY - 165,
      width: 155,
      height: 165,
      solid: false
    },
    circuitLatch: {
      id: "circuitLatch",
      label: "Circuit Latch",
      x: 885,
      y: GAME_META.floorY - 178,
      width: 132,
      height: 178,
      solid: false
    }
  };

  // Solid boundary colliders keep the player safely inside the substation room
  const wallColliders = [
    { x: 0, y: 0, width: GAME_META.wallThickness, height: GAME_META.canvasHeight },
    { x: GAME_META.canvasWidth - GAME_META.wallThickness, y: 0, width: GAME_META.wallThickness, height: GAME_META.canvasHeight }
  ];

  // --------------------------------------------------------------------------
  // 4. Game Initialization & Event Binding
  // --------------------------------------------------------------------------
  function cacheDomElements() {
    dom.hudGameTitle = document.getElementById("hudGameTitle");
    dom.hudLevel = document.getElementById("hudLevel");
    dom.hudPhase = document.getElementById("hudPhase");
    dom.hudPhaseSubtitle = document.getElementById("hudPhaseSubtitle");
    dom.hudCurrentTemp = document.getElementById("hudCurrentTemp");
    dom.hudTempTrack = document.getElementById("hudTempTrack");
    dom.hudTempTargetZone = document.getElementById("hudTempTargetZone");
    dom.hudTempFill = document.getElementById("hudTempFill");
    dom.hudTempTargetPin = document.getElementById("hudTempTargetPin");
    dom.hudTargetLabel = document.getElementById("hudTargetLabel");
    dom.hudTargetTemp = document.getElementById("hudTargetTemp");
    dom.hudTargetSub = document.getElementById("hudTargetSub");
    dom.hudAngleLabel = document.getElementById("hudAngleLabel");
    dom.hudStripAngle = document.getElementById("hudStripAngle");
    dom.hudAngleSub = document.getElementById("hudAngleSub");
    dom.hudProgressCard = document.getElementById("hudProgressCard");
    dom.hudProgressValue = document.getElementById("hudProgressValue");
    dom.hudProgressFill = document.getElementById("hudProgressFill");
    dom.hudStatusLabel = document.getElementById("hudStatusLabel");
    dom.hudCircuitDot = document.getElementById("hudCircuitDot");
    dom.hudCircuitStatus = document.getElementById("hudCircuitStatus");

    dom.tutorialPanel = document.getElementById("tutorialPanel");
    dom.tutorialStepCounter = document.getElementById("tutorialStepCounter");
    dom.tutorialMessage = document.getElementById("tutorialMessage");
    dom.tutorialDots = document.getElementById("tutorialDots");
    dom.btnTutorialNext = document.getElementById("btnTutorialNext");

    dom.alertBanner = document.getElementById("alertBanner");
    dom.alertBannerText = document.getElementById("alertBannerText");
    dom.interactToast = document.getElementById("interactToast");
    dom.interactToastTitle = document.getElementById("interactToastTitle");
    dom.interactToastBody = document.getElementById("interactToastBody");

    dom.overlayStart = document.getElementById("overlayStart");
    dom.overlayPause = document.getElementById("overlayPause");
    dom.overlayHowTo = document.getElementById("overlayHowTo");
    dom.overlayComplete = document.getElementById("overlayComplete");
    dom.overlayPhase3 = document.getElementById("overlayPhase3");

    dom.btnSoundHud = document.getElementById("btnSoundHud");
    dom.btnHowToHud = document.getElementById("btnHowToHud");
    dom.btnRestartHud = document.getElementById("btnRestartHud");
    dom.btnMainMenuHud = document.getElementById("btnMainMenuHud");
    dom.btnPauseHud = document.getElementById("btnPauseHud");

    dom.btnStartGame = document.getElementById("btnStartGame");
    dom.btnStartPhase2 = document.getElementById("btnStartPhase2");
    dom.btnHowToStart = document.getElementById("btnHowToStart");
    dom.btnSoundStart = document.getElementById("btnSoundStart");

    dom.btnResumeGame = document.getElementById("btnResumeGame");
    dom.btnHowToPause = document.getElementById("btnHowToPause");
    dom.btnSoundPause = document.getElementById("btnSoundPause");
    dom.btnRestartPause = document.getElementById("btnRestartPause");
    dom.btnMainMenuPause = document.getElementById("btnMainMenuPause");
    dom.btnCloseHowTo = document.getElementById("btnCloseHowTo");

    dom.completeEyebrow = document.getElementById("completeEyebrow");
    dom.completeTitle = document.getElementById("completeTitle");
    dom.completeSubtitle = document.getElementById("completeSubtitle");
    dom.scorePrecisionLabel = document.getElementById("scorePrecisionLabel");
    dom.scoreInspectLabel = document.getElementById("scoreInspectLabel");
    dom.scoreTimeLabel = document.getElementById("scoreTimeLabel");
    dom.scorePrecision = document.getElementById("scorePrecision");
    dom.scoreInspect = document.getElementById("scoreInspect");
    dom.scoreTime = document.getElementById("scoreTime");
    dom.scoreTotal = document.getElementById("scoreTotal");
    dom.btnRestartComplete = document.getElementById("btnRestartComplete");
    dom.btnMainMenuComplete = document.getElementById("btnMainMenuComplete");
    dom.btnContinuePhase2 = document.getElementById("btnContinuePhase2");

    dom.phase3CarryScore = document.getElementById("phase3CarryScore");
    dom.btnReplayFromPhase3 = document.getElementById("btnReplayFromPhase3");
    dom.btnMenuFromPhase3 = document.getElementById("btnMenuFromPhase3");

    dom.controlsPhase1 = document.getElementById("controlsPhase1");
    dom.controlsPhase2 = document.getElementById("controlsPhase2");
  }

  // Initializes the game engine, DOM bindings, particle pools, and render loop
  function initGame() {
    canvas = document.getElementById("gameCanvas");
    ctx = canvas.getContext("2d");

    cacheDomElements();
    initPlasmaParticles();
    bindUIEvents();
    bindKeyboardEvents();
    resetPhaseState("1-1");
    setOverlayState("START");
    updateHUD();
    updateTutorialDisplay();

    lastTimestamp = performance.now();
    if (animationFrameId) cancelAnimationFrame(animationFrameId);
    animationFrameId = requestAnimationFrame(gameLoop);
  }

  // Populates animated plasma pulses traveling along the conduit pipeline
  function initPlasmaParticles() {
    state.plasmaNodes = [];
    for (let i = 0; i < 22; i++) {
      state.plasmaNodes.push({
        progress: i / 22,
        speed: 0.14 + (i % 3) * 0.02,
        radius: 3.5 + (i % 4)
      });
    }
  }

  // Resets simulation variables cleanly for whichever phaseKey is active
  function resetPhaseState(phaseKey) {
    const cfg = PHASE_REGISTRY[phaseKey] || PHASE_REGISTRY["1-1"];
    state.activePhaseKey = phaseKey;
    state.phaseTime = 0;

    state.player.x = 120;
    state.player.y = GAME_META.floorY - state.player.height;
    state.player.vx = 0;
    state.player.facing = 1;
    state.player.walkCycle = 0;
    state.player.isMoving = false;
    state.player.nearbyStation = null;

    state.stripAngle = cfg.startAngle || 0;
    state.lastTickAngle = state.stripAngle;
    state.currentTemperature = phaseKey === "1-2" ? cfg.startTemp : cfg.ambientTemp;
    state.wasInMatchRange = false;
    state.phase2Checks = 0;

    state.circuitActivated = false;
    state.activationTimer = 0;
    state.incorrectFlashTimer = 0;
    state.alertMessage = "";
    state.alertType = "";
    state.alertTimeout = 0;
    state.interactToastTimer = 0;
    state.cameraShake = 0;

    state.tutorialIndex = 0;
    state.inspectedStations.clear();
    state.sparks = [];
    state.scoreBreakdown = { precision: 0, inspection: 0, time: 0, total: 0 };

    clearHeldKeys();
    dom.interactToast.classList.add("hidden");
    dom.alertBanner.classList.add("hidden");
    syncPhaseChrome();
  }

  // Updates page title, phase subtitle badge, and on-screen controls legend
  function syncPhaseChrome() {
    const cfg = PHASE_REGISTRY[state.activePhaseKey] || PHASE_REGISTRY["1-1"];
    const isPhase2 = state.activePhaseKey === "1-2";

    document.title = `Conduit Bimetallic — Level ${cfg.level} · Phase ${cfg.phase}`;
    dom.hudPhaseSubtitle.textContent = cfg.subtitle || "";
    dom.hudPhaseSubtitle.classList.toggle("hidden", !cfg.subtitle);

    dom.hudProgressCard.classList.toggle("hidden", !isPhase2);
    dom.controlsPhase1.classList.toggle("hidden", isPhase2);
    dom.controlsPhase2.classList.toggle("hidden", !isPhase2);
  }

  function clearHeldKeys() {
    keys.left = false;
    keys.right = false;
    keys.bendCool = false;
    keys.bendHeat = false;
    keys.tempUp = false;
    keys.tempDown = false;
  }

  // Connects all HUD and menu overlay buttons to their respective actions
  function bindUIEvents() {
    dom.btnStartGame.addEventListener("click", () => {
      AudioEngine.click();
      startPhase("1-1");
    });

    dom.btnStartPhase2.addEventListener("click", () => {
      AudioEngine.click();
      startPhase("1-2");
    });

    dom.btnTutorialNext.addEventListener("click", () => {
      AudioEngine.click();
      advanceTutorialMessage();
    });

    // Sound toggle buttons across HUD, Start, and Pause menus stay synchronized
    [dom.btnSoundHud, dom.btnSoundStart, dom.btnSoundPause].forEach((btn) => {
      btn.addEventListener("click", toggleSound);
    });

    // How to Play buttons remember which state opened the manual
    dom.btnHowToStart.addEventListener("click", () => openHowToPlay("START"));
    dom.btnHowToHud.addEventListener("click", () => openHowToPlay(state.mode));
    dom.btnHowToPause.addEventListener("click", () => openHowToPlay("PAUSED"));
    dom.btnCloseHowTo.addEventListener("click", closeHowToPlay);

    dom.btnPauseHud.addEventListener("click", () => {
      AudioEngine.click();
      togglePause();
    });
    dom.btnResumeGame.addEventListener("click", () => {
      AudioEngine.click();
      resumeGame();
    });

    [dom.btnRestartHud, dom.btnRestartPause, dom.btnRestartComplete].forEach((btn) => {
      btn.addEventListener("click", () => {
        AudioEngine.click();
        restartGame();
      });
    });

    [dom.btnMainMenuHud, dom.btnMainMenuPause, dom.btnMainMenuComplete, dom.btnMenuFromPhase3].forEach((btn) => {
      btn.addEventListener("click", () => {
        AudioEngine.click();
        returnToMainMenu();
      });
    });

    dom.btnContinuePhase2.addEventListener("click", () => {
      AudioEngine.click();
      proceedToNextPhase();
    });

    dom.btnReplayFromPhase3.addEventListener("click", () => {
      AudioEngine.click();
      startPhase("1-2");
    });
  }

  // Handles keyboard inputs cleanly per active phase
  function bindKeyboardEvents() {
    window.addEventListener("keydown", (event) => {
      const code = event.code;

      if (code === "Escape") {
        event.preventDefault();
        if (dom.overlayHowTo.classList.contains("active")) {
          closeHowToPlay();
        } else if (state.mode === "PLAYING" || state.mode === "PAUSED") {
          AudioEngine.click();
          togglePause();
        }
        return;
      }

      if (state.mode !== "PLAYING") return;

      // Phase 1 controls: LEFT/RIGHT move, A/D bend strip, E interact, SPACE latch
      if (state.activePhaseKey === "1-1") {
        if (code === "ArrowLeft") {
          event.preventDefault();
          keys.left = true;
        } else if (code === "ArrowRight") {
          event.preventDefault();
          keys.right = true;
        } else if (code === "KeyA") {
          keys.bendCool = true;
        } else if (code === "KeyD") {
          keys.bendHeat = true;
        } else if (code === "Space") {
          event.preventDefault();
          if (!event.repeat) attemptCircuitActivation();
        } else if (code === "KeyE") {
          if (!event.repeat) interactWithNearbyStation();
        }
        return;
      }

      // Phase 2 controls: UP/DOWN temperature, SPACE verify position
      if (state.activePhaseKey === "1-2") {
        if (code === "ArrowUp") {
          event.preventDefault();
          keys.tempUp = true;
        } else if (code === "ArrowDown") {
          event.preventDefault();
          keys.tempDown = true;
        } else if (code === "Space") {
          event.preventDefault();
          if (!event.repeat) checkPhase2StripPosition();
        }
      }
    });

    window.addEventListener("keyup", (event) => {
      const code = event.code;
      if (code === "ArrowLeft") keys.left = false;
      if (code === "ArrowRight") keys.right = false;
      if (code === "KeyA") keys.bendCool = false;
      if (code === "KeyD") keys.bendHeat = false;
      if (code === "ArrowUp") keys.tempUp = false;
      if (code === "ArrowDown") keys.tempDown = false;
    });

    // Clear held keys if window loses focus so motion never gets stuck
    window.addEventListener("blur", clearHeldKeys);
  }

  // --------------------------------------------------------------------------
  // 5. Menu State Transitions, Main Menu & Restart Functionality
  // --------------------------------------------------------------------------
  function setOverlayState(newMode) {
    state.mode = newMode;
    dom.overlayStart.classList.toggle("active", newMode === "START");
    dom.overlayPause.classList.toggle("active", newMode === "PAUSED");
    dom.overlayComplete.classList.toggle("active", newMode === "COMPLETED");
    dom.overlayPhase3.classList.toggle("active", newMode === "PHASE3");
    dom.overlayHowTo.classList.remove("active");
  }

  // Starts the requested phase ("1-1" or "1-2") cleanly
  function startPhase(phaseKey) {
    resetPhaseState(phaseKey);
    setOverlayState("PLAYING");
    updateHUD();
    updateTutorialDisplay();
    lastTimestamp = performance.now();
  }

  // Preserves startGame name for backward compatibility
  function startGame() {
    startPhase("1-1");
  }

  function returnToMainMenu() {
    const fallbackKey = state.activePhaseKey === "1-3" ? "1-1" : state.activePhaseKey;
    resetPhaseState(fallbackKey);
    setOverlayState("START");
    updateHUD();
    updateTutorialDisplay();
  }

  function togglePause() {
    if (state.mode === "PLAYING") {
      clearHeldKeys();
      setOverlayState("PAUSED");
    } else if (state.mode === "PAUSED") {
      resumeGame();
    }
  }

  function resumeGame() {
    setOverlayState("PLAYING");
    lastTimestamp = performance.now();
  }

  function openHowToPlay(returnMode) {
    AudioEngine.click();
    clearHeldKeys();
    state.previousModeBeforeHowTo = returnMode;
    if (state.mode === "PLAYING") {
      state.mode = "PAUSED";
    }
    dom.overlayStart.classList.remove("active");
    dom.overlayPause.classList.remove("active");
    dom.overlayComplete.classList.remove("active");
    dom.overlayPhase3.classList.remove("active");
    dom.overlayHowTo.classList.add("active");
  }

  function closeHowToPlay() {
    AudioEngine.click();
    dom.overlayHowTo.classList.remove("active");
    setOverlayState(state.previousModeBeforeHowTo || "START");
    lastTimestamp = performance.now();
  }

  function toggleSound() {
    state.soundEnabled = !state.soundEnabled;
    const label = state.soundEnabled ? "Sound: ON" : "Sound: OFF";
    dom.btnSoundHud.textContent = label;
    dom.btnSoundStart.textContent = label;
    dom.btnSoundPause.textContent = label;
    if (state.soundEnabled) AudioEngine.click();
  }

  // Restarts the currently active phase (Phase 1 or Phase 2) cleanly
  function restartGame() {
    const targetPhase = state.activePhaseKey === "1-2" ? "1-2" : "1-1";
    startPhase(targetPhase);
  }

  // --------------------------------------------------------------------------
  // 6. Phase 1 & Phase 2 Gameplay Mechanics
  // --------------------------------------------------------------------------

  // Moves the substation technician horizontally using LEFT / RIGHT arrow keys (Phase 1)
  function updatePlayerMovement(dt) {
    const p = state.player;
    let direction = 0;
    if (keys.left) direction -= 1;
    if (keys.right) direction += 1;

    if (direction !== 0) {
      p.facing = direction;
      p.vx = direction * p.speed;
      p.isMoving = true;
      p.walkCycle += dt * 11;
    } else {
      // Smooth deceleration when keys are released
      p.vx *= Math.pow(0.001, dt);
      if (Math.abs(p.vx) < 4) p.vx = 0;
      p.isMoving = false;
    }

    p.x += p.vx * dt;
  }

  // Phase 1: Bends the bimetallic strip angle directly using A (cool) and D (heat)
  function updateBimetallicStrip(dt) {
    const cfg = PHASE_REGISTRY[state.activePhaseKey];
    let delta = 0;
    if (keys.bendCool) delta -= 1;
    if (keys.bendHeat) delta += 1;

    if (delta !== 0) {
      state.stripAngle += delta * state.stripAngularSpeed * dt;
      state.stripAngle = Math.max(cfg.minAngle, Math.min(cfg.maxAngle, state.stripAngle));

      // Emit subtle mechanical click sound and thermal spark every 3 degrees of bend
      if (Math.abs(state.stripAngle - state.lastTickAngle) >= 3) {
        state.lastTickAngle = state.stripAngle;
        AudioEngine.stripTick(state.stripAngle);
        spawnSparks(592, GAME_META.floorY - 122, 3, "#ff9a3c");
      }
    }
  }

  // Phase 1: Simulates thermal transfer from the plasma conduit based on strip angle
  function simulateTemperature(dt) {
    const cfg = PHASE_REGISTRY[state.activePhaseKey];

    // At 0° -> 24°C, at ~36.4° -> 75°C, at 60° -> 108°C, at -15° -> 14°C.
    const angleRatio = (state.stripAngle - cfg.minAngle) / (cfg.maxAngle - cfg.minAngle);
    const minCoolingTemp = 14;
    const baseEquilibrium = minCoolingTemp + angleRatio * (cfg.maxTemp - minCoolingTemp);

    // Subtle plasma harmonic oscillation (+/- 0.25°C) makes the gauge feel alive
    const harmonicRipple = Math.sin(state.elapsedTime * 2.2) * 0.25;
    const equilibriumTemp = baseEquilibrium + harmonicRipple;

    // Thermal inertia: heats slightly faster than it radiates away
    const rate = equilibriumTemp > state.currentTemperature ? 2.1 : 1.65;
    state.currentTemperature += (equilibriumTemp - state.currentTemperature) * Math.min(1, rate * dt);

    const inMatchRange = isTemperatureMatched();
    if (inMatchRange && !state.wasInMatchRange) {
      AudioEngine.matchLock();
      showAlert("TEMPERATURE MATCHED", "match", 2.2);
    }
    state.wasInMatchRange = inMatchRange;
  }

  // Phase 2: Player controls temperature directly (UP/DOWN); strip bends gradually
  function updatePhase2ThermalBending(dt) {
    const cfg = PHASE_REGISTRY["1-2"];
    let tempDelta = 0;
    if (keys.tempUp) tempDelta += 1;
    if (keys.tempDown) tempDelta -= 1;

    if (tempDelta !== 0) {
      state.currentTemperature += tempDelta * cfg.tempAdjustSpeed * dt;
      state.currentTemperature = Math.max(cfg.minTemp, Math.min(cfg.maxTemp, state.currentTemperature));

      // Emit subtle heating/cooling particles while adjusting temperature
      if (Math.random() < dt * 14) {
        const particleColor = tempDelta > 0 ? "#ff9a3c" : "#00e5ff";
        const spawnX = tempDelta > 0 ? 640 : 560;
        spawnSparks(spawnX, GAME_META.floorY - 125, 1, particleColor);
      }
    }

    // Physical bimetallic deflection: higher temp bends right (+), lower temp bends left (-)
    const targetStripAngle = (state.currentTemperature - cfg.neutralTemp) * cfg.anglePerDegC;
    const clampedTargetAngle = Math.max(cfg.minAngle, Math.min(cfg.maxAngle, targetStripAngle));

    // Smooth gradual easing prevents sudden jumps in bending motion
    state.stripAngle += (clampedTargetAngle - state.stripAngle) * Math.min(1, 5.2 * dt);

    if (Math.abs(state.stripAngle - state.lastTickAngle) >= 2.5) {
      state.lastTickAngle = state.stripAngle;
      AudioEngine.stripTick(state.stripAngle);
    }

    const aligned = isPhase2AngleMatched();
    if (aligned && !state.wasInMatchRange) {
      AudioEngine.matchLock();
      showAlert("TARGET RANGE REACHED — PRESS SPACE", "match", 2.0);
    }
    state.wasInMatchRange = aligned;
  }

  function isTemperatureMatched() {
    const cfg = PHASE_REGISTRY["1-1"];
    return (
      state.currentTemperature >= cfg.matchMinTemp &&
      state.currentTemperature <= cfg.matchMaxTemp
    );
  }

  function isPhase2AngleMatched() {
    const cfg = PHASE_REGISTRY["1-2"];
    return (
      state.stripAngle >= cfg.matchMinAngle &&
      state.stripAngle <= cfg.matchMaxAngle
    );
  }

  // Computes 0–100% calibration progress for Phase 2 HUD progress bar
  function getPhase2ProgressPercent() {
    const cfg = PHASE_REGISTRY["1-2"];
    if (isPhase2AngleMatched()) return 100;
    const maxSpan = 45;
    const dist = Math.abs(state.stripAngle - cfg.targetAngle);
    return Math.round(Math.max(0, Math.min(99, (1 - dist / maxSpan) * 100)));
  }

  // Phase 1 SPACE action: attempts to engage the circuit latch
  function attemptCircuitActivation() {
    if (state.circuitActivated || state.mode !== "PLAYING") return;

    if (isTemperatureMatched()) {
      state.circuitActivated = true;
      state.mode = "ACTIVATING";
      state.activationTimer = 0;
      state.cameraShake = 8;
      AudioEngine.circuitActivate();
      showAlert("TEMPERATURE MATCHED — CIRCUIT ACTIVATED", "match", 3.0);
      spawnSparks(950, GAME_META.floorY - 115, 28, "#00ff88");
      spawnSparks(590, GAME_META.floorY - 120, 16, "#00e5ff");
    } else {
      state.incorrectFlashTimer = 1.4;
      state.cameraShake = 4;
      AudioEngine.errorBuzz();
      showAlert("INCORRECT TEMPERATURE", "error", 2.0);
      spawnSparks(950, GAME_META.floorY - 115, 12, "#ff3b5c");
    }
    updateHUD();
  }

  // Phase 2 SPACE action: checks whether the bent strip matches the target position
  function checkPhase2StripPosition() {
    if (state.circuitActivated || state.mode !== "PLAYING") return;

    const cfg = PHASE_REGISTRY["1-2"];
    state.phase2Checks += 1;

    if (isPhase2AngleMatched()) {
      state.circuitActivated = true;
      state.mode = "ACTIVATING";
      state.activationTimer = 0;
      state.cameraShake = 6;
      AudioEngine.circuitActivate();
      showAlert("SUCCESS", "match", 3.0);

      // Celebration sparks around the aligned central bimetallic strip tip
      const tip = getPhase2StripTip(600, GAME_META.floorY - 48, state.stripAngle);
      spawnSparks(tip.x, tip.y, 32, "#00ff88");
      spawnSparks(600, GAME_META.floorY - 110, 14, "#ffd500");
    } else {
      state.incorrectFlashTimer = 1.3;
      state.cameraShake = 3;
      AudioEngine.errorBuzz();

      const hint =
        state.stripAngle < cfg.matchMinAngle
          ? "NOT ALIGNED — INCREASE TEMP (↑)"
          : "OVERSHOT TARGET — DECREASE TEMP (↓)";
      showAlert(hint, "error", 2.2);
      spawnSparks(600, GAME_META.floorY - 130, 10, "#ff3b5c");
    }
    updateHUD();
  }

  // Phase 1 E key interaction when standing near substation equipment
  function interactWithNearbyStation() {
    const nearby = state.player.nearbyStation;
    if (!nearby) {
      showInteractToast(
        "SUBSTATION SCANNER",
        "Move near the Control Panel, Bimetallic Strip, or Circuit Latch and press E to inspect."
      );
      AudioEngine.scan();
      return;
    }

    AudioEngine.scan();
    state.inspectedStations.add(nearby.id);

    if (nearby.id === "controlPanel") {
      showInteractToast(
        "ELECTRICAL CONTROL PANEL",
        "Substation Bus A online. Required latch calibration: 75°C (Safe window: 73°C–77°C)."
      );
    } else if (nearby.id === "bimetallicStrip") {
      showInteractToast(
        "BIMETALLIC THERMAL STRIP",
        `Current bend: ${state.stripAngle.toFixed(1)}°. Copper/Invar layers flex toward the plasma coil with D.`
      );
    } else if (nearby.id === "circuitLatch") {
      const statusHint = isTemperatureMatched()
        ? "Thermal lock GREEN! Press SPACE now to engage the Circuit Latch."
        : `Latch locked at ${state.currentTemperature.toFixed(1)}°C. Adjust strip to 73°C–77°C first.`;
      showInteractToast("CIRCUIT LATCH BREAKER", statusHint);
    }
  }

  function showAlert(message, type, durationSeconds) {
    state.alertMessage = message;
    state.alertType = type;
    state.alertTimeout = durationSeconds;
    dom.alertBannerText.textContent = message;
    dom.alertBanner.className = `alert-banner ${type}`;
  }

  function showInteractToast(title, body) {
    dom.interactToastTitle.textContent = title;
    dom.interactToastBody.textContent = body;
    dom.interactToast.classList.remove("hidden");
    state.interactToastTimer = 4.2;
  }

  // --------------------------------------------------------------------------
  // 7. Collision Detection & Proximity Triggers (Phase 1 Room Bounds)
  // --------------------------------------------------------------------------

  // Standard AABB intersection helper reusable across future levels and hazards
  function rectIntersects(a, b) {
    return (
      a.x < b.x + b.width &&
      a.x + a.width > b.x &&
      a.y < b.y + b.height &&
      a.y + a.height > b.y
    );
  }

  // Resolves wall collisions and detects which station the player can interact with
  function checkCollisions() {
    const p = state.player;

    for (const wall of wallColliders) {
      if (rectIntersects(p, wall)) {
        if (p.x + p.width / 2 < wall.x + wall.width / 2) {
          p.x = wall.x - p.width;
        } else {
          p.x = wall.x + wall.width;
        }
        p.vx = 0;
      }
    }

    if (p.y + p.height > GAME_META.floorY) {
      p.y = GAME_META.floorY - p.height;
    }

    p.nearbyStation = null;
    const expandedPlayerBox = {
      x: p.x - 16,
      y: p.y,
      width: p.width + 32,
      height: p.height
    };

    for (const key of Object.keys(stations)) {
      const st = stations[key];
      if (rectIntersects(expandedPlayerBox, st)) {
        p.nearbyStation = st;
        break;
      }
    }
  }

  // --------------------------------------------------------------------------
  // 8. Tutorial Messages & HUD Synchronization (Phase-Aware)
  // --------------------------------------------------------------------------
  function updateTutorialDisplay() {
    const messages = TUTORIAL_BY_PHASE[state.activePhaseKey] || TUTORIAL_BY_PHASE["1-1"];
    const idx = Math.min(state.tutorialIndex, messages.length - 1);
    const total = messages.length;

    dom.tutorialMessage.textContent = messages[idx];
    dom.tutorialStepCounter.textContent = `${idx + 1} / ${total}`;

    dom.tutorialDots.innerHTML = "";
    for (let i = 0; i < total; i++) {
      const dot = document.createElement("span");
      dot.className = "tutorial-dot";
      if (i < idx) dot.classList.add("completed");
      if (i === idx) dot.classList.add("active");
      dom.tutorialDots.appendChild(dot);
    }

    dom.btnTutorialNext.textContent = idx === total - 1 ? "RESTART TIPS" : "NEXT";
  }

  function advanceTutorialMessage() {
    const messages = TUTORIAL_BY_PHASE[state.activePhaseKey] || TUTORIAL_BY_PHASE["1-1"];
    if (state.tutorialIndex < messages.length - 1) {
      state.tutorialIndex += 1;
    } else {
      state.tutorialIndex = 0;
    }
    updateTutorialDisplay();
  }

  // Updates all DOM HUD readouts, meters, progress bar, and status indicator
  function updateHUD() {
    const isPhase2 = state.activePhaseKey === "1-2";
    const cfg = PHASE_REGISTRY[state.activePhaseKey] || PHASE_REGISTRY["1-1"];
    const temp = state.currentTemperature;

    dom.hudGameTitle.textContent = GAME_META.title;
    dom.hudLevel.textContent = `LEVEL ${cfg.level}`;
    dom.hudPhase.textContent = `PHASE ${cfg.phase}`;
    dom.hudCurrentTemp.textContent = `${temp.toFixed(1)}°C`;
    dom.hudStripAngle.textContent = `${state.stripAngle.toFixed(1)}°`;

    if (isPhase2) {
      updatePhase2HUD(cfg, temp);
    } else {
      updatePhase1HUD(cfg, temp);
    }
  }

  function updatePhase1HUD(cfg, temp) {
    const matched = isTemperatureMatched();

    dom.hudTempTargetZone.style.display = "block";
    dom.hudTempTargetPin.style.display = "block";
    dom.hudTargetLabel.textContent = "TARGET TEMP";
    dom.hudTargetTemp.textContent = `${cfg.targetTemp}°C`;
    dom.hudTargetSub.textContent = "Range 73–77°C";
    dom.hudAngleLabel.textContent = "STRIP ANGLE";
    dom.hudAngleSub.textContent = "Bend A / D";
    dom.hudStatusLabel.textContent = "CIRCUIT STATUS";

    const percent = Math.max(0, Math.min(100, (temp / 120) * 100));
    dom.hudTempFill.style.width = `${percent.toFixed(1)}%`;

    dom.hudCurrentTemp.className = "telemetry-value";
    if (matched) {
      dom.hudCurrentTemp.classList.add("temp-match");
    } else if (temp > cfg.matchMaxTemp) {
      dom.hudCurrentTemp.classList.add("temp-over");
    } else if (temp >= 50) {
      dom.hudCurrentTemp.classList.add("temp-warm");
    } else {
      dom.hudCurrentTemp.classList.add("temp-cool");
    }

    dom.hudCircuitDot.className = "status-dot";
    dom.hudCircuitStatus.className = "telemetry-value";

    if (state.circuitActivated) {
      dom.hudCircuitDot.classList.add("status-matched");
      dom.hudCircuitStatus.classList.add("status-text-matched");
      dom.hudCircuitStatus.textContent = "ACTIVATED";
    } else if (state.incorrectFlashTimer > 0) {
      dom.hudCircuitDot.classList.add("status-error");
      dom.hudCircuitStatus.classList.add("status-text-error");
      dom.hudCircuitStatus.textContent = "INCORRECT TEMPERATURE";
    } else if (matched) {
      dom.hudCircuitDot.classList.add("status-matched");
      dom.hudCircuitStatus.classList.add("status-text-matched");
      dom.hudCircuitStatus.textContent = "TEMPERATURE MATCHED";
    } else {
      dom.hudCircuitDot.classList.add("status-locked");
      dom.hudCircuitStatus.classList.add("status-text-locked");
      dom.hudCircuitStatus.textContent = "LOCKED";
    }
  }

  function updatePhase2HUD(cfg, temp) {
    const matched = isPhase2AngleMatched();
    const progressPct = getPhase2ProgressPercent();

    // Scale temperature bar cleanly from minTemp (-10°C) to maxTemp (110°C)
    dom.hudTempTargetZone.style.display = "none";
    dom.hudTempTargetPin.style.display = "none";
    const tempPct = Math.max(0, Math.min(100, ((temp - cfg.minTemp) / (cfg.maxTemp - cfg.minTemp)) * 100));
    dom.hudTempFill.style.width = `${tempPct.toFixed(1)}%`;

    dom.hudCurrentTemp.className = "telemetry-value";
    if (matched) {
      dom.hudCurrentTemp.classList.add("temp-match");
    } else if (temp > 82) {
      dom.hudCurrentTemp.classList.add("temp-over");
    } else if (temp >= 40) {
      dom.hudCurrentTemp.classList.add("temp-warm");
    } else {
      dom.hudCurrentTemp.classList.add("temp-cool");
    }

    dom.hudTargetLabel.textContent = "TARGET ANGLE";
    dom.hudTargetTemp.textContent = `${cfg.targetAngle.toFixed(1)}°`;
    dom.hudTargetSub.textContent = `Range ${cfg.matchMinAngle}°–${cfg.matchMaxAngle}°`;
    dom.hudAngleLabel.textContent = "BEND ANGLE";
    dom.hudAngleSub.textContent = "Temp ↑ / ↓";
    dom.hudStatusLabel.textContent = "STRIP STATUS";

    dom.hudProgressValue.textContent = `${progressPct}%`;
    dom.hudProgressFill.style.width = `${progressPct}%`;

    dom.hudCircuitDot.className = "status-dot";
    dom.hudCircuitStatus.className = "telemetry-value";

    if (state.circuitActivated) {
      dom.hudCircuitDot.classList.add("status-matched");
      dom.hudCircuitStatus.classList.add("status-text-matched");
      dom.hudCircuitStatus.textContent = "SUCCESS";
    } else if (state.incorrectFlashTimer > 0) {
      dom.hudCircuitDot.classList.add("status-error");
      dom.hudCircuitStatus.classList.add("status-text-error");
      dom.hudCircuitStatus.textContent = "NOT ALIGNED";
    } else if (matched) {
      dom.hudCircuitDot.classList.add("status-matched");
      dom.hudCircuitStatus.classList.add("status-text-matched");
      dom.hudCircuitStatus.textContent = "READY (SPACE)";
    } else {
      dom.hudCircuitDot.classList.add("status-locked");
      dom.hudCircuitStatus.classList.add("status-text-locked");
      dom.hudCircuitStatus.textContent = "ADJUSTING";
    }
  }

  // --------------------------------------------------------------------------
  // 9. Phase Completion & Next-Phase Transitions (Phase 1 -> 2 -> 3)
  // --------------------------------------------------------------------------
  function completePhase() {
    const isPhase2 = state.activePhaseKey === "1-2";
    const cfg = PHASE_REGISTRY[state.activePhaseKey];
    state.completedPhaseKey = state.activePhaseKey;

    if (isPhase2) {
      const angleDeviation = Math.abs(state.stripAngle - cfg.targetAngle);
      const precisionBonus = Math.round(Math.max(500, 1000 - angleDeviation * 140));
      const calibrationBonus = state.phase2Checks <= 1 ? 300 : Math.max(100, 300 - (state.phase2Checks - 1) * 60);
      const timeBonus = Math.round(Math.max(150, 600 - state.phaseTime * 7));
      const totalScore = precisionBonus + calibrationBonus + timeBonus;

      state.scoreBreakdown = {
        precision: precisionBonus,
        inspection: calibrationBonus,
        time: timeBonus,
        total: totalScore
      };
      state.cumulativeScore += totalScore;

      dom.completeEyebrow.textContent = "CALIBRATION SUCCESS · STRIP ALIGNED";
      dom.completeTitle.textContent = "PHASE 2 COMPLETED";
      dom.completeSubtitle.textContent = "Bimetallic strip bent smoothly to the target angle and verified!";
      dom.scorePrecisionLabel.textContent = "Bending Precision Bonus";
      dom.scoreInspectLabel.textContent = "First-Try Calibration Bonus";
      dom.scoreTimeLabel.textContent = "Time Efficiency Bonus";
      dom.btnContinuePhase2.textContent = "CONTINUE TO PHASE 3";
    } else {
      const deviation = Math.abs(state.currentTemperature - cfg.targetTemp);
      const precisionBonus = Math.round(Math.max(400, 1000 - deviation * 150));
      const inspectionBonus = state.inspectedStations.size * 150;
      const timeBonus = Math.round(Math.max(100, 600 - state.phaseTime * 8));
      const totalScore = precisionBonus + inspectionBonus + timeBonus;

      state.scoreBreakdown = {
        precision: precisionBonus,
        inspection: inspectionBonus,
        time: timeBonus,
        total: totalScore
      };
      state.cumulativeScore += totalScore;

      dom.completeEyebrow.textContent = "CIRCUIT ONLINE · SUBSTATION STABILIZED";
      dom.completeTitle.textContent = "PHASE 1 COMPLETED";
      dom.completeSubtitle.textContent = "Plasma conduit synchronized and circuit latch engaged cleanly.";
      dom.scorePrecisionLabel.textContent = "Thermal Precision Bonus";
      dom.scoreInspectLabel.textContent = "Substation Inspection Bonus";
      dom.scoreTimeLabel.textContent = "Time Efficiency Bonus";
      dom.btnContinuePhase2.textContent = "CONTINUE TO PHASE 2";
    }

    dom.scorePrecision.textContent = `+${state.scoreBreakdown.precision}`;
    dom.scoreInspect.textContent = `+${state.scoreBreakdown.inspection}`;
    dom.scoreTime.textContent = `+${state.scoreBreakdown.time}`;
    dom.scoreTotal.textContent = `${state.scoreBreakdown.total}`;

    setOverlayState("COMPLETED");
  }

  // Advances cleanly: Phase 1 -> launches Phase 2; Phase 2 -> unlocks Phase 3 placeholder
  function proceedToNextPhase() {
    if (state.completedPhaseKey === "1-1") {
      startPhase("1-2");
    } else {
      PHASE_REGISTRY["1-3"].unlocked = true;
      state.activePhaseKey = "1-3";
      dom.hudLevel.textContent = "LEVEL 1";
      dom.hudPhase.textContent = "PHASE 3";
      dom.hudPhaseSubtitle.textContent = "Phase 3: Unlocked";
      dom.hudPhaseSubtitle.classList.remove("hidden");
      dom.phase3CarryScore.textContent = `${state.cumulativeScore}`;
      setOverlayState("PHASE3");
    }
  }

  // --------------------------------------------------------------------------
  // 10. Particles & Main Simulation Loop
  // --------------------------------------------------------------------------
  function spawnSparks(x, y, count, color) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 55 + Math.random() * 190;
      state.sparks.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 40,
        life: 0.35 + Math.random() * 0.45,
        maxLife: 0.8,
        size: 2 + Math.random() * 2.5,
        color
      });
    }
  }

  function updateParticles(dt) {
    const flowBoost = state.circuitActivated ? 2.4 : 1 + Math.max(0, state.stripAngle) / 70;
    for (const node of state.plasmaNodes) {
      node.progress = (node.progress + node.speed * flowBoost * dt) % 1;
    }

    // Ambient thermal sparks in Phase 1 when heated
    if (
      state.activePhaseKey === "1-1" &&
      state.mode === "PLAYING" &&
      state.currentTemperature > 60 &&
      Math.random() < dt * 7
    ) {
      const sparkColor = isTemperatureMatched() ? "#00ff88" : "#ff9a3c";
      spawnSparks(595 + (Math.random() - 0.5) * 26, GAME_META.floorY - 115, 1, sparkColor);
    }

    for (let i = state.sparks.length - 1; i >= 0; i--) {
      const s = state.sparks[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 320 * dt;
      s.life -= dt;
      if (s.life <= 0) {
        state.sparks.splice(i, 1);
      }
    }
  }

  function updateTimers(dt) {
    if (state.incorrectFlashTimer > 0) {
      state.incorrectFlashTimer = Math.max(0, state.incorrectFlashTimer - dt);
    }

    if (state.alertTimeout > 0) {
      state.alertTimeout -= dt;
      if (state.alertTimeout <= 0) {
        dom.alertBanner.classList.add("hidden");
      }
    }

    if (state.interactToastTimer > 0) {
      state.interactToastTimer -= dt;
      if (state.interactToastTimer <= 0) {
        dom.interactToast.classList.add("hidden");
      }
    }

    if (state.cameraShake > 0) {
      state.cameraShake = Math.max(0, state.cameraShake - dt * 18);
    }
  }

  function gameLoop(timestamp) {
    const rawDt = (timestamp - lastTimestamp) / 1000;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    lastTimestamp = timestamp;
    state.elapsedTime += dt;

    if (state.mode === "PLAYING") {
      state.phaseTime += dt;
      if (state.activePhaseKey === "1-2") {
        updatePhase2ThermalBending(dt);
      } else {
        updatePlayerMovement(dt);
        checkCollisions();
        updateBimetallicStrip(dt);
        simulateTemperature(dt);
      }
      updateParticles(dt);
      updateTimers(dt);
      updateHUD();
    } else if (state.mode === "ACTIVATING") {
      state.activationTimer += dt;
      updateParticles(dt);
      updateTimers(dt);
      if (Math.random() < dt * 20) {
        const sparkX = state.activePhaseKey === "1-2" ? 660 : 950;
        const sparkY = state.activePhaseKey === "1-2" ? 310 : GAME_META.floorY - 125;
        spawnSparks(sparkX + (Math.random() - 0.5) * 40, sparkY, 2, "#00ff88");
      }
      if (state.activationTimer >= 1.65) {
        completePhase();
      }
      updateHUD();
    } else {
      updateParticles(dt * 0.65);
    }

    renderScene();
    animationFrameId = requestAnimationFrame(gameLoop);
  }

  // --------------------------------------------------------------------------
  // 11. 2D Industrial Canvas Renderer (Phase 1 & Phase 2 Environments)
  // --------------------------------------------------------------------------
  function renderScene() {
    const W = GAME_META.canvasWidth;
    const H = GAME_META.canvasHeight;

    ctx.save();
    if (state.cameraShake > 0) {
      const dx = (Math.random() - 0.5) * state.cameraShake;
      const dy = (Math.random() - 0.5) * state.cameraShake;
      ctx.translate(dx, dy);
    }

    if (state.activePhaseKey === "1-2") {
      drawPhase2Scene(W, H);
    } else {
      drawSubstationBackground(W, H);
      drawMetalWallsAndFloor(W, H);
      drawPlasmaConduitNetwork();
      drawWallTemperaturePanel();
      drawControlPanelStation();
      drawBimetallicStripAssembly();
      drawCircuitLatchAssembly();
      drawPlayerCharacter();
      drawSparks();
      drawProximityPrompt();
    }

    ctx.restore();
  }

  // Computes curved bimetallic tip coordinates for Phase 2 central calibration rig
  function getPhase2StripTip(baseX, baseY, angleDeg) {
    const length = 188;
    const rad = (angleDeg * Math.PI) / 180;
    return {
      x: baseX + Math.sin(rad) * length,
      y: baseY - Math.cos(rad) * length
    };
  }

  // Renders Phase 2's dedicated Calibration Bay 02 industrial puzzle room
  function drawPhase2Scene(W, H) {
    drawSubstationBackground(W, H);
    drawMetalWallsAndFloor(W, H);

    const cfg = PHASE_REGISTRY["1-2"];
    const centerX = 600;
    const baseY = GAME_META.floorY - 58;
    const matched = isPhase2AngleMatched();
    const active = state.circuitActivated;

    // 1. Cryo-Cooling (Left) & Thermal-Heating (Right) manifold pipes feeding center rig
    drawPhase2ManifoldPipes(centerX, baseY, matched, active);

    // 2. Central Calibration Pedestal
    ctx.fillStyle = "#16243b";
    ctx.fillRect(centerX - 110, GAME_META.floorY - 58, 220, 58);
    ctx.strokeStyle = "#35517a";
    ctx.lineWidth = 2;
    ctx.strokeRect(centerX - 110, GAME_META.floorY - 58, 220, 58);

    ctx.fillStyle = "#8ea5c8";
    ctx.font = "bold 11px Consolas, monospace";
    ctx.fillText("CENTRAL CALIBRATION RIG · BAY 02", centerX - 104, GAME_META.floorY - 22);

    // 3. Large Protractor Dial & Target Sector Arc behind the central strip
    const dialRadius = 212;
    ctx.save();
    ctx.strokeStyle = "rgba(0, 229, 255, 0.22)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(centerX, baseY, dialRadius, -Math.PI * 0.78, -Math.PI * 0.22);
    ctx.stroke();

    // Target angular sector wedge (27.5° to 32.5° measured clockwise from vertical -PI/2)
    const startRad = -Math.PI / 2 + (cfg.matchMinAngle * Math.PI) / 180;
    const endRad = -Math.PI / 2 + (cfg.matchMaxAngle * Math.PI) / 180;
    ctx.fillStyle = matched || active ? "rgba(0, 255, 136, 0.22)" : "rgba(0, 255, 136, 0.11)";
    ctx.beginPath();
    ctx.moveTo(centerX, baseY);
    ctx.arc(centerX, baseY, dialRadius, startRad, endRad);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "#00ff88";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(centerX, baseY, dialRadius, startRad, endRad);
    ctx.stroke();

    // Degree tick marks (-30° to +50°)
    for (let deg = -30; deg <= 50; deg += 10) {
      const a = -Math.PI / 2 + (deg * Math.PI) / 180;
      const r1 = dialRadius - 10;
      const r2 = dialRadius + 6;
      ctx.strokeStyle = deg === 0 ? "#00e5ff" : deg === 30 ? "#00ff88" : "#3a5680";
      ctx.lineWidth = deg === 0 || deg === 30 ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.moveTo(centerX + Math.cos(a) * r1, baseY + Math.sin(a) * r1);
      ctx.lineTo(centerX + Math.cos(a) * r2, baseY + Math.sin(a) * r2);
      ctx.stroke();
    }
    ctx.restore();

    // 4. Visual Target Position Silhouette & Reticle at 30.0°
    const targetTip = getPhase2StripTip(centerX, baseY, cfg.targetAngle);
    const targetCtrl = getPhase2StripTip(centerX, baseY, cfg.targetAngle * 0.42);
    const targetCtrlX = centerX + (targetCtrl.x - centerX) * 0.55;
    const targetCtrlY = baseY - (baseY - targetCtrl.y) * 0.55;

    ctx.save();
    ctx.setLineDash([7, 6]);
    ctx.strokeStyle = matched || active ? "#00ff88" : "rgba(0, 255, 136, 0.65)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(centerX, baseY);
    ctx.quadraticCurveTo(targetCtrlX, targetCtrlY, targetTip.x, targetTip.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Pulsing target lock ring at target tip
    const pulse = 13 + Math.sin(state.elapsedTime * 5) * 2.5;
    ctx.strokeStyle = matched || active ? "#00ff88" : "#ffd500";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(targetTip.x, targetTip.y, pulse, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#00ff88";
    ctx.font = "bold 12px Consolas, monospace";
    ctx.fillText(`TARGET: ${cfg.targetAngle.toFixed(1)}°`, targetTip.x + 20, targetTip.y - 4);
    ctx.restore();

    // 5. Central Bending Bimetallic Strip (Copper/Orange left + Invar/Blue right)
    const tip = getPhase2StripTip(centerX, baseY, state.stripAngle);
    const mid = getPhase2StripTip(centerX, baseY, state.stripAngle * 0.4);
    const ctrlX = centerX + (mid.x - centerX) * 0.55;
    const ctrlY = baseY - (baseY - mid.y) * 0.55;

    ctx.save();
    ctx.lineCap = "round";

    // High-expansion copper layer
    ctx.strokeStyle = "#ff9a3c";
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(centerX - 4, baseY);
    ctx.quadraticCurveTo(ctrlX - 4, ctrlY, tip.x - 4, tip.y);
    ctx.stroke();

    // Low-expansion invar/steel layer
    ctx.strokeStyle = "#8ec5ff";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(centerX + 4, baseY);
    ctx.quadraticCurveTo(ctrlX + 4, ctrlY, tip.x + 4, tip.y);
    ctx.stroke();

    // Live glowing sensor head at strip tip
    const tipColor = active || matched ? "#00ff88" : state.currentTemperature < 25 ? "#00e5ff" : "#ffd500";
    ctx.shadowColor = tipColor;
    ctx.shadowBlur = 16;
    ctx.fillStyle = tipColor;
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Laser alignment arc when inside target range or activated
    if (matched || active) {
      drawLightningArc(tip.x, tip.y, targetTip.x, targetTip.y, "#00ff88");
    }

    // Clamp chuck over strip base
    ctx.fillStyle = "#2b4266";
    ctx.fillRect(centerX - 24, baseY - 14, 48, 24);
    ctx.strokeStyle = "#5b80b8";
    ctx.lineWidth = 2;
    ctx.strokeRect(centerX - 24, baseY - 14, 48, 24);

    // 6. Left Temperature Indicator Column & Right Bending Telemetry Display
    drawPhase2TemperatureIndicator(cfg);
    drawPhase2AnglePanel(cfg, matched, active);

    // 7. Sparks & Vapor Particles
    drawSparks();
  }

  function drawPhase2ManifoldPipes(centerX, baseY, matched, active) {
    // Left cooling manifold (icy neon blue)
    ctx.save();
    ctx.lineWidth = 14;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#182942";
    ctx.beginPath();
    ctx.moveTo(180, 140);
    ctx.lineTo(440, 140);
    ctx.lineTo(centerX - 75, baseY + 20);
    ctx.stroke();

    ctx.strokeStyle = state.currentTemperature < 25 ? "#00e5ff" : "rgba(0, 229, 255, 0.35)";
    ctx.lineWidth = 4;
    ctx.stroke();

    // Right heating manifold (warm neon orange -> green when locked)
    ctx.strokeStyle = "#182942";
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(1020, 140);
    ctx.lineTo(760, 140);
    ctx.lineTo(centerX + 75, baseY + 20);
    ctx.stroke();

    ctx.strokeStyle = active || matched ? "#00ff88" : state.currentTemperature > 25 ? "#ff7b00" : "rgba(255, 123, 0, 0.35)";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();
  }

  function drawPhase2TemperatureIndicator(cfg) {
    const x = 110;
    const y = 175;
    const w = 185;
    const h = 275;

    ctx.fillStyle = "#0b1322";
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "#2b4469";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x, y, w, h);

    ctx.fillStyle = "#8ea5c8";
    ctx.font = "bold 11px Consolas, monospace";
    ctx.fillText("THERMAL INDICATOR", x + 16, y + 24);

    // Digital temp readout
    const tempColor =
      isPhase2AngleMatched() ? "#00ff88" : state.currentTemperature < 25 ? "#00e5ff" : "#ff9a3c";
    ctx.fillStyle = tempColor;
    ctx.font = "bold 28px Consolas, monospace";
    ctx.fillText(`${state.currentTemperature.toFixed(1)}°C`, x + 16, y + 60);

    // Vertical thermometer bar (-10°C to 110°C)
    const gx = x + 28;
    const gy = y + 84;
    const gh = 165;
    ctx.fillStyle = "#121f36";
    ctx.fillRect(gx, gy, 24, gh);
    ctx.strokeStyle = "#334f7a";
    ctx.strokeRect(gx, gy, 24, gh);

    const ratio = Math.max(0, Math.min(1, (state.currentTemperature - cfg.minTemp) / (cfg.maxTemp - cfg.minTemp)));
    const fillH = gh * ratio;
    const grad = ctx.createLinearGradient(0, gy + gh, 0, gy);
    grad.addColorStop(0, "#00e5ff");
    grad.addColorStop(0.55, "#ff7b00");
    grad.addColorStop(1, "#ff3b5c");
    ctx.fillStyle = grad;
    ctx.fillRect(gx + 3, gy + gh - fillH, 18, fillH);

    // Neutral (25°C) and Target-Temp (75°C) tick labels
    const neutralY = gy + gh * (1 - (25 - cfg.minTemp) / (cfg.maxTemp - cfg.minTemp));
    const targetY = gy + gh * (1 - (75 - cfg.minTemp) / (cfg.maxTemp - cfg.minTemp));

    ctx.strokeStyle = "#00e5ff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(gx - 5, neutralY);
    ctx.lineTo(gx + 29, neutralY);
    ctx.stroke();

    ctx.strokeStyle = "#00ff88";
    ctx.beginPath();
    ctx.moveTo(gx - 5, targetY);
    ctx.lineTo(gx + 29, targetY);
    ctx.stroke();

    ctx.fillStyle = "#8ea5c8";
    ctx.font = "bold 11px Consolas, monospace";
    ctx.fillText("110°C MAX", gx + 36, gy + 10);
    ctx.fillStyle = "#00ff88";
    ctx.fillText("75°C (30°)", gx + 36, targetY + 4);
    ctx.fillStyle = "#00e5ff";
    ctx.fillText("25°C (0°)", gx + 36, neutralY + 4);
    ctx.fillStyle = "#8ea5c8";
    ctx.fillText("-10°C COOL", gx + 36, gy + gh);
  }

  function drawPhase2AnglePanel(cfg, matched, active) {
    const x = 900;
    const y = 175;
    const w = 195;
    const h = 210;

    ctx.fillStyle = "#0b1322";
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = active || matched ? "#00ff88" : state.incorrectFlashTimer > 0 ? "#ff3b5c" : "#2b4469";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x, y, w, h);

    ctx.fillStyle = "#8ea5c8";
    ctx.font = "bold 11px Consolas, monospace";
    ctx.fillText("BENDING TELEMETRY", x + 16, y + 24);

    ctx.fillStyle = active || matched ? "#00ff88" : "#00e5ff";
    ctx.font = "bold 28px Consolas, monospace";
    ctx.fillText(`${state.stripAngle.toFixed(1)}°`, x + 16, y + 60);

    ctx.fillStyle = "#ffd500";
    ctx.font = "bold 12px Consolas, monospace";
    ctx.fillText(`TARGET: ${cfg.targetAngle.toFixed(1)}°`, x + 16, y + 88);
    ctx.fillStyle = "#8ea5c8";
    ctx.fillText(`SAFE: ${cfg.matchMinAngle}°–${cfg.matchMaxAngle}°`, x + 16, y + 108);

    const pct = getPhase2ProgressPercent();
    ctx.fillStyle = "#e8f1ff";
    ctx.fillText(`PROGRESS: ${pct}%`, x + 16, y + 138);

    // Status pill inside world panel
    const statusColor = active || matched ? "#00ff88" : state.incorrectFlashTimer > 0 ? "#ff3b5c" : "#ff9a3c";
    const statusText = active
      ? "SUCCESS!"
      : state.incorrectFlashTimer > 0
        ? "ADJUST TEMP"
        : matched
          ? "PRESS SPACE"
          : "BEND STRIP";
    ctx.fillStyle = "#101b2e";
    ctx.fillRect(x + 16, y + 156, w - 32, 34);
    ctx.strokeStyle = statusColor;
    ctx.strokeRect(x + 16, y + 156, w - 32, 34);
    ctx.fillStyle = statusColor;
    ctx.fillText(statusText, x + 28, y + 177);
  }

  function drawSubstationBackground(W, H) {
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, "#070c16");
    bgGrad.addColorStop(0.65, "#0d1626");
    bgGrad.addColorStop(1, "#09101c");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle blueprint technical grid
    ctx.strokeStyle = "rgba(0, 229, 255, 0.045)";
    ctx.lineWidth = 1;
    for (let x = 48; x < W - 48; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 40);
      ctx.lineTo(x, GAME_META.floorY);
      ctx.stroke();
    }
    for (let y = 60; y < GAME_META.floorY; y += 48) {
      ctx.beginPath();
      ctx.moveTo(48, y);
      ctx.lineTo(W - 48, y);
      ctx.stroke();
    }

    // Structural vertical steel support columns
    const pillarXs = [140, 415, 760, 1045];
    for (const px of pillarXs) {
      ctx.fillStyle = "#101b2e";
      ctx.fillRect(px, 40, 28, GAME_META.floorY - 40);
      ctx.strokeStyle = "#1d2f4d";
      ctx.strokeRect(px, 40, 28, GAME_META.floorY - 40);

      const glow = ctx.createRadialGradient(px + 14, 52, 4, px + 14, 95, 130);
      glow.addColorStop(0, "rgba(0, 229, 255, 0.14)");
      glow.addColorStop(1, "rgba(0, 229, 255, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(px - 110, 40, 248, 220);

      ctx.fillStyle = "#00e5ff";
      ctx.fillRect(px - 4, 42, 36, 4);
    }

    if (state.activePhaseKey === "1-1") {
      drawWallVent(320, 175, 72, 92);
      drawWallVent(795, 175, 72, 92);
    }

    ctx.fillStyle = "#121e33";
    ctx.fillRect(0, 0, W, 42);
    ctx.strokeStyle = "#294063";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 42);
    ctx.lineTo(W, 42);
    ctx.stroke();
  }

  function drawWallVent(x, y, w, h) {
    ctx.fillStyle = "#0a111d";
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "#223552";
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    for (let ly = y + 12; ly < y + h - 8; ly += 12) {
      ctx.fillStyle = "#182740";
      ctx.fillRect(x + 8, ly, w - 16, 5);
    }
  }

  function drawMetalWallsAndFloor(W, H) {
    const wt = GAME_META.wallThickness;
    const fy = GAME_META.floorY;

    for (const wx of [0, W - wt]) {
      const wallGrad = ctx.createLinearGradient(wx, 0, wx + wt, 0);
      wallGrad.addColorStop(0, "#152236");
      wallGrad.addColorStop(0.5, "#1f304b");
      wallGrad.addColorStop(1, "#101a2a");
      ctx.fillStyle = wallGrad;
      ctx.fillRect(wx, 0, wt, H);

      ctx.save();
      ctx.beginPath();
      ctx.rect(wx, fy - 76, wt, 76);
      ctx.clip();
      ctx.fillStyle = "#182232";
      ctx.fillRect(wx, fy - 76, wt, 76);
      ctx.fillStyle = "#ffd500";
      for (let sy = fy - 90; sy < fy + 30; sy += 20) {
        ctx.beginPath();
        ctx.moveTo(wx, sy);
        ctx.lineTo(wx + wt, sy + 14);
        ctx.lineTo(wx + wt, sy + 24);
        ctx.lineTo(wx, sy + 10);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    const floorGrad = ctx.createLinearGradient(0, fy, 0, H);
    floorGrad.addColorStop(0, "#1d2c44");
    floorGrad.addColorStop(0.15, "#131e31");
    floorGrad.addColorStop(1, "#090f1a");
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, fy, W, H - fy);

    ctx.fillStyle = state.circuitActivated ? "#00ff88" : "#00e5ff";
    ctx.fillRect(wt, fy, W - wt * 2, 2);

    ctx.strokeStyle = "#253958";
    ctx.lineWidth = 1.5;
    for (let x = wt; x < W - wt; x += 96) {
      ctx.beginPath();
      ctx.moveTo(x, fy + 2);
      ctx.lineTo(x, H);
      ctx.stroke();

      ctx.fillStyle = "#344e75";
      ctx.beginPath();
      ctx.arc(x + 12, fy + 16, 2.5, 0, Math.PI * 2);
      ctx.arc(x + 84, fy + 16, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function getConduitPoint(t) {
    const waypoints = [
      { x: 230, y: 370 },
      { x: 230, y: 120 },
      { x: 590, y: 120 },
      { x: 590, y: 310 },
      { x: 648, y: 310 },
      { x: 648, y: 120 },
      { x: 950, y: 120 },
      { x: 950, y: 315 }
    ];

    const segLengths = [];
    let totalLen = 0;
    for (let i = 0; i < waypoints.length - 1; i++) {
      const dx = waypoints[i + 1].x - waypoints[i].x;
      const dy = waypoints[i + 1].y - waypoints[i].y;
      const len = Math.hypot(dx, dy);
      segLengths.push(len);
      totalLen += len;
    }

    let targetDist = t * totalLen;
    for (let i = 0; i < segLengths.length; i++) {
      if (targetDist <= segLengths[i]) {
        const ratio = targetDist / segLengths[i];
        return {
          x: waypoints[i].x + (waypoints[i + 1].x - waypoints[i].x) * ratio,
          y: waypoints[i].y + (waypoints[i + 1].y - waypoints[i].y) * ratio
        };
      }
      targetDist -= segLengths[i];
    }
    return waypoints[waypoints.length - 1];
  }

  function drawPlasmaConduitNetwork() {
    const pts = [
      { x: 230, y: 370 },
      { x: 230, y: 120 },
      { x: 590, y: 120 },
      { x: 590, y: 310 },
      { x: 648, y: 310 },
      { x: 648, y: 120 },
      { x: 950, y: 120 },
      { x: 950, y: 315 }
    ];

    const plasmaColor = state.circuitActivated
      ? "#00ff88"
      : isTemperatureMatched()
        ? "#00ffaa"
        : state.currentTemperature > 60
          ? "#ff9a3c"
          : "#00e5ff";

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#1b2b44";
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();

    ctx.strokeStyle = "#081423";
    ctx.lineWidth = 12;
    ctx.stroke();

    ctx.shadowColor = plasmaColor;
    ctx.shadowBlur = state.circuitActivated ? 22 : 12;
    ctx.strokeStyle = plasmaColor;
    ctx.lineWidth = state.circuitActivated ? 6 : 4;
    ctx.stroke();
    ctx.restore();

    for (const p of pts) {
      ctx.fillStyle = "#2b4266";
      ctx.beginPath();
      ctx.arc(p.x, p.y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#486899";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    for (const node of state.plasmaNodes) {
      const pos = getConduitPoint(node.progress);
      ctx.save();
      ctx.shadowColor = plasmaColor;
      ctx.shadowBlur = 12;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, node.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawWallTemperaturePanel() {
    const x = 478;
    const y = 152;
    const w = 236;
    const h = 112;
    const matched = isTemperatureMatched();

    ctx.fillStyle = "#0b1322";
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = matched ? "#00ff88" : "#2b4469";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x, y, w, h);

    ctx.fillStyle = "#8ea5c8";
    ctx.font = "bold 11px Consolas, monospace";
    ctx.fillText("THERMAL TELEMETRY PANEL", x + 14, y + 20);

    ctx.fillStyle = matched ? "#00ff88" : state.currentTemperature > 77 ? "#ff4d6d" : "#00e5ff";
    ctx.font = "bold 30px Consolas, monospace";
    ctx.fillText(`${state.currentTemperature.toFixed(1)}°C`, x + 14, y + 58);

    ctx.fillStyle = "#ffd500";
    ctx.font = "bold 12px Consolas, monospace";
    ctx.fillText("REQ: 75°C (73–77°C)", x + 14, y + 80);

    ctx.fillStyle = matched ? "#00ff88" : "#ff9a3c";
    ctx.fillText(matched ? "STATUS: MATCHED" : "STATUS: ADJUSTING", x + 14, y + 98);

    const gx = x + w - 34;
    const gy = y + 18;
    const gh = 78;
    ctx.fillStyle = "#101c30";
    ctx.fillRect(gx, gy, 16, gh);
    const fillRatio = Math.max(0, Math.min(1, state.currentTemperature / 120));
    const fillH = gh * fillRatio;
    ctx.fillStyle = matched ? "#00ff88" : "#ff7b00";
    ctx.fillRect(gx + 2, gy + gh - fillH, 12, fillH);

    const targetY = gy + gh * (1 - 75 / 120);
    ctx.strokeStyle = "#ffd500";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(gx - 4, targetY);
    ctx.lineTo(gx + 20, targetY);
    ctx.stroke();
  }

  function drawControlPanelStation() {
    const st = stations.controlPanel;
    const x = st.x;
    const y = st.y;

    ctx.fillStyle = "#16243b";
    ctx.fillRect(x, y + 24, st.width, st.height - 24);
    ctx.strokeStyle = "#334f7a";
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y + 24, st.width, st.height - 24);

    ctx.fillStyle = "#0b1424";
    ctx.fillRect(x + 8, y, st.width - 16, 48);
    ctx.strokeStyle = "#00e5ff";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 8, y, st.width - 16, 48);

    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 12, y + 4, st.width - 24, 40);
    ctx.clip();
    ctx.strokeStyle = state.circuitActivated ? "#00ff88" : "#00e5ff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let sx = 0; sx <= st.width - 24; sx += 4) {
      const waveY =
        y + 24 + Math.sin(sx * 0.16 + state.elapsedTime * 5) * (state.circuitActivated ? 12 : 7);
      if (sx === 0) ctx.moveTo(x + 12 + sx, waveY);
      else ctx.lineTo(x + 12 + sx, waveY);
    }
    ctx.stroke();
    ctx.restore();

    const ledColors = ["#00e5ff", "#ffd500", isTemperatureMatched() ? "#00ff88" : "#ff7b00"];
    ledColors.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x + 24 + i * 28, y + 66, 5, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.fillStyle = "#95add1";
    ctx.font = "bold 10px Consolas, monospace";
    ctx.fillText("CONTROL PANEL", x + 16, y + 96);
  }

  function drawBimetallicStripAssembly() {
    const st = stations.bimetallicStrip;
    const baseX = 588;
    const baseY = GAME_META.floorY - 12;

    ctx.fillStyle = "#18263d";
    ctx.fillRect(st.x, GAME_META.floorY - 34, st.width, 34);
    ctx.strokeStyle = "#35517a";
    ctx.lineWidth = 2;
    ctx.strokeRect(st.x, GAME_META.floorY - 34, st.width, 34);

    const coilX = 648;
    const coilY = GAME_META.floorY - 155;
    const heatNorm = Math.max(0, Math.min(1, (state.currentTemperature - 20) / 85));
    const coilGlow = isTemperatureMatched()
      ? "rgba(0, 255, 136, 0.36)"
      : `rgba(255, 123, 0, ${0.12 + heatNorm * 0.35})`;

    const rad = ctx.createRadialGradient(coilX, coilY + 42, 8, coilX, coilY + 42, 72);
    rad.addColorStop(0, coilGlow);
    rad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = rad;
    ctx.fillRect(coilX - 75, coilY - 30, 150, 150);

    for (let cy = coilY; cy < coilY + 86; cy += 14) {
      ctx.fillStyle = "#ff7b00";
      ctx.fillRect(coilX - 14, cy, 28, 7);
      ctx.fillStyle = "#ffd500";
      ctx.fillRect(coilX - 10, cy + 2, 20, 2);
    }

    ctx.save();
    ctx.strokeStyle = "rgba(0, 229, 255, 0.28)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(baseX, baseY - 22, 92, -Math.PI * 0.72, -Math.PI * 0.15);
    ctx.stroke();
    ctx.restore();

    const bendOffset = (state.stripAngle / 60) * 62;
    const tipX = baseX + bendOffset;
    const tipY = baseY - 138 + Math.abs(bendOffset) * 0.18;
    const ctrlX = baseX + bendOffset * 0.35;
    const ctrlY = baseY - 78;

    ctx.save();
    ctx.lineCap = "round";
    ctx.strokeStyle = "#ff9a3c";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(baseX - 3, baseY - 24);
    ctx.quadraticCurveTo(ctrlX - 3, ctrlY, tipX - 3, tipY);
    ctx.stroke();

    ctx.strokeStyle = "#8ec5ff";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(baseX + 3, baseY - 24);
    ctx.quadraticCurveTo(ctrlX + 3, ctrlY, tipX + 3, tipY);
    ctx.stroke();

    ctx.shadowColor = isTemperatureMatched() ? "#00ff88" : "#ff7b00";
    ctx.shadowBlur = 14;
    ctx.fillStyle = isTemperatureMatched() ? "#00ff88" : "#ffd500";
    ctx.beginPath();
    ctx.arc(tipX, tipY, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = "#2b4266";
    ctx.fillRect(baseX - 18, baseY - 36, 36, 22);
    ctx.strokeStyle = "#5b80b8";
    ctx.strokeRect(baseX - 18, baseY - 36, 36, 22);

    ctx.fillStyle = "#e8f1ff";
    ctx.font = "bold 11px Consolas, monospace";
    ctx.fillText(`STRIP: ${state.stripAngle.toFixed(1)}°`, st.x + 12, GAME_META.floorY - 12);
  }

  function drawCircuitLatchAssembly() {
    const st = stations.circuitLatch;
    const x = st.x;
    const y = st.y;
    const matched = isTemperatureMatched();
    const active = state.circuitActivated;
    const errorFlash = state.incorrectFlashTimer > 0;

    ctx.fillStyle = "#162338";
    ctx.fillRect(x, y + 30, st.width, st.height - 30);
    ctx.strokeStyle = active || matched ? "#00ff88" : errorFlash ? "#ff3b5c" : "#385680";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x, y + 30, st.width, st.height - 30);

    const beaconX = x + st.width / 2;
    const beaconY = y + 18;
    const beaconColor = active || matched ? "#00ff88" : errorFlash ? "#ff3b5c" : "#ff7b00";

    ctx.save();
    ctx.shadowColor = beaconColor;
    ctx.shadowBlur = active || matched ? 26 : 14;
    ctx.fillStyle = beaconColor;
    ctx.beginPath();
    ctx.arc(beaconX, beaconY, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const jawGap = active ? 2 : 16;
    ctx.fillStyle = "#ff9a3c";
    ctx.fillRect(x + 28, y + 74, 34, 14);
    ctx.fillRect(x + 28, y + 74 + 14 + jawGap, 34, 14);

    ctx.fillStyle = active ? "#00ff88" : "#7fa3d4";
    const barX = active ? x + 56 : x + 78;
    ctx.fillRect(barX, y + 76, 32, 26);

    if (active) {
      drawLightningArc(x + 30, y + 86, x + 102, y + 86, "#00ff88");
      drawLightningArc(beaconX, beaconY, 950, 120, "#00e5ff");
    }

    ctx.fillStyle = "#0b1322";
    ctx.fillRect(x + 12, y + 128, st.width - 24, 36);
    ctx.fillStyle = beaconColor;
    ctx.font = "bold 11px Consolas, monospace";
    const plaqueText = active
      ? "CIRCUIT ONLINE"
      : errorFlash
        ? "TEMP ERROR!"
        : matched
          ? "PRESS SPACE"
          : "LATCH LOCKED";
    ctx.fillText(plaqueText, x + 22, y + 150);
  }

  function drawLightningArc(x1, y1, x2, y2, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    const segments = 6;
    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      const px = x1 + (x2 - x1) * t + (Math.random() - 0.5) * 14;
      const py = y1 + (y2 - y1) * t + (Math.random() - 0.5) * 14;
      ctx.lineTo(px, py);
    }
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  function drawPlayerCharacter() {
    const p = state.player;
    const cx = p.x + p.width / 2;
    const bob = p.isMoving ? Math.abs(Math.sin(p.walkCycle)) * 3.5 : Math.sin(state.elapsedTime * 2.5) * 1.2;
    const legSwing = p.isMoving ? Math.sin(p.walkCycle) * 8 : 0;

    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.beginPath();
    ctx.ellipse(cx, GAME_META.floorY + 2, 20, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(cx, p.y + p.height - bob);

    ctx.strokeStyle = "#223452";
    ctx.lineWidth = 8;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-7, -28);
    ctx.lineTo(-7 - legSwing, -3);
    ctx.moveTo(7, -28);
    ctx.lineTo(7 + legSwing, -3);
    ctx.stroke();

    ctx.fillStyle = "#ff7b00";
    ctx.fillRect(-13 - legSwing, -7, 12, 6);
    ctx.fillRect(1 + legSwing, -7, 12, 6);

    ctx.fillStyle = "#1c2d4a";
    ctx.fillRect(-15, -58, 30, 32);
    ctx.strokeStyle = "#00e5ff";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-15, -58, 30, 32);

    ctx.fillStyle = "#ffd500";
    ctx.fillRect(-15, -45, 30, 5);

    ctx.strokeStyle = "#2f4973";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(p.facing * 6, -52);
    ctx.lineTo(p.facing * 14 - legSwing * 0.4, -32);
    ctx.stroke();

    ctx.fillStyle = "#23395d";
    ctx.beginPath();
    ctx.arc(0, -70, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#486b9e";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.save();
    ctx.shadowColor = "#00e5ff";
    ctx.shadowBlur = 10;
    ctx.fillStyle = "#00e5ff";
    const visorX = p.facing > 0 ? 1 : -12;
    ctx.fillRect(visorX, -75, 11, 7);
    ctx.restore();

    ctx.restore();
  }

  function drawSparks() {
    for (const s of state.sparks) {
      const alpha = Math.max(0, s.life / s.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.color;
      ctx.shadowColor = s.color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawProximityPrompt() {
    const st = state.player.nearbyStation;
    if (!st || state.mode !== "PLAYING") return;

    const px = state.player.x + state.player.width / 2;
    const py = state.player.y - 16;

    const label =
      st.id === "circuitLatch" && isTemperatureMatched()
        ? "[SPACE] Activate  ·  [E] Scan"
        : "[E] Inspect";

    ctx.font = "bold 12px Consolas, monospace";
    const textW = ctx.measureText(label).width;
    const boxW = textW + 20;

    ctx.fillStyle = "rgba(8, 14, 24, 0.9)";
    ctx.fillRect(px - boxW / 2, py - 24, boxW, 24);
    ctx.strokeStyle = "#ffd500";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(px - boxW / 2, py - 24, boxW, 24);

    ctx.fillStyle = "#ffd500";
    ctx.fillText(label, px - textW / 2, py - 8);
  }

  // Boot the engine once the DOM is ready
  window.addEventListener("DOMContentLoaded", initGame);
})();
