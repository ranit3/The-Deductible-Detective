extends Node3D
class_name ProceduralDistrictGen

## SEEDED PROCEDURAL BUILDING, POCKET-PARK & STREET-PROP GENERATOR (Godot 4.8)
## Populates zoned empty expansion lots (LOT_W1..W4, LOT_S3) with varied multi-story
## buildings, rooftop mechanicals, awnings & pocket parks — ALL reusing the shared
## TrimSheetLibrary atlas (minimal draw calls!) + real Jolt StaticBody3D colliders!

const LOTS := [
	{"id": "LOT_W1", "type": "building", "center": Vector3(-85.0, 0.0, -19.5), "w": 10.6, "d": 15.6, "cx": -2, "cz": -1},
	{"id": "LOT_W2", "type": "park",     "center": Vector3(-85.0, 0.0, 7.5),   "w": 11.2, "d": 13.0, "cx": -2, "cz": 0},
	{"id": "LOT_W3", "type": "building", "center": Vector3(-106.5, 0.0, -20.0),"w": 9.4,  "d": 13.6, "cx": -2, "cz": -1},
	{"id": "LOT_W4", "type": "park",     "center": Vector3(-106.5, 0.0, 8.0),  "w": 9.6,  "d": 12.6, "cx": -2, "cz": 0},
	{"id": "LOT_S3", "type": "building", "center": Vector3(26.5, 0.0, -51.5),  "w": 10.8, "d": 7.0,  "cx": 0,  "cz": -1},
]

var world_seed: int = 2027
var generated_buildings: int = 0
var generated_parks: int = 0
var generated_props: int = 0
var _glass_mat: StandardMaterial3D

func generate(chunk_mgr: WorldChunkManager, seed_val: int = 2027) -> void:
	name = "ProceduralDistrictGen"
	world_seed = seed_val
	for ch in get_children():
		ch.queue_free()
	generated_buildings = 0
	generated_parks = 0
	generated_props = 0

	_glass_mat = StandardMaterial3D.new()
	_glass_mat.albedo_color = Color(0.26, 0.44, 0.62, 0.72)
	_glass_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_glass_mat.roughness = 0.08
	_glass_mat.metallic = 0.35

	var rng := RandomNumberGenerator.new()
	rng.seed = world_seed

	for lot in LOTS:
		var root_node := Node3D.new()
		root_node.name = "Proc_" + String(lot.id)
		var st := SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLES)

		if String(lot.type) == "building":
			_build_procedural_building(root_node, st, lot, rng)
			generated_buildings += 1
		else:
			_build_pocket_park(root_node, st, lot, rng)
			generated_parks += 1

		var mesh := st.commit()
		if mesh and mesh.get_surface_count() > 0:
			var mi := MeshInstance3D.new()
			mi.mesh = mesh
			mi.material_override = TrimSheetLibrary.get_shared_material()
			mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
			root_node.add_child(mi)

		add_child(root_node)

func _build_procedural_building(parent: Node3D, st: SurfaceTool, lot: Dictionary, rng: RandomNumberGenerator) -> void:
	var c: Vector3 = lot.center
	var w: float = float(lot.w) * rng.randf_range(0.84, 0.96)
	var d: float = float(lot.d) * rng.randf_range(0.84, 0.96)
	var floors := rng.randi_range(2, 4)
	var floor_h := rng.randf_range(3.1, 3.6)
	var total_h := float(floors) * floor_h

	# Pick architectural style from our shared Trim Sheet bands
	var wall_band := TrimSheetLibrary.Band.BRICK if rng.randf() < 0.5 else TrimSheetLibrary.Band.CONCRETE_PANEL
	var base_band := TrimSheetLibrary.Band.CURB_STONE
	var top_band := TrimSheetLibrary.Band.CORNICE if wall_band == TrimSheetLibrary.Band.BRICK else TrimSheetLibrary.Band.STEEL_FASCIA

	# Concrete foundation plinth
	TrimSheetLibrary.append_trim_box(st, c + Vector3(0, 0.25, 0), Vector3(w + 0.5, 0.5, d + 0.5), base_band, 0.45)

	# Ground-floor commercial podium + upper stories
	for f in range(floors):
		var fy := 0.5 + float(f) * floor_h + floor_h * 0.5
		var cur_band := TrimSheetLibrary.Band.STEEL_FASCIA if (f == 0 and wall_band == TrimSheetLibrary.Band.CONCRETE_PANEL) else wall_band
		TrimSheetLibrary.append_trim_box(st, c + Vector3(0, fy, 0), Vector3(w, floor_h - 0.14, d), cur_band, 0.35)
		# Crisp horizontal cornice ledge between floors
		TrimSheetLibrary.append_trim_box(st, c + Vector3(0, 0.5 + float(f + 1) * floor_h, 0), Vector3(w + 0.34, 0.22, d + 0.34), top_band, 0.45)

		# Window strips facing +Z and -Z (1 simple glass band mesh per floor)
		var win_y := 0.5 + float(f) * floor_h + floor_h * 0.55
		var win_h := floor_h * 0.46
		for sz in [-1.0, 1.0]:
			var wm := MeshInstance3D.new()
			var wb := BoxMesh.new()
			wb.size = Vector3(w * 0.78, win_h, 0.08)
			wb.material = _glass_mat
			wm.mesh = wb
			wm.position = c + Vector3(0, win_y, sz * (d * 0.5 + 0.02))
			wm.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			parent.add_child(wm)
			generated_props += 1

	# Rooftop parapet + mechanical HVAC units
	var roof_y := 0.5 + total_h
	TrimSheetLibrary.append_trim_box(st, c + Vector3(0, roof_y + 0.42, 0), Vector3(w + 0.15, 0.65, d + 0.15), TrimSheetLibrary.Band.CONCRETE_PANEL, 0.4)
	var hvac_n := rng.randi_range(1, 3)
	for hi in range(hvac_n):
		var hx := rng.randf_range(-w * 0.28, w * 0.28)
		var hz := rng.randf_range(-d * 0.28, d * 0.28)
		TrimSheetLibrary.append_trim_box(st, c + Vector3(hx, roof_y + 1.05, hz), Vector3(1.5, 0.9, 1.2), TrimSheetLibrary.Band.METAL_RIB, 0.6)
		generated_props += 1

	# Entrance awning + hazard loading bollards
	TrimSheetLibrary.append_trim_box(st, c + Vector3(0, 3.05, d * 0.5 + 0.75), Vector3(w * 0.55, 0.20, 1.45), TrimSheetLibrary.Band.METAL_RIB, 0.7)
	for bx in [-w * 0.35, w * 0.35]:
		TrimSheetLibrary.append_trim_box(st, c + Vector3(bx, 0.55, d * 0.5 + 0.55), Vector3(0.24, 1.05, 0.24), TrimSheetLibrary.Band.HAZARD_STRIPE, 0.8)
		generated_props += 1

	# Solid Jolt physics collider
	var sb := StaticBody3D.new()
	sb.position = c + Vector3(0, total_h * 0.5 + 0.25, 0)
	var col := CollisionShape3D.new()
	var bsh := BoxShape3D.new()
	bsh.size = Vector3(w, total_h + 0.5, d)
	col.shape = bsh
	sb.add_child(col)
	parent.add_child(sb)

func _build_pocket_park(parent: Node3D, st: SurfaceTool, lot: Dictionary, rng: RandomNumberGenerator) -> void:
	var c: Vector3 = lot.center
	var w: float = float(lot.w)
	var d: float = float(lot.d)

	# Perimeter granite curb border
	TrimSheetLibrary.append_trim_box(st, c + Vector3(0, 0.14, d * 0.5 - 0.18), Vector3(w, 0.28, 0.36), TrimSheetLibrary.Band.CURB_STONE, 0.5)
	TrimSheetLibrary.append_trim_box(st, c + Vector3(0, 0.14, -d * 0.5 + 0.18), Vector3(w, 0.28, 0.36), TrimSheetLibrary.Band.CURB_STONE, 0.5)
	TrimSheetLibrary.append_trim_box(st, c + Vector3(w * 0.5 - 0.18, 0.14, 0), Vector3(0.36, 0.28, d), TrimSheetLibrary.Band.CURB_STONE, 0.5)
	TrimSheetLibrary.append_trim_box(st, c + Vector3(-w * 0.5 + 0.18, 0.14, 0), Vector3(0.36, 0.28, d), TrimSheetLibrary.Band.CURB_STONE, 0.5)

	# Central stone plaza & timber walkways
	TrimSheetLibrary.append_trim_box(st, c + Vector3(0, 0.08, 0), Vector3(3.6, 0.16, 3.6), TrimSheetLibrary.Band.CONCRETE_PANEL, 0.45)
	TrimSheetLibrary.append_trim_box(st, c + Vector3(0, 0.07, 0), Vector3(w - 0.8, 0.12, 1.5), TrimSheetLibrary.Band.WOOD_PLANK, 0.5)

	# 2 park benches along central plaza
	for bz in [-2.2, 2.2]:
		TrimSheetLibrary.append_trim_box(st, c + Vector3(0, 0.45, bz), Vector3(1.85, 0.14, 0.52), TrimSheetLibrary.Band.WOOD_PLANK, 0.6)
		for lx in [-0.72, 0.72]:
			TrimSheetLibrary.append_trim_box(st, c + Vector3(lx, 0.22, bz), Vector3(0.14, 0.44, 0.48), TrimSheetLibrary.Band.STEEL_FASCIA, 0.8)
		generated_props += 1

	# Wind-swaying corner park trees (reuses WindSway shader!)
	var trunk_mat := StandardMaterial3D.new()
	trunk_mat.albedo_color = Color(0.30, 0.20, 0.13)
	trunk_mat.roughness = 0.94
	var canopy_mat := WindSway.make_foliage_material(Color(0.18, 0.42, 0.20), 0.11, 1.35, 0.028)
	for sx in [-1.0, 1.0]:
		for sz in [-1.0, 1.0]:
			var tp := c + Vector3(sx * (w * 0.34 + rng.randf_range(-0.3, 0.3)), 0.0, sz * (d * 0.32 + rng.randf_range(-0.3, 0.3)))
			var tr := MeshInstance3D.new()
			var tm := CylinderMesh.new()
			tm.top_radius = 0.12; tm.bottom_radius = 0.20; tm.height = 2.4; tm.radial_segments = 6
			tm.material = trunk_mat
			tr.mesh = tm
			tr.position = tp + Vector3(0, 1.2, 0)
			parent.add_child(tr)

			var cn := MeshInstance3D.new()
			var cm := SphereMesh.new()
			cm.radius = rng.randf_range(1.25, 1.65)
			cm.height = cm.radius * 1.65
			cm.radial_segments = 7; cm.rings = 5
			cm.material = canopy_mat
			cn.mesh = cm
			cn.position = tp + Vector3(0, 3.0, 0)
			parent.add_child(cn)
			generated_props += 1
