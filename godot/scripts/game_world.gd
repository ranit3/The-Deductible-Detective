extends Node3D

## THE DEDUCTIBLE DETECTIVE — GODOT 4.8 NATIVE PC EDITION (SLICE 1)
## Native Vulkan Forward+ + Jolt Physics + Blender rigged GLB vehicles, tower & detective!

@onready var _cam: Camera3D = $Camera3D
@onready var _sun: DirectionalLight3D = $SunLight
@onready var _world_env: WorldEnvironment = $WorldEnvironment

var _hud: GameHUD
var _settings_menu: SettingsMenu
var _mouse_sens: float = 1.0
var _player: PlayerController
var _cars: Array[CarController] = []
var _heli: HelicopterController
var _train: TrainController
var _showroom: ShowroomController
var _camp: CampController
var _hills: HillDetailController
var _chunk_mgr: WorldChunkManager
var _chunk_overlay: ChunkDebugOverlay
var _pistol: PistolSystem
var _is_aiming: bool = false
var _aim_blend: float = 0.0
var _base_fov: float = 62.0
var _world_particles: WorldParticles
var _volumetrics: VolumetricLighting
var _occlusion: OcclusionCuller
var _baked_ao: BakedAOLighting
var _tower_info: Dictionary = {}

var _active_car: CarController = null
var _active_heli: HelicopterController = null
var _active_train: bool = false
var _active_seat: Dictionary = {}
var _seats: Array[Dictionary] = []
var _doors: Array[Dictionary] = []
var _entering_car: CarController = null
var _exiting_car: CarController = null
var _car_anim_timer: float = 0.0

var _cam_yaw: float = 0.0
var _cam_pitch: float = -0.24
var _cam_smooth_yaw: float = 0.0
var _cam_smooth_pitch: float = -0.24
var _cam_dist: float = 6.2
var _cam_mode: int = 0 # 0=TPP, 1=TPP Close, 2=FPP (First Person)
var _cam_target: Vector3 = Vector3(-11.0, 1.7, -1.6)
var _cam_orbit_idle: float = 0.0 # Time since last mouse look while driving/flying
var _vehicle_yaw_offset: float = 0.0
var _mouse_captured: bool = true

func _ready() -> void:
	# True GTA-style 360° free mouse-look (press Esc anytime to free cursor; click game to re-lock!)
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	_mouse_captured = true

	# 1. Build city roads, hills, trees, and Harbor Tower w/ rooftop helipad
	_tower_info = CityBuilder.build_world(self)
	_chunk_mgr = _tower_info.get("chunk_mgr", null)
	_seats = WorldInteractions.get_all_seats()
	_doors = _tower_info.get("doors", [])

	# 2. Spawn HUD & Escape Pause/Settings Menu (loads user://settings.cfg automatically!)
	_hud = GameHUD.new()
	_hud.vehicle_selected.connect(_on_showroom_vehicle_selected)
	add_child(_hud)

	_settings_menu = SettingsMenu.new()
	_settings_menu.settings_changed.connect(_apply_settings)
	_settings_menu.resumed.connect(func(): _set_mouse_captured(true))
	_settings_menu.quit_requested.connect(func(): get_tree().quit())
	add_child(_settings_menu)
	_apply_settings(_settings_menu.cfg)

	# Capture mouse AFTER window & settings initialize (Windows ignores capture if called too early!)
	call_deferred("_set_mouse_captured", true)

	# 2b. Mount Auto Gallery Motors Showroom (6 display vehicles, rotating NSX turntable, roof cutaway, [E] catalog)
	_showroom = ShowroomController.new()
	add_child(_showroom)
	_showroom.setup(self, _tower_info.get("turntable_meshes", []), _tower_info.get("showroom_roof_nodes", []))

	# 2c. Mount moving 3-car Silverpine Express commuter train on exact RailNetwork loop!
	_train = TrainController.new()
	add_child(_train)

	# 2d. Restore Silverpine Camp fire, embers, lantern glow, lily bobbing, pond water & perimeter pines!
	_camp = CampController.new()
	add_child(_camp)
	_camp.setup(self, _tower_info.get("camp_flames", []), _tower_info.get("camp_lilies", []), _tower_info.get("water_nodes", []))

	# 2e. Restore Pinecrest Hills & East Ridge procedural grass/cliff detail + MultiMesh pine forest & rocks!
	_hills = HillDetailController.new()
	add_child(_hills)
	_hills.setup(_tower_info.get("terrain_nodes", []))

	# 2f. [F3] 3D World Grid, Plot Labels & Coordinate Inspector + [F4] Copy coords!
	_chunk_overlay = ChunkDebugOverlay.new()
	add_child(_chunk_overlay)

	# 2g. Pistol Combat System ([G] Equip/Holster, Left Click Fire, [R] Reload!)
	_pistol = PistolSystem.new()
	add_child(_pistol)

	# 2h. Ambient GPU Particles (Cafe steam, house chimney, camp fireflies & air motes)
	_world_particles = WorldParticles.new()
	add_child(_world_particles)

	# 2i. GL-Compatibility Volumetric Light Beams & Sun God-Rays (auto-scales by Day/Golden/Overcast/Night!)
	_volumetrics = VolumetricLighting.new()
	add_child(_volumetrics)

	# 2j. Dual-Mode Occlusion Culling (native BoxOccluder3D + GL-Compat analytical ray-vs-AABB!)
	_occlusion = OcclusionCuller.new()
	add_child(_occlusion)

	# 2k. Baked Ambient Occlusion contact pads & shadow-free interior GI bounce lights
	_baked_ao = BakedAOLighting.new()
	add_child(_baked_ao)

	# 2l. Shared 512×512 Architectural Trim Sheet batch (1 single draw call for all trims!)
	TrimSheetLibrary.build_city_trims(self)

	# 2m. Seeded Procedural District Generator (fills LOT_W1..W4 & LOT_S3 using shared Trim Sheet!)
	var proc_gen := ProceduralDistrictGen.new()
	add_child(proc_gen)
	proc_gen.generate(_chunk_mgr, 2027)

	# 3. Spawn Player Detective on Main Street right between Bakery, Hawthorne House & Corner Bite Cafe
	_player = PlayerController.new()
	_player.name = "DetectivePlayer"
	_player.position = Vector3(-11.0, 0.25, -1.6)
	_player.rotation.y = PI
	add_child(_player)

	# 4. Spawn all 5 rigged GLB vehicles cleanly on Main Street & Harbor Avenue!
	_spawn_car("Mercedes W210 Navy",   "res://assets/models/cars/executive_sedan.glb", Vector3(-18.5, 0.22, -4.2),  PI * 0.5, Color(0.11, 0.19, 0.34), 0.38)
	_spawn_car("Mercedes W210 Silver", "res://assets/models/cars/executive_sedan.glb", Vector3(-34.0, 0.22, -45.5), PI * 0.5, Color(0.76, 0.79, 0.84), 0.52)
	_spawn_car("Honda Civic EK9",      "res://assets/models/cars/civic_ek9.glb",       Vector3(-4.0,  0.22, -4.2),  PI * 0.5, Color(0.95, 0.95, 0.92), 0.16)
	_spawn_car("Porsche 930 Turbo",    "res://assets/models/cars/porsche_930.glb",     Vector3(5.0,   0.22, -4.2),  PI * 0.5, Color(0.78, 0.11, 0.13), 0.28)
	_spawn_car("Mini Cooper S",        "res://assets/models/cars/mini_cooper.glb",     Vector3(-27.0, 0.22, -4.2),  PI * 0.5, Color(0.23, 0.44, 0.31), 0.28)
	_spawn_car("Honda NSX Type R",     "res://assets/models/cars/honda_nsx.glb",       Vector3(14.0,  0.22, -4.2),  PI * 0.5, Color(0.80, 0.08, 0.10), 0.24)

	# 5. Spawn Bell-206 Helicopter parked on Harbor Tower Rooftop Helipad!
	_heli = HelicopterController.new()
	_heli.name = "HarborBell206"
	_heli.position = _tower_info["pad_center"]
	_heli.helipad_bounds = {
		"min_x": _tower_info["center"].x - 11.4,
		"max_x": _tower_info["center"].x + 11.4,
		"min_z": _tower_info["center"].z - 6.9,
		"max_z": _tower_info["center"].z + 6.9,
		"y": _tower_info["roof_y"],
	}
	add_child(_heli)

	# 6. Spawn lively walking pedestrians on exact raised sidewalks & crosswalks
	#    (mapped from Three.js CITY_FOOTPATH_NODES + Harbor Tower lobby promenade)
	_spawn_npc("res://assets/models/claimant.glb", 1.38, [
		Vector3(-25.5, 0.10, -10.3), Vector3(9.1, 0.10, -10.6),
		Vector3(9.4, 0.10, -24.2), Vector3(-26.2, 0.10, -24.2)
	])
	_spawn_npc("res://assets/models/npcs/james.glb", 1.54, [
		Vector3(9.1, 0.10, -10.6), Vector3(-26.2, 0.10, -10.3),
		Vector3(-26.2, 0.10, -2.7), Vector3(9.1, 0.10, -2.4),
		Vector3(22.3, 0.10, -2.4), Vector3(22.3, 0.10, -10.6)
	])
	_spawn_npc("res://assets/models/npcs/kate.glb", 1.42, [
		Vector3(-26.0, 0.10, -2.7), Vector3(9.1, 0.10, -2.4),
		Vector3(9.4, 0.10, 20.2), Vector3(-26.2, 0.10, 20.2)
	])
	_spawn_npc("res://assets/models/npcs/leonard.glb", 1.26, [
		Vector3(9.1, 0.10, -2.4), Vector3(-26.2, 0.10, -2.7),
		Vector3(-26.2, 0.10, -10.3), Vector3(9.1, 0.10, -10.6)
	])
	_spawn_npc("res://assets/models/npcs/kate.glb", 1.46, [
		Vector3(-45.5, 0.10, -50.2), Vector3(-23.5, 0.10, -50.2)
	])
	_spawn_npc("res://assets/models/npcs/james.glb", 1.36, [
		Vector3(-23.5, 0.10, -49.5), Vector3(-45.5, 0.10, -49.5)
	])
	_spawn_npc("res://assets/models/npcs/leonard.glb", 1.22, [
		Vector3(22.3, 0.10, -10.6), Vector3(30.2, 0.10, -10.3),
		Vector3(30.2, 0.10, -24.2), Vector3(22.0, 0.10, -24.2)
	])
	_spawn_npc("res://assets/models/claimant.glb", 1.44, [
		Vector3(22.3, 0.10, -2.4), Vector3(30.2, 0.10, -2.7),
		Vector3(30.2, 0.10, 20.2), Vector3(22.0, 0.10, 20.2)
	])

	# 6b. Real rigged Mixamo Cafe Chef/Baker inside Corner Bite Cafe (replaces stripped placeholder meshes!)
	var baker := NPCWalker.new()
	baker.name = "CornerBiteBaker"
	baker.model_path = "res://assets/models/claimant.glb"
	baker.position = Vector3(-21.25, 0.16, -18.85)
	baker.rotation.y = -PI * 0.5 # Face West directly toward ordering counter & stools!
	baker.player_ref = _player
	baker.cam_ref = _cam
	baker.cars_ref = _cars
	add_child(baker)

	_hud.show_toast("Welcome to Godot 4.8 + Jolt Physics! Press [F] to drive cars or fly the rooftop helicopter.", 4.2)

func _spawn_car(cname: String, path: String, pos: Vector3, yaw: float, color: Color, metallic: float) -> CarController:
	var c := CarController.new()
	c.display_name = cname
	c.model_path = path
	c.paint_color = color
	c.paint_metallic = metallic
	c.position = pos
	c.rotation.y = yaw
	add_child(c)
	_cars.append(c)
	return c

func _spawn_npc(path: String, speed: float, pts: Array) -> void:
	var w := NPCWalker.new()
	w.model_path = path
	w.walk_speed = speed
	w.player_ref = _player
	w.cam_ref = _cam
	w.cars_ref = _cars
	var typed_pts: Array[Vector3] = []
	for p in pts:
		typed_pts.append(p)
	w.waypoints = typed_pts
	w.position = typed_pts[0]
	add_child(w)

func _apply_settings(cfg: Dictionary) -> void:
	var vp := get_viewport()
	var quality := String(cfg.get("quality", "balanced"))
	if quality == "fast":
		vp.scaling_3d_scale = 0.75
		vp.msaa_3d = Viewport.MSAA_DISABLED
		_sun.directional_shadow_max_distance = 55.0
	elif quality == "balanced":
		vp.scaling_3d_scale = 1.0
		vp.msaa_3d = Viewport.MSAA_2X
		_sun.directional_shadow_max_distance = 95.0
	else:
		vp.scaling_3d_scale = 1.0
		vp.msaa_3d = Viewport.MSAA_4X
		_sun.directional_shadow_max_distance = 135.0

	_sun.shadow_enabled = bool(cfg.get("shadows", true))
	_base_fov = float(cfg.get("fov", 62.0))
	_cam.fov = _base_fov
	_mouse_sens = float(cfg.get("sensitivity", 1.0))

	if _chunk_mgr:
		_chunk_mgr.set_quality_mode(quality)
		_chunk_mgr.update_streaming(_cam_target, 0.0, true)

	DisplayServer.window_set_vsync_mode(
		DisplayServer.VSYNC_ENABLED if bool(cfg.get("vsync", true)) else DisplayServer.VSYNC_DISABLED
	)
	var want_fs := bool(cfg.get("fullscreen", false))
	var cur_fs := DisplayServer.window_get_mode() == DisplayServer.WINDOW_MODE_FULLSCREEN
	if want_fs != cur_fs:
		DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_FULLSCREEN if want_fs else DisplayServer.WINDOW_MODE_WINDOWED)

	if _volumetrics:
		_volumetrics.set_sky_mode(String(cfg.get("sky", "day")))
	if _baked_ao:
		_baked_ao.set_sky_mode(String(cfg.get("sky", "day")))

	var env := _world_env.environment if _world_env else null
	if env:
		var sky_mat := env.sky.sky_material as ProceduralSkyMaterial if (env.sky and env.sky.sky_material is ProceduralSkyMaterial) else null
		var sky_mode := String(cfg.get("sky", "day"))
		if sky_mode == "golden":
			_sun.light_color = Color(1.0, 0.78, 0.52)
			_sun.light_energy = 1.25
			_sun.rotation = Vector3(deg_to_rad(-18.0), deg_to_rad(52.0), 0.0)
			env.ambient_light_energy = 0.28
			env.fog_light_color = Color(0.84, 0.62, 0.44)
			env.fog_density = 0.0020
			env.tonemap_exposure = 0.86
			if sky_mat:
				sky_mat.sky_top_color = Color(0.22, 0.28, 0.54)
				sky_mat.sky_horizon_color = Color(0.92, 0.58, 0.34)
		elif sky_mode == "overcast":
			_sun.light_color = Color(0.86, 0.90, 0.96)
			_sun.light_energy = 0.72
			_sun.rotation = Vector3(deg_to_rad(-52.0), deg_to_rad(30.0), 0.0)
			env.ambient_light_energy = 0.44
			env.fog_light_color = Color(0.66, 0.71, 0.76)
			env.fog_density = 0.0024
			env.tonemap_exposure = 0.88
			if sky_mat:
				sky_mat.sky_top_color = Color(0.38, 0.44, 0.52)
				sky_mat.sky_horizon_color = Color(0.68, 0.72, 0.76)
		elif sky_mode == "night":
			_sun.light_color = Color(0.54, 0.66, 0.95)
			_sun.light_energy = 0.32
			_sun.rotation = Vector3(deg_to_rad(-42.0), deg_to_rad(-35.0), 0.0)
			env.ambient_light_energy = 0.14
			env.fog_light_color = Color(0.06, 0.09, 0.16)
			env.fog_density = 0.0026
			env.tonemap_exposure = 0.92
			if sky_mat:
				sky_mat.sky_top_color = Color(0.02, 0.04, 0.10)
				sky_mat.sky_horizon_color = Color(0.08, 0.12, 0.22)
		else: # day
			_sun.light_color = Color(1.0, 0.94, 0.84)
			_sun.light_energy = 1.15
			_sun.rotation = Vector3(deg_to_rad(-45.0), deg_to_rad(40.0), 0.0)
			env.ambient_light_energy = 0.34
			env.fog_light_color = Color(0.60, 0.71, 0.84)
			env.fog_density = 0.0014
			env.tonemap_exposure = 0.84
			if sky_mat:
				sky_mat.sky_top_color = Color(0.16, 0.34, 0.64)
				sky_mat.sky_horizon_color = Color(0.56, 0.68, 0.82)

func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_FOCUS_IN:
		var menu_open := (_settings_menu and _settings_menu.is_open()) or (_hud and _hud.is_showroom_open())
		if not menu_open:
			call_deferred("_set_mouse_captured", true)

func _set_mouse_captured(captured: bool) -> void:
	_mouse_captured = captured
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED if captured else Input.MOUSE_MODE_VISIBLE

func _input(event: InputEvent) -> void:
	var menu_open := (_settings_menu and _settings_menu.is_open()) or (_hud and _hud.is_showroom_open())
	if menu_open:
		return

	# Always-on free 360° mouse-look (runs in _input so HUD overlays never swallow motion!)
	if event is InputEventMouseMotion:
		if Input.mouse_mode != Input.MOUSE_MODE_CAPTURED:
			_set_mouse_captured(true)
		var rel: Vector2 = event.relative
		if rel.length_squared() > 0.0:
			var aim_mul := 0.62 if _is_aiming else 1.0
			var sens_x := 0.0032 * _mouse_sens * aim_mul
			var sens_y := 0.0028 * _mouse_sens * aim_mul
			if _active_car or _active_heli:
				_vehicle_yaw_offset = wrapf(_vehicle_yaw_offset - rel.x * sens_x, -PI, PI)
				var p_min := -1.15 if _cam_mode == 2 else -1.05
				var p_max := 1.15 if _cam_mode == 2 else 0.28
				_cam_pitch = clampf(_cam_pitch - rel.y * sens_y, p_min, p_max)
				_cam_orbit_idle = 0.0
			else:
				_cam_yaw = wrapf(_cam_yaw - rel.x * sens_x, -PI, PI)
				var p_min := -1.28 if _cam_mode == 2 else -1.12
				var p_max := 1.28 if _cam_mode == 2 else 0.36
				_cam_pitch = clampf(_cam_pitch - rel.y * sens_y, p_min, p_max)

func _unhandled_input(event: InputEvent) -> void:
	if _settings_menu and _settings_menu.is_open():
		if event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_ESCAPE:
			_settings_menu.close_menu()
		return

	if _hud and _hud.is_showroom_open():
		if Input.mouse_mode != Input.MOUSE_MODE_VISIBLE:
			_set_mouse_captured(false)
		if event is InputEventKey and event.pressed and not event.echo:
			if event.keycode == KEY_ESCAPE:
				_hud.close_showroom_catalog()
				_set_mouse_captured(true)
			elif event.keycode >= KEY_1 and event.keycode <= KEY_6:
				_on_showroom_vehicle_selected(event.keycode - KEY_1)
				_hud.close_showroom_catalog()
				_set_mouse_captured(true)
		return

	if event is InputEventKey and event.pressed and not event.echo:
		if event.keycode == KEY_ESCAPE:
			_set_mouse_captured(false)
			_settings_menu.open_menu()
			return
		elif event.keycode == KEY_G and not _active_car and not _active_heli and not _active_train and _active_seat.is_empty():
			var eq := _pistol.toggle_equip()
			_player.set_pistol_equipped(eq)
			_hud.set_crosshair_visible(eq)
			if not eq:
				_is_aiming = false
				_player.set_aiming(false)
				_hud.set_crosshair_aiming(false)
			_hud.show_toast("Pistol EQUIPPED [RMB Aim • LMB Fire • R Reload • G Holster]" if eq else "Pistol holstered", 2.6)
			return
		elif event.keycode == KEY_R and _pistol.equipped:
			if _pistol.start_reload():
				_hud.show_toast("Reloading pistol...", 1.2)
			return
		elif event.keycode == KEY_T:
			var target_t := _get_target_car_for_panels()
			if target_t:
				var tr := target_t.toggle_roof_or_hatch()
				_hud.show_toast(String(tr.label))
			return
		elif event.keycode == KEY_F1:
			var shown := _hud.toggle_controls()
			_hud.show_toast("Controls hint " + ("SHOWN [F1]" if shown else "HIDDEN [F1]"), 1.5)
		elif event.keycode == KEY_F3:
			var on := _chunk_overlay.toggle()
			_hud.show_toast("World Grid & Coordinates [F3] " + ("ON • [F4] Copy Pos" if on else "OFF"), 2.0)
		elif event.keycode == KEY_F4:
			var clip := _chunk_overlay.get_clipboard_string(_player.global_position, _chunk_mgr)
			DisplayServer.clipboard_set(clip)
			_hud.show_toast("Copied: " + clip, 3.2)
		elif event.keycode == KEY_F11:
			_settings_menu.cfg["fullscreen"] = not bool(_settings_menu.cfg["fullscreen"])
			_apply_settings(_settings_menu.cfg)
			_settings_menu.save_settings()

	if event is InputEventMouseButton and event.pressed:
		if event.button_index == MOUSE_BUTTON_WHEEL_UP:
			_cam_dist = clampf(_cam_dist - 0.6, 2.8, 16.0)
		elif event.button_index == MOUSE_BUTTON_WHEEL_DOWN:
			_cam_dist = clampf(_cam_dist + 0.6, 2.8, 16.0)
		elif Input.mouse_mode != Input.MOUSE_MODE_CAPTURED:
			_set_mouse_captured(true)
			return
		elif event.button_index == MOUSE_BUTTON_LEFT and _pistol and _pistol.equipped and not _active_car and not _active_heli and not _active_train and _active_seat.is_empty():
			var res := _pistol.try_fire(_cam, _player.get_muzzle_world_pos(), _player.get_rid())
			if bool(res.get("fired", false)):
				_player.trigger_recoil()
				_cam_pitch = clampf(_cam_pitch + 0.025, -1.28, 1.28)
			return

	if event.is_action_pressed("camera_toggle"):
		_cam_mode = (_cam_mode + 1) % 3
		if _cam_mode == 0:
			_cam_dist = 6.2
			_cam_pitch = clampf(_cam_pitch, -1.12, 0.36)
			_hud.show_toast("Camera: Third Person (TPP)", 1.6)
		elif _cam_mode == 1:
			_cam_dist = 3.8
			_cam_pitch = clampf(_cam_pitch, -1.12, 0.36)
			_hud.show_toast("Camera: Third Person Close", 1.6)
		else:
			_cam_pitch = clampf(_cam_pitch, -0.4, 0.4)
			_hud.show_toast("Camera: First Person (FPP) • Press [V] to switch", 2.0)
		_sync_player_fpp_visibility()
	elif event.is_action_pressed("interact"):
		_try_elevator()
	elif event.is_action_pressed("enter_vehicle"):
		_try_enter_exit_vehicle()
	elif event.is_action_pressed("toggle_doors"):
		var target_c := _get_target_car_for_panels()
		if target_c:
			var op := target_c.toggle_doors()
			_hud.show_toast("Doors " + ("opened" if op else "closed"))
	elif event.is_action_pressed("toggle_hood"):
		var target_c := _get_target_car_for_panels()
		if target_c:
			var op := target_c.toggle_hood()
			_hud.show_toast("Hood " + ("opened" if op else "closed"))
	elif event.is_action_pressed("toggle_trunk"):
		var target_c := _get_target_car_for_panels()
		if target_c:
			var op := target_c.toggle_trunk()
			_hud.show_toast("Trunk " + ("opened" if op else "closed"))
	elif event.is_action_pressed("toggle_lights"):
		if _active_car:
			var on := _active_car.toggle_lights()
			_hud.show_toast("Headlights " + ("ON" if on else "OFF"))
		elif _active_heli:
			var on := _active_heli.toggle_lights()
			_hud.show_toast("Searchlight " + ("ON" if on else "OFF"))
		else:
			var target_l := _get_target_car_for_panels()
			if target_l:
				var on := target_l.toggle_lights()
				_hud.show_toast("Headlights " + ("ON" if on else "OFF"))
	elif event.is_action_pressed("repair_vehicle") and _active_car:
		_active_car.repair()
		_hud.show_toast("Vehicle repaired to 100%")

func _get_target_car_for_panels() -> CarController:
	if _active_car:
		return _active_car
	var near := _find_nearest_car()
	if near:
		return near
	return _showroom.find_nearest_display_car(_player.global_position) if _showroom else null

func _sync_player_fpp_visibility() -> void:
	if _player and _player.model_root:
		var hide_body := (_cam_mode == 2 and not _active_car and not _active_heli and not _active_train and not _entering_car and not _exiting_car)
		_player.model_root.visible = not hide_body

func _on_showroom_vehicle_selected(index: int) -> void:
	var spawned := _showroom.spawn_purchased_vehicle(self, index)
	_set_mouse_captured(true)
	if spawned:
		_cars.append(spawned)
		_hud.show_toast("Delivered " + spawned.display_name + " outside on South Bay Drive!", 3.8)

func _try_elevator() -> void:
	if _active_car or _active_heli or _entering_car or _exiting_car:
		return
	# 0. Exit / Board Silverpine Express commuter train
	if _active_train:
		var exit_info := _train.try_exit()
		if not exit_info.is_empty():
			_active_train = false
			_player.global_position = exit_info.position
			_player.reset_physics_interpolation()
			_player.visible = true
			_player.control_enabled = true
			_cam_target = _player.global_position + Vector3(0, 1.48, 0)
			_hud.show_toast("Stepped off at " + String(exit_info.station_name) + ".")
		else:
			_hud.show_toast("Train is moving — wait until it stops at the next station to exit.")
		return
	var binfo := _train.get_boarding_info(_player.global_position)
	if not binfo.is_empty():
		if _train.board():
			_active_train = true
			_player.visible = false
			_player.control_enabled = false
			_hud.show_toast("Aboard Silverpine Express! Next stop: " + String(binfo.next_station))
		return
	# 0b. Auto Gallery Showroom Reception Desk [E]
	if _showroom.is_near_reception_desk(_player.global_position):
		_set_mouse_captured(false)
		_hud.open_showroom_catalog(ShowroomController.CATALOG)
		return
	# 1. Stand up / wake up if currently seated on a chair, barstool, sofa, or bed
	if _active_seat.size() > 0:
		var lbl: String = _active_seat.label
		var is_sleep: bool = _active_seat.kind == "sleep"
		_player.exit_seat(_active_seat.exit_pos)
		_active_seat = {}
		_cam_target = _player.global_position + Vector3(0, 1.48, 0)
		_hud.show_toast(("Refreshed and out of bed." if is_sleep else "Stood up from " + lbl + "."))
		return
	# 2. Harbor Tower Elevator (Ground Lobby <-> Rooftop Helipad)
	var lobby: Vector3 = _tower_info["lobby_door"]
	var roof: Vector3 = _tower_info["roof_door"]
	if _player.global_position.distance_to(lobby) < 3.6:
		_player.global_position = roof + Vector3(-1.3, 0.25, 0.0)
		_player.reset_physics_interpolation()
		_cam_target = _player.global_position + Vector3(0, 1.48, 0)
		_player.rotation.y = -PI * 0.5
		_cam_yaw = PI * 0.5
		_hud.show_toast("Harbor Tower Roof — Helipad & Bell-206 straight ahead! Press [F] to fly.")
		return
	elif _player.global_position.distance_to(roof) < 3.4:
		_player.global_position = lobby + Vector3(0.0, 0.25, 1.8)
		_player.reset_physics_interpolation()
		_cam_target = _player.global_position + Vector3(0, 1.48, 0)
		_player.rotation.y = 0.0
		_cam_yaw = PI
		_hud.show_toast("Returned to Harbor Tower ground lobby.")
		return
	# 3. Open/Close Hawthorne Residence Doors (Front, Back, Garage Interior, Balcony French Doors)
	var near_door := _find_nearest_door()
	if near_door.size() > 0:
		var now_open: bool = not bool(near_door.is_open)
		near_door["is_open"] = now_open
		var col: CollisionShape3D = near_door.col
		if col:
			col.disabled = now_open
		_hud.show_toast(("Opened " if now_open else "Closed ") + String(near_door.label) + ".")
		return
	# 4. Interactive Cafe Stools, Patio Chairs, House Sofa, Dining Chairs & Bed
	var near_seat := WorldInteractions.find_nearest_seat(_player.global_position, _seats)
	if near_seat.size() > 0:
		_active_seat = near_seat
		_player.enter_seat(near_seat)
		_cam_target = _player.global_position + Vector3(0, 1.15, 0)
		var action_msg: String = "Sleeping in " if near_seat.kind == "sleep" else "Sitting on "
		_hud.show_toast(action_msg + String(near_seat.label) + " • Press [E] to " + ("wake up" if near_seat.kind == "sleep" else "stand up"))
		return
	# 5. Context-aware [E] Car Panel Interaction (Hood / Doors / Trunk on any parked or display car!)
	var target_car := _get_target_car_for_panels()
	if target_car:
		var msg := target_car.interact_nearest_panel(_player.global_position)
		if not msg.is_empty():
			_hud.show_toast(target_car.display_name + ": " + msg)

func _try_enter_exit_vehicle() -> void:
	if _entering_car or _exiting_car:
		return
	if _active_heli:
		if not _heli.can_exit_safely():
			_hud.show_toast("Descend closer to ground or helipad before exiting!")
			return
		_heli.is_occupied = false
		_player.global_position = _heli.get_exit_position() + Vector3(0, 0.15, 0)
		_player.visible = true
		_player.control_enabled = true
		_active_heli = null
		_hud.show_toast("Exited helicopter — rotors spooling down.")
		return

	if _active_car:
		var c := _active_car
		c.is_occupied = false
		c.pulse_driver_door(1.1)
		_active_car = null
		_exiting_car = c
		_car_anim_timer = 0.0
		_player.visible = true
		_hud.show_toast("Exited " + c.display_name)
		return

	# Check helicopter first
	if _player.global_position.distance_to(_heli.global_position) < 6.0 and absf(_player.global_position.y - _heli.global_position.y) < 3.5:
		_heli.is_occupied = true
		_active_heli = _heli
		_player.visible = false
		_player.control_enabled = false
		_hud.show_toast("Piloting Bell-206! [SPACE] Lift • [WASD] Pitch/Bank • [Q/E] Yaw • [H] Light")
		return

	# Otherwise find nearest car
	var best := _find_nearest_car()
	if best:
		best.pulse_driver_door(1.25)
		_entering_car = best
		_car_anim_timer = 0.0
		_player.control_enabled = false

func _find_nearest_door() -> Dictionary:
	var best: Dictionary = {}
	var best_d := 999.0
	for d in _doors:
		var dp: Vector3 = d.pos
		if absf(_player.global_position.y - dp.y) > 1.8:
			continue
		var dist := Vector2(_player.global_position.x - dp.x, _player.global_position.z - dp.z).length()
		if dist <= float(d.radius) and dist < best_d:
			best_d = dist
			best = d
	return best

func _find_nearest_car() -> CarController:
	var best: CarController = null
	var best_d := 4.4
	for c in _cars:
		var d := _player.global_position.distance_to(c.global_position)
		if d < best_d:
			best_d = d
			best = c
	return best

func _physics_process(delta: float) -> void:
	if _entering_car:
		_car_anim_timer += delta
		var p := minf(1.0, _car_anim_timer / 1.12)
		_player.set_car_enter_pose(p, _entering_car.global_transform, _entering_car.exit_offset)
		if p >= 1.0:
			_entering_car.is_occupied = true
			_active_car = _entering_car
			_entering_car = null
			_player.visible = false
			_player.clear_car_enter_pose()
			_hud.show_toast("Driving " + _active_car.display_name + " • [WASD] • [Space] Drift • [O/K/L] Panels • [H] Lights")
	elif _exiting_car:
		_car_anim_timer += delta
		var p := minf(1.0, _car_anim_timer / 1.02)
		_player.set_car_enter_pose(1.0 - p, _exiting_car.global_transform, _exiting_car.exit_offset)
		if p >= 1.0:
			var stand := _exiting_car.global_transform * Vector3(_exiting_car.exit_offset * 0.92, 0.25, -0.06)
			_player.global_position = stand
			_exiting_car = null
			_player.clear_car_enter_pose()
			_player.control_enabled = true
	elif _active_heli:
		_player.global_position = _active_heli.global_position
	elif _active_train:
		var rpose := _train.get_ride_pose()
		_player.global_position = rpose.position
	elif _active_car:
		_player.global_position = _active_car.global_position
	elif _active_seat.size() > 0:
		pass
	else:
		_player.move_player(delta, _cam_yaw, _cam_pitch)
		if _train:
			_train.push_out_player(_player)

func _process(delta: float) -> void:
	var dt := minf(delta, 0.05)
	# Smoothly swing Hawthorne Residence hinged doors open/closed
	for d in _doors:
		var target_p := 1.0 if bool(d.is_open) else 0.0
		var cur_p: float = float(d.progress)
		if absf(target_p - cur_p) > 0.002:
			cur_p = lerpf(cur_p, target_p, minf(1.0, 7.5 * dt))
			d["progress"] = cur_p
			var ease_p := cur_p * cur_p * (3.0 - 2.0 * cur_p)
			for pv in d.pivots:
				var pnode: Node3D = pv.node
				pnode.rotation.y = float(pv.open_y) * ease_p
	if _showroom and not _active_train:
		_showroom.update_cutaway(_player.global_position)
	if _chunk_mgr:
		_chunk_mgr.update_streaming(_cam_target, dt)
		_chunk_mgr.update_frustum(_cam, _occlusion)
	if _chunk_overlay:
		_chunk_overlay.update_overlay(_player.global_position, _cam_yaw, _chunk_mgr, dt)
	if _world_particles:
		_world_particles.follow(_player.global_position)
	_sync_player_fpp_visibility()
	# Frame-rate-independent exponential smoothing eliminates physics/render "dinosaur stomp" shake!
	if _active_train:
		var rpose := _train.get_ride_pose()
		var seat_pos: Vector3 = rpose.position
		var fwd: Vector3 = rpose.forward
		var base_yaw := atan2(fwd.x, fwd.z) + _cam_yaw
		var look_dir := Vector3(sin(base_yaw) * cos(_cam_pitch), sin(_cam_pitch) * 0.72, cos(base_yaw) * cos(_cam_pitch))
		var look_tgt := seat_pos + look_dir * 12.0
		var k := 1.0 - exp(-9.0 * dt)
		_cam.global_position = _cam.global_position.lerp(seat_pos + Vector3(0, 0.25, 0), k)
		_cam_target = _cam_target.lerp(look_tgt, k)
		_cam.look_at(_cam_target, Vector3.UP)
		var st_lbl := ("STOPPED: " + String(rpose.station_name) + " (%.0fs)" % float(rpose.dwell_remaining)) if String(rpose.state) == "dwelling" else ("NEXT: " + String(rpose.next_station))
		_hud.set_stats("FPS: %d  |  SILVERPINE EXPRESS: %d km/h  |  %s" % [Engine.get_frames_per_second(), int(rpose.speed_kmh), st_lbl])
		_hud.set_controls_hint("Mouse Look 360° • E Exit Train at Station • Esc Free Cursor")
		_hud.set_prompt("[E] Exit Train at " + String(rpose.station_name) if String(rpose.state) == "dwelling" else "")
	elif _active_heli:
		_cam_orbit_idle += dt
		if _cam_orbit_idle > 1.8 and _active_heli.get_speed_kmh() > 8.0:
			_vehicle_yaw_offset = lerp_angle(_vehicle_yaw_offset, 0.0, 1.0 - exp(-2.8 * dt))
		if _cam_mode == 2:
			# First-Person Bell-206 Cockpit Pilot View
			var eye_pos := _active_heli.global_transform * Vector3(0.30, 1.38, 1.05)
			var fwd_h := _active_heli.global_transform.basis.z
			var base_yaw := atan2(fwd_h.x, fwd_h.z) + _vehicle_yaw_offset
			var p_h := clampf(_cam_pitch, -1.05, 0.95)
			var look_dir := Vector3(sin(base_yaw) * cos(p_h), sin(p_h), cos(base_yaw) * cos(p_h))
			_cam.global_position = eye_pos
			_cam.look_at(eye_pos + look_dir * 20.0, Vector3.UP)
			_cam_target = eye_pos + look_dir * 10.0
		else:
			var pose := _active_heli.get_chase_camera_transform()
			var base_off: Vector3 = pose.cam_pos - pose.target
			var rot_off := base_off.rotated(Vector3.UP, _vehicle_yaw_offset)
			var desired_cam: Vector3 = pose.target + rot_off
			var k := 1.0 - exp(-7.5 * dt)
			_cam_target = _cam_target.lerp(pose.target, 1.0 - exp(-9.0 * dt))
			_cam.global_position = _cam.global_position.lerp(desired_cam, k)
			_cam.look_at(_cam_target, Vector3.UP)
		_hud.set_stats("FPS: %d  |  HELI [%s]: %d km/h  |  ALT: %d m" % [Engine.get_frames_per_second(), ("FPP" if _cam_mode == 2 else "TPP"), int(_active_heli.get_speed_kmh()), int(_active_heli.altitude_agl)])
		_hud.set_controls_hint("W/S Pitch • A/D Bank • Q/E Yaw • Space Climb • C Descend • V View • H Light • F Exit")
		_hud.set_prompt("")
	elif _active_car:
		_cam_orbit_idle += dt
		if _cam_orbit_idle > 1.6 and absf(_active_car.speed_kmh) > 6.0:
			_vehicle_yaw_offset = lerp_angle(_vehicle_yaw_offset, 0.0, 1.0 - exp(-3.0 * dt))
		if _cam_mode == 2:
			# First-Person Driver Cockpit View (looking cleanly over hood & road!)
			var eye_pos := _active_car.global_transform * Vector3(0.35, 1.18, 0.24)
			var fwd_c := _active_car.global_transform.basis.z
			var base_yaw := atan2(fwd_c.x, fwd_c.z) + _vehicle_yaw_offset
			var p_c := clampf(_cam_pitch, -0.75, 0.85)
			var look_dir := Vector3(sin(base_yaw) * cos(p_c), sin(p_c), cos(base_yaw) * cos(p_c))
			_cam.global_position = eye_pos
			_cam.look_at(eye_pos + look_dir * 20.0, Vector3.UP)
			_cam_target = eye_pos + look_dir * 10.0
		else:
			var pose := _active_car.get_chase_camera_transform()
			var base_off: Vector3 = pose.cam_pos - pose.target
			var horiz := Vector2(base_off.x, base_off.z).length()
			var base_yaw := atan2(base_off.x, base_off.z) + _vehicle_yaw_offset
			var eff_pitch := clampf(_cam_pitch, -0.95, 0.18)
			var dist_car := maxf(4.8, horiz)
			var desired_cam: Vector3 = pose.target + Vector3(sin(base_yaw) * cos(eff_pitch), -sin(eff_pitch), cos(base_yaw) * cos(eff_pitch)) * dist_car
			desired_cam.y = maxf(desired_cam.y, pose.target.y - 0.5)
			var k_xz := 1.0 - exp(-9.5 * dt)
			var k_y := 1.0 - exp(-6.0 * dt)
			_cam_target.x = lerpf(_cam_target.x, pose.target.x, k_xz)
			_cam_target.z = lerpf(_cam_target.z, pose.target.z, k_xz)
			_cam_target.y = lerpf(_cam_target.y, pose.target.y, k_y)
			_cam.global_position = _cam.global_position.lerp(desired_cam, k_xz)
			_cam.look_at(_cam_target, Vector3.UP)
		_hud.set_stats("FPS: %d  |  %s [%s]  |  %d km/h  |  DMG: %d%%" % [Engine.get_frames_per_second(), _active_car.display_name, ("FPP" if _cam_mode == 2 else "TPP"), int(_active_car.speed_kmh), int(_active_car.damage)])
		_hud.set_controls_hint("WASD Drive • Mouse 360° • V View • Space Drift • O/K/L Panels • H Lights • X Repair • F Exit")
		_hud.set_prompt("")
	else:
		# Smooth GTA 360° mouse-look + Right-Click Over-the-Shoulder Aiming (ADS)!
		var want_aim := (
			_pistol != null and _pistol.equipped and _active_seat.is_empty()
			and _mouse_captured and Input.is_mouse_button_pressed(MOUSE_BUTTON_RIGHT)
		)
		if want_aim != _is_aiming:
			_is_aiming = want_aim
			_player.set_aiming(_is_aiming)
			_hud.set_crosshair_aiming(_is_aiming)
		_aim_blend = lerpf(_aim_blend, 1.0 if _is_aiming else 0.0, 1.0 - exp(-14.0 * dt))
		var target_fov := lerpf(_base_fov, 42.0 if _cam_mode == 2 else 46.0, _aim_blend)
		_cam.fov = lerpf(_cam.fov, target_fov, 1.0 - exp(-14.0 * dt))

		var k_ang := 1.0 - exp(-22.0 * dt)
		_cam_smooth_yaw = lerp_angle(_cam_smooth_yaw, _cam_yaw, k_ang)
		_cam_smooth_pitch = lerpf(_cam_smooth_pitch, _cam_pitch, k_ang)
		var mode_tag := "AIM" if _is_aiming else ("FPP" if _cam_mode == 2 else ("TPP CLOSE" if _cam_mode == 1 else "TPP"))
		if _cam_mode == 2:
			# First-Person Eye-Level Camera (lowers naturally when seated at cafe, sofa or campfire!)
			var eye_h := 1.06 if _active_seat.size() > 0 else 1.58
			var desired_eye := _player.get_global_transform_interpolated().origin + Vector3(0, eye_h, 0)
			var k_xz := 1.0 - exp(-18.0 * dt)
			var k_y := 1.0 - exp(-9.0 * dt)
			_cam_target.x = lerpf(_cam_target.x, desired_eye.x, k_xz)
			_cam_target.z = lerpf(_cam_target.z, desired_eye.z, k_xz)
			_cam_target.y = lerpf(_cam_target.y, desired_eye.y, k_y)
			var look_dir := Vector3(-sin(_cam_smooth_yaw) * cos(_cam_smooth_pitch), sin(_cam_smooth_pitch), -cos(_cam_smooth_yaw) * cos(_cam_smooth_pitch))
			_cam.global_position = _cam_target
			_cam.look_at(_cam_target + look_dir * 10.0, Vector3.UP)
		else:
			var desired := _player.get_global_transform_interpolated().origin + Vector3(0, lerpf(1.48, 1.54, _aim_blend), 0)
			var k_xz := 1.0 - exp(-19.0 * dt)
			var k_y := 1.0 - exp(-6.8 * dt)
			_cam_target.x = lerpf(_cam_target.x, desired.x, k_xz)
			_cam_target.z = lerpf(_cam_target.z, desired.z, k_xz)
			_cam_target.y = lerpf(_cam_target.y, desired.y, k_y)
			# Over-the-right-shoulder GTA V ADS offset!
			var right_vec := Vector3(cos(_cam_smooth_yaw), 0.0, -sin(_cam_smooth_yaw))
			var shoulder_off := right_vec * (0.64 * _aim_blend)
			var eff_dist := lerpf(_cam_dist, 2.35, _aim_blend)
			var offset := Vector3(sin(_cam_smooth_yaw) * cos(_cam_smooth_pitch), -sin(_cam_smooth_pitch), cos(_cam_smooth_yaw) * cos(_cam_smooth_pitch)) * eff_dist
			var pivot := _cam_target + shoulder_off
			var cam_pos := pivot + offset
			# Prevent camera clipping underneath ground when looking upward
			cam_pos.y = maxf(cam_pos.y, 0.28)
			_cam.global_position = cam_pos
			_cam.look_at(pivot, Vector3.UP)
		var gun_tag := ("  |  " + _pistol.get_status_text()) if (_pistol and _pistol.equipped) else ""
		_hud.set_stats("FPS: %d  |  %s%s  |  [F1] Controls" % [Engine.get_frames_per_second(), mode_tag, gun_tag])
		var look_hint := "Esc Settings" if _mouse_captured else "Click Game to Resume"
		_hud.set_controls_hint("WASD Move • Shift Sprint • Space Jump • V View (TPP/FPP) • %s • F Car/Heli • E Interact" % look_hint)
		_update_prompt()

	# Keep directional shadow anchor near player / vehicle (texel-snapped to avoid shadow shimmer)
	var snap := 0.5
	_sun.global_position = Vector3(roundf(_cam_target.x / snap) * snap + 24.0, _cam_target.y + 48.0, roundf(_cam_target.z / snap) * snap + 22.0)

func _update_prompt() -> void:
	if _entering_car or _exiting_car:
		_hud.set_prompt("")
		return
	if _active_seat.size() > 0:
		var act := "Wake Up & Get Out of Bed" if _active_seat.kind == "sleep" else "Stand Up"
		_hud.set_prompt("[E] %s (%s)" % [act, _active_seat.label])
		return
	var binfo := _train.get_boarding_info(_player.global_position) if _train else {}
	if not binfo.is_empty():
		_hud.set_prompt("[E] Board Silverpine Express — To %s (%.0fs)" % [String(binfo.next_station), float(binfo.dwell_remaining)])
		return
	if _showroom and _showroom.is_near_reception_desk(_player.global_position):
		_hud.set_prompt("[E] Browse Auto Gallery Showroom Catalog")
		return
	if _showroom:
		var disp := _showroom.find_nearest_display_car(_player.global_position)
		if disp:
			_hud.set_prompt("%s • [O] Doors • [K] Hood • [L] Trunk • [H] Lights" % disp.display_name)
			return
	var lobby: Vector3 = _tower_info["lobby_door"]
	var roof: Vector3 = _tower_info["roof_door"]
	if _player.global_position.distance_to(lobby) < 3.6:
		_hud.set_prompt("[E] Go to Roof (Helipad) — Harbor Tower Elevator")
	elif _player.global_position.distance_to(roof) < 3.4:
		_hud.set_prompt("[E] Go to Lobby — Harbor Tower Elevator")
	elif _player.global_position.distance_to(_heli.global_position) < 6.0 and absf(_player.global_position.y - _heli.global_position.y) < 3.5:
		_hud.set_prompt("[F] Fly Helicopter — Harbor Executive Bell-206")
	else:
		var near_door := _find_nearest_door()
		if near_door.size() > 0:
			var dverb := "Close " if bool(near_door.is_open) else "Open "
			_hud.set_prompt("[E] " + dverb + String(near_door.label))
			return
		var near_seat := WorldInteractions.find_nearest_seat(_player.global_position, _seats)
		if near_seat.size() > 0:
			var verb := "Sleep in " if near_seat.kind == "sleep" else "Sit on "
			_hud.set_prompt("[E] " + verb + String(near_seat.label))
			return
		var near := _find_nearest_car()
		if near:
			var panel_lbl := near.get_nearest_panel_label(_player.global_position)
			var extra := (" • [E] " + panel_lbl) if not panel_lbl.is_empty() else ""
			extra += " • [T] Roof/Hatch" if near.has_roof_or_hatch() else " • [T]/[H] Lights"
			_hud.set_prompt("[F] Drive " + near.display_name + extra)
		else:
			_hud.set_prompt("")
