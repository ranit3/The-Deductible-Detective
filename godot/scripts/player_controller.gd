extends CharacterBody3D
class_name PlayerController

## RESPONSIVE GTA-STYLE PLAYER CONTROLLER + PROCEDURAL SKELETON ANIMATION
##  - Snappy acceleration, instant pivot/reversal, crisp braking & smooth wall/curb gliding
##  - Speed-matched stride cadence (zero foot sliding!)
##  - Procedural secondary motion (via zero-cost cached SkeletonModifier3D):
##      * Acceleration/braking pitch lean on Spine/Spine1
##      * Cornering bank roll when turning sharply while running
##      * Gentle breathing chest expansion in Idle
##      * Subtle camera-aim head/neck look-at tracking
##      * Jump launch lift & landing squash-and-recover spring impulse

const WALK_SPEED: float = 5.0
const SPRINT_SPEED: float = 8.8
const JUMP_VELOCITY: float = 5.8
const GRAVITY: float = 17.5
const ACCEL_RATE: float = 44.0
const PIVOT_ACCEL: float = 64.0
const STOP_DECEL: float = 50.0
const AIR_ACCEL: float = 14.0
const TURN_SPEED: float = 16.0

const WALK_REF_SPEED: float = 4.6
const RUN_REF_SPEED: float = 8.2

var model_root: Node3D
var anim_player: AnimationPlayer
var current_anim: String = ""
var control_enabled: bool = true
var is_in_car_anim: bool = false
var is_seated: bool = false

var _col: CollisionShape3D
var _skel: Skeleton3D
var _spine_idx: int = -1
var _spine1_idx: int = -1
var _neck_idx: int = -1
var _head_idx: int = -1
var _r_hand_idx: int = -1
var _gun_node: Node3D
var _muzzle_marker: Node3D
var _pistol_equipped: bool = false
var _is_aiming: bool = false
var _recoil: float = 0.0
var _was_on_floor: bool = true
var _prev_vel_y: float = 0.0
var _prev_yaw: float = 0.0
var _prev_speed: float = 0.0

# Procedural animation spring state (zero allocations per frame!)
var _lean_pitch: float = 0.0
var _lean_roll: float = 0.0
var _land_squash: float = 0.0
var _breath_t: float = 0.0
var _look_yaw: float = 0.0
var _look_pitch: float = 0.0
var _proc_active: bool = true

const STEP_HEIGHT: float = 0.44 # Auto step-up over curbs, sidewalks, porch lips & stairs!

func _ready() -> void:
	collision_layer = 2
	collision_mask = 1 | 4 # collide solidly with world AND pedestrians!
	floor_snap_length = 0.36
	floor_max_angle = deg_to_rad(50.0)
	floor_constant_speed = true
	wall_min_slide_angle = deg_to_rad(10.0)

	_col = CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = 0.30
	cap.height = 1.72
	_col.shape = cap
	_col.position = Vector3(0, 0.86, 0)
	add_child(_col)

	var scene: PackedScene = load("res://assets/models/detective.glb")
	if scene:
		model_root = scene.instantiate()
		model_root.name = "DetectiveModel"
		add_child(model_root)
		anim_player = _find_node_by_type(model_root, AnimationPlayer) as AnimationPlayer
		_skel = _find_node_by_type(model_root, Skeleton3D) as Skeleton3D
		if _skel:
			_spine_idx = _find_bone(_skel, ["mixamorig_Spine", "mixamorig:Spine", "Spine"])
			_spine1_idx = _find_bone(_skel, ["mixamorig_Spine1", "mixamorig:Spine1", "Spine1"])
			_neck_idx = _find_bone(_skel, ["mixamorig_Neck", "mixamorig:Neck", "Neck"])
			_head_idx = _find_bone(_skel, ["mixamorig_Head", "mixamorig:Head", "Head"])
			_r_hand_idx = _find_bone(_skel, ["mixamorig_RightHand", "mixamorig:RightHand", "RightHand"])
			if _r_hand_idx >= 0:
				_build_hand_pistol(_skel, _skel.get_bone_name(_r_hand_idx))
			var mod := _ProceduralModifier.new()
			mod.player = self
			_skel.add_child(mod)
		if anim_player:
			for an in anim_player.get_animation_list():
				var a := anim_player.get_animation(an)
				if a and (an == "Idle" or an == "Walk" or an == "Run" or an == "SitIdle" or an == "DriveIdle" or an == "PistolIdle"):
					a.loop_mode = Animation.LOOP_LINEAR
			_play_anim("Idle", 0.08)
	_prev_yaw = rotation.y

func _build_hand_pistol(skel: Skeleton3D, hand_bone_name: String) -> void:
	var attach := BoneAttachment3D.new()
	attach.name = "RightHandAttachment"
	attach.bone_name = hand_bone_name
	skel.add_child(attach)

	_gun_node = Node3D.new()
	_gun_node.name = "ServicePistol"
	# Bone space on detective.glb is ~0.004× world scale (centimeter Mixamo rig!).
	# Place palm offset in bone units (~6cm toward fingers) and rotate barrel (+Z) straight along +Y!
	_gun_node.position = Vector3(1.5, 18.0, 4.0)
	_gun_node.rotation = Vector3(-PI * 0.5, 0.0, 0.0)
	_gun_node.visible = false
	attach.add_child(_gun_node)

	var metal := StandardMaterial3D.new()
	metal.albedo_color = Color(0.22, 0.25, 0.30)
	metal.metallic = 0.88
	metal.roughness = 0.24
	var grip_mat := StandardMaterial3D.new()
	grip_mat.albedo_color = Color(0.08, 0.09, 0.11)
	grip_mat.roughness = 0.82
	var sight_mat := StandardMaterial3D.new()
	sight_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	sight_mat.albedo_color = Color(0.35, 1.0, 0.55)

	var slide := MeshInstance3D.new()
	var sb := BoxMesh.new()
	sb.size = Vector3(0.036, 0.048, 0.22)
	sb.material = metal
	slide.mesh = sb
	slide.position = Vector3(0.0, 0.042, 0.055)
	_gun_node.add_child(slide)

	var frame := MeshInstance3D.new()
	var fb := BoxMesh.new()
	fb.size = Vector3(0.032, 0.024, 0.19)
	fb.material = grip_mat
	frame.mesh = fb
	frame.position = Vector3(0.0, 0.012, 0.040)
	_gun_node.add_child(frame)

	var grip := MeshInstance3D.new()
	var gb := BoxMesh.new()
	gb.size = Vector3(0.032, 0.125, 0.052)
	gb.material = grip_mat
	grip.mesh = gb
	grip.position = Vector3(0.0, -0.042, -0.032)
	grip.rotation.x = deg_to_rad(14.0)
	_gun_node.add_child(grip)

	var barrel := MeshInstance3D.new()
	var bm := CylinderMesh.new()
	bm.top_radius = 0.011
	bm.bottom_radius = 0.011
	bm.height = 0.06
	bm.material = metal
	barrel.mesh = bm
	barrel.rotation.x = PI * 0.5
	barrel.position = Vector3(0.0, 0.042, 0.175)
	_gun_node.add_child(barrel)

	var front_sight := MeshInstance3D.new()
	var fsm := BoxMesh.new()
	fsm.size = Vector3(0.008, 0.012, 0.010)
	fsm.material = sight_mat
	front_sight.mesh = fsm
	front_sight.position = Vector3(0.0, 0.070, 0.150)
	_gun_node.add_child(front_sight)

	_muzzle_marker = Node3D.new()
	_muzzle_marker.position = Vector3(0.0, 0.042, 0.215)
	_gun_node.add_child(_muzzle_marker)

	# Rescale to EXACT 1.0 real-world meter scale once inside the SceneTree!
	call_deferred("_rescale_gun_to_world")

func _rescale_gun_to_world() -> void:
	if not _gun_node or not _skel:
		return
	var skel_s := maxf(0.0005, _skel.global_transform.basis.get_scale().x)
	var inv_s := 1.0 / skel_s
	_gun_node.scale = Vector3(inv_s, inv_s, inv_s)

func set_aiming(aiming: bool) -> void:
	_is_aiming = aiming and _pistol_equipped

func set_pistol_equipped(on: bool) -> void:
	_pistol_equipped = on
	if not on:
		_is_aiming = false
	if _gun_node:
		_gun_node.visible = on
		if on:
			_rescale_gun_to_world()
	if not on:
		_recoil = 0.0
		_play_anim("Idle", 0.14)

func trigger_recoil() -> void:
	_recoil = 1.0

func get_muzzle_world_pos() -> Vector3:
	if _muzzle_marker and _gun_node and _gun_node.visible:
		return _muzzle_marker.global_position
	return global_position + global_transform.basis.z * 0.65 + Vector3(0.22, 1.38, 0.0)

func _find_bone(skel: Skeleton3D, candidates: Array[String]) -> int:
	for nm in candidates:
		var idx := skel.find_bone(nm)
		if idx >= 0:
			return idx
	return -1

func _find_node_by_type(node: Node, target_type: Variant) -> Node:
	if is_instance_of(node, target_type):
		return node
	for ch in node.get_children():
		var found := _find_node_by_type(ch, target_type)
		if found:
			return found
	return null

func _play_anim(anim_name: String, blend: float = 0.14) -> void:
	if not anim_player or current_anim == anim_name:
		return
	if anim_player.has_animation(anim_name):
		anim_player.play(anim_name, blend)
		current_anim = anim_name

func move_player(delta: float, cam_yaw: float, cam_pitch: float = 0.0) -> void:
	if not control_enabled or is_in_car_anim:
		_proc_active = false
		return
	_proc_active = true

	var dt := minf(delta, 0.05)
	var on_floor := is_on_floor()

	# Landing squash impulse when hitting ground from a jump or drop
	if on_floor and not _was_on_floor and _prev_vel_y < -2.6:
		_land_squash = clampf(-_prev_vel_y * 0.018, 0.0, 0.14)
	_was_on_floor = on_floor

	# Gravity & snappy jump
	if not on_floor:
		velocity.y -= GRAVITY * dt
	elif Input.is_action_just_pressed("jump"):
		velocity.y = JUMP_VELOCITY
		_land_squash = -0.045 # slight upward stretch launch!
		_play_anim("Jump", 0.06)
		on_floor = false
	_prev_vel_y = velocity.y

	# Camera-relative GTA input
	var ix := Input.get_action_strength("move_right") - Input.get_action_strength("move_left")
	var iz := Input.get_action_strength("move_forward") - Input.get_action_strength("move_back")
	var input_len_sq := ix * ix + iz * iz

	var sprinting := Input.is_action_pressed("sprint") and not _is_aiming
	var max_spd := (WALK_SPEED * 0.68) if _is_aiming else (SPRINT_SPEED if sprinting else WALK_SPEED)
	var target_vx := 0.0
	var target_vz := 0.0
	var moving := input_len_sq > 0.01

	if moving:
		var inv_l := 1.0 / sqrt(input_len_sq)
		ix *= inv_l
		iz *= inv_l
		var s_y := sin(cam_yaw)
		var c_y := cos(cam_yaw)
		# Forward (-s_y, -c_y), Right (c_y, -s_y)
		var mdx := -s_y * iz + c_y * ix
		var mdz := -c_y * iz - s_y * ix
		target_vx = mdx * max_spd
		target_vz = mdz * max_spd

		# Reversing / sharp pivot gets boosted acceleration (zero sluggish drag!)
		var dot_cur := velocity.x * mdx + velocity.z * mdz
		var accel := (PIVOT_ACCEL if dot_cur < -0.5 else ACCEL_RATE) if on_floor else AIR_ACCEL
		velocity.x = move_toward(velocity.x, target_vx, accel * dt)
		velocity.z = move_toward(velocity.z, target_vz, accel * dt)

		# Snappy GTA character turn into movement direction (aims toward camera when pistol equipped!)
		var target_yaw := wrapf(cam_yaw + PI, -PI, PI) if _pistol_equipped else atan2(mdx, mdz)
		rotation.y = lerp_angle(rotation.y, target_yaw, minf(1.0, TURN_SPEED * dt))

		# Automatic smooth step-up over curbs, pavement edges, speed bumps & stairs!
		if on_floor:
			_try_step_up(dt, Vector3(mdx, 0.0, mdz))
	else:
		var decel := STOP_DECEL if on_floor else 6.0
		velocity.x = move_toward(velocity.x, 0.0, decel * dt)
		velocity.z = move_toward(velocity.z, 0.0, decel * dt)
		if _pistol_equipped:
			# Turn character crisply toward camera aim direction while holding pistol!
			rotation.y = lerp_angle(rotation.y, wrapf(cam_yaw + PI, -PI, PI), minf(1.0, 14.0 * dt))

	move_and_slide()

	# Speed-matched clip selection & stride cadence (zero moonwalking / foot drag!)
	var horiz_spd := sqrt(velocity.x * velocity.x + velocity.z * velocity.z)
	if on_floor:
		if horiz_spd > 0.35:
			var use_run := sprinting or horiz_spd > 5.8
			var clip := "Run" if use_run else "Walk"
			_play_anim(clip, 0.12)
			if anim_player:
				var ref_spd := RUN_REF_SPEED if use_run else WALK_REF_SPEED
				anim_player.speed_scale = clampf(horiz_spd / ref_spd, 0.65, 1.38)
		else:
			_play_anim("PistolIdle" if _pistol_equipped else "Idle", 0.14)
			if anim_player:
				anim_player.speed_scale = 1.0
	else:
		if anim_player:
			anim_player.speed_scale = 1.0

	_recoil = maxf(0.0, _recoil - dt * 8.5)

	# Update procedural secondary motion state (cached scalars, zero GC!)
	var accel_signed := (horiz_spd - _prev_speed) / maxf(0.008, dt)
	_prev_speed = horiz_spd
	var yaw_rate := wrapf(rotation.y - _prev_yaw, -PI, PI) / maxf(0.008, dt)
	_prev_yaw = rotation.y

	var speed_frac := clampf(horiz_spd / SPRINT_SPEED, 0.0, 1.0)
	var tgt_pitch := clampf(speed_frac * 0.11 + accel_signed * 0.0045, -0.09, 0.22)
	if not on_floor:
		tgt_pitch += clampf(-velocity.y * 0.02, -0.10, 0.12)
	var tgt_roll := clampf(-yaw_rate * speed_frac * 0.042, -0.20, 0.20)
	var k_lean := 1.0 - exp(-11.0 * dt)
	_lean_pitch = lerpf(_lean_pitch, tgt_pitch, k_lean)
	_lean_roll = lerpf(_lean_roll, tgt_roll, k_lean)

	# Decay landing squash/stretch spring smoothly
	_land_squash = lerpf(_land_squash, 0.0, 1.0 - exp(-12.0 * dt))
	if model_root and not is_seated:
		var sy := 1.0 - _land_squash
		var sxz := 1.0 + _land_squash * 0.45
		model_root.scale = Vector3(sxz, sy, sxz)

	# Gentle breathing phase
	_breath_t += dt * (2.1 if horiz_spd < 0.4 else 4.2)

	# Subtle head/neck tracking toward camera view direction (clamped naturally!)
	var cam_fwd_yaw := wrapf(cam_yaw + PI, -PI, PI)
	var rel_head_yaw := wrapf(cam_fwd_yaw - rotation.y, -PI, PI)
	var tgt_hy := clampf(rel_head_yaw, -0.75, 0.75) if absf(rel_head_yaw) < 1.9 else 0.0
	var tgt_hp := clampf(cam_pitch * 0.45, -0.35, 0.35)
	var k_look := 1.0 - exp(-8.5 * dt)
	_look_yaw = lerpf(_look_yaw, tgt_hy, k_look)
	_look_pitch = lerpf(_look_pitch, tgt_hp, k_look)

func _try_step_up(dt: float, move_dir: Vector3) -> void:
	var space := get_world_3d().direct_space_state if get_world_3d() else null
	if not space:
		return
	var origin := global_position
	# 1. Check for a low bump/curb directly ahead at shin height (+0.07m)
	var low_from := origin + Vector3(0.0, 0.07, 0.0)
	var low_to := low_from + move_dir * 0.46
	var q_low := PhysicsRayQueryParameters3D.create(low_from, low_to, 1)
	if space.intersect_ray(q_low).is_empty():
		return
	# 2. Confirm open clearance above STEP_HEIGHT (never climb solid full walls!)
	var hi_from := origin + Vector3(0.0, STEP_HEIGHT + 0.08, 0.0)
	var hi_to := hi_from + move_dir * 0.56
	var q_hi := PhysicsRayQueryParameters3D.create(hi_from, hi_to, 1)
	if not space.intersect_ray(q_hi).is_empty():
		return
	# 3. Raycast straight down onto the top surface of the curb/stair ledge
	var down_from := origin + move_dir * 0.40 + Vector3(0.0, STEP_HEIGHT + 0.08, 0.0)
	var down_to := origin + move_dir * 0.40 + Vector3(0.0, -0.02, 0.0)
	var q_down := PhysicsRayQueryParameters3D.create(down_from, down_to, 1)
	var hit_top := space.intersect_ray(q_down)
	if hit_top.is_empty():
		return
	var step_delta: float = float(hit_top.position.y) - origin.y
	if step_delta > 0.015 and step_delta <= STEP_HEIGHT:
		# Smoothly glide up onto curb/stair without needing to jump!
		global_position.y += minf(step_delta + 0.02, maxf(0.18, 6.5 * dt))
		global_position += move_dir * (0.09 * clampf(dt * 60.0, 0.5, 2.0))

## Deterministically scrubs the Blender-authored EnterCar animation (0->1 enter, 1->0 exit)
func set_car_enter_pose(progress: float, car_transform: Transform3D, exit_offset: float, seat_y_offset: float = -0.02) -> void:
	is_in_car_anim = true
	_proc_active = false
	visible = true
	if model_root:
		model_root.scale = Vector3.ONE
	var p := clampf(progress, 0.0, 1.0)
	var move_t := clampf((p - 0.14) / 0.72, 0.0, 1.0)
	var seat_t := move_t * move_t * (3.0 - 2.0 * move_t)

	var stand_local := Vector3(exit_offset * 0.86, 0.0, -0.06)
	var seat_local := Vector3(0.32, seat_y_offset, 0.06)
	var local_pos := stand_local.lerp(seat_local, seat_t)
	global_position = car_transform * local_pos

	var car_yaw := car_transform.basis.get_euler().y
	rotation = Vector3(0.0, car_yaw - 1.35 * (1.0 - seat_t), 0.0)

	if anim_player and anim_player.has_animation("EnterCar"):
		if current_anim != "EnterCar":
			anim_player.speed_scale = 1.0
			anim_player.play("EnterCar", 0.0)
			anim_player.pause()
			current_anim = "EnterCar"
		var length := anim_player.get_animation("EnterCar").length
		anim_player.seek(p * length, true)

func clear_car_enter_pose() -> void:
	is_in_car_anim = false
	_proc_active = true
	if anim_player:
		anim_player.speed_scale = 1.0
	_play_anim("Idle", 0.10)

func enter_seat(seat: Dictionary) -> void:
	is_seated = true
	control_enabled = false
	_proc_active = false
	velocity = Vector3.ZERO
	if _col:
		_col.disabled = true
	var pos: Vector3 = seat.pos
	var floor_y: float = seat.floor_y
	var sh: float = seat.seat_height
	global_position = Vector3(pos.x, floor_y, pos.z)
	rotation = Vector3(0.0, float(seat.yaw), 0.0)
	if anim_player:
		anim_player.speed_scale = 1.0
	if model_root:
		model_root.scale = Vector3.ONE
		if seat.kind == "sleep":
			model_root.position = Vector3(0.0, sh + 0.14, 0.0)
			model_root.rotation = Vector3(-PI * 0.5, 0.0, 0.0)
			_play_anim("Idle", 0.18)
		else:
			model_root.position = Vector3(0.0, sh - 0.34, 0.0)
			model_root.rotation = Vector3.ZERO
			_play_anim("SitIdle", 0.16)
	reset_physics_interpolation()

func exit_seat(exit_pos: Vector3) -> void:
	is_seated = false
	control_enabled = true
	_proc_active = true
	if _col:
		_col.disabled = false
	if model_root:
		model_root.position = Vector3.ZERO
		model_root.rotation = Vector3.ZERO
		model_root.scale = Vector3.ONE
	global_position = exit_pos
	velocity = Vector3.ZERO
	_play_anim("Idle", 0.14)
	reset_physics_interpolation()


## Native Godot 4 SkeletonModifier3D layering lightweight procedural torso lean,
## cornering bank, breathing swell & head look-at directly after AnimationPlayer!
class _ProceduralModifier extends SkeletonModifier3D:
	var player: PlayerController

	func _process_modification() -> void:
		if not player or not player._proc_active:
			return
		var skel := get_skeleton()
		if not skel:
			return
		var breath := sin(player._breath_t) * 0.018
		if player._spine_idx >= 0:
			var q := skel.get_bone_pose_rotation(player._spine_idx)
			var delta_q := Quaternion.from_euler(Vector3(player._lean_pitch * 0.55 + breath, 0.0, player._lean_roll * 0.55))
			skel.set_bone_pose_rotation(player._spine_idx, (q * delta_q).normalized())
		if player._spine1_idx >= 0:
			var q1 := skel.get_bone_pose_rotation(player._spine1_idx)
			var recoil_kick := -player._recoil * 0.14
			var delta_q1 := Quaternion.from_euler(Vector3(player._lean_pitch * 0.45 + breath * 0.7 + recoil_kick, 0.0, player._lean_roll * 0.45))
			skel.set_bone_pose_rotation(player._spine1_idx, (q1 * delta_q1).normalized())
		if player._neck_idx >= 0:
			var qn := skel.get_bone_pose_rotation(player._neck_idx)
			var dn := Quaternion.from_euler(Vector3(player._look_pitch * 0.35, player._look_yaw * 0.35, 0.0))
			skel.set_bone_pose_rotation(player._neck_idx, (qn * dn).normalized())
		if player._head_idx >= 0:
			var qh := skel.get_bone_pose_rotation(player._head_idx)
			var dh := Quaternion.from_euler(Vector3(player._look_pitch * 0.65, player._look_yaw * 0.65, 0.0))
			skel.set_bone_pose_rotation(player._head_idx, (qh * dh).normalized())
