extends RigidBody3D
class_name CarController

## REAL JOLT PHYSICS 4-WHEEL RAYCAST SUSPENSION VEHICLE CONTROLLER
## Features spring-damper suspension, steering, lateral drift grip, handbrake,
## opening doors (FL/FR/RL/RR), hood, trunk, headlights, crash damage & engine smoke!

@export var display_name: String = "Executive Sedan"
@export var model_path: String = "res://assets/models/cars/executive_sedan.glb"
@export var paint_color: Color = Color(0.12, 0.20, 0.34)
@export var paint_metallic: float = 0.36
@export var half_width: float = 0.94
@export var half_length: float = 2.30
@export var body_height: float = 1.15
@export var wheel_radius: float = 0.304
@export var rest_length: float = 0.44
@export var spring_k: float = 42000.0
@export var damper_c: float = 5200.0
@export var engine_force: float = 16500.0
@export var max_speed: float = 34.0
@export var steer_max: float = 0.56
@export var exit_offset: float = 1.78

var is_occupied: bool = false
var is_display_locked: bool = false
var speed_kmh: float = 0.0
var forward_speed: float = 0.0
var steer_angle: float = 0.0
var damage: float = 0.0
var doors_open: bool = false
var hood_open: bool = false
var trunk_open: bool = false
var roof_open: bool = false
var headlights_on: bool = false

var _door_fl: Node3D
var _door_fr: Node3D
var _door_rl: Node3D
var _door_rr: Node3D
var _hood_pivot: Node3D
var _trunk_pivot: Node3D
var _roof_pivot: Node3D
var _engine_hatch_pivot: Node3D
var _roof_angle: float = 0.0
var _steer_fl: Node3D
var _steer_fr: Node3D
var _wheel_hubs: Array[Node3D] = []
var _wheels: Array[Node3D] = []
var _wheel_base_y: Array[float] = []
var _wheel_radii: Array[float] = []
var _wheel_anchors: Array[Vector3] = []
var _static_sag: float = 0.09
var _front_bumper: Node3D
var _rear_bumper: Node3D
var _front_bumper_base := Vector3.ZERO
var _rear_bumper_base := Vector3.ZERO
var _headlights: Array[SpotLight3D] = []
var _headlight_beams: Array[MeshInstance3D] = []
var _smoke_particles: GPUParticles3D
var _drift_l: GPUParticles3D
var _drift_r: GPUParticles3D
var _exhaust_p: GPUParticles3D
var _door_angle: float = 0.0
var _hood_angle: float = 0.0
var _trunk_angle: float = 0.0
var _door_pulse_timer: float = 0.0

func _ready() -> void:
	mass = 1520.0
	center_of_mass_mode = RigidBody3D.CENTER_OF_MASS_MODE_CUSTOM
	center_of_mass = Vector3(0.0, 0.35, 0.08)
	linear_damp = 0.14
	angular_damp = 0.85
	contact_monitor = not is_display_locked
	max_contacts_reported = 0 if is_display_locked else 4
	if is_display_locked:
		freeze = true
		freeze_mode = RigidBody3D.FREEZE_MODE_STATIC
	else:
		body_entered.connect(_on_body_entered)

	var scene: PackedScene = load(model_path)
	if scene:
		var visual := scene.instantiate()
		visual.name = "CarVisual"
		add_child(visual)
		_apply_paint_and_bind(visual)
		_build_tight_hull_collider(visual)
	else:
		var col := CollisionShape3D.new()
		var sh := BoxShape3D.new()
		sh.size = Vector3(half_width * 1.78, body_height * 0.80, half_length * 1.88)
		col.shape = sh
		col.position = Vector3(0, wheel_radius + body_height * 0.56, 0)
		add_child(col)

	_build_headlights()
	_build_contact_shadow()
	_build_smoke()

func _build_tight_hull_collider(visual: Node3D) -> void:
	# Measure EXACT per-vehicle body bounds from its actual GLB meshes (relative to car root)
	# so Civic, Mini, Porsche, NSX, Sedan & Kawasaki H2R each get a razor-tight chamfered hull!
	var min_x := 999.0
	var max_x := -999.0
	var min_y := 999.0
	var max_y := -999.0
	var min_z := 999.0
	var max_z := -999.0
	var found := false

	var stack: Array = [[visual, Transform3D.IDENTITY]]
	while stack.size() > 0:
		var pair: Array = stack.pop_back()
		var node: Node = pair[0]
		var parent_xf: Transform3D = pair[1]
		var cur_xf: Transform3D = parent_xf * (node as Node3D).transform if (node is Node3D and node != visual) else parent_xf
		if node is MeshInstance3D:
			var mi := node as MeshInstance3D
			var nm := mi.name.to_lower()
			# Ignore openable mirror glass / antennas / tiny badges when measuring solid body wrap
			if mi.mesh and not nm.contains("mirror") and not nm.contains("antenna") and not nm.contains("glass_badge"):
				var b := mi.get_aabb()
				for cx in [0, 1]:
					for cy in [0, 1]:
						for cz in [0, 1]:
							var corner := cur_xf * Vector3(
								b.position.x + b.size.x * float(cx),
								b.position.y + b.size.y * float(cy),
								b.position.z + b.size.z * float(cz)
							)
							min_x = minf(min_x, corner.x)
							max_x = maxf(max_x, corner.x)
							min_y = minf(min_y, corner.y)
							max_y = maxf(max_y, corner.y)
							min_z = minf(min_z, corner.z)
							max_z = maxf(max_z, corner.z)
							found = true
		for ch in node.get_children():
			stack.append([ch, cur_xf])

	if not found:
		return

	# Trim ~8% side-mirror width flare so sides match real metal fenders/doors, not wing mirrors!
	var body_min_x := min_x * 0.90
	var body_max_x := max_x * 0.90
	var body_w := body_max_x - body_min_x
	var body_l := max_z - min_z
	var body_cz := (min_z + max_z) * 0.5
	var body_cx := (body_min_x + body_max_x) * 0.5
	var y_low := maxf(0.28, min_y + 0.28) # raised cleanly above tires so raycast suspension rides freely
	var y_mid := clampf(max_y * 0.62, y_low + 0.35, 1.05)
	var y_top := maxf(y_mid + 0.25, max_y * 0.95)

	half_width = body_w * 0.5
	half_length = body_l * 0.5
	body_height = max_y

	# Chamfer corners by ~20% of width at bumpers so diagonal collisions never hit in empty air!
	var x0 := body_min_x
	var x1 := body_max_x
	var z0 := min_z + 0.04
	var z1 := max_z - 0.04
	var ch_x := minf(body_w * 0.20, 0.26)
	var ch_z := minf(body_l * 0.14, 0.36)

	var pts := PackedVector3Array([
		# Lower hull ring (8-point beveled bumper-hugging octagon at y_low)
		Vector3(x0 + ch_x, y_low, z1), Vector3(x1 - ch_x, y_low, z1),
		Vector3(x1, y_low, z1 - ch_z), Vector3(x1, y_low, z0 + ch_z),
		Vector3(x1 - ch_x, y_low, z0), Vector3(x0 + ch_x, y_low, z0),
		Vector3(x0, y_low, z0 + ch_z), Vector3(x0, y_low, z1 - ch_z),
		# Beltline ring (at y_mid)
		Vector3(x0 + ch_x, y_mid, z1), Vector3(x1 - ch_x, y_mid, z1),
		Vector3(x1, y_mid, z1 - ch_z), Vector3(x1, y_mid, z0 + ch_z),
		Vector3(x1 - ch_x, y_mid, z0), Vector3(x0 + ch_x, y_mid, z0),
		Vector3(x0, y_mid, z0 + ch_z), Vector3(x0, y_mid, z1 - ch_z),
		# Tucked greenhouse / roof ring (narrower & shorter so cars don't block in air above hoods!)
		Vector3(body_cx - half_width * 0.72, y_top, body_cz + half_length * 0.32),
		Vector3(body_cx + half_width * 0.72, y_top, body_cz + half_length * 0.32),
		Vector3(body_cx + half_width * 0.72, y_top, body_cz - half_length * 0.42),
		Vector3(body_cx - half_width * 0.72, y_top, body_cz - half_length * 0.42),
	])

	var hull := ConvexPolygonShape3D.new()
	hull.points = pts
	var col := CollisionShape3D.new()
	col.name = "TightConvexHull"
	col.shape = hull
	add_child(col)
	# Also nudge custom center of mass onto real vehicle midpoint
	center_of_mass = Vector3(body_cx, 0.35, body_cz)

func _build_contact_shadow() -> void:
	# Soft grounded ambient-occlusion shadow directly beneath the chassis (eliminates "floating" look!)
	var img := Image.create(64, 64, false, Image.FORMAT_RGBA8)
	for py in range(64):
		for px in range(64):
			var nx := (float(px) - 31.5) / 31.5
			var ny := (float(py) - 31.5) / 31.5
			var d := sqrt(nx * nx * 1.15 + ny * ny * 0.92)
			var a := clampf(1.0 - smoothstep(0.32, 0.98, d), 0.0, 1.0) * 0.56
			img.set_pixel(px, py, Color(0.02, 0.03, 0.05, a))
	var tex := ImageTexture.create_from_image(img)
	var quad := QuadMesh.new()
	quad.size = Vector2(half_width * 2.55, half_length * 2.28)
	quad.orientation = PlaneMesh.FACE_Y
	var smat := StandardMaterial3D.new()
	smat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	smat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	smat.albedo_texture = tex
	smat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	quad.material = smat
	var mi := MeshInstance3D.new()
	mi.mesh = quad
	mi.position = Vector3(0.0, 0.025, 0.08)
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)

func _apply_paint_and_bind(root: Node) -> void:
	var hub_names := ["wheelHubFL", "wheelHubFR", "wheelHubRL", "wheelHubRR"]
	var found_hubs := {}

	var stack: Array[Node] = [root]
	while stack.size() > 0:
		var n: Node = stack.pop_back()
		var nm: String = n.name
		if n is Node3D:
			var n3 := n as Node3D
			if nm == "doorFL": _door_fl = n3
			elif nm == "doorFR": _door_fr = n3
			elif nm == "doorRL": _door_rl = n3
			elif nm == "doorRR": _door_rr = n3
			elif nm == "hoodPivot": _hood_pivot = n3
			elif nm == "trunkPivot": _trunk_pivot = n3
			elif nm == "roofPivot": _roof_pivot = n3
			elif nm == "engineHatchPivot": _engine_hatch_pivot = n3
			elif nm == "steerFL": _steer_fl = n3
			elif nm == "steerFR": _steer_fr = n3
			elif nm == "frontBumper":
				_front_bumper = n3
				_front_bumper_base = n3.position
			elif nm == "rearBumper":
				_rear_bumper = n3
				_rear_bumper_base = n3.position
			elif hub_names.has(nm):
				found_hubs[nm] = n3
		if n is MeshInstance3D:
			var mi := n as MeshInstance3D
			if mi.mesh:
				for si in mi.mesh.get_surface_count():
					var mat := mi.get_active_material(si)
					if mat is StandardMaterial3D:
						var sm := (mat as StandardMaterial3D).duplicate() as StandardMaterial3D
						var mname := sm.resource_name.to_lower()
						if mname in ["sedan_paint", "body_mat", "coat", "paint", "kuzov_main_color", "nsx_paint"]:
							sm.albedo_color = paint_color
							sm.metallic = paint_metallic
							ProceduralMaterials.enhance_car_material(sm, mname, mi.name.to_lower(), true)
							mi.set_surface_override_material(si, sm)
						elif mname.contains("tire") or mname.contains("tyre") or mname.contains("rubber") or mname.contains("glass") or mi.name.to_lower().contains("glass") or mi.name.to_lower().contains("tire"):
							ProceduralMaterials.enhance_car_material(sm, mname, mi.name.to_lower(), false)
							mi.set_surface_override_material(si, sm)
		for ch in n.get_children():
			stack.append(ch)

	_static_sag = (mass * 9.81 * 0.25) / maxf(1.0, spring_k)
	for hn in hub_names:
		if found_hubs.has(hn):
			var h: Node3D = found_hubs[hn]
			# Exact authored tire radius from each GLB (model bottom sits flush at y = 0.000!)
			var r := clampf(h.position.y, 0.24, 0.42)
			_wheel_hubs.append(h)
			_wheel_base_y.append(h.position.y)
			_wheel_radii.append(r)
			# Place raycast anchor so static equilibrium leaves car body flush at y = 0.000 on road!
			_wheel_anchors.append(Vector3(h.position.x, r + rest_length - _static_sag, h.position.z))
			var w: Node3D = h.find_child("wheel_*", true, false) as Node3D
			_wheels.append(w)

func _build_headlights() -> void:
	for sx in [0.64, -0.64]:
		var spot := SpotLight3D.new()
		spot.position = Vector3(sx, 0.72, half_length - 0.12)
		# Point toward +Z forward (SpotLight3D shoots down -Z by default, so rotate 180 deg!)
		spot.rotation = Vector3(-0.08, PI, 0.0)
		spot.light_color = Color(1.0, 0.94, 0.80)
		spot.light_energy = 0.0
		spot.spot_range = 42.0
		spot.spot_angle = 32.0
		spot.spot_attenuation = 1.4
		add_child(spot)
		_headlights.append(spot)

		var beam := VolumetricLighting.create_beam_cone(Color(1.0, 0.94, 0.78, 1.0), 0.14, 1.75, 11.5, 1.85)
		var piv: Node3D = beam.pivot
		piv.position = spot.position
		piv.rotation = Vector3(deg_to_rad(5.0), 0.0, 0.0)
		add_child(piv)
		var bmi: MeshInstance3D = beam.mesh
		bmi.visible = false
		_headlight_beams.append(bmi)

func _build_smoke() -> void:
	_smoke_particles = GPUParticles3D.new()
	_smoke_particles.position = Vector3(0, 0.88, half_length * 0.62)
	_smoke_particles.amount = 18
	_smoke_particles.lifetime = 1.3
	_smoke_particles.emitting = false
	var pm := ParticleProcessMaterial.new()
	pm.direction = Vector3(0, 1, -0.3)
	pm.spread = 28.0
	pm.initial_velocity_min = 0.8
	pm.initial_velocity_max = 1.8
	pm.gravity = Vector3(0, 0.6, 0)
	pm.scale_min = 0.25
	pm.scale_max = 0.95
	pm.color = Color(0.28, 0.30, 0.34, 0.45)
	_smoke_particles.process_material = pm
	var sph := SphereMesh.new()
	sph.radius = 0.22
	sph.height = 0.44
	var smat := StandardMaterial3D.new()
	smat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	smat.albedo_color = Color(0.32, 0.34, 0.38, 0.42)
	smat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	sph.material = smat
	_smoke_particles.draw_pass_1 = sph
	add_child(_smoke_particles)

	# Rear tire drift smoke (activates during handbrake slides & hard cornering!)
	_drift_l = _make_car_puff(Vector3(half_width * 0.78, 0.14, -half_length * 0.56), 14, 0.75, 0.18, Color(0.86, 0.88, 0.92, 0.36), Vector3(0, 0.6, -1))
	_drift_r = _make_car_puff(Vector3(-half_width * 0.78, 0.14, -half_length * 0.56), 14, 0.75, 0.18, Color(0.86, 0.88, 0.92, 0.36), Vector3(0, 0.6, -1))
	# Subtle rear tailpipe exhaust puff while accelerating
	_exhaust_p = _make_car_puff(Vector3(-half_width * 0.45, 0.24, -half_length + 0.08), 8, 0.55, 0.075, Color(0.75, 0.78, 0.82, 0.24), Vector3(0, 0.25, -1))

func _make_car_puff(pos: Vector3, amt: int, life: float, rad: float, col: Color, dir: Vector3) -> GPUParticles3D:
	var p := GPUParticles3D.new()
	p.position = pos
	p.amount = amt
	p.lifetime = life
	p.emitting = false
	var pm := ParticleProcessMaterial.new()
	pm.direction = dir
	pm.spread = 24.0
	pm.initial_velocity_min = 0.6
	pm.initial_velocity_max = 1.6
	pm.gravity = Vector3(0, 0.7, 0)
	pm.scale_min = 0.5
	pm.scale_max = 1.7
	p.process_material = pm
	var s := SphereMesh.new()
	s.radius = rad
	s.height = rad * 2.0
	s.radial_segments = 6
	s.rings = 4
	var mat := StandardMaterial3D.new()
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.albedo_color = col
	s.material = mat
	p.draw_pass_1 = s
	add_child(p)
	return p

func pulse_driver_door(seconds: float) -> void:
	_door_pulse_timer = maxf(_door_pulse_timer, seconds)

func toggle_doors() -> bool:
	doors_open = not doors_open
	return doors_open

func toggle_hood() -> bool:
	hood_open = not hood_open
	return hood_open

func toggle_trunk() -> bool:
	trunk_open = not trunk_open
	return trunk_open

func has_roof_or_hatch() -> bool:
	return _roof_pivot != null or _engine_hatch_pivot != null

func toggle_roof_or_hatch() -> Dictionary:
	if _roof_pivot or _engine_hatch_pivot:
		roof_open = not roof_open
		var lbl := "Panoramic roof " if _roof_pivot else "Engine glass hatch "
		return {"kind": "roof", "label": lbl + ("opened" if roof_open else "closed")}
	var on := toggle_lights()
	return {"kind": "lights", "label": "Headlights " + ("ON" if on else "OFF")}

## Context-aware [E] panel check based on where the player stands around the car!
func get_nearest_panel_label(player_world_pos: Vector3) -> String:
	var local_p := global_transform.affine_inverse() * player_world_pos
	if local_p.z > half_length * 0.42 and _hood_pivot:
		return ("Close " if hood_open else "Open ") + "Hood"
	elif local_p.z < -half_length * 0.42 and _trunk_pivot:
		return ("Close " if trunk_open else "Open ") + "Trunk"
	elif _door_fl or _door_fr:
		return ("Close " if doors_open else "Open ") + "Doors"
	return ""

func interact_nearest_panel(player_world_pos: Vector3) -> String:
	var local_p := global_transform.affine_inverse() * player_world_pos
	if local_p.z > half_length * 0.42 and _hood_pivot:
		return "Hood " + ("opened" if toggle_hood() else "closed")
	elif local_p.z < -half_length * 0.42 and _trunk_pivot:
		return "Trunk " + ("opened" if toggle_trunk() else "closed")
	elif _door_fl or _door_fr:
		return "Doors " + ("opened" if toggle_doors() else "closed")
	return ""

func toggle_lights() -> bool:
	headlights_on = not headlights_on
	for s in _headlights:
		s.light_energy = 7.5 if headlights_on else 0.0
	_sync_beam_visibility()
	return headlights_on

func _sync_beam_visibility() -> void:
	var show := headlights_on and VolumetricLighting.get_beam_visibility() > 0.01
	for b in _headlight_beams:
		if is_instance_valid(b):
			b.visible = show

func repair() -> void:
	damage = 0.0
	if _smoke_particles:
		_smoke_particles.emitting = false
	if _front_bumper:
		_front_bumper.position = _front_bumper_base
		_front_bumper.rotation = Vector3.ZERO
	if _rear_bumper:
		_rear_bumper.position = _rear_bumper_base
		_rear_bumper.rotation = Vector3.ZERO

func _on_body_entered(body: Node) -> void:
	var spd := linear_velocity.length()
	if spd < 4.0:
		return
	var added := clampf((spd - 3.5) * 2.2, 0.0, 28.0)
	damage = minf(100.0, damage + added)
	if _smoke_particles:
		_smoke_particles.emitting = damage >= 45.0
	var d := damage * 0.01
	if _front_bumper:
		_front_bumper.position = _front_bumper_base + Vector3(0, -0.06 * d, -0.10 * d)
		_front_bumper.rotation.z = 0.08 * d
	if _rear_bumper and d > 0.35:
		_rear_bumper.position = _rear_bumper_base + Vector3(0, -0.05 * d, 0.08 * d)

func _physics_process(delta: float) -> void:
	# Smooth animated doors / hood / trunk
	if _door_pulse_timer > 0.0:
		_door_pulse_timer -= delta
	var target_door_fl := 1.02 if (doors_open or _door_pulse_timer > 0.0) else 0.0
	var target_doors := 0.96 if doors_open else 0.0
	_door_angle = lerpf(_door_angle, target_doors, minf(1.0, 8.5 * delta))
	var fl_ang := lerpf(_door_fl.rotation.y if _door_fl else 0.0, -target_door_fl, minf(1.0, 9.0 * delta))
	if _door_fl: _door_fl.rotation.y = fl_ang
	if _door_fr: _door_fr.rotation.y = _door_angle
	if _door_rl: _door_rl.rotation.y = -_door_angle * 0.92
	if _door_rr: _door_rr.rotation.y = _door_angle * 0.92

	_hood_angle = lerpf(_hood_angle, 0.86 if hood_open else (0.14 if damage > 60.0 else 0.0), minf(1.0, 8.0 * delta))
	_trunk_angle = lerpf(_trunk_angle, 1.02 if trunk_open else 0.0, minf(1.0, 8.0 * delta))
	_roof_angle = lerpf(_roof_angle, 1.0 if roof_open else 0.0, minf(1.0, 7.5 * delta))
	if _hood_pivot: _hood_pivot.rotation.x = -_hood_angle
	if _trunk_pivot: _trunk_pivot.rotation.x = _trunk_angle
	if _roof_pivot: _roof_pivot.rotation.x = -_roof_angle * 0.72
	if _engine_hatch_pivot: _engine_hatch_pivot.rotation.x = _roof_angle * 0.88
	if _headlight_beams.size() > 0:
		_sync_beam_visibility()
	if is_display_locked:
		return

	# Inputs
	var throttle := 0.0
	var steer_in := 0.0
	var braking := false
	if is_occupied:
		throttle = Input.get_action_strength("move_forward") - Input.get_action_strength("move_back")
		steer_in = Input.get_action_strength("move_left") - Input.get_action_strength("move_right")
		braking = Input.is_action_pressed("jump")

	steer_angle = lerpf(steer_angle, steer_in * steer_max, minf(1.0, 7.5 * delta))
	if _steer_fl: _steer_fl.rotation.y = steer_angle
	if _steer_fr: _steer_fr.rotation.y = steer_angle

	# 4-wheel raycast suspension + tire grip + drive forces
	var space := get_world_3d().direct_space_state
	var fwd := global_transform.basis.z
	var up := global_transform.basis.y
	var right := global_transform.basis.x
	forward_speed = linear_velocity.dot(fwd)
	speed_kmh = absf(forward_speed) * 3.6
	var eff_max := max_speed * (1.0 - 0.35 * damage * 0.01)

	var max_lat_slide := 0.0
	for i in _wheel_hubs.size():
		var w_r: float = _wheel_radii[i] if i < _wheel_radii.size() else wheel_radius
		var anchor_local := _wheel_anchors[i]
		var world_from := global_transform * anchor_local
		var ray_len := rest_length + w_r + 0.14
		var world_to := world_from - up * ray_len

		var q := PhysicsRayQueryParameters3D.create(world_from, world_to)
		q.exclude = [self.get_rid()]
		q.collision_mask = 1
		var hit := space.intersect_ray(q)
		var is_front := i < 2

		if hit.size() > 0:
			var dist: float = world_from.distance_to(hit.position)
			var compression: float = clampf(rest_length - (dist - w_r), -0.10, rest_length)
			var rel_pos: Vector3 = hit.position - global_position
			var point_vel: Vector3 = linear_velocity + angular_velocity.cross(rel_pos)
			var vel_up: float = point_vel.dot(up)
			var f_spring: float = maxf(0.0, compression * spring_k - vel_up * damper_c)
			apply_force(up * f_spring, rel_pos)

			# Place visual tire bottom DEAD FLUSH on the actual raycast contact surface (zero air gap!)
			var hit_hub_world: Vector3 = (hit.position as Vector3) + up * w_r
			var target_local_y := (global_transform.affine_inverse() * hit_hub_world).y
			target_local_y = clampf(target_local_y, _wheel_base_y[i] - 0.14, _wheel_base_y[i] + 0.05)
			_wheel_hubs[i].position.y = lerpf(_wheel_hubs[i].position.y, target_local_y, 0.55)

			# Tire lateral grip (reduced on handbrake for fun drifts!)
			var wheel_fwd := fwd.rotated(up, steer_angle) if is_front else fwd
			var wheel_right := right.rotated(up, steer_angle) if is_front else right
			var lat_vel := point_vel.dot(wheel_right)
			if not is_front:
				max_lat_slide = maxf(max_lat_slide, absf(lat_vel))
			var grip := 0.25 if (braking and not is_front) else 0.78
			var f_lat := -lat_vel * mass * grip * 2.2
			apply_force(wheel_right * f_lat, rel_pos)

			# Drive torque (AWD feel: 45% front / 55% rear)
			if is_occupied and not braking:
				if absf(throttle) > 0.05 and absf(forward_speed) < eff_max:
					var share := 0.45 if is_front else 0.55
					apply_force(wheel_fwd * throttle * engine_force * share * 0.5, rel_pos)
			if braking:
				var brake_f := -point_vel.dot(wheel_fwd) * mass * 2.2
				apply_force(wheel_fwd * brake_f, rel_pos)
			elif not is_occupied:
				var park_f := -point_vel.dot(wheel_fwd) * mass * 1.8
				apply_force(wheel_fwd * park_f, rel_pos)
		else:
			_wheel_hubs[i].position.y = lerpf(_wheel_hubs[i].position.y, _wheel_base_y[i] - 0.05, 0.25)

		if i < _wheels.size() and _wheels[i]:
			_wheels[i].rotation.x += (forward_speed / maxf(0.1, w_r)) * delta

	var drifting := is_occupied and ((braking and absf(forward_speed) > 4.0) or max_lat_slide > 2.4)
	if _drift_l: _drift_l.emitting = drifting
	if _drift_r: _drift_r.emitting = drifting
	if _exhaust_p: _exhaust_p.emitting = is_occupied and absf(throttle) > 0.1

func get_chase_camera_transform() -> Dictionary:
	var spd := absf(forward_speed)
	var dist := 6.8 + minf(2.4, spd * 0.08)
	var fwd := Vector3(global_transform.basis.z.x, 0.0, global_transform.basis.z.z).normalized()
	return {
		"cam_pos": global_position - fwd * dist + Vector3(0, 2.85, 0),
		"target": global_position + fwd * 1.6 + Vector3(0, 1.15, 0),
	}
