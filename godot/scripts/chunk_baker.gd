extends SceneTree

## ONE-SHOT HEADLESS CHUNK BAKER (runs on frame 2 inside the SceneTree so global_transform is valid!)
## Splits world_city.glb into:
##   - res://scenes/chunks/chunk_<cx>_<cz>.scn   (binary PackedScene per 64m district!)
##   - res://scenes/chunks/manifest.json          (exact chunk list & mesh counts)
##   - res://scenes/chunks/world_base.scn         (always-loaded terrain, rails, water, doors, camp, showroom!)

const CELL_SIZE := 64.0
const OUT_DIR := "res://scenes/chunks"

var _done := false
var _city: Node = null

func _init() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT_DIR))
	var world_sc: PackedScene = load("res://assets/models/world_city.glb")
	if not world_sc:
		push_error("Failed to load world_city.glb")
		quit(1)
		return
	_city = world_sc.instantiate()
	root.add_child(_city)

func _process(_delta: float) -> bool:
	if _done:
		return false
	_done = true
	_bake_all()
	return true

func _bake_all() -> void:
	# Clean old .scn chunks first
	var da := DirAccess.open(ProjectSettings.globalize_path(OUT_DIR))
	if da:
		da.list_dir_begin()
		var fn := da.get_next()
		while not fn.is_empty():
			if not da.current_is_dir() and fn.ends_with(".scn"):
				da.remove(fn)
			fn = da.get_next()
		da.list_dir_end()

	var special_names := {
		"world_mesh_1136": true, "world_mesh_1137": true, "world_mesh_1138": true, "world_mesh_1139": true,
		"world_mesh_1148": true, "world_mesh_1149": true, "world_mesh_1150": true,
		"world_mesh_1151": true, "world_mesh_1152": true, "world_mesh_1153": true,
		"world_mesh_1016": true, "world_mesh_1017": true, "world_mesh_1018": true,
		"world_mesh_1019": true, "world_mesh_1020": true, "world_mesh_1021": true,
		"world_mesh_1240": true, "world_mesh_1241": true, "world_mesh_1242": true, "world_mesh_1243": true, "world_mesh_1244": true,
		"world_mesh_1225": true, "world_mesh_1226": true, "world_mesh_1227": true, "world_mesh_1228": true,
		"world_mesh_1229": true, "world_mesh_1230": true, "world_mesh_1231": true, "world_mesh_1232": true,
		"world_mesh_1233": true, "world_mesh_1234": true,
		"world_mesh_1824": true, "world_mesh_1825": true, "world_mesh_1826": true,
		"world_mesh_1943": true, "world_mesh_1944": true, "world_mesh_1945": true, "world_mesh_1946": true,
		"world_mesh_1947": true, "world_mesh_1948": true, "world_mesh_1949": true, "world_mesh_1950": true,
		"world_mesh_1951": true, "world_mesh_1952": true, "world_mesh_1953": true, "world_mesh_1954": true,
	}

	var base_grp := Node3D.new()
	base_grp.name = "WorldBase"
	var groups := {}
	var meta := {}
	var total_baked := 0
	var base_kept := 0

	var stack: Array[Node] = [_city]
	while stack.size() > 0:
		var n: Node = stack.pop_back()
		var raw_l := n.name.to_lower()
		if raw_l.begins_with("proxy_") or raw_l.contains("_proxy") or raw_l == "proxy" or raw_l == "driftsmokepool":
			continue
		if n is MeshInstance3D:
			var mi := n as MeshInstance3D
			var is_base := special_names.has(mi.name)
			if mi.name.begins_with("world_mesh_"):
				var idx_num := int(mi.name.trim_prefix("world_mesh_"))
				if idx_num >= 1331 and idx_num <= 1388:
					continue # strip old placeholder cafe chef
				if idx_num >= 1649 and idx_num <= 1980:
					is_base = true # keep interactive Silverpine Camp always-loaded

			var aabb := mi.get_aabb()
			var max_dim := maxf(aabb.size.x, maxf(aabb.size.y, aabb.size.z))
			if max_dim > 48.0 or raw_l.contains("terrain") or raw_l.contains("meadow") or raw_l.contains("rail") or raw_l.contains("water") or raw_l.contains("pond"):
				is_base = true

			var wt := mi.global_transform
			var dup := mi.duplicate(0) as MeshInstance3D
			dup.name = mi.name
			dup.transform = wt

			# Bake UHD 630 shadow & distance culling settings directly into the scenes
			var is_flat := (
				aabb.size.y < 0.25 or raw_l.contains("road") or raw_l.contains("asphalt") or raw_l.contains("lane")
				or raw_l.contains("line") or raw_l.contains("crosswalk") or raw_l.contains("dash")
				or raw_l.contains("grass") or raw_l.contains("ground") or raw_l.contains("turf")
				or raw_l.contains("sidewalk") or raw_l.contains("pad") or raw_l.contains("water") or raw_l.contains("pond")
			)
			if is_flat or max_dim < 1.1 or raw_l.contains("glass") or raw_l.contains("window"):
				dup.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			if is_base:
				base_grp.add_child(dup)
				dup.owner = base_grp
				base_kept += 1
			else:
				if max_dim < 1.6:
					dup.visibility_range_end = 75.0
				elif max_dim < 4.0 and not is_flat:
					dup.visibility_range_end = 150.0
				var wc := wt * aabb.get_center()
				var cx := int(floor(wc.x / CELL_SIZE))
				var cz := int(floor(wc.z / CELL_SIZE))
				var key := "%d,%d" % [cx, cz]
				if not groups.has(key):
					var grp := Node3D.new()
					grp.name = "Chunk_%d_%d" % [cx, cz]
					groups[key] = grp
					meta[key] = {
						"cx": cx,
						"cz": cz,
						"file": "%s/chunk_%d_%d.scn" % [OUT_DIR, cx, cz],
						"mesh_count": 0,
					}
				(groups[key] as Node3D).add_child(dup)
				dup.owner = groups[key]
				meta[key]["mesh_count"] = int(meta[key]["mesh_count"]) + 1
				total_baked += 1
		for ch in n.get_children():
			stack.append(ch)

	# Save world_base.scn
	var bps := PackedScene.new()
	bps.pack(base_grp)
	ResourceSaver.save(bps, OUT_DIR + "/world_base.scn", ResourceSaver.FLAG_COMPRESS)
	base_grp.free()

	# Save every 64m chunk as compact compressed binary .scn
	var manifest_list: Array = []
	for key in groups:
		var grp: Node3D = groups[key]
		var ps := PackedScene.new()
		if ps.pack(grp) == OK:
			var path := String(meta[key]["file"])
			if ResourceSaver.save(ps, path, ResourceSaver.FLAG_COMPRESS) == OK:
				manifest_list.append(meta[key])
		grp.free()

	var mf := FileAccess.open(OUT_DIR + "/manifest.json", FileAccess.WRITE)
	mf.store_string(JSON.stringify({"cell_size": CELL_SIZE, "base": OUT_DIR + "/world_base.scn", "chunks": manifest_list}, "\t"))
	mf.close()

	print("BAKED chunks=", manifest_list.size(), " meshes=", total_baked, " base_kept=", base_kept)
	quit(0)
