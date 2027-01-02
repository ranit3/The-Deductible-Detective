extends Node3D
class_name VolumetricLighting

## GL-COMPATIBILITY VOLUMETRIC LIGHT BEAMS & SUN GOD-RAYS (Intel UHD 630 friendly!)
## Uses a soft Fresnel-attenuated additive depth-free shader so beams look silky
## without Forward+ volumetric fog overhead — AND obeys real daylight physics:
##   - DAY:         headlight/lamp beams = 0.0 (invisible!), subtle sunlit god-rays
##   - OVERCAST:    headlight/lamp beams = 0.16, god-rays = 0.0
##   - GOLDEN HOUR: headlight/lamp beams = 0.42, warm golden god-rays = 0.26
##   - NIGHT:       headlight/lamp beams = 0.80, god-rays = 0.0

const BEAM_SHADER_CODE := """
shader_type spatial;
render_mode blend_add, unshaded, cull_back, depth_draw_never;

uniform vec4 beam_color : source_color = vec4(1.0, 0.94, 0.78, 1.0);
uniform float visibility : hint_range(0.0, 1.0) = 0.0;
uniform float length_fade : hint_range(0.5, 4.0) = 1.8;

varying float v_t;

void vertex() {
	// Cylinder Y runs from +0.5 (emitter tip) to -0.5 (far end)
	v_t = clamp(0.5 - VERTEX.y, 0.0, 1.0);
}

void fragment() {
	float fres = pow(abs(dot(normalize(NORMAL), normalize(VIEW))), 1.75);
	float axial = pow(1.0 - v_t, length_fade) * smoothstep(0.0, 0.10, v_t);
	float a = fres * axial * visibility;
	ALBEDO = beam_color.rgb * a;
	ALPHA = a;
}
"""

static var _shared_shader: Shader = null
static var _beam_mats: Array[ShaderMaterial] = []
static var current_beam_visibility: float = 0.0

var _god_rays: Array[MeshInstance3D] = []
var _god_ray_mats: Array[ShaderMaterial] = []
var _lamp_cones: Array[MeshInstance3D] = []
var _sky_mode: String = "day"

static func _get_shader() -> Shader:
	if not _shared_shader:
		_shared_shader = Shader.new()
		_shared_shader.code = BEAM_SHADER_CODE
	return _shared_shader

## Builds a reusable Fresnel-faded additive volumetric cone for headlights, searchlights & lamps.
## Tip starts at local origin (0,0,0) and extends along local +Z!
static func create_beam_cone(color: Color, near_r: float, far_r: float, length: float, fade_pow: float = 1.8) -> Dictionary:
	var pivot := Node3D.new()
	var mi := MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.top_radius = near_r
	cyl.bottom_radius = far_r
	cyl.height = 1.0
	cyl.radial_segments = 14
	cyl.rings = 1
	cyl.cap_top = false
	cyl.cap_bottom = false
	mi.mesh = cyl
	# Rotate cylinder (-Y tip->base) to point forward along +Z
	mi.rotation = Vector3(-PI * 0.5, 0.0, 0.0)
	mi.scale = Vector3(1.0, length, 1.0)
	mi.position = Vector3(0.0, 0.0, length * 0.5)
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

	var mat := ShaderMaterial.new()
	mat.shader = _get_shader()
	mat.set_shader_parameter("beam_color", color)
	mat.set_shader_parameter("visibility", current_beam_visibility)
	mat.set_shader_parameter("length_fade", fade_pow)
	mi.material_override = mat
	mi.visible = current_beam_visibility > 0.01
	pivot.add_child(mi)
	_beam_mats.append(mat)
	return {"pivot": pivot, "mesh": mi, "mat": mat}

func _ready() -> void:
	name = "VolumetricLighting"
	_build_sun_god_rays()
	_build_streetlamp_cones()
	set_sky_mode("day")

func _build_sun_god_rays() -> void:
	var ray_spots: Array[Vector3] = [
		Vector3(-12.0, 18.0, -10.0),
		Vector3(-34.5, 28.0, -56.0), # Harbor Tower halo
		Vector3(18.0, 16.0, 74.0),   # Silverpine Camp sunlit clearing
		Vector3(12.0, 18.0, -6.0),   # Main Street East
	]
	for p in ray_spots:
		var beam := create_beam_cone(Color(1.0, 0.91, 0.72, 1.0), 2.4, 7.2, 34.0, 1.45)
		var piv: Node3D = beam.pivot
		piv.position = p
		piv.rotation = Vector3(deg_to_rad(52.0), deg_to_rad(-135.0), 0.0)
		add_child(piv)
		var mi: MeshInstance3D = beam.mesh
		var mat: ShaderMaterial = beam.mat
		_beam_mats.erase(mat) # controlled independently by sun god-ray visibility
		_god_rays.append(mi)
		_god_ray_mats.append(mat)

func _build_streetlamp_cones() -> void:
	var lamp_positions: Array[Vector3] = [
		Vector3(-22.0, 4.4, -10.2), Vector3(-6.0, 4.4, -10.2), Vector3(8.5, 4.4, -10.2),
		Vector3(-22.0, 4.4, -2.6),  Vector3(-6.0, 4.4, -2.6),  Vector3(8.5, 4.4, -2.6),
		Vector3(-34.5, 4.8, -50.8), Vector3(-18.5, 4.4, -48.5),
		Vector3(19.3, 3.6, 74.6),   # Warm campfire upward glow cone!
	]
	for i in range(lamp_positions.size()):
		var is_fire := i == lamp_positions.size() - 1
		var col := Color(1.0, 0.62, 0.25, 1.0) if is_fire else Color(1.0, 0.86, 0.56, 1.0)
		var beam := create_beam_cone(col, 0.16, 2.8, 5.2 if is_fire else 4.6, 1.65)
		var piv: Node3D = beam.pivot
		piv.position = lamp_positions[i]
		piv.rotation = Vector3(-PI * 0.5 if is_fire else PI * 0.5, 0.0, 0.0)
		add_child(piv)
		_lamp_cones.append(beam.mesh)

func set_sky_mode(mode: String) -> void:
	_sky_mode = mode
	var beam_vis := 0.0
	var ray_vis := 0.0
	var ray_col := Color(1.0, 0.92, 0.72, 1.0)
	var ray_rot := Vector3(deg_to_rad(52.0), deg_to_rad(-135.0), 0.0)

	if mode == "night":
		beam_vis = 0.78
		ray_vis = 0.0
	elif mode == "golden":
		beam_vis = 0.42
		ray_vis = 0.22
		ray_col = Color(1.0, 0.70, 0.36, 1.0)
		ray_rot = Vector3(deg_to_rad(24.0), deg_to_rad(-122.0), 0.0)
	elif mode == "overcast":
		beam_vis = 0.18
		ray_vis = 0.0
	else: # day: physically realistic! NO headlight projector beams in bright sunlight!
		beam_vis = 0.0
		ray_vis = 0.075

	current_beam_visibility = beam_vis
	var i := _beam_mats.size() - 1
	while i >= 0:
		var m := _beam_mats[i]
		if is_instance_valid(m):
			m.set_shader_parameter("visibility", beam_vis)
		else:
			_beam_mats.remove_at(i)
		i -= 1

	for lc in _lamp_cones:
		if is_instance_valid(lc):
			lc.visible = beam_vis > 0.04

	for ri in range(_god_rays.size()):
		var rmi := _god_rays[ri]
		var rmat := _god_ray_mats[ri]
		if is_instance_valid(rmi) and is_instance_valid(rmat):
			rmi.visible = ray_vis > 0.01
			rmat.set_shader_parameter("visibility", ray_vis)
			rmat.set_shader_parameter("beam_color", ray_col)
			(rmi.get_parent() as Node3D).rotation = ray_rot

static func get_beam_visibility() -> float:
	return current_beam_visibility
