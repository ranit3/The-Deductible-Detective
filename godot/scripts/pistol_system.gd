extends Node3D
class_name PistolSystem

## PISTOL BALLISTICS, MUZZLE FLASH, TRACERS, IMPACT SPARKS & PROCEDURAL AUDIO
##  - [G] Equip / Holster (uses detective.glb PistolIdle + BoneAttachment3D gun)
##  - Left Click Fire (12-round mag, center-crosshair raycast to 120m)
##  - [R] Reload (1.25s, auto-reloads on empty)
##  - Damages CarController vehicles (+6% + impulse) & sparks off world surfaces!

const MAG_SIZE: int = 12
const FIRE_COOLDOWN: float = 0.18
const RELOAD_TIME: float = 1.25

var equipped: bool = false
var ammo: int = MAG_SIZE
var is_reloading: bool = false

var _cooldown: float = 0.0
var _reload_timer: float = 0.0
var _flash_timer: float = 0.0
var _muzzle_light: OmniLight3D
var _muzzle_mesh: MeshInstance3D
var _tracers: Array[Dictionary] = []
var _sparks: Array[Dictionary] = []
var _audio_player: AudioStreamPlayer
var _audio_gen: AudioStreamGenerator
var _audio_pb: AudioStreamGeneratorPlayback

func _ready() -> void:
	name = "PistolSystem"
	_muzzle_light = OmniLight3D.new()
	_muzzle_light.light_color = Color(1.0, 0.78, 0.30)
	_muzzle_light.light_energy = 0.0
	_muzzle_light.omni_range = 8.0
	add_child(_muzzle_light)

	_muzzle_mesh = MeshInstance3D.new()
	var sph := SphereMesh.new()
	sph.radius = 0.09
	sph.height = 0.18
	var mmat := StandardMaterial3D.new()
	mmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mmat.albedo_color = Color(1.0, 0.94, 0.55)
	mmat.emission_enabled = true
	mmat.emission = Color(1.0, 0.80, 0.25)
	mmat.emission_energy_multiplier = 4.0
	sph.material = mmat
	_muzzle_mesh.mesh = sph
	_muzzle_mesh.visible = false
	_muzzle_mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_muzzle_mesh)

	# Lightweight procedural gunshot & reload click-clack audio
	_audio_gen = AudioStreamGenerator.new()
	_audio_gen.mix_rate = 22050.0
	_audio_gen.buffer_length = 0.25
	_audio_player = AudioStreamPlayer.new()
	_audio_player.stream = _audio_gen
	_audio_player.volume_db = -6.0
	add_child(_audio_player)
	_audio_player.play()
	_audio_pb = _audio_player.get_stream_playback() as AudioStreamGeneratorPlayback

func _play_gunshot() -> void:
	if not _audio_pb:
		return
	var frames := mini(_audio_pb.get_frames_available(), 3400)
	var rng := RandomNumberGenerator.new()
	rng.randomize()
	for i in range(frames):
		var t := float(i) / 22050.0
		var env := exp(-t * 32.0)
		var punch := sin(t * TAU * (180.0 - t * 650.0)) * exp(-t * 22.0) * 0.65
		var crack := rng.randf_range(-1.0, 1.0) * env * 0.85
		var s := clampf(crack + punch, -1.0, 1.0)
		_audio_pb.push_frame(Vector2(s, s))

func _play_reload_click() -> void:
	if not _audio_pb:
		return
	var frames := mini(_audio_pb.get_frames_available(), 1400)
	for i in range(frames):
		var t := float(i) / 22050.0
		var click := sin(t * TAU * 920.0) * exp(-t * 85.0) * 0.45
		_audio_pb.push_frame(Vector2(click, click))

func toggle_equip() -> bool:
	equipped = not equipped
	is_reloading = false
	_reload_timer = 0.0
	return equipped

func start_reload() -> bool:
	if not equipped or is_reloading or ammo >= MAG_SIZE:
		return false
	is_reloading = true
	_reload_timer = RELOAD_TIME
	_play_reload_click()
	return true

func try_fire(cam: Camera3D, muzzle_pos: Vector3, player_rid: RID) -> Dictionary:
	if not equipped or is_reloading or _cooldown > 0.0:
		return {"fired": false}
	if ammo <= 0:
		start_reload()
		return {"fired": false, "empty": true}

	ammo -= 1
	_cooldown = FIRE_COOLDOWN
	_play_gunshot()

	# Center-crosshair raycast (120m range)
	var space := get_world_3d().direct_space_state
	var origin := cam.global_position
	var fwd := -cam.global_transform.basis.z
	var dest := origin + fwd * 120.0
	var q := PhysicsRayQueryParameters3D.create(origin, dest, 1 | 4) # world, cars & solid pedestrians!
	q.exclude = [player_rid]
	var hit := space.intersect_ray(q)

	var hit_pt := dest
	var hit_kind := "none"
	if not hit.is_empty():
		hit_pt = hit.position
		var collider: Object = hit.collider
		var spark_col := Color(0.95, 0.88, 0.72)
		if collider is NPCWalker:
			hit_kind = "npc"
			(collider as NPCWalker).take_bullet_hit(34.0, fwd)
			spark_col = Color(0.82, 0.08, 0.10)
		elif collider is CarController:
			hit_kind = "vehicle"
			var car := collider as CarController
			spark_col = Color(1.0, 0.85, 0.35)
			if not car.is_display_locked:
				car.damage = minf(100.0, car.damage + 6.0)
				if car._smoke_particles:
					car._smoke_particles.emitting = car.damage >= 45.0
				car.apply_impulse(fwd * 420.0, hit_pt - car.global_position)
		else:
			hit_kind = "world"
		_spawn_sparks(hit_pt, hit.normal, spark_col)

	# Muzzle flash
	_muzzle_mesh.global_position = muzzle_pos
	_muzzle_mesh.visible = true
	_muzzle_light.global_position = muzzle_pos
	_muzzle_light.light_energy = 5.5
	_flash_timer = 0.055

	# Tracer line
	_spawn_tracer(muzzle_pos, hit_pt)

	if ammo == 0:
		start_reload()
	return {"fired": true, "hit_kind": hit_kind, "hit_point": hit_pt}

func _spawn_tracer(from: Vector3, to: Vector3) -> void:
	var seg_len := from.distance_to(to)
	if seg_len < 0.4:
		return
	var mi := MeshInstance3D.new()
	var box := BoxMesh.new()
	box.size = Vector3(0.024, 0.024, minf(seg_len, 42.0))
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.albedo_color = Color(1.0, 0.90, 0.42, 0.92)
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	box.material = mat
	mi.mesh = box
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)
	var mid := from.lerp(to, 0.5)
	mi.global_position = mid
	mi.look_at(to, Vector3.UP)
	_tracers.append({"node": mi, "life": 0.065})

func _spawn_sparks(pos: Vector3, normal: Vector3, col: Color) -> void:
	var rng := RandomNumberGenerator.new()
	rng.randomize()
	for i in range(6):
		var mi := MeshInstance3D.new()
		var sm := BoxMesh.new()
		sm.size = Vector3(0.045, 0.045, 0.045)
		var mat := StandardMaterial3D.new()
		mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		mat.albedo_color = col
		sm.material = mat
		mi.mesh = sm
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(mi)
		mi.global_position = pos + normal * 0.03
		var vel := (normal + Vector3(rng.randf_range(-0.9, 0.9), rng.randf_range(0.1, 1.2), rng.randf_range(-0.9, 0.9))).normalized() * rng.randf_range(2.2, 5.2)
		_sparks.append({"node": mi, "vel": vel, "life": 0.28})

func get_status_text() -> String:
	if not equipped:
		return ""
	if is_reloading:
		return "PISTOL: RELOADING..."
	return "PISTOL: %d / %d" % [ammo, MAG_SIZE]

func _process(delta: float) -> void:
	var dt := minf(delta, 0.05)
	if _cooldown > 0.0:
		_cooldown -= dt
	if is_reloading:
		_reload_timer -= dt
		if _reload_timer <= 0.0:
			is_reloading = false
			ammo = MAG_SIZE
			_play_reload_click()
	if _flash_timer > 0.0:
		_flash_timer -= dt
		if _flash_timer <= 0.0:
			_muzzle_mesh.visible = false
			_muzzle_light.light_energy = 0.0

	var i := _tracers.size() - 1
	while i >= 0:
		var t: Dictionary = _tracers[i]
		t["life"] = float(t["life"]) - dt
		if float(t["life"]) <= 0.0:
			(t["node"] as Node).queue_free()
			_tracers.remove_at(i)
		i -= 1

	var j := _sparks.size() - 1
	while j >= 0:
		var sp: Dictionary = _sparks[j]
		sp["life"] = float(sp["life"]) - dt
		if float(sp["life"]) <= 0.0:
			(sp["node"] as Node).queue_free()
			_sparks.remove_at(j)
		else:
			var vel: Vector3 = sp["vel"]
			vel.y -= 12.0 * dt
			sp["vel"] = vel
			(sp["node"] as Node3D).global_position += vel * dt
		j -= 1
