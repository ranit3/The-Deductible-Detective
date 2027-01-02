extends Node3D
class_name WorldParticles

## AMBIENT GPU PARTICLE EFFECTS (Intel UHD 630–friendly low counts, unshaded spheres)
##  - Corner Bite Cafe pizza oven rising steam
##  - Hawthorne Residence chimney smoke wisp
##  - Silverpine Camp & Pond golden fireflies / sunlit pollen
##  - Subtle ambient air motes drifting gently around the player

var _motes: GPUParticles3D

func _ready() -> void:
	name = "WorldParticles"
	_spawn_steam(Vector3(-19.75, 1.92, -18.80), 12, 2.4, 0.16, Color(0.92, 0.94, 0.96, 0.24), 0.75)
	_spawn_steam(Vector3(-11.20, 6.95, -18.00), 10, 3.8, 0.26, Color(0.76, 0.78, 0.82, 0.18), 0.95)
	_spawn_fireflies(Vector3(16.0, 2.2, 75.5))
	_motes = _spawn_air_motes()

func follow(pos: Vector3) -> void:
	if _motes:
		_motes.global_position = pos + Vector3(0, 2.2, 0)

func _spawn_steam(pos: Vector3, amt: int, life: float, rad: float, col: Color, vel_up: float) -> GPUParticles3D:
	var p := GPUParticles3D.new()
	p.position = pos
	p.amount = amt
	p.lifetime = life
	p.visibility_range_end = 120.0
	var pm := ParticleProcessMaterial.new()
	pm.direction = Vector3(0.18, 1.0, 0.12)
	pm.spread = 18.0
	pm.initial_velocity_min = vel_up * 0.65
	pm.initial_velocity_max = vel_up * 1.15
	pm.gravity = Vector3(0.15, 0.18, 0.08)
	pm.scale_min = 0.55
	pm.scale_max = 1.65
	p.process_material = pm

	var sph := SphereMesh.new()
	sph.radius = rad
	sph.height = rad * 2.0
	sph.radial_segments = 6
	sph.rings = 4
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.albedo_color = col
	sph.material = mat
	p.draw_pass_1 = sph
	add_child(p)
	return p

func _spawn_fireflies(pos: Vector3) -> void:
	var p := GPUParticles3D.new()
	p.position = pos
	p.amount = 20
	p.lifetime = 4.2
	p.visibility_range_end = 110.0
	var pm := ParticleProcessMaterial.new()
	pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_BOX
	pm.emission_box_extents = Vector3(12.0, 1.8, 9.0)
	pm.direction = Vector3(0.0, 0.2, 0.0)
	pm.spread = 180.0
	pm.initial_velocity_min = 0.18
	pm.initial_velocity_max = 0.45
	pm.gravity = Vector3(0.0, 0.03, 0.0)
	pm.scale_min = 0.6
	pm.scale_max = 1.3
	p.process_material = pm

	var sph := SphereMesh.new()
	sph.radius = 0.045
	sph.height = 0.09
	sph.radial_segments = 5
	sph.rings = 3
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.albedo_color = Color(1.0, 0.88, 0.40)
	mat.emission_enabled = true
	mat.emission = Color(1.0, 0.78, 0.22)
	mat.emission_energy_multiplier = 2.4
	sph.material = mat
	p.draw_pass_1 = sph
	add_child(p)

func _spawn_air_motes() -> GPUParticles3D:
	var p := GPUParticles3D.new()
	p.amount = 22
	p.lifetime = 4.8
	var pm := ParticleProcessMaterial.new()
	pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_BOX
	pm.emission_box_extents = Vector3(10.0, 3.8, 10.0)
	pm.direction = Vector3(0.3, 0.05, 0.1)
	pm.spread = 180.0
	pm.initial_velocity_min = 0.12
	pm.initial_velocity_max = 0.35
	pm.gravity = Vector3(0.0, -0.02, 0.0)
	pm.scale_min = 0.5
	pm.scale_max = 1.1
	p.process_material = pm

	var sph := SphereMesh.new()
	sph.radius = 0.022
	sph.height = 0.044
	sph.radial_segments = 4
	sph.rings = 2
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.albedo_color = Color(1.0, 0.96, 0.82, 0.34)
	sph.material = mat
	p.draw_pass_1 = sph
	add_child(p)
	return p
