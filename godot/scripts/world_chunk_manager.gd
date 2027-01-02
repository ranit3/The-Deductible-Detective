extends Node3D
class_name WorldChunkManager

## 64m × 64m TRUE BACKGROUND-THREADED CHUNK STREAMING MANAGER (Godot 4.8 + Jolt Physics)
## Uses ResourceLoader.load_threaded_request() to dynamically load and UNLOAD binary .scn
## district chunks from disk on background worker threads — freeing real memory & Jolt shapes!
##   - ACTIVE      (<= active_dist): loaded + visible + Jolt collision ON
##   - VISUAL_ONLY (<= vis_dist):    loaded + visible + Jolt collision OFF (keeps skyline!)
##   - UNLOADED    (>  vis_dist):    queue_free()d from RAM & VRAM (0 nodes, 0 physics, 0 draws!)

const CELL_SIZE: float = 64.0
const HYSTERESIS: float = 12.0
const MANIFEST_PATH: String = "res://scenes/chunks/manifest.json"

const BASE_ACTIVE_DIST: float = 95.0
const BASE_VIS_DIST: float = 175.0

const DISTRICT_LABELS := {
	"-1,-1": "Hawthorne, Cafe & Garage",
	"0,-1": "South Bay & Garage East",
	"-1,0": "Bakery & Main Street",
	"0,0": "Main Street East",
	"-1,-2": "Harbor Tower & Showroom",
	"0,-2": "Auto Gallery Central",
	"0,1": "Silverpine Camp & Pond",
	"-1,1": "North Ridge & River",
	"-2,-1": "Westside Lots",
	"-2,0": "Westside Central",
	"1,0": "East Ridge & Bridge",
	"1,1": "Pinecrest Trailhead",
}

var quality_scale: float = 1.0 # 0.72 fast, 1.0 balanced, 1.45 high
var streaming_enabled: bool = false
var active_count: int = 0
var visual_count: int = 0
var culled_count: int = 0
var frustum_culled_count: int = 0
var occluded_count: int = 0
var loading_count: int = 0
var loaded_count: int = 0
var total_chunks: int = 0
var draws_before_batch: int = 0
var draws_after_batch: int = 0
var current_district: String = "Main Street"

var _chunks: Dictionary = {} # key -> {cx, cz, label, file, node, center, bodies, state, load_state, mesh_count}
var _accum: float = 0.0
var _initialized: bool = false

func _ready() -> void:
	name = "WorldChunks"

func _get_key(cx: int, cz: int) -> String:
	return "%d,%d" % [cx, cz]

func load_manifest(initial_focus: Vector3) -> bool:
	if not FileAccess.file_exists(MANIFEST_PATH):
		return false
	var f := FileAccess.open(MANIFEST_PATH, FileAccess.READ)
	if not f:
		return false
	var parsed: Variant = JSON.parse_string(f.get_as_text())
	f.close()
	if not (parsed is Dictionary):
		return false
	var list: Array = (parsed as Dictionary).get("chunks", [])
	if list.is_empty():
		return false

	streaming_enabled = true
	for entry in list:
		var cx := int(entry["cx"])
		var cz := int(entry["cz"])
		var key := _get_key(cx, cz)
		var label := String(DISTRICT_LABELS.get(key, "District (%d, %d)" % [cx, cz]))
		var bodies: Array[StaticBody3D] = []
		_chunks[key] = {
			"key": key,
			"cx": cx,
			"cz": cz,
			"label": label,
			"file": String(entry["file"]),
			"node": null,
			"center": Vector2((float(cx) + 0.5) * CELL_SIZE, (float(cz) + 0.5) * CELL_SIZE),
			"bodies": bodies,
			"state": "unloaded",
			"load_state": "unloaded", # "unloaded", "loading", "loaded"
			"mesh_count": int(entry["mesh_count"]),
		}
	total_chunks = _chunks.size()

	# Synchronously load ONLY the immediate spawn neighborhood so frame 1 is complete;
	# outer chunks stream asynchronously on background threads!
	var f2 := Vector2(initial_focus.x, initial_focus.z)
	var sync_r := 72.0
	for key in _chunks:
		var ch: Dictionary = _chunks[key]
		var dist := f2.distance_to(ch.center as Vector2) - CELL_SIZE * 0.5
		if dist <= sync_r:
			var sc: PackedScene = load(String(ch.file))
			if sc:
				_mount_chunk_scene(ch, sc, "active")
	update_streaming(initial_focus, 0.0, true)
	return true

func _mount_chunk_scene(ch: Dictionary, sc: PackedScene, target_state: String) -> void:
	if ch.node != null and is_instance_valid(ch.node):
		return
	var node := sc.instantiate() as Node3D
	if not node:
		return
	node.name = "Chunk_%d_%d" % [int(ch.cx), int(ch.cz)]
	add_child(node)
	var bodies: Array[StaticBody3D] = []
	ProceduralMaterials.enhance_world_subtree(node)
	for child in node.get_children():
		if child is MeshInstance3D:
			var mi := child as MeshInstance3D
			var lname := mi.name.to_lower()
			var aabb := mi.get_aabb()
			var max_dim := maxf(aabb.size.x, maxf(aabb.size.y, aabb.size.z))
			var skip_col := (
				max_dim < 0.85 or lname.contains("line") or lname.contains("dash") or lname.contains("crosswalk")
				or lname.contains("water") or lname.contains("pond") or lname.contains("leaf")
				or lname.contains("canopy") or lname.contains("leaves") or lname.contains("sign")
				or lname.contains("glass") or lname.contains("window")
			)
			if not skip_col and mi.mesh and mi.mesh.get_surface_count() > 0:
				mi.create_trimesh_collision()
				for sub in mi.get_children():
					if sub is StaticBody3D:
						var sb := sub as StaticBody3D
						sb.collision_layer = 1 if target_state == "active" else 0
						bodies.append(sb)
	# Intelligently merge static same-material meshes inside this chunk to slash GPU draw calls!
	var bres := DrawCallBatcher.batch_chunk(node)
	draws_before_batch += int(bres.before)
	draws_after_batch += int(bres.after)
	ch["node"] = node
	ch["bodies"] = bodies
	ch["load_state"] = "loaded"
	ch["state"] = target_state
	node.visible = true

func _unload_chunk(ch: Dictionary) -> void:
	var node: Node3D = ch.node
	if node != null and is_instance_valid(node):
		node.queue_free()
	ch["node"] = null
	(ch.bodies as Array[StaticBody3D]).clear()
	ch["load_state"] = "unloaded"
	ch["state"] = "unloaded"

func _get_or_create_chunk(cx: int, cz: int) -> Dictionary:
	var key := _get_key(cx, cz)
	if _chunks.has(key):
		return _chunks[key]
	var node := Node3D.new()
	var label := String(DISTRICT_LABELS.get(key, "District (%d, %d)" % [cx, cz]))
	node.name = "Chunk_%d_%d" % [cx, cz]
	add_child(node)
	var bodies: Array[StaticBody3D] = []
	var ch := {
		"key": key,
		"cx": cx,
		"cz": cz,
		"label": label,
		"file": "",
		"node": node,
		"center": Vector2((float(cx) + 0.5) * CELL_SIZE, (float(cz) + 0.5) * CELL_SIZE),
		"bodies": bodies,
		"state": "active",
		"load_state": "loaded",
		"mesh_count": 0,
	}
	_chunks[key] = ch
	total_chunks = _chunks.size()
	return ch

## Fallback path when manifest.json hasn't been baked yet (in-memory grouping).
func register_mesh(mi: MeshInstance3D, world_center: Vector3, create_col: bool) -> void:
	var cx := int(floor(world_center.x / CELL_SIZE))
	var cz := int(floor(world_center.z / CELL_SIZE))
	var ch := _get_or_create_chunk(cx, cz)
	var chunk_node: Node3D = ch.node
	var wt := mi.global_transform
	if mi.get_parent():
		mi.get_parent().remove_child(mi)
	chunk_node.add_child(mi)
	mi.global_transform = wt
	ch["mesh_count"] = int(ch["mesh_count"]) + 1
	if create_col and mi.mesh and mi.mesh.get_surface_count() > 0:
		mi.create_trimesh_collision()
		for sub in mi.get_children():
			if sub is StaticBody3D:
				(ch.bodies as Array[StaticBody3D]).append(sub as StaticBody3D)

func add_detail_to_chunk(cx: int, cz: int, detail_node: Node3D) -> void:
	var ch := _get_or_create_chunk(cx, cz)
	if ch.node != null and is_instance_valid(ch.node):
		(ch.node as Node3D).add_child(detail_node)

func set_quality_mode(quality: String) -> void:
	if quality == "fast":
		quality_scale = 0.72
	elif quality == "high":
		quality_scale = 1.45
	else:
		quality_scale = 1.0

func _poll_threaded_loads() -> void:
	if not streaming_enabled:
		return
	for key in _chunks:
		var ch: Dictionary = _chunks[key]
		if ch.load_state != "loading":
			continue
		var path := String(ch.file)
		var status := ResourceLoader.load_threaded_get_status(path)
		if status == ResourceLoader.THREAD_LOAD_LOADED:
			var res := ResourceLoader.load_threaded_get(path)
			if res is PackedScene:
				var want_state: String = String(ch.get("want_state", "visual"))
				if want_state == "unloaded":
					ch["load_state"] = "unloaded"
					ch["state"] = "unloaded"
				else:
					_mount_chunk_scene(ch, res as PackedScene, want_state)
			else:
				ch["load_state"] = "unloaded"
				ch["state"] = "unloaded"
		elif status == ResourceLoader.THREAD_LOAD_FAILED or status == ResourceLoader.THREAD_LOAD_INVALID_RESOURCE:
			ch["load_state"] = "unloaded"
			ch["state"] = "unloaded"

func update_streaming(focus_pos: Vector3, delta: float, force: bool = false) -> void:
	# Always poll finished background thread loads every frame for instant zero-hitch pop-in!
	_poll_threaded_loads()

	_accum += delta
	if not force and _initialized and _accum < 0.25:
		return
	_accum = 0.0
	_initialized = true

	var fcx := int(floor(focus_pos.x / CELL_SIZE))
	var fcz := int(floor(focus_pos.z / CELL_SIZE))
	var fkey := _get_key(fcx, fcz)
	current_district = String(DISTRICT_LABELS.get(fkey, "District (%d, %d)" % [fcx, fcz]))

	var f2 := Vector2(focus_pos.x, focus_pos.z)
	var active_r := BASE_ACTIVE_DIST * quality_scale
	var vis_r := BASE_VIS_DIST * quality_scale

	var a_cnt := 0
	var v_cnt := 0
	var u_cnt := 0
	var q_cnt := 0
	var l_cnt := 0

	for key in _chunks:
		var ch: Dictionary = _chunks[key]
		var dist := f2.distance_to(ch.center as Vector2) - CELL_SIZE * 0.5
		var cur_state: String = ch.state
		var next_state := cur_state
		if cur_state == "active":
			if dist > active_r + HYSTERESIS:
				next_state = "visual" if dist <= vis_r else "unloaded"
		elif cur_state == "visual":
			if dist <= active_r:
				next_state = "active"
			elif dist > vis_r + HYSTERESIS:
				next_state = "unloaded"
		else:
			if dist <= active_r:
				next_state = "active"
			elif dist <= vis_r:
				next_state = "visual"
			else:
				next_state = "unloaded"

		ch["want_state"] = next_state

		if streaming_enabled and not String(ch.file).is_empty():
			if next_state == "unloaded":
				if ch.load_state == "loaded":
					_unload_chunk(ch)
				elif ch.load_state == "loading":
					ch["state"] = "unloaded"
			else:
				if ch.load_state == "unloaded":
					# Kick off non-blocking background thread load!
					var err := ResourceLoader.load_threaded_request(String(ch.file), "PackedScene")
					if err == OK:
						ch["load_state"] = "loading"
				elif ch.load_state == "loaded":
					if next_state != cur_state or force:
						ch["state"] = next_state
						var col_layer := 1 if next_state == "active" else 0
						for sb in (ch.bodies as Array[StaticBody3D]):
							if is_instance_valid(sb):
								sb.collision_layer = col_layer
		else:
			if next_state != cur_state or force:
				ch["state"] = next_state
				var node: Node3D = ch.node
				if node != null and is_instance_valid(node):
					node.visible = next_state != "unloaded"
				var col_layer := 1 if next_state == "active" else 0
				for sb in (ch.bodies as Array[StaticBody3D]):
					if is_instance_valid(sb):
						sb.collision_layer = col_layer

		if ch.load_state == "loading":
			q_cnt += 1
		elif ch.load_state == "loaded":
			l_cnt += 1
		if ch.state == "active":
			a_cnt += 1
		elif ch.state == "visual":
			v_cnt += 1
		else:
			u_cnt += 1

	active_count = a_cnt
	visual_count = v_cnt
	culled_count = u_cnt
	loading_count = q_cnt
	loaded_count = l_cnt

func get_debug_line() -> String:
	return "%s  •  Loaded:%d/%d (Q:%d) A:%d V:%d U:%d FC:%d OC:%d" % [current_district, loaded_count, total_chunks, loading_count, active_count, visual_count, culled_count, frustum_culled_count, occluded_count]

## Lightweight 6-plane Camera3D frustum culling + optional analytical occlusion culling.
## Keeps chunks within 52m of the camera visible so nearby shadows behind you never pop.
func update_frustum(cam: Camera3D, occ: OcclusionCuller = null) -> void:
	if not cam:
		return
	var planes := cam.get_frustum()
	if planes.size() < 6:
		return
	var cam_pos := cam.global_position
	var cam_xz := Vector2(cam_pos.x, cam_pos.z)
	var fc := 0
	var oc := 0
	const CHUNK_SPHERE_R := 50.0 # half-diagonal of 64×64m + tall building headroom

	for key in _chunks:
		var ch: Dictionary = _chunks[key]
		if ch.load_state != "loaded" or ch.node == null or not is_instance_valid(ch.node):
			continue
		var node: Node3D = ch.node
		var c2: Vector2 = ch.center
		# Always keep immediate surrounding chunk visible so shadows behind player stay intact!
		if cam_xz.distance_squared_to(c2) < 52.0 * 52.0:
			node.visible = true
			continue
		var center_3d := Vector3(c2.x, 8.0, c2.y)
		var in_view := true
		for pl in planes:
			if (pl as Plane).distance_to(center_3d) > CHUNK_SPHERE_R:
				in_view = false
				break
		if not in_view:
			node.visible = false
			fc += 1
			continue
		# Inside frustum: test whether completely occluded behind a solid building (Harbor Tower, etc.)
		if occ and occ.is_chunk_occluded(cam_pos, c2):
			node.visible = false
			oc += 1
		else:
			node.visible = true
	frustum_culled_count = fc
	occluded_count = oc
	if occ:
		occ.occluded_chunks_count = oc
