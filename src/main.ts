import { SoundEffects } from './audio/SoundEffects';
import { CaseManager } from './logic/CaseManager';
import { Clue } from './logic/types';
import { SceneManager } from './scene/SceneManager';
import { RaycastHitInfo } from './scene/InteractionRaycaster';
import { DrivableCar } from './scene/DrivableCar';
import type { HouseInteractTarget, HouseSeat } from './scene/HawthorneHouse';
import type { TrainBoardInfo, TrainRidePose } from './scene/world/CommuterTrain';
import { MultiplayerRoom } from './network/MultiplayerRoom';
import { UIManager } from './ui/UIManager';

// Import CSS
import './styles/camera.css';
import './styles/dialogue.css';
import './styles/main.css';
import './styles/map.css';
import './styles/notebook.css';
import './styles/report.css';

/**
 * THE LOSS ADJUSTER - MAIN APPLICATION
 * Strict separation of three layers:
 * 1. Logic (CaseManager, DialogueEngine, ScoringEngine)
 * 2. 3D Scene (SceneManager, Environment, PlayerCharacter, NPCClaimant, ClueMarkers)
 * 3. UI (UIManager, Notebook, Camera, Dialogue, Report, Score)
 */
class App {
  private caseManager: CaseManager;
  private sound: SoundEffects;
  private sceneManager!: SceneManager;
  private ui: UIManager;
  private mpRoom: MultiplayerRoom;

  private currentNearClue: Clue | null = null;
  private isNearNPC: boolean = false;
  private nearNPCName: string = '';
  private currentNearCar: DrivableCar | null = null;
  private currentNearHouseTarget: HouseInteractTarget | null = null;
  private activeHouseSeat: HouseSeat | null = null;
  private isNearDealershipDesk: boolean = false;
  private isNearVendingMachine: boolean = false;
  private nearTowerElevatorDir: 'to_roof' | 'to_lobby' | null = null;
  private isNearHeli: boolean = false;
  private nearHeliName: string = '';
  private currentTrainInfo: TrainBoardInfo | null = null;
  private isRidingTrain: boolean = false;
  private currentTrainPose: TrainRidePose | null = null;
  private hoveredClueHit: RaycastHitInfo | null = null;
  private hasEnteredWorld: boolean = false;

  constructor() {
    const container = document.getElementById('container')!;

    // 1. Initialize Logic Layer (Zero 3D, Zero DOM)
    this.caseManager = new CaseManager();

    // 2. Initialize Audio
    this.sound = new SoundEffects();
    this.mpRoom = new MultiplayerRoom();

    // 3. Initialize UI Layer (HTML/CSS Overlays on top of Canvas)
    this.ui = new UIManager(this.caseManager, this.sound);
    this.ui.setHudVisible(false);
    this.ui.startLoadingTips();
    this.ui.setLoadingProgress(10, 'Initializing open-world engine…');

    // 4. Yield a paint frame so the loading screen renders immediately before heavy 3D init
    requestAnimationFrame(() => {
      window.setTimeout(() => {
        this.ui.setLoadingProgress(14, 'Building 3D city & mountain ridge…');
        this.sceneManager = new SceneManager(
          container,
          () => {
            queueMicrotask(() => {
              this.onEngineReady();
              this.ui.hideLoadingScreen();
            });
          },
          (percent, stage) => {
            this.ui.setLoadingProgress(percent, stage);
          }
        );
        this.bindEvents();
      }, 0);
    });
  }

  private onEngineReady() {
    // Subscribe to case state changes
    this.caseManager.subscribe((phase, currentCase) => {
      this.ui.updateHUD();

      if (phase === 'claim_briefing') {
        this.sceneManager.setupCaseScene(currentCase.claimantName, currentCase.clues);
        if (this.hasEnteredWorld) {
          this.ui.briefingView.show(currentCase, () => {
            this.caseManager.setPhase('investigation');
            this.ui.showToast(`Arrived at ${currentCase.propertyAddress}. Inspect the scene for clues.`);
          });
        }
      }
    });

    this.sceneManager.onAutoQualityChange = (preset, fps) => {
      this.ui.showToast(`⚙️ Low FPS (~${Math.round(fps)}) detected — Graphics Quality auto-lowered to ${preset.toUpperCase()}.`);
      this.ui.mainMenuView.setSettings({ graphicsQuality: preset });
    };

    // Launch Open-World Main Menu over slow-moving city view
    this.sceneManager.setMenuCameraActive(true);
    this.ui.mainMenuView.setSettings({
      isMuted: this.sound.muted,
      viewMode: this.sceneManager.cameraModePreference,
      graphicsQuality: this.sceneManager.graphicsQuality,
      hdriPreset: this.sceneManager.getHDRIPreset(),
      shadowsEnabled: this.sceneManager.renderer.shadowMap.enabled,
      ambientOcclusionEnabled: this.sceneManager.ambientOcclusionEnabled,
      noiseEnabled: this.sceneManager.proceduralNoiseEnabled
    });
    this.ui.mainMenuView.show();

    this.ui.mainMenuView.onExplore = () => {
      this.hasEnteredWorld = true;
      this.sound.playPageFlip();
      this.ui.mainMenuView.hide();
      this.sceneManager.setMenuCameraActive(false);
      this.ui.setHudVisible(true);
      this.caseManager.setPhase('investigation');
      this.ui.showToast('🌆 Open World Ready! Esc: Game Menu & Settings • I: Inventory • WASD: Move • F: Drive');
    };

    this.ui.mainMenuView.onResume = () => {
      this.sound.playPageFlip();
      this.ui.setHudVisible(true);
    };

    this.ui.mainMenuView.onReturnToTitle = () => {
      this.hasEnteredWorld = false;
      this.sound.playPageFlip();
      this.sceneManager.releasePointerLock();
      this.ui.setHudVisible(false);
      this.sceneManager.setMenuCameraActive(true);
    };

    this.ui.mainMenuView.onQuitGame = () => {
      this.sound.playPageFlip();
      this.sceneManager.releasePointerLock();
      try {
        window.close();
      } catch {
        // Fallback notice for standard browser tabs that disallow programmatic window.close()
      }
      this.ui.mainMenuView.showStatusNotice('👋 Thanks for playing! You can safely close this game window.');
    };

    this.ui.mainMenuView.onContinueStory = () => {
      this.sound.playDialogueBlip();
      this.ui.mainMenuView.showStatusNotice('📖 Story Mode is coming soon — click Explore to enter the open world!');
    };

    this.ui.mainMenuView.onOpenOnlineRoom = () => {
      this.sound.playPageFlip();
      this.sceneManager.releasePointerLock();
      this.ui.multiplayerView.open();
    };

    // --- 2-Player Online Room System (PeerJS WebRTC) ---
    this.ui.multiplayerView.onOpen = () => {
      this.sceneManager.releasePointerLock();
      this.ui.multiplayerView.updateStatus(this.mpRoom.getStatus());
    };
    this.ui.multiplayerView.onHostRoom = (displayName) => {
      this.sound.playPageFlip();
      this.mpRoom.hostRoom(displayName);
    };
    this.ui.multiplayerView.onJoinRoom = (roomCode, displayName) => {
      this.sound.playPageFlip();
      this.mpRoom.joinRoom(roomCode, displayName);
    };
    this.ui.multiplayerView.onLeaveRoom = () => {
      this.sound.playPageFlip();
      this.mpRoom.leaveRoom();
      this.sceneManager.setRemotePlayerConnected(false);
      this.ui.showToast('Left online room.');
    };
    this.ui.multiplayerView.onSendChat = (text) => {
      this.mpRoom.sendChat(text);
    };

    this.mpRoom.onStatusChange = (status) => {
      this.ui.multiplayerView.updateStatus(status);
    };
    this.mpRoom.getWorldSnapshot = () => this.sceneManager.getWorldSnapshot();
    this.mpRoom.onWorldSnapshot = (snapshot) => this.sceneManager.applyWorldSnapshot(snapshot);
    this.mpRoom.getCellSnapshot = (cellId) => this.sceneManager.environment.cellManager.getCellPersistentState(cellId);
    this.mpRoom.onCellSnapshot = (cellId, state) => this.sceneManager.environment.cellManager.applyCellPersistentState(cellId, state);
    this.mpRoom.onRemoteNpcSync = (entries) => this.sceneManager.walkingNPCs.applyRemoteNpcSync(entries);
    this.mpRoom.onPartnerConnected = (partnerName) => {
      this.sound.playClueDiscovered();
      this.sceneManager.setRemotePlayerConnected(true, partnerName);
      this.ui.showToast(`🟢 ${partnerName} joined the room! (2/2)`);
      // Send initial transform immediately so partner sees us without waiting
      this.mpRoom.sendPlayerState(
        this.sceneManager.getLocalPlayerNetState(),
        this.sceneManager.getActiveVehicleNetState(),
        true
      );
      if (!this.hasEnteredWorld && this.ui.mainMenuView.isOpen) {
        this.ui.mainMenuView.showStatusNotice(`🟢 Connected with ${partnerName}! Click Explore to play together.`);
      }
    };
    this.mpRoom.onPartnerDisconnected = (partnerName) => {
      this.sceneManager.setRemotePlayerConnected(false);
      this.ui.showToast(`🟠 ${partnerName} disconnected from the room.`);
    };
    this.mpRoom.onRemotePlayerState = (state, vehicle) => {
      this.sceneManager.applyRemotePlayerState(state, vehicle);
    };
    this.mpRoom.onRemoteVehicleRelease = (vehicle) => {
      this.sceneManager.applyRemoteVehicleRelease(vehicle);
    };
    this.mpRoom.onRemoteHouseDoor = (doorId, isOpen) => {
      this.sceneManager.environment.town?.house?.setDoorState(doorId, isOpen);
    };
    this.mpRoom.onRemoteFenceBreak = (fenceId, dirX, dirZ) => {
      this.sceneManager.environment.town?.fences?.breakById(fenceId, dirX, dirZ);
    };
    this.mpRoom.onRemotePistolShot = (origin, end) => {
      this.sceneManager.remotePlayer.spawnBulletTracer(origin, end);
      this.sound.playGunshot();
    };
    this.mpRoom.onRemoteCarHorn = () => {
      this.sound.playCarHorn();
    };
    this.mpRoom.onRemoteCarRepair = (carId) => {
      const car = this.sceneManager.findCarById(carId);
      if (car && car.repair()) {
        this.sound.playCarRepair();
      }
    };
    this.mpRoom.onRemoteCarPurchase = (carId, specId) => {
      const spawned = this.sceneManager.spawnPurchasedVehicleRemote(carId, specId);
      if (spawned) {
        this.ui.showToast(`🚗 Partner bought a ${spawned.name} at Auto Gallery!`);
      }
    };
    this.mpRoom.onChatMessage = (entry) => {
      if (!entry.isSelf && !this.ui.multiplayerView.isOpen) {
        this.ui.showToast(`💬 ${entry.senderName}: ${entry.text}`);
      }
    };

    this.sceneManager.onNetStateTick = (state, vehicle) => {
      this.mpRoom.sendPlayerState(state, vehicle);
      // Phase P5: Host broadcasts compact quantized NPCs ONLY near the guest's current cell
      if (this.mpRoom.role === 'host' && this.mpRoom.remotePosX !== null && this.mpRoom.remotePosZ !== null) {
        const tuples = this.sceneManager.walkingNPCs.getNpcNetTuples(
          this.mpRoom.remotePosX,
          this.mpRoom.remotePosZ,
          128
        );
        this.mpRoom.sendNpcSync(tuples);
      }
    };
    this.sceneManager.onLocalFenceBroken = (fenceId, dirX, dirZ) => {
      this.mpRoom.sendFenceBreak(fenceId, dirX, dirZ);
    };

    this.ui.mainMenuView.onToggleSound = () => {
      this.sound.setMuted(!this.sound.muted);
      return this.sound.muted;
    };

    this.ui.mainMenuView.onChangeViewMode = (mode) => {
      this.sound.playPageFlip();
      this.sceneManager.cameraModePreference = mode;
      this.ui.setViewModeLabel(mode);
    };

    this.ui.mainMenuView.onCycleGraphicsQuality = () => {
      this.sound.playPageFlip();
      const order: Array<'fast' | 'balanced' | 'high'> = ['fast', 'balanced', 'high'];
      const next = order[(order.indexOf(this.sceneManager.graphicsQuality) + 1) % order.length];
      return this.sceneManager.setGraphicsQuality(next);
    };

    this.ui.mainMenuView.onCycleHDRIPreset = () => {
      this.sound.playPageFlip();
      const order: Array<'day' | 'golden' | 'overcast'> = ['day', 'golden', 'overcast'];
      const next = order[(order.indexOf(this.sceneManager.getHDRIPreset()) + 1) % order.length];
      return this.sceneManager.setHDRIPreset(next);
    };

    this.ui.mainMenuView.onToggleShadows = () => {
      this.sound.playPageFlip();
      return this.sceneManager.setShadowsEnabled(!this.sceneManager.renderer.shadowMap.enabled);
    };

    this.ui.mainMenuView.onToggleAmbientOcclusion = () => {
      this.sound.playPageFlip();
      return this.sceneManager.setAmbientOcclusionEnabled(!this.sceneManager.ambientOcclusionEnabled);
    };

    this.ui.mainMenuView.onToggleNoise = () => {
      this.sound.playPageFlip();
      return this.sceneManager.setProceduralNoiseEnabled(!this.sceneManager.proceduralNoiseEnabled);
    };

    // 3D Scene Event Callbacks
    this.sceneManager.onNearClue = (clue) => {
      this.currentNearClue = clue;
      this.updateInteractionPrompt();
    };

    this.sceneManager.onNearNPC = (isNear, name) => {
      this.isNearNPC = isNear;
      this.nearNPCName = name;
      this.updateInteractionPrompt();
    };

    this.sceneManager.onNearCar = (car) => {
      this.currentNearCar = car;
      this.updateInteractionPrompt();
    };

    this.sceneManager.onNearHouseAction = (target, activeSeat) => {
      const prevId = this.currentNearHouseTarget?.id ?? null;
      const prevOpen = this.currentNearHouseTarget?.type === 'door' ? this.currentNearHouseTarget.isOpen : null;
      const nextId = target?.id ?? null;
      const nextOpen = target?.type === 'door' ? target.isOpen : null;
      const prevSeatId = this.activeHouseSeat?.id ?? null;
      const nextSeatId = activeSeat?.id ?? null;
      if (prevId === nextId && prevOpen === nextOpen && prevSeatId === nextSeatId) return;

      this.currentNearHouseTarget = target;
      this.activeHouseSeat = activeSeat;
      this.ui.setSleepOverlay(activeSeat?.kind === 'sleep');
      this.updateInteractionPrompt();
    };

    this.sceneManager.onNearDealershipDesk = (isNear) => {
      if (this.isNearDealershipDesk === isNear) return;
      this.isNearDealershipDesk = isNear;
      this.updateInteractionPrompt();
    };

    this.sceneManager.onNearVendingMachine = (isNear) => {
      if (this.isNearVendingMachine === isNear) return;
      this.isNearVendingMachine = isNear;
      this.updateInteractionPrompt();
    };

    this.sceneManager.onNearTowerElevator = (dir) => {
      if (this.nearTowerElevatorDir === dir) return;
      this.nearTowerElevatorDir = dir;
      this.updateInteractionPrompt();
    };

    this.sceneManager.onNearHelicopter = (isNear, heliName) => {
      if (this.isNearHeli === isNear && this.nearHeliName === heliName) return;
      this.isNearHeli = isNear;
      this.nearHeliName = heliName;
      this.updateInteractionPrompt();
    };

    this.sceneManager.onHeliUpdate = (heli) => {
      if (heli) {
        this.sound.updateHeliAudio(heli.rotorRpm, heli.collectiveLoad, heli.getSpeedKmh());
        if (heli.isOccupied) {
          this.ui.showPrompt(
            true,
            `🚁 <strong>${heli.name}</strong> • ${Math.round(heli.getSpeedKmh())} km/h • ALT ${Math.round(heli.altitudeAgl)}m • <span class="kbd">WASD</span> Move • <span class="kbd">Q/E</span> Turn • <span class="kbd">SPACE/SHIFT</span> Alt • <span class="kbd">H</span> Light • <span class="kbd">F</span> Exit`
          );
        }
      } else {
        this.sound.stopHeliAudio();
      }
    };

    this.sceneManager.onNearTrain = (info, isAboard, pose) => {
      const changed =
        this.isRidingTrain !== isAboard ||
        Boolean(this.currentTrainInfo) !== Boolean(info) ||
        (info && this.currentTrainInfo && Math.ceil(info.dwellRemaining) !== Math.ceil(this.currentTrainInfo.dwellRemaining)) ||
        (isAboard && pose && this.currentTrainPose &&
          (pose.state !== this.currentTrainPose.state || pose.currentStationName !== this.currentTrainPose.currentStationName || pose.nextStationName !== this.currentTrainPose.nextStationName));
      this.currentTrainInfo = info;
      this.isRidingTrain = isAboard;
      this.currentTrainPose = pose;
      if (changed) this.updateInteractionPrompt();
    };

    this.ui.dealershipView.onBuyVehicle = (spec) => {
      const car = this.sceneManager.buyAndSpawnDealershipCar(spec);
      if (car) {
        this.mpRoom.sendCarPurchase(car.id, spec.id);
        const ps = this.sceneManager.pistolSystem;
        this.ui.setPistolHUD(false, ps.ammo, ps.magSize, ps.isReloading);
        if (!car.isTwoWheeler()) this.sound.playCarDoor(true);
        this.sound.playCarStart();
        this.sound.startEngineAudio(car.bodyType);
        this.ui.hideClueCard();
        this.ui.showToast(`🎉 Purchased ${car.name}! Spawned on South Bay Drive • [WASD] Drive • [F] Exit`);
        this.updateInteractionPrompt();
      }
    };

    this.sceneManager.onDrivingUpdate = (car, speedKmh) => {
      if (car) {
        this.ui.updateDrivingHUD(car.name, speedKmh, car.damage, {
          bodyType: car.bodyType,
          maxSpeedKmh: car.getMaxForwardSpeedKmh(),
          signedSpeedKmh: car.speed * 3.6,
          doorsOpen: car.doorsOpen || car.doorFLOpen || car.doorFROpen,
          roofOpen: car.roofOpen,
          hasRoofToggle: car.bodyType === 'mini',
          isDrifting: car.isDrifting || car.brakingHard,
          lightsOn: car.headlightsOn
        });
        this.sound.updateEngineAudio(
          speedKmh,
          car.getMaxForwardSpeedKmh(),
          car.isThrottlePressed(),
          car.damage
        );
        this.sound.updateDriftAudio(car.driftIntensity, car.onGroundSurface === 'offroad');
      } else {
        this.ui.updateDrivingHUD(null, 0, 0);
        this.sound.stopEngineAudio();
        this.sound.stopDriftAudio();
      }
    };

    this.sceneManager.onCarCrash = (car, intensity, dmgAdded, otherCar) => {
      if (
        car === this.sceneManager.activeCar ||
        otherCar === this.sceneManager.activeCar ||
        intensity > 0.12 ||
        dmgAdded >= 3
      ) {
        this.sound.playCarCrash(intensity, dmgAdded);
      }
      if (car === this.sceneManager.activeCar && dmgAdded >= 8) {
        this.ui.showToast(`💥 Impact! ${car.name} Damage: ${Math.round(car.damage)}%`);
      }
    };

    this.sceneManager.onCarGlassDamage = (car, zone, state) => {
      if (state === 1) {
        this.sound.playGlassCrack();
      } else if (state === 2) {
        this.sound.playGlassBreak();
      }
      if (car === this.sceneManager.activeCar) {
        const glassLabel = zone === 'front' ? 'Windshield' : (zone === 'rear' ? 'Rear glass' : 'Side window');
        this.ui.showToast(state === 1 ? `🕸️ ${glassLabel} cracked!` : `💎 ${glassLabel} shattered!`);
      }
    };

    this.sceneManager.onCarHeadlightDamage = (car, side, state) => {
      if (car === this.sceneManager.activeCar) {
        if (state === 1) this.sound.playGlassCrack();
        else this.sound.playGlassBreak();
        const sideLabel = side === 'left' ? 'Left' : 'Right';
        this.ui.showToast(state === 1 ? `💡 ${sideLabel} headlight cracked!` : `💥 ${sideLabel} headlight smashed!`);
      }
    };

    // Step 4: Raycasted Hover & Click Clue Interaction
    this.sceneManager.onClueHovered = (hit) => {
      this.hoveredClueHit = hit;
      if (this.ui.isAnyModalOpen()) {
        this.sceneManager.raycaster.isEnabled = false;
        return;
      }
      this.sceneManager.raycaster.isEnabled = true;
      if (hit) {
        this.ui.showPrompt(
          true,
          `<span class="kbd">CLICK</span> Inspect & Log: <strong>${hit.name}</strong>`
        );
      } else {
        this.updateInteractionPrompt();
      }
    };

    this.sceneManager.onClueClicked = (clueId) => {
      if (this.ui.isAnyModalOpen()) return;

      const clue = this.caseManager.discoverClue(clueId);
      if (clue) {
        this.sound.playClueDiscovered();
        this.ui.showClueCard(clue, (c) => this.ui.cameraView.open(c));
        this.ui.showToast(`🔍 Discovered: ${clue.name}! Logged in notebook.`);
        this.ui.updateHUD();
        if (this.ui.notebookView.isOpen) {
          this.ui.notebookView.render();
        }
      }
    };

    // Dynamic FPP / TPP View Transition Feedback
    this.sceneManager.onModeChange = (isFPP) => {
      this.ui.setFppReticleVisible(isFPP);
      this.ui.setViewModeLabel(isFPP ? 'fpp' : 'tpp');
    };

    this.ui.onToggleView = () => {
      const mode = this.sceneManager.toggleCameraMode();
      this.ui.setViewModeLabel(mode);
      this.ui.showToast(
        mode === 'fpp'
          ? '👁️ First-Person View (FPP) • Drag to Look Around • [V] Switch to Third-Person'
          : '🎥 Third-Person GTA View (TPP) • Drag Mouse to Orbit 360° • [V] Switch to FPP'
      );
    };

    this.ui.onTogglePistol = () => {
      const equipped = this.sceneManager.togglePistol();
      this.sound.playPageFlip();
      const ps = this.sceneManager.pistolSystem;
      this.ui.setPistolHUD(equipped, ps.ammo, ps.magSize, ps.isReloading, this.sceneManager.isAimingPistol);
      this.ui.showToast(
        equipped
          ? '🔫 9mm Equipped • Hold Right-Click to Aim • Left-Click / [Q] Fire • [G] Holster'
          : '🔫 Pistol Holstered'
      );
    };

    this.sceneManager.onAimStateChange = (aiming, spreadPx) => {
      this.ui.setCrosshairState(this.sceneManager.player.isPistolEquipped && aiming, spreadPx);
    };

    this.sceneManager.onMeleeAction = (kind, hitNpcName, knockedDown, killed, retaliating) => {
      const isKick = kind === 'kick';
      if (hitNpcName) {
        this.sound.playMeleeHit(isKick);
        if (killed) {
          this.ui.showToast(`💥 Knocked out ${hitNpcName}!`);
        } else if (knockedDown) {
          this.ui.showToast(`${isKick ? '🦵' : '👊'} Dropped ${hitNpcName} to the ground!${retaliating ? ' (Getting back up angry!)' : ''}`);
        } else if (retaliating) {
          this.ui.showToast(`⚠️ ${hitNpcName} is fighting back!`);
        }
      } else {
        this.sound.playMeleeSwing(isKick);
      }
    };

    this.sceneManager.onPlayerHitByNpc = (npcName, kind) => {
      this.sound.playMeleeHit(kind === 'kick');
      this.ui.showToast(`${kind === 'kick' ? '🦵' : '👊'} ${npcName} ${kind === 'kick' ? 'kicked' : 'punched'} you back!`);
    };

    this.sceneManager.onShotFired = (result) => {
      this.sound.playGunshot();
      if (this.mpRoom.isConnected()) {
        const originVec = this.sceneManager.player.position;
        const hit = result.hitPoint;
        const fwdX = Math.sin(this.sceneManager.player.group.rotation.y);
        const fwdZ = Math.cos(this.sceneManager.player.group.rotation.y);
        const ox = originVec.x;
        const oy = originVec.y + 1.28;
        const oz = originVec.z;
        const endPos: [number, number, number] = hit
          ? [hit.x, hit.y, hit.z]
          : [ox + fwdX * 28, oy, oz + fwdZ * 28];
        this.mpRoom.sendPistolShot([ox, oy, oz], endPos, hit ? [hit.x, hit.y, hit.z] : null);
      }
      const ps = this.sceneManager.pistolSystem;
      this.ui.setPistolHUD(
        this.sceneManager.player.isPistolEquipped,
        ps.ammo,
        ps.magSize,
        ps.isReloading,
        this.sceneManager.isAimingPistol
      );

      if (result.hitKind === 'npc' && result.npcHit) {
        this.sound.playBulletImpact('flesh');
        if (result.npcKilled) {
          this.ui.showToast(`💀 ${result.npcHit.config.name} downed!`);
        }
      } else if (result.hitKind === 'vehicle') {
        this.sound.playBulletImpact('metal');
      } else if (result.hitKind === 'world') {
        this.sound.playBulletImpact('concrete');
      }
    };

    this.sceneManager.onPistolReloaded = () => {
      this.sound.playReload();
      const ps = this.sceneManager.pistolSystem;
      this.ui.setPistolHUD(
        this.sceneManager.player.isPistolEquipped,
        ps.ammo,
        ps.magSize,
        ps.isReloading,
        this.sceneManager.isAimingPistol
      );
    };

    // Live camera viewfinder center reticle lock (only raycasts while viewfinder is open)
    this.sceneManager.canLockPointer = () => !this.ui.isAnyModalOpen();
    this.sceneManager.isCameraViewfinderActive = () => this.ui.cameraView.isOpen;
    this.sceneManager.onCameraAimUpdate = (aimClue) => {
      if (this.ui.cameraView.isOpen) {
        this.ui.cameraView.setTargetClue(aimClue);
      }
    };

    // Smooth doorway interior-streaming transition pulse
    this.sceneManager.onBuildingTransition = (buildingName, entering) => {
      this.ui.showBuildingTransition(buildingName, entering);
    };

    // Camera Snapshot Event
    this.ui.cameraView.onCapturePhoto = (targetClue) => {
      this.sound.playCameraShutter();
      const snapshotUrl = this.sceneManager.captureViewportSnapshot();

      if (targetClue) {
        this.caseManager.savePhotoEvidence(targetClue.id, snapshotUrl);
        this.ui.showToast(`📷 Photo Evidence Captured: ${targetClue.name}! Added to dossier.`);
      } else {
        this.ui.showToast('📷 Overview photograph added to evidence notebook.');
      }
      this.ui.cameraView.close();
      this.ui.updateHUD();
    };

    // Dialogue Contradiction Event
    this.ui.dialogueView.onOptionChosen = (contradictionFound) => {
      if (contradictionFound) {
        this.sound.playContradictionSting();
        this.ui.showToast('⚖️ CONTRADICTION SPOTTED! The insured stammers and cracks under pressure.');
      } else {
        this.sound.playDialogueBlip();
      }
    };

    // Transition from Dialogue to Report
    this.ui.dialogueView.onProceedToReport = () => {
      this.sound.playPageFlip();
      this.ui.reportView.show();
    };

    // Report Submission Event
    this.ui.reportView.onSubmitReport = (submission) => {
      this.sound.playStampThud();
      const evalResult = this.caseManager.submitReport(submission);
      this.ui.scoreView.show(evalResult);
    };

    this.ui.onOpenCameraClick = () => {
      const aimClue = this.sceneManager.findClueInViewfinder() || this.currentNearClue;
      this.ui.hideClueCard();
      this.ui.cameraView.open(aimClue);
    };

    this.ui.onRepairVehicle = () => {
      this.repairTargetVehicle();
    };

    this.ui.onBeforeOpenInventory = () => {
      this.syncInventoryContext();
    };

    // City Map Dispatch Event (Treat City as a Menu)
    this.ui.cityMapView.onDispatchCase = (selectedCase) => {
      this.sound.playPageFlip();
      if (this.sceneManager.activeCar) {
        this.sound.stopEngineAudio();
        this.sceneManager.toggleEnterExitCar();
      }
      this.ui.hideClueCard();
      this.caseManager.selectCaseById(selectedCase.id);
      this.sceneManager.setupCaseScene(selectedCase.claimantName, selectedCase.clues);
      this.sceneManager.player.setPosition(0, 0.10, -2.5);
      this.sceneManager.resetOrbitBehindPlayer(0);
      this.ui.briefingView.show(selectedCase, () => {
        this.caseManager.setPhase('investigation');
        this.ui.showToast(`Arrived at ${selectedCase.propertyAddress}. Inspect the scene for clues.`);
      });
    };

    // Next Case & Retry Events
    this.ui.scoreView.onNextCase = () => {
      this.sound.playPageFlip();
      this.ui.cityMapView.show();
    };

    this.ui.scoreView.onRetryCase = () => {
      if (this.sceneManager.activeCar) {
        this.sound.stopEngineAudio();
        this.sceneManager.toggleEnterExitCar();
      }
      this.ui.hideClueCard();
      this.caseManager.restartCurrentCase();
      const current = this.caseManager.getCurrentCase();
      this.sceneManager.setupCaseScene(current.claimantName, current.clues);
      this.sceneManager.player.setPosition(0, 0.10, -2.5);
      this.sceneManager.resetOrbitBehindPlayer(0);
    };
  }

  private updateInteractionPrompt() {
    if (this.ui.isAnyModalOpen() || this.sceneManager.activeCar || this.sceneManager.activeHelicopter) {
      if (!this.sceneManager.activeHelicopter) {
        this.ui.showPrompt(false);
      }
      return;
    }

    if (this.activeHouseSeat) {
      const label = this.activeHouseSeat.kind === 'sleep' ? 'Wake Up & Get Out of Bed' : 'Stand Up';
      this.ui.showPrompt(
        true,
        `<span class="kbd">E</span> ${label} (${this.activeHouseSeat.label})`
      );
      return;
    }

    if (this.hoveredClueHit) {
      this.ui.showPrompt(
        true,
        `<span class="kbd">CLICK</span> Inspect & Log: <strong>${this.hoveredClueHit.name}</strong>`
      );
    } else if (this.currentNearClue) {
      const c = this.currentNearClue;
      this.ui.showPrompt(
        true,
        `<span class="kbd">E</span> Inspect Clue: <strong>${c.name}</strong> &nbsp;•&nbsp; <span class="kbd">C</span> Take Photo`
      );
    } else if (this.isNearNPC) {
      this.ui.showPrompt(
        true,
        `<span class="kbd">E</span> Question Insured: <strong>${this.nearNPCName}</strong>`
      );
    } else if (this.isNearDealershipDesk) {
      this.ui.showPrompt(
        true,
        `<span class="kbd">E</span> Browse &amp; Buy Vehicles: <strong>Auto Gallery Reception</strong>`
      );
    } else if (this.isRidingTrain && this.currentTrainPose) {
      const pose = this.currentTrainPose;
      if (pose.state === 'dwelling' && pose.currentStationName) {
        this.ui.showPrompt(
          true,
          `<span class="kbd">E</span> Exit at <strong>${pose.currentStationName}</strong> &nbsp;•&nbsp; Departs in ${Math.ceil(pose.dwellRemaining)}s`
        );
      } else {
        this.ui.showPrompt(
          true,
          `🚆 <strong>Silverpine Express</strong> • ${Math.round(pose.speed * 3.6)} km/h • Next: <strong>${pose.nextStationName}</strong> &nbsp;•&nbsp; <span class="kbd">V</span> Window View`
        );
      }
    } else if (this.currentTrainInfo) {
      const info = this.currentTrainInfo;
      this.ui.showPrompt(
        true,
        `<span class="kbd">E</span> Board <strong>Silverpine Express</strong> (${Math.ceil(info.dwellRemaining)}s) • Next: <strong>${info.nextStationName}</strong>`
      );
    } else if (this.isNearHeli) {
      this.ui.showPrompt(
        true,
        `<span class="kbd">F</span> Fly Helicopter: <strong>${this.nearHeliName}</strong>`
      );
    } else if (this.nearTowerElevatorDir === 'to_roof') {
      this.ui.showPrompt(
        true,
        `<span class="kbd">E</span> Go to Roof (Helipad): <strong>Harbor Tower Elevator</strong>`
      );
    } else if (this.nearTowerElevatorDir === 'to_lobby') {
      this.ui.showPrompt(
        true,
        `<span class="kbd">E</span> Go to Lobby: <strong>Harbor Tower Elevator</strong>`
      );
    } else if (this.isNearVendingMachine) {
      this.ui.showPrompt(
        true,
        `<span class="kbd">E</span> Buy Cold Drink ($2): <strong>Corner Bite Vending</strong>`
      );
    } else if (this.currentNearHouseTarget) {
      const t = this.currentNearHouseTarget;
      const actionText =
        t.type === 'door'
          ? `${t.isOpen ? 'Close' : 'Open'} <strong>${t.label}</strong>`
          : (t.type === 'sleep'
            ? `Sleep in <strong>${t.label}</strong>`
            : `Sit on <strong>${t.label}</strong>`);
      this.ui.showPrompt(true, `<span class="kbd">E</span> ${actionText}`);
    } else if (this.currentNearCar) {
      const car = this.currentNearCar;
      const zone = car.getNearbyInteractZone(
        this.sceneManager.player.position.x,
        this.sceneManager.player.position.z
      );
      let actionLabel = '';
      if (zone === 'hood') {
        actionLabel = car.hasEngineHatch()
          ? `${car.hoodOpen ? 'Close' : 'Open'} Front Trunk`
          : `${car.hoodOpen ? 'Close' : 'Open'} Hood`;
      } else if (zone === 'engineHatch') {
        actionLabel = `${car.engineHatchOpen ? 'Close' : 'Open'} Engine Glass`;
      } else if (zone === 'trunk') {
        const rearName = car.bodyType === 'sedan' || car.hasEngineHatch() ? 'Trunk' : 'Tailgate';
        actionLabel = `${car.trunkOpen ? 'Close' : 'Open'} ${rearName}`;
      } else {
        actionLabel = `${(car.doorFLOpen || car.doorFROpen) ? 'Close' : 'Open'} Doors`;
      }
      const roofHint = car.hasOpenableRoof()
        ? ` &nbsp;•&nbsp; <span class="kbd">T</span> ${car.roofOpen ? 'Close' : 'Open'} Roof`
        : car.hasEngineHatch()
          ? ` &nbsp;•&nbsp; <span class="kbd">T</span> ${car.engineHatchOpen ? 'Close' : 'Open'} Engine Glass`
          : '';
      const repairHint = car.hasDamage()
        ? ` &nbsp;•&nbsp; <span class="kbd">X</span> Repair (${Math.round(car.damage)}%)`
        : '';
      if (car.isDisplayLocked) {
        this.ui.showPrompt(
          true,
          `🔒 <strong>${car.name}</strong> (Locked) &nbsp;•&nbsp; <span class="kbd">O</span> ${actionLabel}${roofHint}`
        );
      } else {
        this.ui.showPrompt(
          true,
          `<span class="kbd">F</span> Drive Vehicle: <strong>${car.name}</strong> &nbsp;•&nbsp; <span class="kbd">O</span> ${actionLabel}${roofHint}${repairHint}`
        );
      }
    } else {
      this.ui.showPrompt(false);
    }
  }

  private syncInventoryContext() {
    const targetCar = this.sceneManager.activeCar || this.currentNearCar;
    this.ui.inventoryView.setContext({
      viewMode: this.sceneManager.cameraModePreference,
      isMuted: this.sound.muted,
      vehicleName: targetCar ? targetCar.name : null,
      vehicleDamagePct: targetCar ? targetCar.damage : 0,
      vehicleCanRepair: targetCar ? targetCar.hasDamage() : false
    });
  }

  private repairTargetVehicle() {
    const targetCar = this.sceneManager.activeCar || this.currentNearCar;
    if (!targetCar) {
      this.ui.showToast('🚗 Stand near or sit inside a vehicle to repair it.');
      return;
    }
    if (targetCar.repair()) {
      this.sound.playCarRepair();
      this.mpRoom.sendCarRepair(targetCar.id);
      this.ui.showToast(`🔧 Repaired ${targetCar.name} to 100% mint condition!`);
      if (this.sceneManager.activeCar === targetCar) {
        this.ui.updateDrivingHUD(targetCar.name, targetCar.getSpeedKmh(), targetCar.damage, {
          bodyType: targetCar.bodyType,
          maxSpeedKmh: targetCar.getMaxForwardSpeedKmh(),
          signedSpeedKmh: targetCar.speed * 3.6,
          doorsOpen: targetCar.doorsOpen || targetCar.doorFLOpen || targetCar.doorFROpen,
          roofOpen: targetCar.roofOpen,
          hasRoofToggle: targetCar.bodyType === 'mini',
          lightsOn: targetCar.headlightsOn
        });
      }
      this.updateInteractionPrompt();
      this.syncInventoryContext();
    } else {
      this.ui.showToast(`✨ ${targetCar.name} has no damage.`);
    }
  }

  private bindEvents() {
    window.addEventListener('keydown', (e) => {
      // ESC: Close active modal first, back out of Settings, or toggle the Game / Pause Menu
      if (e.code === 'Escape') {
        e.preventDefault();
        if (this.ui.multiplayerView.isOpen) {
          this.sound.playPageFlip();
          this.ui.multiplayerView.close();
          return;
        }
        if (this.ui.mainMenuView.isOpen) {
          this.sound.playPageFlip();
          this.ui.mainMenuView.handleEscape();
          return;
        }
        if (this.ui.dealershipView.isOpen) {
          // DealershipView handles its own Escape close listener
          return;
        }
        let closedModal = false;
        const clueCard = document.getElementById('clueInspectCard');
        if (clueCard && clueCard.classList.contains('open')) {
          this.ui.hideClueCard();
          closedModal = true;
        }
        if (this.ui.inventoryView.isOpen) { this.ui.inventoryView.hide(); closedModal = true; }
        if (this.ui.cityMapView.isOpen) { this.ui.cityMapView.hide(); closedModal = true; }
        if (this.ui.cameraView.isOpen) { this.ui.cameraView.close(); closedModal = true; }
        if (this.ui.notebookView.isOpen) { this.ui.notebookView.hide(); closedModal = true; }
        if (this.ui.dialogueView.isOpen) { this.ui.dialogueView.close(); closedModal = true; }
        if (this.ui.reportView.isOpen) { this.ui.reportView.hide(); closedModal = true; }
        if (closedModal) return;

        // Open Pause / Game Menu from anywhere in gameplay
        this.sound.playPageFlip();
        this.sceneManager.releasePointerLock();
        this.ui.mainMenuView.setSettings({
          isMuted: this.sound.muted,
          viewMode: this.sceneManager.cameraModePreference,
          graphicsQuality: this.sceneManager.graphicsQuality,
          hdriPreset: this.sceneManager.getHDRIPreset(),
          shadowsEnabled: this.sceneManager.renderer.shadowMap.enabled,
          ambientOcclusionEnabled: this.sceneManager.ambientOcclusionEnabled,
          noiseEnabled: this.sceneManager.proceduralNoiseEnabled
        });
        this.ui.setHudVisible(false);
        this.ui.mainMenuView.openPauseMenu();
        return;
      }

      if (e.code === 'KeyI' || e.code === 'Tab') {
        e.preventDefault();
        if (!this.ui.inventoryView.isOpen && this.ui.isAnyModalOpen()) return;
        this.sound.playPageFlip();
        this.syncInventoryContext();
        this.ui.inventoryView.toggle();
        if (this.ui.inventoryView.isOpen) this.sceneManager.releasePointerLock();
        return;
      }

      // If camera is open, SPACE snaps photo
      if (this.ui.cameraView.isOpen && e.code === 'Space') {
        this.ui.cameraView.snap();
        return;
      }

      // Don't trigger investigation shortcuts if a modal is active
      if (this.ui.isAnyModalOpen()) return;

      // 1. Inspect Clue, Talk to NPC, or House Door / Sit / Sleep Action (E)
      if (e.code === 'KeyE') {
        if (this.activeHouseSeat) {
          const res = this.sceneManager.triggerHouseInteraction();
          if (res) {
            this.sound.playPageFlip();
            this.ui.setSleepOverlay(false);
            this.ui.showToast(res.kind === 'wake' ? '🌅 Refreshed and out of bed.' : `🚶 Stood up from ${res.label}.`);
            this.updateInteractionPrompt();
          }
        } else if (this.isNearNPC) {
          this.ui.hideClueCard();
          this.sceneManager.releasePointerLock();
          this.ui.dialogueView.open();
        } else if (this.currentNearClue) {
          const clue = this.caseManager.discoverClue(this.currentNearClue.id);
          if (clue) {
            this.sound.playClueDiscovered();
            this.ui.showClueCard(clue, (c) => this.ui.cameraView.open(c));
            this.ui.showToast(`🔍 Inspected: ${clue.name}. Logged in notebook.`);
            this.ui.updateHUD();
          }
        } else if (this.isNearDealershipDesk) {
          this.ui.hideClueCard();
          this.sceneManager.releasePointerLock();
          this.ui.dealershipView.open();
        } else if (this.isRidingTrain || this.currentTrainInfo) {
          const res = this.sceneManager.toggleTrainBoarding();
          if (res?.kind === 'boarded') {
            this.sound.playPageFlip();
            this.ui.showToast(`🚆 Boarded Silverpine Express at ${res.stationName}! Next: ${res.nextStationName} • Press [V] for window view.`);
            this.updateInteractionPrompt();
          } else if (res?.kind === 'exited') {
            this.sound.playPageFlip();
            this.ui.showToast(`🚶 Stepped out at ${res.stationName}.`);
            this.updateInteractionPrompt();
          } else if (res?.kind === 'moving') {
            this.ui.showToast(`🚆 Train is moving — wait for ${res.stationName} stop to exit.`);
          }
        } else if (this.nearTowerElevatorDir) {
          const dir = this.sceneManager.useTowerElevator();
          if (dir === 'to_roof') {
            this.sound.playPageFlip();
            this.ui.showToast('🛗 Harbor Tower Roof — Helipad & Helicopter straight ahead! Press [F] to fly.');
            this.updateInteractionPrompt();
          } else if (dir === 'to_lobby') {
            this.sound.playPageFlip();
            this.ui.showToast('🛗 Returned to Harbor Tower ground lobby.');
            this.updateInteractionPrompt();
          }
        } else if (this.isNearVendingMachine) {
          const flavor = this.sceneManager.triggerVendingMachine((name) => {
            this.ui.showToast(`✨ Refreshed! Finished ${name}.`);
          });
          if (flavor) {
            this.sound.playSodaPop();
            this.ui.showToast(`🥤 Dispensed ${flavor.name}!`);
            this.isNearVendingMachine = false;
            this.updateInteractionPrompt();
          }
        } else if (this.currentNearHouseTarget) {
          const res = this.sceneManager.triggerHouseInteraction();
          if (res) {
            if (res.kind === 'door') {
              this.sound.playCarDoor(Boolean(res.isOpen));
              if (this.currentNearHouseTarget?.type === 'door') {
                this.mpRoom.sendHouseDoor(this.currentNearHouseTarget.id, Boolean(res.isOpen));
              }
              this.ui.showToast(`${res.isOpen ? '🚪 Opened' : '🔒 Closed'} ${res.label}.`);
            } else if (res.kind === 'sleep') {
              this.sound.playPageFlip();
              this.ui.setSleepOverlay(true);
              this.ui.showToast(`😴 Sleeping in ${res.label} • Press [E] to wake up`);
            } else if (res.kind === 'sit') {
              this.sound.playPageFlip();
              this.ui.showToast(`🪑 Sitting on ${res.label} • Press [E] to stand up`);
            }
            this.updateInteractionPrompt();
          }
        }
      }

      // 2. Open Camera Viewfinder (C) - use center-framed clue or nearby clue
      else if (e.code === 'KeyC') {
        const aimClue = this.sceneManager.findClueInViewfinder() || this.currentNearClue;
        this.ui.hideClueCard();
        this.sceneManager.releasePointerLock();
        this.ui.cameraView.open(aimClue);
      }

      // 3. Toggle Camera Perspective (V)
      else if (e.code === 'KeyV') {
        this.ui.onToggleView?.();
      }

      // 3a. Equip / Holster 9mm Pistol (G) & Keyboard Fire (Q)
      else if (e.code === 'KeyG') {
        this.ui.onTogglePistol?.();
      }
      else if (e.code === 'KeyQ' && this.sceneManager.player.isPistolEquipped) {
        this.sceneManager.firePistol();
      }
      else if (e.code === 'KeyJ' && !this.sceneManager.player.isPistolEquipped && !this.sceneManager.activeCar) {
        this.sceneManager.performMeleeAttack('punch');
      }
      else if (e.code === 'KeyK' && !this.sceneManager.player.isPistolEquipped && !this.sceneManager.activeCar) {
        this.sceneManager.performMeleeAttack('kick');
      }

      // 3b. Enter or Exit Helicopter / Vehicle (F)
      else if (e.code === 'KeyF') {
        const heliRes = this.sceneManager.toggleEnterExitHelicopter();
        if (heliRes.action === 'entered') {
          this.sceneManager.player.setPistolEquipped(false);
          const ps = this.sceneManager.pistolSystem;
          this.ui.setPistolHUD(false, ps.ammo, ps.magSize, ps.isReloading);
          this.sound.stopEngineAudio();
          this.sound.startHeliAudio();
          this.ui.hideClueCard();
          this.ui.showToast(`🚁 Piloting ${heliRes.name} — spooling rotors! [SPACE] Lift • [WASD] Fly • [Q/E] Yaw • [H] Light`);
          this.updateInteractionPrompt();
          return;
        } else if (heliRes.action === 'airborne') {
          this.ui.showToast('⚠️ Too high to exit! Descend closer to the ground or helipad first.');
          return;
        } else if (heliRes.action === 'exited') {
          this.sound.playPageFlip();
          this.ui.showToast(`🚶 Exited ${heliRes.name} — rotors spooling down.`);
          this.updateInteractionPrompt();
          return;
        }

        const res = this.sceneManager.toggleEnterExitCar();
        if (res.action === 'entered' && res.car) {
          this.sceneManager.player.setPistolEquipped(false);
          const ps = this.sceneManager.pistolSystem;
          this.ui.setPistolHUD(false, ps.ammo, ps.magSize, ps.isReloading);
          if (!res.car.isTwoWheeler()) {
            this.sound.playCarDoor(true);
          }
          this.sound.playCarStart();
          this.sound.startEngineAudio(res.car.bodyType);
          this.ui.hideClueCard();
          this.ui.showToast(`🚗 Driving ${res.car.name} • [WASD] Drive • [O] Doors • [X] Repair • [F] Exit`);
          this.updateInteractionPrompt();
        } else if (res.action === 'locked' && res.car) {
          this.sound.playPageFlip();
          this.ui.showToast(
            res.car.isRemoteOccupied
              ? `🔒 Your partner is currently driving ${res.car.name}!`
              : `🔒 ${res.car.name} is locked for display — use [O] / [T] to open & inspect parts.`
          );
          this.updateInteractionPrompt();
        } else if (res.action === 'exited' && res.car) {
          this.mpRoom.sendVehicleRelease(res.car.getNetworkState());
          this.sound.stopEngineAudio();
          if (!res.car.isTwoWheeler()) {
            this.sound.playCarDoor(true);
          }
          this.sound.playPageFlip();
          this.ui.showToast(`🚶 Exited ${res.car.name}`);
          this.updateInteractionPrompt();
        }
      }

      // 3c. Car Horn while driving (H)
      else if (e.code === 'KeyH' && this.sceneManager.activeCar) {
        this.sound.playCarHorn();
        this.mpRoom.sendCarHorn(this.sceneManager.activeCar.id);
      }

      // 3d. Open / Close Car Hood (front), Trunk (back), or Doors (side / inside) with (O)
      else if (e.code === 'KeyO') {
        if (this.sceneManager.activeCar) {
          const car = this.sceneManager.activeCar;
          const opened = car.toggleDoors();
          this.sound.playCarDoor(opened);
          this.ui.showToast(`${opened ? '🚪 Doors opened' : '🔒 Doors closed'} on ${car.name}`);
          this.updateInteractionPrompt();
        } else if (this.currentNearCar) {
          const car = this.currentNearCar;
          const res = car.toggleZoneAt(
            this.sceneManager.player.position.x,
            this.sceneManager.player.position.z
          );
          this.sound.playCarDoor(res.opened);
          const zoneLabel =
            res.zone === 'hood'
              ? (car.hasEngineHatch() ? 'Front Trunk' : 'Hood')
              : res.zone === 'engineHatch'
                ? 'Engine Glass Hatch'
                : res.zone === 'trunk'
                  ? (car.bodyType === 'sedan' || car.hasEngineHatch() ? 'Trunk' : 'Tailgate')
                  : 'Doors';
          const icon = res.opened
            ? (res.zone === 'hood' ? (car.hasEngineHatch() ? '🧳' : '🔧') : res.zone === 'engineHatch' ? '⚙️' : res.zone === 'trunk' ? '🧳' : '🚪')
            : '🔒';
          this.ui.showToast(`${icon} ${zoneLabel} ${res.opened ? 'opened' : 'closed'} on ${car.name}`);
          this.updateInteractionPrompt();
        }
      }

      // 3e. Toggle Openable Panoramic Roof (Mini Cooper) OR Rear Engine Glass Hatch (Honda NSX) with (T)
      else if (e.code === 'KeyT') {
        const targetCar = this.sceneManager.activeCar || this.currentNearCar;
        if (targetCar && targetCar.hasOpenableRoof()) {
          const opened = targetCar.toggleRoof();
          this.sound.playCarDoor(opened);
          this.ui.showToast(`${opened ? '☀️ Panoramic Roof opened' : '🔒 Panoramic Roof closed'} on ${targetCar.name}`);
          this.updateInteractionPrompt();
        } else if (targetCar && targetCar.hasEngineHatch()) {
          const opened = targetCar.toggleEngineHatch();
          this.sound.playCarDoor(opened);
          this.ui.showToast(`${opened ? '⚙️ Engine Glass Hatch opened (C30A V6)' : '🔒 Engine Glass Hatch closed'} on ${targetCar.name}`);
          this.updateInteractionPrompt();
        }
      }

      // 3e. Toggle Vehicle Headlights on any vehicle (L) — pops NSX headlights up/down!
      else if (e.code === 'KeyL') {
        const targetCar = this.sceneManager.activeCar || this.currentNearCar;
        if (targetCar) {
          const on = targetCar.toggleHeadlights();
          const isPopup = targetCar.hasPopupHeadlights();
          this.sound.playHeadlightToggle(on, isPopup);
          this.ui.showToast(
            isPopup
              ? `💡 Pop-up Headlights ${on ? 'UP (ON)' : 'CLOSED (OFF)'} on ${targetCar.name}`
              : `💡 Headlights ${on ? 'ON' : 'OFF'} on ${targetCar.name}`
          );
          if (this.sceneManager.activeCar === targetCar) {
            this.ui.updateDrivingHUD(targetCar.name, targetCar.getSpeedKmh(), targetCar.damage, {
              bodyType: targetCar.bodyType,
              maxSpeedKmh: targetCar.getMaxForwardSpeedKmh(),
              signedSpeedKmh: targetCar.speed * 3.6,
              doorsOpen: targetCar.doorsOpen || targetCar.doorFLOpen || targetCar.doorFROpen,
              roofOpen: targetCar.roofOpen,
              hasRoofToggle: targetCar.bodyType === 'mini',
              isDrifting: targetCar.isDrifting || targetCar.brakingHard,
              lightsOn: targetCar.headlightsOn
            });
          }
          this.updateInteractionPrompt();
        }
      }

      // 3f. Repair Damaged Vehicle while inside or near vehicle (X)
      else if (e.code === 'KeyX') {
        this.repairTargetVehicle();
      }

      // 4. Open Notebook (N) — only inside the mission building
      else if (e.code === 'KeyN') {
        if (!this.sceneManager.isInsideMissionBuilding()) return;
        this.sound.playPageFlip();
        this.ui.notebookView.toggle();
        if (this.ui.notebookView.isOpen) this.sceneManager.releasePointerLock();
      }

      // 5. Reload Pistol (R) in open world when gun is equipped; File Report only inside the mission building
      else if (e.code === 'KeyR') {
        if (this.sceneManager.player.isPistolEquipped && !this.sceneManager.activeCar) {
          const ps = this.sceneManager.pistolSystem;
          if (ps.startReload()) {
            this.sound.playPageFlip();
            this.ui.setPistolHUD(true, ps.ammo, ps.magSize, ps.isReloading);
            this.ui.showToast('🔄 Reloading 9mm...');
          }
        } else if (this.sceneManager.isInsideMissionBuilding()) {
          this.sceneManager.releasePointerLock();
          this.ui.reportView.show();
        }
      }

      // 6. Open City Map (M)
      else if (e.code === 'KeyM') {
        this.sound.playPageFlip();
        this.ui.cityMapView.toggle();
        if (this.ui.cityMapView.isOpen) this.sceneManager.releasePointerLock();
      }
    });
  }
}

// Bootstrap
window.addEventListener('DOMContentLoaded', () => {
  const app = new App();
  (window as any).app = app;
  if (new URLSearchParams(window.location.search).get('exportGodot') === '1') {
    window.setTimeout(async () => {
      try {
        const mod = await import('./tools/exportWorldToGodot');
        const res = await mod.exportWorldToGodot((app as any).sceneManager);
        console.log('[GodotExport] DONE', res);
        document.title = `EXPORTED:${res.worldMB}MB:${res.meshes}`;
      } catch (err) {
        console.error('[GodotExport] FAILED', err);
        document.title = 'EXPORT_FAILED';
      }
    }, 3500);
  }
});

