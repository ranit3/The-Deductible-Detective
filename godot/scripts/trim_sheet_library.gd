extends RefCounted
class_name TrimSheetLibrary

## SHARED 512×512 PROCEDURAL ARCHITECTURAL TRIM SHEET (Godot 4.8 GL Compatibility)
## Packs 8 seamless architectural trim bands into ONE shared material (albedo + normal + roughness)
## so curbs, cornices, brick courses, concrete panels, roof ribs, timber planks, steel fascia,
## and hazard bumper stripes ALL batch into a single draw call!

enum Band {
	CURB_STONE = 0,     # v: 0.000 .. 0.125
	CORNICE = 1,        # v: 0.125 .. 0.250
	BRICK = 2,          # v: 0.250 .. 0.375
	CONCRETE_PANEL = 3, # v: 0.375 .. 0.500
	METAL_RIB = 4,      # v: 0.500 .. 0.625
	WOOD_PLANK = 5,     # v: 0.625 .. 0.750
	STEEL_FASCIA = 6,   # v: 0.750 .. 0.875
	HAZARD_STRIPE = 7,  # v: 0.875 .. 1.000
}

const ATLAS_SIZE := 512
const BAND_COUNT := 8
const BAND_H := ATLAS_SIZE / BAND_COUNT # 64px per trim strip

static var _shared_mat: StandardMaterial3D = null
static var _albedo_img: Image = null
static var _normal_img: Image = null

static func _hash(x: int, y: int, s: int) -> float:
	var n := (x * 374761393 + y * 668265263 + s * 1442695041) & 0x7fffffff
	n = ((n ^ (n >> 13)) * 1274126177) & 0x7fffffff
	return float((n ^ (n >> 16)) & 0xffff) / 65535.0

static func _generate_atlas() -> void:
	if _shared_mat != null:
		return
	var alb := Image.create(ATLAS_SIZE, ATLAS_SIZE, false, Image.FORMAT_RGBA8)
	var rgh := Image.create(ATLAS_SIZE, ATLAS_SIZE, false, Image.FORMAT_L8)
	var heights := PackedFloat32Array()
	heights.resize(ATLAS_SIZE * ATLAS_SIZE)

	for y in range(ATLAS_SIZE):
		var band := int(y / BAND_H)
		var ly := y % BAND_H # 0..63 within strip
		var vt := float(ly) / float(BAND_H - 1)
		for x in range(ATLAS_SIZE):
			var idx := y * ATLAS_SIZE + x
			var grain := _hash(x, y, 91 + band) - 0.5
			var col := Color(0.6, 0.6, 0.6)
			var h := 0.5 + grain * 0.08
			var rv := 0.82

			match band:
				Band.CURB_STONE:
					var joint := (x % 128) <= 2 or ly <= 2 or ly >= BAND_H - 3
					var bevel := smoothstep(0.0, 0.14, vt) * (1.0 - smoothstep(0.86, 1.0, vt))
					col = Color(0.68, 0.70, 0.72).darkened((0.18 if joint else 0.0) - grain * 0.08)
					h = (0.2 if joint else 0.75 * bevel) + grain * 0.12
					rv = 0.86
				Band.CORNICE:
					# Stepped horizontal molding profile
					var step_p := 0.9 if vt < 0.28 else (0.62 if vt < 0.58 else (0.82 if vt < 0.80 else 0.35))
					col = Color(0.80, 0.79, 0.75).lightened((step_p - 0.65) * 0.25 + grain * 0.05)
					h = step_p + grain * 0.04
					rv = 0.74
				Band.BRICK:
					var brow := int(ly / 21)
					var off := 32 if (brow % 2 == 1) else 0
					var bx := (x + off) % 64
					var by := ly % 21
					var mortar := bx <= 2 or by <= 2
					var tone := _hash(int((x + off) / 64), brow, 33) * 0.14
					col = Color(0.56, 0.55, 0.52) if mortar else Color(0.54 + tone, 0.24 + tone * 0.4, 0.18 + tone * 0.3)
					col = col.lightened(grain * 0.06)
					h = 0.18 if mortar else (0.78 + grain * 0.10)
					rv = 0.90 if mortar else 0.84
				Band.CONCRETE_PANEL:
					var seam := (x % 128) <= 1 or ly <= 1
					var tie := ((x % 128) == 24 or (x % 128) == 104) and (ly == 16 or ly == 48)
					col = Color(0.60, 0.62, 0.65).darkened((0.22 if seam else (0.35 if tie else 0.0)) - grain * 0.06)
					h = 0.15 if (seam or tie) else (0.68 + grain * 0.09)
					rv = 0.82
				Band.METAL_RIB:
					var wave := sin(float(x) / 32.0 * TAU) * 0.5 + 0.5
					col = Color(0.28, 0.33, 0.40).lightened(wave * 0.18 + grain * 0.04)
					h = 0.3 + wave * 0.6
					rv = 0.42
				Band.WOOD_PLANK:
					var plank := int(ly / 16)
					var py := ly % 16
					var seam := py == 0 or ((x + plank * 97) % 256 == 0)
					var fiber := sin(float(ly) * 1.1 + _hash(x >> 4, plank, 77) * 5.0) * 0.07
					var tint := _hash(plank, 11, 55) * 0.10
					col = Color(0.24, 0.16, 0.10) if seam else Color(0.46 + tint + fiber, 0.31 + tint * 0.6 + fiber * 0.6, 0.19 + fiber * 0.4)
					h = 0.12 if seam else (0.68 + fiber * 1.5 + grain * 0.06)
					rv = 0.86
				Band.STEEL_FASCIA:
					var brush := _hash(x >> 3, y, 22) * 0.05
					var groove := ly == 6 or ly == BAND_H - 7
					col = Color(0.16, 0.19, 0.24).lightened(brush - (0.08 if groove else 0.0))
					h = 0.25 if groove else (0.72 + brush)
					rv = 0.34
				Band.HAZARD_STRIPE:
					var diag := ((x + y) / 28) % 2 == 0
					col = Color(0.95, 0.74, 0.08) if diag else Color(0.11, 0.12, 0.14)
					col = col.lightened(grain * 0.04)
					h = 0.70 + grain * 0.05
					rv = 0.58

			alb.set_pixel(x, y, col)
			rgh.set_pixel(x, y, Color(rv, rv, rv))
			heights[idx] = h

	# Build seamless tangent-space normal map from height buffer
	var nrm := Image.create(ATLAS_SIZE, ATLAS_SIZE, false, Image.FORMAT_RGB8)
	for y in range(ATLAS_SIZE):
		var ym := (y - 1 + ATLAS_SIZE) % ATLAS_SIZE
		var yp := (y + 1) % ATLAS_SIZE
		for x in range(ATLAS_SIZE):
			var xm := (x - 1 + ATLAS_SIZE) % ATLAS_SIZE
			var xp := (x + 1) % ATLAS_SIZE
			var dx := (heights[y * ATLAS_SIZE + xp] - heights[y * ATLAS_SIZE + xm]) * 3.0
			var dy := (heights[yp * ATLAS_SIZE + x] - heights[ym * ATLAS_SIZE + x]) * 3.0
			var nv := Vector3(-dx, -dy, 1.0).normalized()
			nrm.set_pixel(x, y, Color(nv.x * 0.5 + 0.5, nv.y * 0.5 + 0.5, nv.z * 0.5 + 0.5))

	alb.generate_mipmaps()
	nrm.generate_mipmaps()
	rgh.generate_mipmaps()
	_albedo_img = alb
	_normal_img = nrm

	_shared_mat = StandardMaterial3D.new()
	_shared_mat.resource_name = "CityTrimSheet_SharedMat"
	_shared_mat.albedo_texture = ImageTexture.create_from_image(alb)
	_shared_mat.normal_enabled = true
	_shared_mat.normal_texture = ImageTexture.create_from_image(nrm)
	_shared_mat.normal_scale = 0.85
	_shared_mat.roughness_texture = ImageTexture.create_from_image(rgh)
	_shared_mat.roughness = 1.0
	_shared_mat.metallic = 0.12

static func get_shared_material() -> StandardMaterial3D:
	_generate_atlas()
	return _shared_mat

## Appends a trim-band UV-mapped box directly into a SurfaceTool (1 shared draw call for all trims!).
static func append_trim_box(st: SurfaceTool, center: Vector3, size: Vector3, band: int, u_per_meter: float = 0.5) -> void:
	var v0 := float(band) / float(BAND_COUNT) + 0.004
	var v1 := float(band + 1) / float(BAND_COUNT) - 0.004
	var hx := size.x * 0.5
	var hy := size.y * 0.5
	var hz := size.z * 0.5
	var ux := maxf(0.25, size.x * u_per_meter)
	var uz := maxf(0.25, size.z * u_per_meter)

	var faces := [
		# [normal, p0, p1, p2, p3, u_len]
		[Vector3(0, 0, 1),  Vector3(-hx, -hy, hz),  Vector3(hx, -hy, hz),   Vector3(hx, hy, hz),   Vector3(-hx, hy, hz),  ux],
		[Vector3(0, 0, -1), Vector3(hx, -hy, -hz),  Vector3(-hx, -hy, -hz), Vector3(-hx, hy, -hz), Vector3(hx, hy, -hz),  ux],
		[Vector3(1, 0, 0),  Vector3(hx, -hy, hz),   Vector3(hx, -hy, -hz),  Vector3(hx, hy, -hz),  Vector3(hx, hy, hz),   uz],
		[Vector3(-1, 0, 0), Vector3(-hx, -hy, -hz), Vector3(-hx, -hy, hz),  Vector3(-hx, hy, hz),  Vector3(-hx, hy, -hz), uz],
		[Vector3(0, 1, 0),  Vector3(-hx, hy, hz),   Vector3(hx, hy, hz),    Vector3(hx, hy, -hz),  Vector3(-hx, hy, -hz), ux],
		[Vector3(0, -1, 0), Vector3(-hx, -hy, -hz), Vector3(hx, -hy, -hz),  Vector3(hx, -hy, hz),  Vector3(-hx, -hy, hz), ux],
	]
	for f in faces:
		var n: Vector3 = f[0]
		var p0: Vector3 = center + (f[1] as Vector3)
		var p1: Vector3 = center + (f[2] as Vector3)
		var p2: Vector3 = center + (f[3] as Vector3)
		var p3: Vector3 = center + (f[4] as Vector3)
		var ul: float = float(f[5])
		st.set_normal(n); st.set_uv(Vector2(0.0, v1)); st.add_vertex(p0)
		st.set_normal(n); st.set_uv(Vector2(ul, v1));  st.add_vertex(p1)
		st.set_normal(n); st.set_uv(Vector2(ul, v0));  st.add_vertex(p2)
		st.set_normal(n); st.set_uv(Vector2(0.0, v1)); st.add_vertex(p0)
		st.set_normal(n); st.set_uv(Vector2(ul, v0));  st.add_vertex(p2)
		st.set_normal(n); st.set_uv(Vector2(0.0, v0)); st.add_vertex(p3)

## Builds modular architectural trims across city landmarks into ONE single merged draw call!
static func build_city_trims(parent: Node3D) -> MeshInstance3D:
	var mat := get_shared_material()
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)

	# 1. Harbor Tower plaza granite coping curbs (Band.CURB_STONE)
	append_trim_box(st, Vector3(-34.5, 0.12, -51.6), Vector3(33.2, 0.24, 0.36), Band.CURB_STONE, 0.45)
	append_trim_box(st, Vector3(-34.5, 0.12, -65.9), Vector3(33.2, 0.24, 0.36), Band.CURB_STONE, 0.45)
	append_trim_box(st, Vector3(-51.1, 0.12, -58.7), Vector3(0.36, 0.24, 14.8), Band.CURB_STONE, 0.45)
	append_trim_box(st, Vector3(-17.9, 0.12, -58.7), Vector3(0.36, 0.24, 14.8), Band.CURB_STONE, 0.45)

	# 2. Auto Gallery Showroom steel fascia & hazard curb stops (Band.STEEL_FASCIA + HAZARD_STRIPE)
	append_trim_box(st, Vector3(-5.0, 4.92, -52.2), Vector3(18.6, 0.32, 0.28), Band.STEEL_FASCIA, 0.5)
	append_trim_box(st, Vector3(-11.2, 0.16, -48.9), Vector3(4.2, 0.18, 0.26), Band.HAZARD_STRIPE, 0.6)
	append_trim_box(st, Vector3(1.2, 0.16, -48.9), Vector3(4.2, 0.18, 0.26), Band.HAZARD_STRIPE, 0.6)

	# 3. Apex Auto Garage hazard bay bumper curbs (Band.HAZARD_STRIPE) & steel parapet trim
	append_trim_box(st, Vector3(-2.6, 0.16, -15.4), Vector3(0.28, 0.32, 1.2), Band.HAZARD_STRIPE, 0.8)
	append_trim_box(st, Vector3(3.6, 0.16, -15.4), Vector3(0.28, 0.32, 1.2), Band.HAZARD_STRIPE, 0.8)
	append_trim_box(st, Vector3(0.5, 4.35, -14.9), Vector3(9.4, 0.28, 0.26), Band.STEEL_FASCIA, 0.5)

	# 4. Corner Bite Cafe brick plinth molding & cornice ledge
	append_trim_box(st, Vector3(-20.85, 0.18, -16.0), Vector3(3.8, 0.24, 0.22), Band.CURB_STONE, 0.6)
	append_trim_box(st, Vector3(-20.85, 3.02, -19.0), Vector3(4.1, 0.22, 6.2), Band.CORNICE, 0.45)

	# 5. Hawthorne Residence porch stone edging
	append_trim_box(st, Vector3(-9.0, 0.12, -12.6), Vector3(7.2, 0.18, 0.24), Band.CURB_STONE, 0.5)

	var mesh := st.commit()
	var mi := MeshInstance3D.new()
	mi.name = "CityTrimSheetBatch"
	mi.mesh = mesh
	mi.material_override = mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	parent.add_child(mi)
	return mi
