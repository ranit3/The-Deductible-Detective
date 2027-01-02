extends Node3D
class_name HillDetailController

## Restores crisp visual detail to Pinecrest Hills & East Ridge mountains in Godot 4.8:
##  1. Fast GL-Compatibility procedural terrain shader (preserves vertex colors, adds
##     world-space grass/rock micro-detail, slope-based layered granite cliffs & alpine tint).
##  2. Deterministic MultiMeshInstance3D forest, alpine shrubs & granite rock outcrops
##     snapped directly onto the real PinecrestTerrainChunk Jolt trimeshes (6 draw calls total!).

const TERRAIN_SHADER_CODE := """
shader_type spatial;
render_mode cull_back, diffuse_burley, specular_schlick_ggx;

varying vec3 v_world_pos;
varying vec3 v_world_nrm;

float hash21(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}

float vnoise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float a = hash21(i);
	float b = hash21(i + vec2(1.0, 0.0));
	float c = hash21(i + vec2(0.0, 1.0));
	float d = hash21(i + vec2(1.0, 1.0));
	return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void vertex() {
	v_world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	v_world_nrm = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
}

void fragment() {
	vec3 base_col = COLOR.rgb;
	// Multi-scale world-space grass/soil/moss variation (crisp up close & from helicopter!)
	float n_macro = vnoise(v_world_pos.xz * 0.08);
	float n_med   = vnoise(v_world_pos.xz * 0.42);
	float n_fine  = vnoise(v_world_pos.xz * 2.10);
	float grass_grain = (n_macro * 0.45 + n_med * 0.35 + n_fine * 0.20) - 0.5;

	// Slope-based granite cliff rock & horizontal strata
	float steep = smoothstep(0.84, 0.54, v_world_nrm.y);
	float high_alt = smoothstep(18.0, 48.0, v_world_pos.y);
	float strata = sin(v_world_pos.y * 1.9 + n_macro * 4.5) * 0.5 + 0.5;
	vec3 rock_dark = vec3(0.24, 0.26, 0.29);
	vec3 rock_lit  = vec3(0.45, 0.46, 0.48);
	vec3 cliff_col = mix(rock_dark, rock_lit, strata * 0.65 + n_med * 0.35);

	// Blend biome grass with subtle golden/mossy variation + rocky cliffs
	vec3 meadow = base_col * (1.0 + grass_grain * 0.30);
	meadow = mix(meadow, meadow * vec3(0.86, 0.96, 0.78), n_macro * 0.28);
	vec3 final_col = mix(meadow, cliff_col, clamp(steep * 0.92 + high_alt * 0.22 * n_med, 0.0, 1.0));

	ALBEDO = clamp(final_col, vec3(0.02), vec3(0.95));
	ROUGHNESS = mix(0.86 + grass_grain * 0.14, 0.94, steep);
	METALLIC = 0.0;
}
"""

var _shader_mat: ShaderMaterial
var _scattered: bool = false
var _tree_count: int = 0
var _bush_count: int = 0
var _rock_count: int = 0

func setup(terrain_nodes: Array[MeshInstance3D]) -> void:
	name = "HillDetailController"
	var sh := Shader.new()
	sh.code = TERRAIN_SHADER_CODE
	_shader_mat = ShaderMaterial.new()
	_shader_mat.shader = sh

	for mi in terrain_nodes:
		if is_instance_valid(mi) and mi.mesh and mi.mesh.get_surface_count() > 0:
			mi.set_surface_override_material(0, _shader_mat)

	# Defer hillside foliage scattering by 2 physics ticks so Jolt trimeshes are ready for raycasts!
	call_deferred("_scatter_after_physics")

func _scatter_after_physics() -> void:
	await get_tree().physics_frame
	await get_tree().physics_frame
	if _scattered:
		return
	_scattered = true
	_build_hillside_foliage()

func _is_keepout(x: float, z: float) -> bool:
	# Skip flat city core, Harbor Tower, Auto Gallery, Silverpine Camp clearing & pond
	if x < 50.0 and z < 96.0:
		return true
	if x > -8.0 and x < 38.0 and z > 48.0 and z < 96.0:
		return true
	# Skip Oakridge Canyon Bridge road corridor & switchback corridor around z = 24.3
	if x >= 44.0 and x <= 105.0 and absf(z - 24.3) < 11.0:
		return true
	# Skip Southeast rail tunnel / embankment strip
	if x >= 48.0 and x <= 82.0 and z >= -74.0 and z <= 42.0:
		return true
	return false

func _build_hillside_foliage() -> void:
	var space := get_world_3d().direct_space_state if get_world_3d() else null
	if not space:
		return

	var rng := RandomNumberGenerator.new()
	rng.seed = 42077

	var pines: Array[Transform3D] = []
	var bushes: Array[Transform3D] = []
	var rocks: Array[Transform3D] = []

	# Sample East Ridge, Pinecrest Mountains & North Hills directly onto real Jolt terrain!
	var attempts := 0
	while attempts < 950 and (pines.size() < 165 or bushes.size() < 115 or rocks.size() < 80):
		attempts += 1
		var x := rng.randf_range(-10.0, 238.0)
		var z := rng.randf_range(-136.0, 154.0)
		if _is_keepout(x, z):
			continue
		var q := PhysicsRayQueryParameters3D.create(Vector3(x, 85.0, z), Vector3(x, -6.0, z), 1)
		var hit := space.intersect_ray(q)
		if hit.is_empty():
			continue
		var pos: Vector3 = hit.position
		var nrm: Vector3 = hit.normal
		# Only populate hills/ridges above flat town elevation
		if pos.y < 1.8:
			continue
		var slope_y := nrm.y
		var roll := rng.randf()
		if slope_y > 0.78 and pos.y < 46.0 and pines.size() < 165 and roll < 0.56:
			var sc := rng.randf_range(0.85, 1.85)
			var b := Basis(Vector3.UP, rng.randf_range(0.0, TAU)).scaled(Vector3(sc, sc * rng.randf_range(0.92, 1.22), sc))
			pines.append(Transform3D(b, pos - Vector3(0, 0.15, 0)))
		elif slope_y > 0.66 and bushes.size() < 115 and roll < 0.80:
			var sc := rng.randf_range(0.75, 1.65)
			var b := Basis(Vector3.UP, rng.randf_range(0.0, TAU)).scaled(Vector3(sc * 1.25, sc * 0.78, sc))
			bushes.append(Transform3D(b, pos + Vector3(0, 0.12 * sc, 0)))
		elif rocks.size() < 80:
			var sc := rng.randf_range(0.85, 2.85)
			var b := Basis(Vector3.UP, rng.randf_range(0.0, TAU)).scaled(Vector3(sc * 1.35, sc * rng.randf_range(0.55, 0.95), sc))
			rocks.append(Transform3D(b, pos - Vector3(0, 0.18 * sc, 0)))

	_tree_count = pines.size()
	_bush_count = bushes.size()
	_rock_count = rocks.size()

	# 1. Pine trunks (1 draw call)
	if pines.size() > 0:
		var trunk := CylinderMesh.new()
		trunk.top_radius = 0.16
		trunk.bottom_radius = 0.30
		trunk.height = 3.0
		trunk.radial_segments = 6
		var tmat := StandardMaterial3D.new()
		tmat.albedo_color = Color(0.28, 0.19, 0.12)
		tmat.roughness = 0.94
		trunk.material = tmat
		var mm_t := MultiMesh.new()
		mm_t.transform_format = MultiMesh.TRANSFORM_3D
		mm_t.mesh = trunk
		mm_t.instance_count = pines.size()
		for i in range(pines.size()):
			var xform := pines[i]
			xform.origin += Vector3(0, 1.2 * xform.basis.y.length(), 0)
			mm_t.set_instance_transform(i, xform)
		var mmi_t := MultiMeshInstance3D.new()
		mmi_t.multimesh = mm_t
		mmi_t.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		mmi_t.visibility_range_end = 280.0
		add_child(mmi_t)

		# 3 stacked conifer tiers (3 draw calls total)
		var foliage_cols := [Color(0.11, 0.28, 0.15), Color(0.14, 0.33, 0.17), Color(0.17, 0.37, 0.19)]
		var tier_defs := [[2.35, 2.7, 3.1], [1.80, 2.4, 4.7], [1.18, 2.2, 6.1]]
		for ti in range(3):
			var td: Array = tier_defs[ti]
			var cone := CylinderMesh.new()
			cone.top_radius = 0.08
			cone.bottom_radius = float(td[0])
			cone.height = float(td[1])
			cone.radial_segments = 6
			var fmat := WindSway.make_foliage_material(foliage_cols[ti], 0.09 + float(ti) * 0.048, 1.25 + float(ti) * 0.12, 0.025 + float(ti) * 0.012)
			cone.material = fmat
			var mm := MultiMesh.new()
			mm.transform_format = MultiMesh.TRANSFORM_3D
			mm.mesh = cone
			mm.instance_count = pines.size()
			for i in range(pines.size()):
				var xform := pines[i]
				xform.origin += Vector3(0, float(td[2]) * xform.basis.y.length(), 0)
				mm.set_instance_transform(i, xform)
			var mmi := MultiMeshInstance3D.new()
			mmi.multimesh = mm
			mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			mmi.visibility_range_end = 290.0
			add_child(mmi)

	# 2. Alpine shrubs (1 draw call)
	if bushes.size() > 0:
		var bm := SphereMesh.new()
		bm.radius = 0.65
		bm.height = 0.95
		bm.radial_segments = 6
		bm.rings = 4
		var bmat := WindSway.make_foliage_material(Color(0.18, 0.38, 0.18), 0.065, 1.65, 0.020)
		bm.material = bmat
		var mm_b := MultiMesh.new()
		mm_b.transform_format = MultiMesh.TRANSFORM_3D
		mm_b.mesh = bm
		mm_b.instance_count = bushes.size()
		for i in range(bushes.size()):
			mm_b.set_instance_transform(i, bushes[i])
		var mmi_b := MultiMeshInstance3D.new()
		mmi_b.multimesh = mm_b
		mmi_b.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		mmi_b.visibility_range_end = 220.0
		add_child(mmi_b)

	# 3. Granite rock outcrops (1 draw call)
	if rocks.size() > 0:
		var rm := SphereMesh.new()
		rm.radius = 0.68
		rm.height = 0.85
		rm.radial_segments = 6
		rm.rings = 4
		var rmat := StandardMaterial3D.new()
		rmat.albedo_color = Color(0.42, 0.44, 0.47)
		rmat.roughness = 0.95
		rm.material = rmat
		var mm_r := MultiMesh.new()
		mm_r.transform_format = MultiMesh.TRANSFORM_3D
		mm_r.mesh = rm
		mm_r.instance_count = rocks.size()
		for i in range(rocks.size()):
			mm_r.set_instance_transform(i, rocks[i])
		var mmi_r := MultiMeshInstance3D.new()
		mmi_r.multimesh = mm_r
		mmi_r.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		mmi_r.visibility_range_end = 260.0
		add_child(mmi_r)
