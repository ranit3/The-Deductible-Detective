extends RefCounted
class_name WindSway

## ZERO-CPU GPU WIND SWAY SHADER (Godot 4.8 GL Compatibility)
## Animates conifer tiers, bushes & city tree canopies with rolling asynchronous
## wind gusts + subtle tip flutter right inside the vertex shader!

const WIND_SHADER_CODE := """
shader_type spatial;
render_mode cull_back, diffuse_burley, specular_schlick_ggx;

uniform vec4 albedo_color : source_color = vec4(0.14, 0.34, 0.18, 1.0);
uniform float roughness_val : hint_range(0.0, 1.0) = 0.90;
uniform float sway_strength : hint_range(0.0, 0.6) = 0.14;
uniform float sway_speed : hint_range(0.2, 4.0) = 1.35;
uniform float flutter_amp : hint_range(0.0, 0.15) = 0.032;

void vertex() {
	vec3 world_origin = (MODEL_MATRIX * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
	// Asynchronous wind gust phase per tree/bush position
	float phase = world_origin.x * 0.27 + world_origin.z * 0.19;
	float gust = sin(TIME * sway_speed + phase) + 0.45 * sin(TIME * (sway_speed * 2.13) + phase * 1.7);
	// Stronger sway higher on each canopy tier; roots stay planted!
	float h_mask = clamp((VERTEX.y + 1.0) * 0.55, 0.0, 1.4);
	float flutter = sin(TIME * 4.8 + VERTEX.x * 3.1 + VERTEX.z * 2.7 + phase) * flutter_amp * h_mask;
	VERTEX.x += (gust * sway_strength * h_mask) + flutter;
	VERTEX.z += (gust * sway_strength * 0.55 * h_mask) - flutter * 0.6;
}

void fragment() {
	ALBEDO = albedo_color.rgb;
	ROUGHNESS = roughness_val;
	METALLIC = 0.0;
}
"""

static var _shared_shader: Shader = null

static func make_foliage_material(color: Color, strength: float = 0.14, speed: float = 1.35, flutter: float = 0.032) -> ShaderMaterial:
	if not _shared_shader:
		_shared_shader = Shader.new()
		_shared_shader.code = WIND_SHADER_CODE
	var mat := ShaderMaterial.new()
	mat.shader = _shared_shader
	mat.set_shader_parameter("albedo_color", color)
	mat.set_shader_parameter("sway_strength", strength)
	mat.set_shader_parameter("sway_speed", speed)
	mat.set_shader_parameter("flutter_amp", flutter)
	return mat
