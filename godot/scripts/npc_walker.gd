extends Node3D
class_name NPCWalker

## Lightweight walking pedestrian controller for sidewalk NPCs.
## Follows exact raised sidewalk & crosswalk waypoint loops, blends Walk <-> Idle smoothly,
## scales stride cadence to walk speed, snaps feet to curbs/crosswalks via Jolt raycast,
## pauses briefly at corners, and gently yields when the player steps right in front.

var waypoints: Array[Vector3] = []
var walk_speed: float = 1.45
var current_idx: int = 0
var pause_timer: float = 0.0
var model_path: String = ""
var player_ref: Node3D = null
var cam_ref: Camera3D = null
var _frustum_culled: bool = false

var _anim_player: AnimationPlayer
var _current_anim: String = ""
var _ground_y: float = 0.10
var _ray_tick: int = 0
var _pause_seed: int = 0

func _ready() -> void:
	_pause_seed = abs(get_instance_id()) % 7
	_ground_y = global_position.y
	if waypoints.size() > 1:
		current_idx = 1
		var first_dir := Vector3(waypoints[1].x - global_position.x, 0.0, waypoints[1].z - global_position.z)
		if first_dir.length_squared() > 0.01:
			rotation.y = atan2(first_dir.x, first_dir.z)

	if model_path.is_empty():
		return
	var sc: PackedScene = load(model_path)
	if not sc:
		return
	var inst := sc.instantiate()
	add_child(inst)
	_anim_player = _find_anim_player(inst)
	if _anim_player:
		for an in _anim_player.get_animation_list():
			var a := _anim_player.get_animation(an)
			if a and (an == "Idle" or an == "Walk" or an == "Run"):
				a.loop_mode = Animation.LOOP_LINEAR
		_play("Walk" if waypoints.size() > 1 else "Idle", 0.1)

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

func _physics_process(_delta: float) -> void:
	# Skip ground raycast when far behind the camera (frustum culled)
	if _frustum_culled:
		return
	# Sample sidewalk / crosswalk height every 4 physics ticks (cheap in Jolt, zero floating/sinking)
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
		# Occasional natural pause at sidewalk corners (~25% of turns)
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
