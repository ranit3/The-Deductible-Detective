extends Node3D
class_name HelicopterController

## BELL-206 STYLE EXECUTIVE HELICOPTER CONTROLLER
## Spooling rotors + motion-blur discs + collective lift + ground effect +
## cyclic pitch/roll thrust + yaw torque + nav/strobe/landing lights + procedural rotor audio!

@export var display_name: String = "Harbor Executive Bell-206"
@export var model_path: String = "res://assets/models/vehicles/helicopter.glb"

const MAX_ALT: float = 135.0
const MAX_SPEED: float = 36.0
const MAX_CLIMB: float = 11.5
const MAX_DESCEND: float = 9.0
const MAX_PITCH: float = 0.36
const MAX_ROLL: float = 0.44

var is_occupied: bool = false
var is_grounded: bool = true
var landing_lights_on: bool = false
var velocity: Vector3 = Vector3.ZERO
var heading: float = 0.45
var yaw_vel: float = 0.0
var pitch: float = 0.0
var roll: float = 0.0
var rotor_rpm: float = 0.0
var collective_load: float = 0.0
var ground_y: float = 0.0
var altitude_agl: float = 0.0
var helipad_bounds := {} # {"min_x", "max_x", "min_z", "max_z", "y"}

var _visual_pivot: Node3D
var _main_rotor: Node3D
var _tail_rotor: Node3D
var _main_blur_mat: StandardMaterial3D
var _tail_blur_mat: StandardMaterial3D
var _strobe_mat: StandardMaterial3D
var _landing_beam: SpotLight3D
var _searchlight_cone: MeshInstance3D
var _downwash_particles: GPUParticles3D
var _strobe_timer: float = 0.0

# Procedural synthesized helicopter audio (turbine + blade-slap "whop-whop")
var _audio_player: AudioStreamPlayer
var _audio_gen: AudioStreamGenerator
var _audio_phase_blade: float = 0.0
var _audio_phase_turb: float = 0.0
var _audio_noise_lp: float = 0.0

func _ready() -> void:
	rotation.y = heading
	_visual_pivot = Node3D.new()
	_visual_pivot.name = "HeliVisualPivot"
	add_child(_visual_pivot)

	var scene: PackedScene = load(model_path)
	if scene:
		var inst := scene.instantiate()
		_visual_pivot.add_child(inst)
		_bind_parts(inst)

	_landing_beam = SpotLight3D.new()
	_landing_beam.position = Vector3(0, 0.45, 1.9)
	_landing_beam.rotation = Vector3(-0.48, PI, 0.0)
	_landing_beam.light_color = Color(1.0, 0.95, 0.80)
	_landing_beam.light_energy = 0.0
	_landing_beam.spot_range = 65.0
	_landing_beam.spot_angle = 30.0
	_visual_pivot.add_child(_landing_beam)

	var hbeam := VolumetricLighting.create_beam_cone(Color(1.0, 0.95, 0.82, 1.0), 0.16, 4.6, 26.0, 1.7)
	var hpiv: Node3D = hbeam.pivot
	hpiv.position = _landing_beam.position
	hpiv.rotation = Vector3(deg_to_rad(28.0), 0.0, 0.0)
	_visual_pivot.add_child(hpiv)
	_searchlight_cone = hbeam.mesh
	_searchlight_cone.visible = false

	# Rotor downwash dust ring swirling out beneath skids near ground / helipad
	_downwash_particles = GPUParticles3D.new()
	_downwash_particles.amount = 24
	_downwash_particles.lifetime = 0.95
	_downwash_particles.emitting = false
	var dpm := ParticleProcessMaterial.new()
	dpm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_RING
	dpm.emission_ring_radius = 2.6
	dpm.emission_ring_inner_radius = 1.1
	dpm.emission_ring_height = 0.2
	dpm.emission_ring_axis = Vector3.UP
	dpm.radial_velocity_min = 3.2
	dpm.radial_velocity_max = 6.0
	dpm.gravity = Vector3(0, 0.45, 0)
	dpm.scale_min = 0.6
	dpm.scale_max = 1.9
	_downwash_particles.process_material = dpm
	var dsph := SphereMesh.new()
	dsph.radius = 0.28
	dsph.height = 0.56
	dsph.radial_segments = 6
	dsph.rings = 4
	var dmat := StandardMaterial3D.new()
	dmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	dmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	dmat.albedo_color = Color(0.76, 0.72, 0.64, 0.22)
	dsph.material = dmat
	_downwash_particles.draw_pass_1 = dsph
	add_child(_downwash_particles)

	_setup_audio()

func _bind_parts(root: Node) -> void:
	var stack: Array[Node] = [root]
	while stack.size() > 0:
		var n: Node = stack.pop_back()
		if n is Node3D:
			if n.name == "mainRotor": _main_rotor = n as Node3D
			elif n.name == "tailRotor": _tail_rotor = n as Node3D
		if n is MeshInstance3D:
			var mi := n as MeshInstance3D
			if mi.name == "mainRotorBlur" or mi.name == "tailRotorBlur":
				var m := StandardMaterial3D.new()
				m.albedo_color = Color(0.08, 0.09, 0.11, 0.0)
				m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
				m.cull_mode = BaseMaterial3D.CULL_DISABLED
				m.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
				mi.material_override = m
				mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
				if mi.name == "mainRotorBlur": _main_blur_mat = m
				else: _tail_blur_mat = m
			elif mi.name == "strobeLight_tail":
				var sm := StandardMaterial3D.new()
				sm.albedo_color = Color(1, 0.98, 0.9)
				sm.emission_enabled = true
				sm.emission = Color(1, 0.98, 0.9)
				sm.emission_energy_multiplier = 0.5
				mi.material_override = sm
				_strobe_mat = sm
		for ch in n.get_children():
			stack.append(ch)

func _setup_audio() -> void:
	_audio_gen = AudioStreamGenerator.new()
	_audio_gen.mix_rate = 22050.0
	_audio_gen.buffer_length = 0.12
	_audio_player = AudioStreamPlayer.new()
	_audio_player.stream = _audio_gen
	_audio_player.volume_db = -8.0
	add_child(_audio_player)
	_audio_player.play()

func _fill_audio() -> void:
	if not _audio_player:
		return
	var pb := _audio_player.get_stream_playback() as AudioStreamGeneratorPlayback
	if not pb:
		return
	var frames := pb.get_frames_available()
	if frames <= 0:
		return
	if rotor_rpm < 0.02:
		for i in frames:
			pb.push_frame(Vector2.ZERO)
		return
	var sr := _audio_gen.mix_rate
	var blade_hz := 2.2 + rotor_rpm * 8.8 + collective_load * 0.9
	var turb_hz := 175.0 + rotor_rpm * 365.0 + collective_load * 45.0
	var master := (0.04 + rotor_rpm * 0.14 + collective_load * 0.06)
	for i in frames:
		_audio_phase_blade = fmod(_audio_phase_blade + blade_hz / sr, 1.0)
		_audio_phase_turb = fmod(_audio_phase_turb + turb_hz / sr, 1.0)
		var env := 0.25 + 0.75 * pow(maxf(0.0, sin(_audio_phase_blade * TAU)), 1.6)
		var white := randf_range(-1.0, 1.0)
		_audio_noise_lp = _audio_noise_lp * 0.86 + white * 0.14
		var slap := _audio_noise_lp * env * 2.1
		var thump := sin(_audio_phase_blade * TAU) * 0.45
		var turb := sin(_audio_phase_turb * TAU) * (0.08 + collective_load * 0.06)
		var sample := clampf((slap + thump + turb) * master, -0.85, 0.85)
		pb.push_frame(Vector2(sample, sample))

func toggle_lights() -> bool:
	landing_lights_on = not landing_lights_on
	if _landing_beam:
		_landing_beam.light_energy = 14.0 if landing_lights_on else 0.0
	if _searchlight_cone:
		_searchlight_cone.visible = landing_lights_on and VolumetricLighting.get_beam_visibility() > 0.01
	return landing_lights_on

func can_exit_safely() -> bool:
	return is_grounded or altitude_agl < 2.6

func get_speed_kmh() -> float:
	return Vector2(velocity.x, velocity.z).length() * 3.6

func get_exit_position() -> Vector3:
	return global_position + Vector3(cos(heading) * 2.65, 0.0, -sin(heading) * 2.65)

func _physics_process(delta: float) -> void:
	# Spool rotor RPM up/down
	var target_rpm := 1.0 if is_occupied else 0.0
	var rate := 0.52 if is_occupied else 0.22
	rotor_rpm = move_toward(rotor_rpm, target_rpm, rate * delta)

	if _main_rotor: _main_rotor.rotation.y += 28.0 * rotor_rpm * rotor_rpm * delta
	if _tail_rotor: _tail_rotor.rotation.x += 68.0 * rotor_rpm * delta
	if _main_blur_mat: _main_blur_mat.albedo_color.a = clampf((rotor_rpm - 0.34) * 0.65, 0.0, 0.42)
	if _tail_blur_mat: _tail_blur_mat.albedo_color.a = clampf((rotor_rpm - 0.34) * 0.60, 0.0, 0.38)

	_strobe_timer += delta
	if _strobe_mat:
		var pulse := fmod(_strobe_timer, 1.15)
		var flash := rotor_rpm > 0.08 and ((pulse < 0.09) or (pulse > 0.16 and pulse < 0.23))
		_strobe_mat.emission_energy_multiplier = 8.0 if flash else 0.4

	# Determine ground/helipad height directly under skids
	ground_y = 0.0
	if helipad_bounds.size() > 0:
		if global_position.x >= helipad_bounds.min_x and global_position.x <= helipad_bounds.max_x \
		and global_position.z >= helipad_bounds.min_z and global_position.z <= helipad_bounds.max_z \
		and global_position.y >= helipad_bounds.y - 1.4:
			ground_y = helipad_bounds.y
	altitude_agl = maxf(0.0, global_position.y - ground_y)
	if _downwash_particles:
		_downwash_particles.global_position = Vector3(global_position.x, ground_y + 0.18, global_position.z)
		_downwash_particles.emitting = rotor_rpm > 0.35 and altitude_agl < 9.0

	var lift_auth := clampf((rotor_rpm - 0.52) / 0.48, 0.0, 1.0)
	var collective := 0.0
	var pitch_in := 0.0
	var roll_in := 0.0
	var yaw_in := 0.0
	if is_occupied:
		if Input.is_action_pressed("jump"): collective += 1.0
		if Input.is_action_pressed("descend"): collective -= 1.0
		pitch_in = Input.get_action_strength("move_forward") - Input.get_action_strength("move_back")
		roll_in = Input.get_action_strength("move_right") - Input.get_action_strength("move_left")
		yaw_in = Input.get_action_strength("yaw_left") - Input.get_action_strength("yaw_right")

	collective_load = lerpf(collective_load, (0.42 + collective * 0.45 + Vector2(pitch_in, roll_in).length() * 0.28) if is_occupied else 0.0, minf(1.0, 6.0 * delta))

	yaw_vel = lerpf(yaw_vel, yaw_in * 1.45 * lift_auth, minf(1.0, 5.2 * delta))
	heading += yaw_vel * delta

	var can_tilt := (not is_grounded) and lift_auth > 0.2
	pitch = lerpf(pitch, pitch_in * MAX_PITCH if can_tilt else 0.0, minf(1.0, (4.8 if pitch_in != 0 else 3.2) * delta))
	roll = lerpf(roll, roll_in * MAX_ROLL if can_tilt else 0.0, minf(1.0, (4.8 if roll_in != 0 else 3.2) * delta))

	var ground_effect := (1.0 - altitude_agl / 4.5) * 0.16 if altitude_agl < 4.5 else 0.0
	if is_occupied and lift_auth > 0.12:
		var target_vy := collective * MAX_CLIMB * lift_auth * (1.0 + ground_effect) if collective > 0.0 else (collective * MAX_DESCEND if collective < 0.0 else 0.0)
		velocity.y = lerpf(velocity.y, target_vy, minf(1.0, (3.8 if collective != 0.0 else 2.6) * delta))
	else:
		velocity.y -= 12.5 * delta

	var fwd := Vector3(sin(heading), 0.0, cos(heading))
	var right := Vector3(-cos(heading), 0.0, sin(heading))
	if not is_grounded and lift_auth > 0.2:
		velocity += (fwd * sin(pitch) + right * sin(roll)) * (24.0 * lift_auth) * delta

	var damp := maxf(0.0, 1.0 - (5.5 if is_grounded else 0.72) * delta)
	velocity.x *= damp
	velocity.z *= damp
	var hspd := Vector2(velocity.x, velocity.z).length()
	if hspd > MAX_SPEED:
		var s := MAX_SPEED / hspd
		velocity.x *= s
		velocity.z *= s

	global_position += velocity * delta
	global_position.x = clampf(global_position.x, -180.0, 180.0)
	global_position.z = clampf(global_position.z, -180.0, 180.0)
	global_position.y = minf(global_position.y, MAX_ALT)

	if global_position.y <= ground_y:
		var impact := -velocity.y
		global_position.y = ground_y
		if impact > 6.5:
			velocity.y = minf(2.6, impact * 0.25)
			is_grounded = false
		else:
			velocity.y = 0.0
			is_grounded = true
		pitch = lerpf(pitch, 0.0, minf(1.0, 10.0 * delta))
		roll = lerpf(roll, 0.0, minf(1.0, 10.0 * delta))
	elif global_position.y > ground_y + 0.14:
		is_grounded = false

	rotation.y = heading
	_visual_pivot.rotation = Vector3(pitch, 0.0, -roll)
	altitude_agl = maxf(0.0, global_position.y - ground_y)
	if _downwash_particles:
		_downwash_particles.global_position = Vector3(global_position.x, ground_y + 0.18, global_position.z)
		_downwash_particles.emitting = rotor_rpm > 0.35 and altitude_agl < 9.0
	_fill_audio()

func get_chase_camera_transform() -> Dictionary:
	var spd := Vector2(velocity.x, velocity.z).length()
	var dist := 13.5 + minf(5.5, spd * 0.16)
	var height := 4.8 + minf(2.2, spd * 0.05)
	var fwd := Vector3(sin(heading), 0.0, cos(heading))
	return {
		"cam_pos": global_position - fwd * dist + Vector3(0, maxf(1.5, height - pitch * 3.0), 0),
		"target": global_position + fwd * 3.2 + Vector3(0, 1.9, 0),
	}
