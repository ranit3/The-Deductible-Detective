extends RefCounted
class_name CityBuilder

## Loads the FULL exported Three.js procedural city (world_city.glb) into Godot 4.8
## with real Jolt Physics trimesh collision, Harbor Tower + rooftop helipad, and
## Intel UHD 630-friendly shadow/material settings. Falls back cleanly if not yet exported.

static func build_world(root: Node3D) -> Dictionary:
	var has_full_city := ResourceLoader.exists("res://assets/models/world_city.glb")
	var doors: Array[Dictionary] = []
	var turntable_meshes: Array[MeshInstance3D] = []
	var showroom_roof_nodes: Array[Node3D] = []
	var camp_flames: Array[MeshInstance3D] = []
	var camp_lilies: Array[MeshInstance3D] = []
	var water_nodes: Array[MeshInstance3D] = []
	var terrain_nodes: Array[MeshInstance3D] = []
	var chunk_mgr := WorldChunkManager.new()
	root.add_child(chunk_mgr)
	if has_full_city:
		var city_res := _build_imported_city(root, chunk_mgr)
		doors = city_res.doors
		turntable_meshes = city_res.turntable_meshes
		showroom_roof_nodes = city_res.showroom_roof_nodes
		camp_flames = city_res.camp_flames
		camp_lilies = city_res.camp_lilies
		water_nodes = city_res.water_nodes
		terrain_nodes = city_res.terrain_nodes
	else:
		_build_fallback_ground(root)

	# Always mount Harbor Tower (10-story Atlanta tower + rooftop helipad on combined LOT_S1 + LOT_S2!)
	var sidewalk_mat := _make_mat(Color(0.68, 0.71, 0.75), 0.78, 0.0)
	var tower_center := Vector3(-34.5, 0.0, -59.0)
	var roof_y := 34.12
	var tower_info := _build_harbor_tower(root, tower_center, roof_y, sidewalk_mat)
	ProceduralMaterials.enhance_world_subtree(root)
	tower_info["doors"] = doors
	tower_info["turntable_meshes"] = turntable_meshes
	tower_info["showroom_roof_nodes"] = showroom_roof_nodes
	tower_info["camp_flames"] = camp_flames
	tower_info["camp_lilies"] = camp_lilies
	tower_info["water_nodes"] = water_nodes
	tower_info["terrain_nodes"] = terrain_nodes
	tower_info["chunk_mgr"] = chunk_mgr
	return tower_info

static func _build_imported_city(root: Node3D, chunk_mgr: WorldChunkManager) -> Dictionary:
	var doors: Array[Dictionary] = []
	var turntable_meshes: Array[MeshInstance3D] = []
	var showroom_roof_nodes: Array[Node3D] = []
	var camp_flames: Array[MeshInstance3D] = []
	var camp_lilies: Array[MeshInstance3D] = []
	var water_nodes: Array[MeshInstance3D] = []
	var terrain_nodes: Array[MeshInstance3D] = []
	var base_path := "res://scenes/chunks/world_base.scn"
	var use_streamed_base := ResourceLoader.exists(base_path) and chunk_mgr.load_manifest(Vector3(-11.0, 0.2, -1.6))
	var world_sc: PackedScene = load(base_path if use_streamed_base else "res://assets/models/world_city.glb")
	if not world_sc:
		_build_fallback_ground(root)
		return {"doors": doors, "turntable_meshes": turntable_meshes, "showroom_roof_nodes": showroom_roof_nodes, "camp_flames": camp_flames, "camp_lilies": camp_lilies, "water_nodes": water_nodes, "terrain_nodes": terrain_nodes}
	var city := world_sc.instantiate()
	city.name = "WorldBaseStreamed" if use_streamed_base else "ImportedThreeJSCity"
	root.add_child(city)

	# Safety flat base collider under y = -0.05 so nothing can ever fall into void
	var safety := _make_mat(Color(0.22, 0.36, 0.19), 0.95, 0.0)
	_add_static_box(root, "SafetyBase", Vector3(0, -0.55, 0), Vector3(520, 1.0, 520), safety)

	# Exact Hawthorne Residence door mesh names (reparented onto animated hinges!)
	var door_defs: Array[Dictionary] = [
		{
			"id": "door_front", "label": "Front Door",
			"pos": Vector3(-9.0, 0.16, -14.33), "radius": 2.0,
			"leaves": [{"hinge": Vector3(-9.68, 0.16, -14.33), "open_y": -1.18, "meshes": ["world_mesh_1136", "world_mesh_1137", "world_mesh_1138", "world_mesh_1139"]}],
			"col_pos": Vector3(-9.0, 1.30, -14.33), "col_size": Vector3(1.5, 2.35, 0.24),
		},
		{
			"id": "door_back", "label": "Back Garden Door",
			"pos": Vector3(-8.1, 0.16, -21.27), "radius": 1.9,
			"leaves": [{"hinge": Vector3(-8.68, 0.16, -21.27), "open_y": 1.05, "meshes": ["world_mesh_1148", "world_mesh_1149", "world_mesh_1150"]}],
			"col_pos": Vector3(-8.1, 1.28, -21.27), "col_size": Vector3(1.3, 2.25, 0.24),
		},
		{
			"id": "door_garage_interior", "label": "Garage Interior Door",
			"pos": Vector3(-12.93, 0.16, -18.05), "radius": 1.85,
			"leaves": [{"hinge": Vector3(-12.93, 0.16, -18.58), "open_y": 1.76, "meshes": ["world_mesh_1151", "world_mesh_1152", "world_mesh_1153"]}],
			"col_pos": Vector3(-12.93, 1.25, -18.05), "col_size": Vector3(0.24, 2.2, 1.1),
		},
		{
			"id": "door_balcony", "label": "Balcony French Doors",
			"pos": Vector3(-8.0, 3.14, -14.33), "radius": 1.9,
			"leaves": [
				{"hinge": Vector3(-8.62, 3.14, -14.33), "open_y": -1.18, "meshes": ["world_mesh_1016", "world_mesh_1017", "world_mesh_1018"]},
				{"hinge": Vector3(-7.38, 3.14, -14.33), "open_y": 1.18, "meshes": ["world_mesh_1019", "world_mesh_1020", "world_mesh_1021"]},
			],
			"col_pos": Vector3(-8.0, 4.2, -14.33), "col_size": Vector3(1.3, 2.2, 0.24),
		},
	]
	var door_mesh_set := {}
	var door_mesh_nodes := {}
	for dd in door_defs:
		for lv in dd.leaves:
			for mn in lv.meshes:
				door_mesh_set[mn] = true

	var turntable_set := {
		"world_mesh_1240": true, "world_mesh_1241": true, "world_mesh_1242": true,
		"world_mesh_1243": true, "world_mesh_1244": true,
	}
	var showroom_roof_set := {
		"world_mesh_1225": true, "world_mesh_1226": true, "world_mesh_1227": true,
		"world_mesh_1228": true, "world_mesh_1229": true, "world_mesh_1230": true,
		"world_mesh_1231": true, "world_mesh_1232": true, "world_mesh_1233": true,
		"world_mesh_1234": true,
	}
	var camp_flame_set := {
		"world_mesh_1824": true, "world_mesh_1825": true, "world_mesh_1826": true,
	}
	var camp_lily_set := {
		"world_mesh_1943": true, "world_mesh_1944": true, "world_mesh_1945": true, "world_mesh_1946": true,
		"world_mesh_1947": true, "world_mesh_1948": true, "world_mesh_1949": true, "world_mesh_1950": true,
		"world_mesh_1951": true, "world_mesh_1952": true, "world_mesh_1953": true, "world_mesh_1954": true,
	}

	# Intel UHD 630 optimization pass: selective Jolt trimesh collision, smart shadows & distance culling
	var stack: Array[Node] = [city]
	while stack.size() > 0:
		var n: Node = stack.pop_back()
		var raw_l := n.name.to_lower()
		# Strip accidental LOD Proxy_* boxes & driftSmokePool spheres from Three.js streaming cells
		if raw_l.begins_with("proxy_") or raw_l.contains("_proxy") or raw_l == "proxy" or raw_l == "driftsmokepool":
			n.queue_free()
			continue
		if n is MeshInstance3D:
			var mi := n as MeshInstance3D
			# Strip old procedural placeholder chef (world_mesh_1331..1388) inside Corner Bite Cafe
			# (replaced by the real rigged Mixamo claimant.glb chef in game_world.gd!)
			if mi.name.begins_with("world_mesh_"):
				var idx_check := int(mi.name.trim_prefix("world_mesh_"))
				if idx_check >= 1331 and idx_check <= 1388:
					mi.queue_free()
					continue
			if door_mesh_set.has(mi.name):
				door_mesh_nodes[mi.name] = mi
				continue
			if turntable_set.has(mi.name):
				turntable_meshes.append(mi)
				mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
				continue
			if showroom_roof_set.has(mi.name):
				showroom_roof_nodes.append(mi)
				mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
				continue
			if camp_flame_set.has(mi.name):
				camp_flames.append(mi)
				mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
				continue
			if camp_lily_set.has(mi.name):
				camp_lilies.append(mi)
				mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
				continue
			var lname := raw_l
			if lname == "pinecrestpondwater" or lname == "silverpineriverwater":
				water_nodes.append(mi)
			elif lname.begins_with("pinecrestterrainchunk"):
				terrain_nodes.append(mi)
			var aabb := mi.get_aabb()
			var max_dim := maxf(aabb.size.x, maxf(aabb.size.y, aabb.size.z))
			var is_camp_mesh := false
			if mi.name.begins_with("world_mesh_"):
				var idx_num := int(mi.name.trim_prefix("world_mesh_"))
				is_camp_mesh = idx_num >= 1649 and idx_num <= 1980
			var is_flat := (
				aabb.size.y < 0.25 or lname.contains("road") or lname.contains("asphalt") or lname.contains("lane")
				or lname.contains("line") or lname.contains("crosswalk") or lname.contains("dash")
				or lname.contains("grass") or lname.contains("ground") or lname.contains("terrain")
				or lname.contains("turf") or lname.contains("sidewalk") or lname.contains("pad")
				or lname.contains("water") or lname.contains("pond")
			)
			# Only cast shadows from meaningful structures/trees/poles (saves massive iGPU fillrate!)
			if is_flat or max_dim < 1.1 or lname.contains("glass") or lname.contains("window"):
				mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			# Distance-cull small interior clutter far away — keep outdoor Silverpine Camp always visible!
			if is_camp_mesh:
				mi.visibility_range_end = 220.0
			elif max_dim < 1.6:
				mi.visibility_range_end = 75.0
			elif max_dim < 4.0 and not is_flat:
				mi.visibility_range_end = 150.0

			# Selective Jolt trimesh collision: skip tiny props, flat paint lines, foliage & water
			var skip_col := (
				max_dim < 0.85 or lname.contains("line") or lname.contains("dash") or lname.contains("crosswalk")
				or lname.contains("water") or lname.contains("pond") or lname.contains("leaf")
				or lname.contains("canopy") or lname.contains("leaves") or lname.contains("sign")
				or lname.contains("glass") or lname.contains("window")
			)
			# Partition static district meshes (<= 48m) into 64m chunks for streaming & easy per-area detailing!
			var is_huge_always_loaded := (
				max_dim > 48.0 or lname.contains("terrain") or lname.contains("meadow")
				or lname.contains("rail") or lname.contains("water") or lname.contains("pond")
			)
			if not use_streamed_base and not is_huge_always_loaded and not is_camp_mesh:
				var world_center := mi.global_transform * aabb.get_center()
				chunk_mgr.register_mesh(mi, world_center, not skip_col)
			elif not skip_col and mi.mesh and mi.mesh.get_surface_count() > 0:
				mi.create_trimesh_collision()
		for ch in n.get_children():
			stack.append(ch)

	# Build real hinged pivots for all 4 Hawthorne Residence doors (blocking when closed, open when toggled!)
	for dd in door_defs:
		var pivots: Array[Dictionary] = []
		for lv in dd.leaves:
			var piv := Node3D.new()
			piv.name = String(dd.id) + "_pivot"
			piv.position = lv.hinge
			root.add_child(piv)
			for mn in lv.meshes:
				if door_mesh_nodes.has(mn):
					var mi: MeshInstance3D = door_mesh_nodes[mn]
					var wt := mi.global_transform
					mi.get_parent().remove_child(mi)
					piv.add_child(mi)
					mi.global_transform = wt
			pivots.append({"node": piv, "open_y": float(lv.open_y)})
		var sb := StaticBody3D.new()
		sb.position = dd.col_pos
		var col := CollisionShape3D.new()
		var bsh := BoxShape3D.new()
		bsh.size = dd.col_size
		col.shape = bsh
		sb.add_child(col)
		root.add_child(sb)
		doors.append({
			"id": dd.id,
			"label": dd.label,
			"pos": dd.pos,
			"radius": float(dd.radius),
			"pivots": pivots,
			"col": col,
			"is_open": false,
			"progress": 0.0,
		})
	return {"doors": doors, "turntable_meshes": turntable_meshes, "showroom_roof_nodes": showroom_roof_nodes, "camp_flames": camp_flames, "camp_lilies": camp_lilies, "water_nodes": water_nodes, "terrain_nodes": terrain_nodes}

static func _build_fallback_ground(root: Node3D) -> void:
	var grass_mat := _make_mat(Color(0.24, 0.38, 0.20), 0.92, 0.0)
	var asphalt_mat := _make_mat(Color(0.14, 0.15, 0.17), 0.84, 0.0)
	var sidewalk_mat := _make_mat(Color(0.68, 0.71, 0.75), 0.78, 0.0)
	var yellow_mat := _make_mat(Color(0.94, 0.76, 0.12), 0.45, 0.0)
	_add_static_box(root, "CityGround", Vector3(0, -0.5, 0), Vector3(420, 1.0, 420), grass_mat)
	_add_static_box(root, "MainBlvd", Vector3(0, 0.015, 0), Vector3(168, 0.03, 14.0), asphalt_mat)
	_add_static_box(root, "HarborAve", Vector3(-12, 0.015, -45.0), Vector3(144, 0.03, 12.0), asphalt_mat)
	_add_static_box(root, "SW_MainN", Vector3(0, 0.07, 8.6), Vector3(158, 0.14, 3.2), sidewalk_mat)
	_add_static_box(root, "SpeedBump", Vector3(22, 0.07, 0), Vector3(0.95, 0.14, 13.0), yellow_mat)

static func _build_harbor_tower(root: Node3D, center: Vector3, roof_y: float, plaza_mat: StandardMaterial3D) -> Dictionary:
	var tower_root := Node3D.new()
	tower_root.name = "HarborTower"
	tower_root.position = center
	root.add_child(tower_root)

	_add_static_box(tower_root, "TowerPlaza", Vector3(0, 0.05, 0.6), Vector3(33.2, 0.14, 14.8), plaza_mat)

	var body := StaticBody3D.new()
	body.name = "TowerCollider"
	var col := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(22.0, roof_y, 13.0)
	col.shape = box
	col.position = Vector3(0, roof_y * 0.5, 0)
	body.add_child(col)
	tower_root.add_child(body)

	var roof_body := StaticBody3D.new()
	roof_body.name = "HelipadDeckCollider"
	var rcol := CollisionShape3D.new()
	var rbox := BoxShape3D.new()
	rbox.size = Vector3(23.0, 0.4, 14.0)
	rcol.shape = rbox
	rcol.position = Vector3(0, roof_y - 0.2, 0)
	roof_body.add_child(rcol)
	tower_root.add_child(roof_body)

	_add_invisible_wall(tower_root, Vector3(0, roof_y + 1.0, 6.85), Vector3(23.0, 2.2, 0.25))
	_add_invisible_wall(tower_root, Vector3(0, roof_y + 1.0, -6.85), Vector3(23.0, 2.2, 0.25))
	_add_invisible_wall(tower_root, Vector3(11.35, roof_y + 1.0, 0), Vector3(0.25, 2.2, 14.0))
	_add_invisible_wall(tower_root, Vector3(-11.35, roof_y + 1.0, 0), Vector3(0.25, 2.2, 14.0))
	_add_invisible_wall(tower_root, Vector3(8.8, roof_y + 1.45, 0), Vector3(3.8, 3.0, 5.2))

	var tower_scene: PackedScene = load("res://assets/models/buildings/harbor_tower.glb")
	if tower_scene:
		var inst := tower_scene.instantiate()
		inst.name = "TowerVisual"
		tower_root.add_child(inst)

	var ring_mat := _make_mat(Color(0.22, 0.74, 0.98), 0.2, 0.0, Color(0.22, 0.74, 0.98), 2.5)
	ring_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	ring_mat.albedo_color.a = 0.72
	var lobby_local := Vector3(0, 0.14, 8.35)
	var roof_local := Vector3(5.6, roof_y + 0.05, 0)
	_add_ring(tower_root, lobby_local, ring_mat)
	_add_ring(tower_root, roof_local, ring_mat)

	return {
		"center": center,
		"roof_y": roof_y,
		"pad_center": center + Vector3(-2.0, roof_y, 0.0),
		"lobby_door": center + lobby_local,
		"roof_door": center + roof_local,
	}

static func _add_ring(parent: Node3D, local_pos: Vector3, mat: Material) -> void:
	var m := MeshInstance3D.new()
	var t := TorusMesh.new()
	t.inner_radius = 0.92
	t.outer_radius = 1.18
	t.rings = 24
	t.ring_segments = 8
	m.mesh = t
	m.material_override = mat
	m.position = local_pos
	m.scale = Vector3(1, 0.12, 1)
	parent.add_child(m)

static func _add_static_box(parent: Node3D, node_name: String, pos: Vector3, size: Vector3, mat: Material) -> void:
	var sb := StaticBody3D.new()
	sb.name = node_name
	sb.position = pos
	var col := CollisionShape3D.new()
	var sh := BoxShape3D.new()
	sh.size = size
	col.shape = sh
	sb.add_child(col)
	var mesh := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = size
	mesh.mesh = bm
	mesh.material_override = mat
	sb.add_child(mesh)
	parent.add_child(sb)

static func _add_invisible_wall(parent: Node3D, pos: Vector3, size: Vector3) -> void:
	var sb := StaticBody3D.new()
	sb.position = pos
	var col := CollisionShape3D.new()
	var sh := BoxShape3D.new()
	sh.size = size
	col.shape = sh
	sb.add_child(col)
	parent.add_child(sb)

static func _make_mat(albedo: Color, rough: float, metal: float, emissive: Color = Color.BLACK, emit_energy: float = 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = albedo
	m.roughness = rough
	m.metallic = metal
	if emit_energy > 0.0:
		m.emission_enabled = true
		m.emission = emissive
		m.emission_energy_multiplier = emit_energy
	return m
