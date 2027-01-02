extends CharacterBody3D
class_name NPCWalker

## SOLID INTERACTIVE PEDESTRIAN CONTROLLER (Godot 4.8 + Jolt Physics)
##  - Real Jolt CapsuleShape3D (blocks player, bullets & cars — never transparent ghosts!)
##  - Sidewalk/crosswalk loop AI with Walk <-> Idle blending & corner pauses
##  - Health (100 HP) + floating world-space health bar (shown only when injured)
##  - Bullet hits (damage, stagger knockback, recoil tilt, KO tumble)
##  - Car hits (speed-scaled launch arc, tumble pitch/roll, ground slide, KO & recovery)
##  - Distance/frustum AnimationPlayer culling for Intel UHD 630 speed

const MAX_HEALTH: float = 100.0
const GRAVITY: float = 18.0

var waypoints: Array[Vector3] = []
var walk_speed: float = 1.45
var current_idx: int = 0
var pause_timer: float = 0.0
var model_path: String = ""
var player_ref: Node3D = null
var cam_ref: Camera3D = null
var cars_ref: Array = []

var health: float = MAX_HEALTH
var is_downed: bool = false

var _model_root: Node3D = null
var _col: CollisionShape3D = null
var _anim_player: AnimationPlayer = null
var _current_anim: String = ""
var _ground_y: float = 0.10
var _ray_tick: int = 0
var _pause_seed: int = 0
var _frustum_culled: bool = false

var _knock_vel: Vector3 = Vector3.ZERO
var _stagger_timer: float = 0.0
var _down_timer: float = 0.0
var _hit_cooldown: float = 0.0
var _tumble_pitch: float = 0.0
var _tumble_roll: float = 0.0
var _tumble_ang: Vector2 = Vector2.ZERO

var _hp_bar_root: Node3D = null
var _hp_fill: MeshInstance3D = null
var _hp_fill_mat: StandardMaterial3D = null

func _ready() -> void:
	collision_layer = 4 # dedicated pedestrian layer (hit by bullets, player & cars!)
	collision_mask = 1
	floor_snap_length = 0.25

	_col = CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = 0.28
	cap.height = 1.68
	_col.shape = cap
	_col.position = Vector3(0.0, 0.84, 0.0)
	add_child(_col)

	_pause_seed = abs(get_instance_id()) % 7
	_ground_y = global_position.y
	if waypoints.size() > 1:
		current_idx = 1
		var first_dir := Vector3(waypoints[1].x - global_position.x, 0.0, waypoints[1].z - global_position.z)
		if first_dir.length_squared() > 0.01:
			rotation.y = atan2(first_dir.x, first_dir.z)

	if not model_path.is_empty():
		var sc: PackedScene = load(model_path)
		if sc:
			_model_root = sc.instantiate()
			add_child(_model_root)
			_anim_player = _find_anim_player(_model_root)
			if _anim_player:
				for an in _anim_player.get_animation_list():
					var a := _anim_player.get_animation(an)
					if a and (an == "Idle" or an == "Walk" or an == "Run"):
						a.loop_mode = Animation.LOOP_LINEAR
				_play("Walk" if waypoints.size() > 1 else "Idle", 0.1)

	_build_health_bar()

func _build_health_bar() -> void:
	_hp_bar_root = Node3D.new()
	_hp_bar_root.position = Vector3(0.0, 1.98, 0.0)
	_hp_bar_root.visible = false
	add_child(_hp_bar_root)

	var bg := MeshInstance3D.new()
	var bq := QuadMesh.new()
	bq.size = Vector2(0.68, 0.09)
	var bmat := StandardMaterial3D.new()
	bmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	bmat.albedo_color = Color(0.05, 0.07, 0.10, 0.82)
	bmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	bmat.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	bq.material = bmat
	bg.mesh = bq
	_hp_bar_root.add_child(bg)

	_hp_fill = MeshInstance3D.new()
	var fq := QuadMesh.new()
	fq.size = Vector2(0.62, 0.055)
	_hp_fill_mat = StandardMaterial3D.new()
	_hp_fill_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_hp_fill_mat.albedo_color = Color(0.28, 0.90, 0.45)
	_hp_fill_mat.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	fq.material = _hp_fill_mat
	_hp_fill.mesh = fq
	_hp_fill.position = Vector3(0.0, 0.0, 0.01)
	_hp_bar_root.add_child(_hp_fill)

func _update_health_bar() -> void:
	if not _hp_bar_root or not _hp_fill or not _hp_fill_mat:
		return
	var frac := clampf(health / MAX_HEALTH, 0.0, 1.0)
	_hp_bar_root.visible = frac < 0.995
	_hp_fill.scale.x = maxf(0.01, frac)
	if frac > 0.55:
		_hp_fill_mat.albedo_color = Color(0.28, 0.90, 0.45)
	elif frac > 0.28:
		_hp_fill_mat.albedo_color = Color(0.98, 0.78, 0.18)
	else:
		_hp_fill_mat.albedo_color = Color(0.96, 0.26, 0.26)

func take_bullet_hit(dmg: float, dir: Vector3) -> bool:
	if _frustum_culled and _anim_player:
		_anim_player.active = true
	health = maxf(0.0, health - dmg)
	_update_health_bar()
	var flat_dir := Vector3(dir.x, 0.0, dir.z).normalized()
	if flat_dir.length_squared() < 0.01:
		flat_dir = Vector3(0, 0, 1)
	if health <= 0.0:
		if not is_downed:
			_knock_down(flat_dir * 3.4 + Vector3(0.0, 1.8, 0.0), 4.2)
		else:
			_knock_vel += flat_dir * 1.8 + Vector3(0.0, 1.1, 0.0)
		return true
	_stagger_timer = 0.35
	_knock_vel = flat_dir * 2.4
	if _model_root:
		_tumble_pitch = -0.22
	return false

func take_car_hit(car_vel: Vector3, car_pos: Vector3) -> void:
	if _hit_cooldown > 0.0:
		return
	var spd := car_vel.length()
	if spd < 2.2:
		return
	_hit_cooldown = 0.65
	var dmg := clampf(spd * 7.2, 22.0, 100.0)
	health = maxf(0.0, health - dmg)
	_update_health_bar()

	var away := Vector3(global_position.x - car_pos.x, 0.0, global_position.z - car_pos.z).normalized()
	var vel_dir := Vector3(car_vel.x, 0.0, car_vel.z).normalized()
	var launch_dir := (vel_dir * 0.65 + away * 0.35).normalized()
	var launch_spd := clampf(spd * 0.68, 3.2, 10.5)
	var launch_y := clampf(2.4 + spd * 0.24, 2.4, 5.8)
	_knock_down(launch_dir * launch_spd + Vector3(0.0, launch_y, 0.0), clampf(spd * 0.8, 3.5, 9.0))

func _knock_down(impulse: Vector3, spin: float) -> void:
	is_downed = true
	_down_timer = 9.5
	_knock_vel = impulse
	_tumble_ang = Vector2(spin, spin * 0.42)
	if _col:
		_col.disabled = true
	_play("Idle", 0.08)

func _recover() -> void:
	is_downed = false
	health = MAX_HEALTH
	_update_health_bar()
	_knock_vel = Vector3.ZERO
	_tumble_pitch = 0.0
	_tumble_roll = 0.0
	_tumble_ang = Vector2.ZERO
	if _model_root:
		_model_root.rotation = Vector3.ZERO
		_model_root.position = Vector3.ZERO
	if _col:
		_col.disabled = false
	global_position.y = _ground_y
	_play("Walk" if waypoints.size() > 1 else "Idle", 0.22)

func _find_anim_player(node: Node) -> AnimationPlayer:
	if node is AnimationPlayer:
		return node as AnimationPlayer
	for ch in node.get_children():
		var found := _find_anim_player(ch)
		if found:
			return found
	return null

func _play(anim_name: String, blend: float = 0.22) -> void:
	if not _anim_player:
		return
	if _current_anim == anim_name:
		if anim_name == "Walk":
			_anim_player.speed_scale = clampf(walk_speed / 1.45, 0.72, 1.35)
		return
	if _anim_player.has_animation(anim_name):
		_anim_player.speed_scale = clampf(walk_speed / 1.45, 0.72, 1.35) if anim_name == "Walk" else 1.0
		_anim_player.play(anim_name, blend)
		_current_anim = anim_name

func _physics_process(delta: float) -> void:
	var dt := minf(delta, 0.05)
	if _hit_cooldown > 0.0:
		_hit_cooldown -= dt

	# Check live collisions against moving cars (fast bounding check, zero physics stalls!)
	if cars_ref.size() > 0:
		for c in cars_ref:
			if not is_instance_valid(c):
				continue
			var car := c as RigidBody3D
			if not car:
				continue
			var c_spd := car.linear_velocity.length()
			if c_spd < 2.2:
				continue
			var dx := global_position.x - car.global_position.x
			var dz := global_position.z - car.global_position.z
			if dx * dx + dz * dz < 6.8 and absf(global_position.y - car.global_position.y) < 1.8:
				var local_p := car.global_transform.affine_inverse() * global_position
				var hw: float = float(car.half_width) + 0.34
				var hl: float = float(car.half_length) + 0.34
				if absf(local_p.x) <= hw and absf(local_p.z) <= hl:
					take_car_hit(car.linear_velocity, car.global_position)

	# Airborne / knocked-down tumble physics
	if is_downed:
		_down_timer -= dt
		if global_position.y > _ground_y + 0.02 or _knock_vel.y > 0.0:
			_knock_vel.y -= GRAVITY * dt
			global_position += _knock_vel * dt
			_tumble_pitch += _tumble_ang.x * dt
			_tumble_roll += _tumble_ang.y * dt
			if global_position.y <= _ground_y:
				global_position.y = _ground_y
				_knock_vel.y = 0.0
				_knock_vel.x *= 0.45
				_knock_vel.z *= 0.45
		else:
			_knock_vel.x = move_toward(_knock_vel.x, 0.0, 9.5 * dt)
			_knock_vel.z = move_toward(_knock_vel.z, 0.0, 9.5 * dt)
			global_position.x += _knock_vel.x * dt
			global_position.z += _knock_vel.z * dt
			# Settle flat onto the asphalt
			_tumble_pitch = lerpf(_tumble_pitch, -PI * 0.48, minf(1.0, 8.0 * dt))
			_tumble_roll = lerpf(_tumble_roll, 0.0, minf(1.0, 6.0 * dt))
		if _model_root:
			_model_root.rotation = Vector3(_tumble_pitch, 0.0, _tumble_roll)
			_model_root.position.y = 0.20 if _tumble_pitch < -0.9 else 0.0
		if _down_timer <= 0.0:
			_recover()
		return

	# Bullet stagger pushback
	if _stagger_timer > 0.0:
		_stagger_timer -= dt
		_knock_vel.x = move_toward(_knock_vel.x, 0.0, 12.0 * dt)
		_knock_vel.z = move_toward(_knock_vel.z, 0.0, 12.0 * dt)
		global_position.x += _knock_vel.x * dt
		global_position.z += _knock_vel.z * dt
		_tumble_pitch = lerpf(_tumble_pitch, 0.0, minf(1.0, 10.0 * dt))
		if _model_root:
			_model_root.rotation = Vector3(_tumble_pitch, 0.0, 0.0)

	# Skip ground raycast when far behind the camera (frustum culled)
	if _frustum_culled:
		return
	_ray_tick = (_ray_tick + 1) % 4
	if _ray_tick != 0:
		return
	var space := get_world_3d().direct_space_state if get_world_3d() else null
	if not space:
		return
	var origin := Vector3(global_position.x, global_position.y + 1.1, global_position.z)
	var dest := Vector3(global_position.x, global_position.y - 1.2, global_position.z)
	var q := PhysicsRayQueryParameters3D.create(origin, dest, 1)
	var hit := space.intersect_ray(q)
	if not hit.is_empty():
		var hy: float = float(hit.position.y)
		if hy > -0.25 and hy < 0.65:
			_ground_y = hy

func _process(delta: float) -> void:
	if is_downed:
		return
	if waypoints.size() <= 1:
		_play("Idle")
		return

	var dt := minf(delta, 0.05)

	# Frustum-cull expensive AnimationPlayer skinning when NPC is > 16m away & off-camera
	if cam_ref:
		var dist_sq := global_position.distance_squared_to(cam_ref.global_position)
		var should_cull := dist_sq > 256.0 and not cam_ref.is_position_in_frustum(global_position + Vector3(0.0, 1.0, 0.0))
		if should_cull != _frustum_culled:
			_frustum_culled = should_cull
			if _anim_player:
				_anim_player.active = not should_cull

	if _stagger_timer > 0.0:
		return

	# Pause politely if player steps directly in front within 1.45m
	if player_ref and global_position.distance_to(player_ref.global_position) < 1.45:
		var to_p := player_ref.global_position - global_position
		if to_p.length_squared() > 0.01:
			var look_yaw := atan2(to_p.x, to_p.z)
			rotation.y = lerp_angle(rotation.y, look_yaw, minf(1.0, 5.0 * dt))
		_play("Idle")
		return

	if pause_timer > 0.0:
		pause_timer -= dt
		_play("Idle")
		return

	var target := waypoints[current_idx]
	var diff := Vector3(target.x - global_position.x, 0.0, target.z - global_position.z)
	var dist := diff.length()
	if dist < 0.45:
		current_idx = (current_idx + 1) % waypoints.size()
		if (current_idx + _pause_seed) % 4 == 0:
			pause_timer = 1.4 + float(current_idx % 3) * 0.6
		return

	var dir := diff / dist
	var target_yaw := atan2(dir.x, dir.z)
	rotation.y = lerp_angle(rotation.y, target_yaw, minf(1.0, 6.5 * dt))
	global_position.x += dir.x * walk_speed * dt
	global_position.z += dir.z * walk_speed * dt
	global_position.y = lerpf(global_position.y, _ground_y, minf(1.0, 10.0 * dt))
	_play("Walk")
