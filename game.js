/* ==========================================================================
   G1715: CONDUIT BIMETALLIC — Level 1 · Phase 1 Engine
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

  // Phase configuration table allows future phases (2..20) to plug in new
  // thermal targets, dual strips, or conduit layouts without altering core loop.
  const PHASE_REGISTRY = {
    "1-1": {
      level: 1,
      phase: 1,
      name: "Substation Introduction",
      implemented: true,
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
      name: "Phase 2 Coming Next",
      implemented: false
    }
  };

  // Exact tutorial messages required for Phase 1 onboarding
  const TUTORIAL_MESSAGES = [
    "Welcome to Conduit Bimetallic!",
    "Your mission is to activate the electrical circuit.",
    "Use A and D to bend the thermal strip.",
    "Watch the temperature meter carefully.",
    "Reach 75°C to unlock the circuit.",
    "Press SPACE to activate the circuit."
  ];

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
      const ctx = this.ensureContext();
      if (!ctx || !state.soundEnabled) return;

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    },

    click() {
      this.playTone(540, 720, 0.07, "triangle", 0.06);
    },

    stripTick(angle) {
      // Pitch rises subtly as the bimetallic strip bends closer to the coil
      const base = 180 + Math.max(0, angle) * 4.5;
      this.playTone(base, base + 35, 0.045, "sawtooth", 0.025);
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
      // Layered power-up chord signaling successful substation circuit activation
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
    bendCool: false, // A key
    bendHeat: false  // D key
  };

  // Core simulation state isolated in one object for deterministic restarts
  const state = {
    mode: "START", // START | PLAYING | PAUSED | ACTIVATING | COMPLETED | PHASE2
    previousModeBeforeHowTo: "START",
    activePhaseKey: "1-1",
    soundEnabled: true,
    elapsedTime: 0,
    phaseTime: 0,

    // Player character kinematics & animation state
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

    // Bimetallic strip & thermal simulation state
    stripAngle: 0,
    stripAngularSpeed: 34, // degrees per second when holding A or D
    lastTickAngle: 0,
    currentTemperature: 24,
    wasInMatchRange: false,

    // Circuit latch & visual feedback state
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

    // Particle pools for plasma flow, heat shimmer, and activation sparks
    plasmaNodes: [],
    sparks: []
  };

  // Substation interactive stations (used for rendering, proximity & collision)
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
    dom.hudCurrentTemp = document.getElementById("hudCurrentTemp");
    dom.hudTempFill = document.getElementById("hudTempFill");
    dom.hudTargetTemp = document.getElementById("hudTargetTemp");
    dom.hudStripAngle = document.getElementById("hudStripAngle");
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
    dom.overlayPhase2 = document.getElementById("overlayPhase2");

    dom.btnSoundHud = document.getElementById("btnSoundHud");
    dom.btnHowToHud = document.getElementById("btnHowToHud");
    dom.btnRestartHud = document.getElementById("btnRestartHud");
    dom.btnPauseHud = document.getElementById("btnPauseHud");

    dom.btnStartGame = document.getElementById("btnStartGame");
    dom.btnHowToStart = document.getElementById("btnHowToStart");
    dom.btnSoundStart = document.getElementById("btnSoundStart");

    dom.btnResumeGame = document.getElementById("btnResumeGame");
    dom.btnHowToPause = document.getElementById("btnHowToPause");
    dom.btnSoundPause = document.getElementById("btnSoundPause");
    dom.btnRestartPause = document.getElementById("btnRestartPause");
    dom.btnCloseHowTo = document.getElementById("btnCloseHowTo");

    dom.scorePrecision = document.getElementById("scorePrecision");
    dom.scoreInspect = document.getElementById("scoreInspect");
    dom.scoreTime = document.getElementById("scoreTime");
    dom.scoreTotal = document.getElementById("scoreTotal");
    dom.btnRestartComplete = document.getElementById("btnRestartComplete");
    dom.btnContinuePhase2 = document.getElementById("btnContinuePhase2");

    dom.phase2CarryScore = document.getElementById("phase2CarryScore");
    dom.btnReplayFromPhase2 = document.getElementById("btnReplayFromPhase2");
    dom.btnMenuFromPhase2 = document.getElementById("btnMenuFromPhase2");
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

  // Resets all Phase 1 simulation variables cleanly without touching global preferences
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

    state.stripAngle = cfg.startAngle;
    state.lastTickAngle = cfg.startAngle;
    state.currentTemperature = cfg.ambientTemp;
    state.wasInMatchRange = false;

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

    keys.left = false;
    keys.right = false;
    keys.bendCool = false;
    keys.bendHeat = false;

    dom.interactToast.classList.add("hidden");
    dom.alertBanner.classList.add("hidden");
  }

  // Connects all HUD and menu overlay buttons to their respective actions
  function bindUIEvents() {
    dom.btnStartGame.addEventListener("click", () => {
      AudioEngine.click();
      startGame();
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
    dom.btnHowToHud.addEventListener("click", () => {
      openHowToPlay(state.mode);
    });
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

    dom.btnContinuePhase2.addEventListener("click", () => {
      AudioEngine.click();
      proceedToNextPhase();
    });

    dom.btnReplayFromPhase2.addEventListener("click", () => {
      AudioEngine.click();
      restartGame();
    });

    dom.btnMenuFromPhase2.addEventListener("click", () => {
      AudioEngine.click();
      resetPhaseState("1-1");
      setOverlayState("START");
      updateHUD();
      updateTutorialDisplay();
    });
  }

  // Handles keyboard inputs for movement, strip bending, latch activation, and pause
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
        if (!event.repeat) {
          attemptCircuitActivation();
        }
      } else if (code === "KeyE") {
        if (!event.repeat) {
          interactWithNearbyStation();
        }
      }
    });

    window.addEventListener("keyup", (event) => {
      const code = event.code;
      if (code === "ArrowLeft") keys.left = false;
      if (code === "ArrowRight") keys.right = false;
      if (code === "KeyA") keys.bendCool = false;
      if (code === "KeyD") keys.bendHeat = false;
    });

    // Clear held keys if window loses focus so movement never gets stuck
    window.addEventListener("blur", () => {
      keys.left = false;
      keys.right = false;
      keys.bendCool = false;
      keys.bendHeat = false;
    });
  }

  // --------------------------------------------------------------------------
  // 5. Menu State Transitions & Restart Functionality
  // --------------------------------------------------------------------------
  function setOverlayState(newMode) {
    state.mode = newMode;
    dom.overlayStart.classList.toggle("active", newMode === "START");
    dom.overlayPause.classList.toggle("active", newMode === "PAUSED");
    dom.overlayComplete.classList.toggle("active", newMode === "COMPLETED");
    dom.overlayPhase2.classList.toggle("active", newMode === "PHASE2");
    dom.overlayHowTo.classList.remove("active");
  }

  function startGame() {
    resetPhaseState("1-1");
    setOverlayState("PLAYING");
    updateHUD();
    updateTutorialDisplay();
  }

  function togglePause() {
    if (state.mode === "PLAYING") {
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
    state.previousModeBeforeHowTo = returnMode;
    if (state.mode === "PLAYING") {
      state.mode = "PAUSED";
    }
    dom.overlayStart.classList.remove("active");
    dom.overlayPause.classList.remove("active");
    dom.overlayComplete.classList.remove("active");
    dom.overlayPhase2.classList.remove("active");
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

  // Restarts Phase 1 cleanly from any menu or active gameplay state
  function restartGame() {
    resetPhaseState("1-1");
    setOverlayState("PLAYING");
    updateHUD();
    updateTutorialDisplay();
  }

  // --------------------------------------------------------------------------
  // 6. Core Gameplay Mechanics (Movement, Strip Control, Temperature, Latch)
  // --------------------------------------------------------------------------

  // Moves the substation technician horizontally using LEFT / RIGHT arrow keys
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

  // Bends the bimetallic strip angle using A (cool/retract) and D (heat/bend)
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

  // Simulates thermal transfer from the plasma conduit based on bimetallic bend angle
  function simulateTemperature(dt) {
    const cfg = PHASE_REGISTRY[state.activePhaseKey];

    // Linear-plus-thermal-coupling model:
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

  function isTemperatureMatched() {
    const cfg = PHASE_REGISTRY[state.activePhaseKey];
    return (
      state.currentTemperature >= cfg.matchMinTemp &&
      state.currentTemperature <= cfg.matchMaxTemp
    );
  }

  // Handles SPACE key press to attempt engaging the circuit latch
  function attemptCircuitActivation() {
    if (state.circuitActivated || state.mode !== "PLAYING") return;

    if (isTemperatureMatched()) {
      // Valid 73°C–77°C window: trigger electrical surge animation & complete Phase 1
      state.circuitActivated = true;
      state.mode = "ACTIVATING";
      state.activationTimer = 0;
      state.cameraShake = 8;
      AudioEngine.circuitActivate();
      showAlert("TEMPERATURE MATCHED — CIRCUIT ACTIVATED", "match", 3.0);
      spawnSparks(950, GAME_META.floorY - 115, 28, "#00ff88");
      spawnSparks(590, GAME_META.floorY - 120, 16, "#00e5ff");
    } else {
      // Outside target thermal window: alert user clearly and flash latch red
      state.incorrectFlashTimer = 1.4;
      state.cameraShake = 4;
      AudioEngine.errorBuzz();
      showAlert("INCORRECT TEMPERATURE", "error", 2.0);
      spawnSparks(950, GAME_META.floorY - 115, 12, "#ff3b5c");
    }
    updateHUD();
  }

  // Handles E key interaction when standing near substation equipment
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
  // 7. Collision Detection & Proximity Triggers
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

    // 1. Resolve solid bulkhead wall collisions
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

    // 2. Clamp vertical floor contact
    if (p.y + p.height > GAME_META.floorY) {
      p.y = GAME_META.floorY - p.height;
    }

    // 3. Detect overlapping station interaction zones (with generous horizontal padding)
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
  // 8. Tutorial Messages & HUD Synchronization
  // --------------------------------------------------------------------------
  function updateTutorialDisplay() {
    const idx = state.tutorialIndex;
    const total = TUTORIAL_MESSAGES.length;
    dom.tutorialMessage.textContent = TUTORIAL_MESSAGES[idx];
    dom.tutorialStepCounter.textContent = `${idx + 1} / ${total}`;

    // Rebuild step indicator dots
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
    if (state.tutorialIndex < TUTORIAL_MESSAGES.length - 1) {
      state.tutorialIndex += 1;
    } else {
      state.tutorialIndex = 0;
    }
    updateTutorialDisplay();
  }

  // Updates all DOM HUD readouts, temperature meter bar, and circuit indicator
  function updateHUD() {
    const cfg = PHASE_REGISTRY[state.activePhaseKey];
    const temp = state.currentTemperature;
    const matched = isTemperatureMatched();

    dom.hudGameTitle.textContent = GAME_META.title;
    dom.hudLevel.textContent = `LEVEL ${cfg.level}`;
    dom.hudPhase.textContent = `PHASE ${cfg.phase}`;
    dom.hudTargetTemp.textContent = `${cfg.targetTemp}°C`;
    dom.hudCurrentTemp.textContent = `${temp.toFixed(1)}°C`;
    dom.hudStripAngle.textContent = `${state.stripAngle.toFixed(1)}°`;

    // Temperature bar fill on a 0–120°C visual scale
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

    // Circuit status indicator reflects activation, error flash, match lock, or locked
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

  // --------------------------------------------------------------------------
  // 9. Phase Completion & Phase 2 Transition
  // --------------------------------------------------------------------------
  function completePhase() {
    const cfg = PHASE_REGISTRY[state.activePhaseKey];
    const deviation = Math.abs(state.currentTemperature - cfg.targetTemp);

    // Score rewards thermal accuracy near 75°C, station inspections, and speed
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

    dom.scorePrecision.textContent = `+${precisionBonus}`;
    dom.scoreInspect.textContent = `+${inspectionBonus}`;
    dom.scoreTime.textContent = `+${timeBonus}`;
    dom.scoreTotal.textContent = `${totalScore}`;

    setOverlayState("COMPLETED");
  }

  function proceedToNextPhase() {
    // Prepares Phase 2 metadata and presents the Phase 2 placeholder screen
    state.activePhaseKey = "1-2";
    dom.hudLevel.textContent = "LEVEL 1";
    dom.hudPhase.textContent = "PHASE 2";
    dom.phase2CarryScore.textContent = `${state.scoreBreakdown.total}`;
    setOverlayState("PHASE2");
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
    // Advance plasma flow nodes along the conduit track
    const flowBoost = state.circuitActivated ? 2.4 : 1 + Math.max(0, state.stripAngle) / 70;
    for (const node of state.plasmaNodes) {
      node.progress = (node.progress + node.speed * flowBoost * dt) % 1;
    }

    // Ambient thermal sparks when strip is heated above 60°C
    if (state.mode === "PLAYING" && state.currentTemperature > 60 && Math.random() < dt * 7) {
      const sparkColor = isTemperatureMatched() ? "#00ff88" : "#ff9a3c";
      spawnSparks(595 + (Math.random() - 0.5) * 26, GAME_META.floorY - 115, 1, sparkColor);
    }

    // Update active burst sparks with gravity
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
      updatePlayerMovement(dt);
      checkCollisions();
      updateBimetallicStrip(dt);
      simulateTemperature(dt);
      updateParticles(dt);
      updateTimers(dt);
      updateHUD();
    } else if (state.mode === "ACTIVATING") {
      // Plays the 1.85-second circuit activation surge animation before showing completion
      state.activationTimer += dt;
      updateParticles(dt);
      updateTimers(dt);
      if (Math.random() < dt * 22) {
        spawnSparks(950 + (Math.random() - 0.5) * 40, GAME_META.floorY - 125, 2, "#00ff88");
      }
      if (state.activationTimer >= 1.85) {
        completePhase();
      }
      updateHUD();
    } else {
      // Keep plasma pipes gently pulsing behind overlays
      updateParticles(dt * 0.65);
    }

    renderScene();
    animationFrameId = requestAnimationFrame(gameLoop);
  }

  // --------------------------------------------------------------------------
  // 11. 2D Industrial Substation Canvas Renderer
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

    ctx.restore();
  }

  function drawSubstationBackground(W, H) {
    // Deep industrial steel gradient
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

      // Overhead ceiling light glow cone
      const glow = ctx.createRadialGradient(px + 14, 52, 4, px + 14, 95, 130);
      glow.addColorStop(0, "rgba(0, 229, 255, 0.14)");
      glow.addColorStop(1, "rgba(0, 229, 255, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(px - 110, 40, 248, 220);

      // Overhead luminaire bar
      ctx.fillStyle = "#00e5ff";
      ctx.fillRect(px - 4, 42, 36, 4);
    }

    // Industrial wall vents
    drawWallVent(320, 175, 72, 92);
    drawWallVent(795, 175, 72, 92);

    // Overhead steel girder truss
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

    // Left and right armored substation bulkhead walls
    for (const wx of [0, W - wt]) {
      const wallGrad = ctx.createLinearGradient(wx, 0, wx + wt, 0);
      wallGrad.addColorStop(0, "#152236");
      wallGrad.addColorStop(0.5, "#1f304b");
      wallGrad.addColorStop(1, "#101a2a");
      ctx.fillStyle = wallGrad;
      ctx.fillRect(wx, 0, wt, H);

      // Caution stripe band near floor level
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

    // Metallic substation floor deck
    const floorGrad = ctx.createLinearGradient(0, fy, 0, H);
    floorGrad.addColorStop(0, "#1d2c44");
    floorGrad.addColorStop(0.15, "#131e31");
    floorGrad.addColorStop(1, "#090f1a");
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, fy, W, H - fy);

    // Glowing floor trim edge
    ctx.fillStyle = state.circuitActivated ? "#00ff88" : "#00e5ff";
    ctx.fillRect(wt, fy, W - wt * 2, 2);

    // Floor plate seams & bolts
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

  // Computes a point along the multi-segment plasma conduit from Control Panel -> Strip -> Latch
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

    // Outer steel casing pipe
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#1b2b44";
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();

    // Inner glass plasma core
    ctx.strokeStyle = "#081423";
    ctx.lineWidth = 12;
    ctx.stroke();

    // Glowing plasma stream
    ctx.shadowColor = plasmaColor;
    ctx.shadowBlur = state.circuitActivated ? 22 : 12;
    ctx.strokeStyle = plasmaColor;
    ctx.lineWidth = state.circuitActivated ? 6 : 4;
    ctx.stroke();
    ctx.restore();

    // Pipe flange joints
    for (const p of pts) {
      ctx.fillStyle = "#2b4266";
      ctx.beginPath();
      ctx.arc(p.x, p.y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#486899";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Animated energy packets moving along conduit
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

    // Panel housing
    ctx.fillStyle = "#0b1322";
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = matched ? "#00ff88" : "#2b4469";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x, y, w, h);

    // Header label
    ctx.fillStyle = "#8ea5c8";
    ctx.font = "bold 11px Consolas, monospace";
    ctx.fillText("THERMAL TELEMETRY PANEL", x + 14, y + 20);

    // Numeric temperature readout
    ctx.fillStyle = matched ? "#00ff88" : state.currentTemperature > 77 ? "#ff4d6d" : "#00e5ff";
    ctx.font = "bold 30px Consolas, monospace";
    ctx.fillText(`${state.currentTemperature.toFixed(1)}°C`, x + 14, y + 58);

    // Target and status line
    ctx.fillStyle = "#ffd500";
    ctx.font = "bold 12px Consolas, monospace";
    ctx.fillText("REQ: 75°C (73–77°C)", x + 14, y + 80);

    ctx.fillStyle = matched ? "#00ff88" : "#ff9a3c";
    ctx.fillText(matched ? "STATUS: MATCHED" : "STATUS: ADJUSTING", x + 14, y + 98);

    // Vertical mini gauge on right side of wall panel
    const gx = x + w - 34;
    const gy = y + 18;
    const gh = 78;
    ctx.fillStyle = "#101c30";
    ctx.fillRect(gx, gy, 16, gh);
    const fillRatio = Math.max(0, Math.min(1, state.currentTemperature / 120));
    const fillH = gh * fillRatio;
    ctx.fillStyle = matched ? "#00ff88" : "#ff7b00";
    ctx.fillRect(gx + 2, gy + gh - fillH, 12, fillH);

    // Target marker line at 75°C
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

    // Pedestal console body
    ctx.fillStyle = "#16243b";
    ctx.fillRect(x, y + 24, st.width, st.height - 24);
    ctx.strokeStyle = "#334f7a";
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y + 24, st.width, st.height - 24);

    // Slanted top monitor hood
    ctx.fillStyle = "#0b1424";
    ctx.fillRect(x + 8, y, st.width - 16, 48);
    ctx.strokeStyle = "#00e5ff";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 8, y, st.width - 16, 48);

    // Live oscilloscope waveform inside control panel screen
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

    // Glowing indicator LEDs
    const ledColors = ["#00e5ff", "#ffd500", isTemperatureMatched() ? "#00ff88" : "#ff7b00"];
    ledColors.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x + 24 + i * 28, y + 66, 5, 0, Math.PI * 2);
      ctx.fill();
    });

    // Label plate
    ctx.fillStyle = "#95add1";
    ctx.font = "bold 10px Consolas, monospace";
    ctx.fillText("CONTROL PANEL", x + 16, y + 96);
  }

  function drawBimetallicStripAssembly() {
    const st = stations.bimetallicStrip;
    const baseX = 588;
    const baseY = GAME_META.floorY - 12;

    // Floor thermal chamber base
    ctx.fillStyle = "#18263d";
    ctx.fillRect(st.x, GAME_META.floorY - 34, st.width, 34);
    ctx.strokeStyle = "#35517a";
    ctx.lineWidth = 2;
    ctx.strokeRect(st.x, GAME_META.floorY - 34, st.width, 34);

    // Plasma induction coil on the right side of the chamber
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

    // Copper coil rings
    for (let cy = coilY; cy < coilY + 86; cy += 14) {
      ctx.fillStyle = "#ff7b00";
      ctx.fillRect(coilX - 14, cy, 28, 7);
      ctx.fillStyle = "#ffd500";
      ctx.fillRect(coilX - 10, cy + 2, 20, 2);
    }

    // Protractor angle arc gauge behind strip
    ctx.save();
    ctx.strokeStyle = "rgba(0, 229, 255, 0.28)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(baseX, baseY - 22, 92, -Math.PI * 0.72, -Math.PI * 0.15);
    ctx.stroke();
    ctx.restore();

    // Dual-layer curved bimetallic strip anchored at clamp
    const bendOffset = (state.stripAngle / 60) * 62;
    const tipX = baseX + bendOffset;
    const tipY = baseY - 138 + Math.abs(bendOffset) * 0.18;
    const ctrlX = baseX + bendOffset * 0.35;
    const ctrlY = baseY - 78;

    // Layer 1: Copper/Brass high-expansion metal (left/outer face)
    ctx.save();
    ctx.lineCap = "round";
    ctx.strokeStyle = "#ff9a3c";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(baseX - 3, baseY - 24);
    ctx.quadraticCurveTo(ctrlX - 3, ctrlY, tipX - 3, tipY);
    ctx.stroke();

    // Layer 2: Invar/Steel low-expansion metal (right/inner face)
    ctx.strokeStyle = "#8ec5ff";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(baseX + 3, baseY - 24);
    ctx.quadraticCurveTo(ctrlX + 3, ctrlY, tipX + 3, tipY);
    ctx.stroke();

    // Thermal glowing tip sensor
    ctx.shadowColor = isTemperatureMatched() ? "#00ff88" : "#ff7b00";
    ctx.shadowBlur = 14;
    ctx.fillStyle = isTemperatureMatched() ? "#00ff88" : "#ffd500";
    ctx.beginPath();
    ctx.arc(tipX, tipY, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Clamp housing at base
    ctx.fillStyle = "#2b4266";
    ctx.fillRect(baseX - 18, baseY - 36, 36, 22);
    ctx.strokeStyle = "#5b80b8";
    ctx.strokeRect(baseX - 18, baseY - 36, 36, 22);

    // In-world Angle & Label badge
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

    // Main heavy breaker chassis
    ctx.fillStyle = "#162338";
    ctx.fillRect(x, y + 30, st.width, st.height - 30);
    ctx.strokeStyle = active || matched ? "#00ff88" : errorFlash ? "#ff3b5c" : "#385680";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x, y + 30, st.width, st.height - 30);

    // Status indicator beacon dome on top of Circuit Latch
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

    // Magnetic latch contact jaws (open when locked, snapped shut when activated)
    const jawGap = active ? 2 : 16;
    ctx.fillStyle = "#ff9a3c";
    ctx.fillRect(x + 28, y + 74, 34, 14);
    ctx.fillRect(x + 28, y + 74 + 14 + jawGap, 34, 14);

    // Sliding conductive latch bar
    ctx.fillStyle = active ? "#00ff88" : "#7fa3d4";
    const barX = active ? x + 56 : x + 78;
    ctx.fillRect(barX, y + 76, 32, 26);

    // Electrical lightning animation across the latch when activated
    if (active) {
      drawLightningArc(x + 30, y + 86, x + 102, y + 86, "#00ff88");
      drawLightningArc(beaconX, beaconY, 950, 120, "#00e5ff");
    }

    // Status plaque on latch face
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

    // Soft ground shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.beginPath();
    ctx.ellipse(cx, GAME_META.floorY + 2, 20, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(cx, p.y + p.height - bob);

    // Legs
    ctx.strokeStyle = "#223452";
    ctx.lineWidth = 8;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-7, -28);
    ctx.lineTo(-7 - legSwing, -3);
    ctx.moveTo(7, -28);
    ctx.lineTo(7 + legSwing, -3);
    ctx.stroke();

    // Boots
    ctx.fillStyle = "#ff7b00";
    ctx.fillRect(-13 - legSwing, -7, 12, 6);
    ctx.fillRect(1 + legSwing, -7, 12, 6);

    // Insulated technician torso suit
    ctx.fillStyle = "#1c2d4a";
    ctx.fillRect(-15, -58, 30, 32);
    ctx.strokeStyle = "#00e5ff";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-15, -58, 30, 32);

    // High-visibility chest harness stripe
    ctx.fillStyle = "#ffd500";
    ctx.fillRect(-15, -45, 30, 5);

    // Arm
    ctx.strokeStyle = "#2f4973";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(p.facing * 6, -52);
    ctx.lineTo(p.facing * 14 - legSwing * 0.4, -32);
    ctx.stroke();

    // Helmet
    ctx.fillStyle = "#23395d";
    ctx.beginPath();
    ctx.arc(0, -70, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#486b9e";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Glowing neon blue visor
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
