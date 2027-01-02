extends Node3D
class_name ChunkDebugOverlay

## [F3] 3D WORLD GRID, EMPTY PLOT MARKERS & COORDINATE INSPECTOR
## Mirrors the Three.js CellDebugOverlay so you can easily read exact (X, Y, Z),
## chunk (cx, cz), district names, and build-lot coordinates while prompting!

const EMPTY_LOTS := [
	{"id": "LOT_W1", "size": "12×18m", "pos": Vector3(-85.0, 0.35, -19.5), "color": Color(0.22, 0.74, 0.97)},
	{"id": "LOT_W2", "size": "12×14m", "pos": Vector3(-85.0, 0.35, 7.5),   "color": Color(0.29, 0.87, 0.50)},
	{"id": "LOT_W3", "size": "16×12m", "pos": Vector3(-106.5, 0.35, -20.0),"color": Color(0.96, 0.62, 0.04)},
	{"id": "LOT_W4", "size": "14×12m", "pos": Vector3(-106.5, 0.35, 8.0),  "color": Color(0.65, 0.55, 0.98)},
	{"id": "LOT_S3", "size": "18×9m",  "pos": Vector3(26.5, 0.35, -51.5),  "color": Color(0.29, 0.87, 0.50)},
]

var enabled: bool = false

var _grid_mi: MeshInstance3D
var _grid_mesh: ImmediateMesh
var _ring_mi: MeshInstance3D
var _labels_root: Node3D
var _hud_layer: CanvasLayer
var _panel: PanelContainer
var _info_label: RichTextLabel
var _accum: float = 0.0

func _ready() -> void:
	name = "ChunkDebugOverlay"
	_build_3d_grid()
	_build_2d_panel()
	set_enabled(false)

func _build_3d_grid() -> void:
	_grid_mesh = ImmediateMesh.new()
	_grid_mi = MeshInstance3D.new()
	_grid_mi.mesh = _grid_mesh
	var gmat := StandardMaterial3D.new()
	gmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	gmat.vertex_color_use_as_albedo = true
	gmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	gmat.no_depth_test = false
	_grid_mi.material_override = gmat
	_grid_mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_grid_mi)

	# Glowing red/coral ring directly beneath the player (matches Three.js F3 overlay!)
	_ring_mi = MeshInstance3D.new()
	var t := TorusMesh.new()
	t.inner_radius = 1.35
	t.outer_radius = 1.80
	t.rings = 28
	t.ring_segments = 8
	_ring_mi.mesh = t
	var rmat := StandardMaterial3D.new()
	rmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	rmat.albedo_color = Color(0.98, 0.32, 0.40, 0.92)
	rmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_ring_mi.material_override = rmat
	_ring_mi.scale = Vector3(1.0, 0.08, 1.0)
	_ring_mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_ring_mi)

	# Floating 3D labels for every zoned empty build lot & chunk center
	_labels_root = Node3D.new()
	add_child(_labels_root)
	for lot in EMPTY_LOTS:
		var lbl := Label3D.new()
		lbl.text = "%s (%s)\n(%.1f, %.1f)" % [lot.id, lot.size, (lot.pos as Vector3).x, (lot.pos as Vector3).z]
		lbl.position = (lot.pos as Vector3) + Vector3(0, 3.2, 0)
		lbl.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		lbl.modulate = lot.color
		lbl.outline_modulate = Color(0.02, 0.04, 0.08, 0.95)
		lbl.outline_size = 8
		lbl.font_size = 42
		lbl.pixel_size = 0.015
		_labels_root.add_child(lbl)

	# Also label key landmarks at chunk centers (high up so visible from street & helicopter)
	for key in WorldChunkManager.DISTRICT_LABELS:
		var parts := String(key).split(",")
		var cx := int(parts[0])
		var cz := int(parts[1])
		var dlbl := Label3D.new()
		dlbl.text = "[%d, %d] %s" % [cx, cz, String(WorldChunkManager.DISTRICT_LABELS[key])]
		dlbl.position = Vector3((float(cx) + 0.5) * 64.0, 8.5, (float(cz) + 0.5) * 64.0)
		dlbl.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		dlbl.modulate = Color(0.45, 0.98, 0.65, 0.95)
		dlbl.outline_modulate = Color(0.02, 0.04, 0.08, 0.92)
		dlbl.outline_size = 8
		dlbl.font_size = 38
		dlbl.pixel_size = 0.022
		_labels_root.add_child(dlbl)

	_rebuild_grid_lines(0, 0)

func _rebuild_grid_lines(player_cx: int, player_cz: int) -> void:
	_grid_mesh.clear_surfaces()
	_grid_mesh.surface_begin(Mesh.PRIMITIVE_LINES)
	var cs := WorldChunkManager.CELL_SIZE
	var y_line := 0.28
	var col_major := Color(0.28, 0.95, 0.45, 0.72)
	var col_sub := Color(0.35, 0.75, 1.0, 0.36)

	# 64m × 64m chunk grid across entire playable map
	for gx in range(-3, 5):
		var x := float(gx) * cs
		_grid_mesh.surface_set_color(col_major)
		_grid_mesh.surface_add_vertex(Vector3(x, y_line, -192.0))
		_grid_mesh.surface_add_vertex(Vector3(x, y_line, 192.0))
	for gz in range(-3, 4):
		var z := float(gz) * cs
		_grid_mesh.surface_set_color(col_major)
		_grid_mesh.surface_add_vertex(Vector3(-192.0, y_line, z))
		_grid_mesh.surface_add_vertex(Vector3(256.0, y_line, z))

	# 16m fine sub-grid inside the player's current chunk for exact building placement!
	var x0 := float(player_cx) * cs
	var z0 := float(player_cz) * cs
	for s in range(1, 4):
		var ox := x0 + float(s) * 16.0
		var oz := z0 + float(s) * 16.0
		_grid_mesh.surface_set_color(col_sub)
		_grid_mesh.surface_add_vertex(Vector3(ox, y_line + 0.04, z0))
		_grid_mesh.surface_add_vertex(Vector3(ox, y_line + 0.04, z0 + cs))
		_grid_mesh.surface_set_color(col_sub)
		_grid_mesh.surface_add_vertex(Vector3(x0, y_line + 0.04, oz))
		_grid_mesh.surface_add_vertex(Vector3(x0 + cs, y_line + 0.04, oz))

	# Vertical corner posts around player's active chunk so boundaries pop in 3D!
	var col_post := Color(0.98, 0.85, 0.25, 0.82)
	for px in [x0, x0 + cs]:
		for pz in [z0, z0 + cs]:
			_grid_mesh.surface_set_color(col_post)
			_grid_mesh.surface_add_vertex(Vector3(px, 0.0, pz))
			_grid_mesh.surface_add_vertex(Vector3(px, 14.0, pz))

	_grid_mesh.surface_end()

func _build_2d_panel() -> void:
	_hud_layer = CanvasLayer.new()
	_hud_layer.layer = 12
	add_child(_hud_layer)

	_panel = PanelContainer.new()
	_panel.position = Vector2(14, 78)
	_panel.custom_minimum_size = Vector2(310, 0)
	_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var st := StyleBoxFlat.new()
	st.bg_color = Color(0.05, 0.08, 0.14, 0.82)
	st.border_width_left = 1
	st.border_width_right = 1
	st.border_width_top = 1
	st.border_width_bottom = 1
	st.border_color = Color(0.32, 0.88, 0.56, 0.65)
	st.corner_radius_top_left = 12
	st.corner_radius_top_right = 12
	st.corner_radius_bottom_left = 12
	st.corner_radius_bottom_right = 12
	st.content_margin_left = 14
	st.content_margin_right = 14
	st.content_margin_top = 10
	st.content_margin_bottom = 10
	_panel.add_theme_stylebox_override("panel", st)
	_hud_layer.add_child(_panel)

	_info_label = RichTextLabel.new()
	_info_label.bbcode_enabled = true
	_info_label.fit_content = true
	_info_label.scroll_active = false
	_info_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_info_label.add_theme_font_size_override("normal_font_size", 12)
	_panel.add_child(_info_label)

func set_enabled(on: bool) -> void:
	enabled = on
	_grid_mi.visible = on
	_ring_mi.visible = on
	_labels_root.visible = on
	_hud_layer.visible = on

func toggle() -> bool:
	set_enabled(not enabled)
	return enabled

func _compass_dir(yaw_rad: float) -> String:
	var deg := fposmod(rad_to_deg(-yaw_rad), 360.0)
	var dirs := ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
	return dirs[int(round(deg / 45.0)) % 8]

var _last_pcx := 999
var _last_pcz := 999

func update_overlay(player_pos: Vector3, cam_yaw: float, chunk_mgr: WorldChunkManager, delta: float) -> void:
	if not enabled:
		return
	_ring_mi.position = Vector3(player_pos.x, maxf(0.18, player_pos.y + 0.08), player_pos.z)
	var cs := WorldChunkManager.CELL_SIZE
	var pcx := int(floor(player_pos.x / cs))
	var pcz := int(floor(player_pos.z / cs))
	if pcx != _last_pcx or pcz != _last_pcz:
		_last_pcx = pcx
		_last_pcz = pcz
		_rebuild_grid_lines(pcx, pcz)

	_accum += delta
	if _accum < 0.12:
		return
	_accum = 0.0

	var p2 := Vector2(player_pos.x, player_pos.z)
	var txt := "[color=#fde047][b]WORLD CHUNKS [F3]  •  64m grid[/b][/color]\n"
	txt += "[color=#7dd3fc]Pos:[/color] (%.1f, %.1f, %.1f)  •  %s\n" % [player_pos.x, player_pos.y, player_pos.z, _compass_dir(cam_yaw)]
	var dist_name := chunk_mgr.current_district if chunk_mgr else "Unknown"
	txt += "[color=#86efac]Chunk:[/color] [%d, %d]  %s\n" % [pcx, pcz, dist_name]
	if chunk_mgr:
		var mode_str := "THREADED STREAM" if chunk_mgr.streaming_enabled else "IN-MEM"
		txt += "Loaded:%d/%d (BG:%d) • %s\n" % [chunk_mgr.loaded_count, chunk_mgr.total_chunks, chunk_mgr.loading_count, mode_str]
		txt += "A:%d  V:%d  Unloaded:%d  FC:%d  OC:%d\n" % [chunk_mgr.active_count, chunk_mgr.visual_count, chunk_mgr.culled_count, chunk_mgr.frustum_culled_count, chunk_mgr.occluded_count]
		if chunk_mgr.draws_before_batch > 0:
			var pct := int(round((1.0 - float(chunk_mgr.draws_after_batch) / float(chunk_mgr.draws_before_batch)) * 100.0))
			txt += "[color=#a7f3d0]Batched Draws:[/color] %d → %d (-%d%%)\n" % [chunk_mgr.draws_before_batch, chunk_mgr.draws_after_batch, pct]
		txt += "[color=#94a3b8]────────────────────────────[/color]\n"
		var rows: Array = []
		for key in chunk_mgr._chunks:
			var ch: Dictionary = chunk_mgr._chunks[key]
			var d := int(p2.distance_to(ch.center as Vector2))
			rows.append([d, String(ch.label), String(ch.state), String(ch.load_state)])
		rows.sort_custom(func(a, b): return a[0] < b[0])
		for i in range(mini(10, rows.size())):
			var r: Array = rows[i]
			var sc := "#4ade80" if r[2] == "active" else ("#38bdf8" if r[2] == "visual" else "#64748b")
			var st := "LOADING" if r[3] == "loading" else String(r[2]).to_upper()
			txt += "%s  [color=%s]%s[/color] %dm\n" % [String(r[1]), sc, st, int(r[0])]
	txt += "[color=#94a3b8]────────────────────────────[/color]\n"
	txt += "[color=#fde68a][F4] Copy exact (X, Y, Z) & chunk[/color]"
	_info_label.text = txt

func get_clipboard_string(player_pos: Vector3, chunk_mgr: WorldChunkManager) -> String:
	var cs := WorldChunkManager.CELL_SIZE
	var pcx := int(floor(player_pos.x / cs))
	var pcz := int(floor(player_pos.z / cs))
	var dname := chunk_mgr.current_district if chunk_mgr else "District"
	return "pos=(%.2f, %.2f, %.2f) chunk=[%d, %d] (%s)" % [player_pos.x, player_pos.y, player_pos.z, pcx, pcz, dname]
