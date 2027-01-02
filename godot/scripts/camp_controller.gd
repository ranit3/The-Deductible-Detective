extends Node3D
class_name CampController

## SILVERPINE LAKESIDE CAMPING AREA
## Restores full atmosphere & life at Pinecrest Pond Camp (x~15..28, z~64..84):
##  - Flickering campfire flames, warm flickering OmniLight3D, rising embers & soft smoke
##  - Tripod camp lantern warm glow
##  - Gently bobbing pond lily pads & glistening pond/river water polish
##  - Lush camp-ring pine trees, shrubs & granite boulders via MultiMeshInstance3D (only 3 draw calls!)

const FIRE_POS := Vector3(19.30, 1.05, 74.60)
const LANTERN_POS := Vector3(22.50, 2.48, 76.20)

var _flames: Array[Node3D] = []
var _flame_base_scale: Array[Vector3] = []
var _lily_pads: Array[Node3D] = []
var _lily_base_y: Array[float] = []
var _fire_light: OmniLight3D = null
var _lantern_light: OmniLight3D = null
var _t: float = 0.0

func setup(world_root: Node3D, flame_nodes: Array[MeshInstance3D], lily_nodes: Array[MeshInstance3D], water_nodes: Array[MeshInstance3D]) -> void:
	name = "SilverpineCampFX"
	for fm in flame_nodes:
		if fm:
			_flames.append(fm)
			_flame_base_scale.append(fm.scale)
	for lm in lily_nodes:
		if lm:
			_lily_pads.append(lm)
			_lily_base_y.append(lm.position.y)

	# Polish pond & river water surfaces for crisp reflections without heavy shaders
	for wm in water_nodes:
		if wm and wm.mesh and wm.mesh.get_surface_count() > 0:
			var wmat := StandardMaterial3D.new()
			wmat.albedo_color = Color(0.11, 0.34, 0.48, 0.80)
			wmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
			wmat.roughness = 0.08
			wmat.metallic = 0.38
			wmat.cull_mode = BaseMaterial3D.CULL_DISABLED
			wm.set_surface_override_material(0, wmat)

	# Warm flickering campfire light (no shadow map for Intel UHD 630 speed!)
	_fire_light = OmniLight3D.new()
	_fire_light.position = FIRE_POS + Vector3(0, 0.55, 0)
	_fire_light.light_color = Color(1.0, 0.58, 0.22)
	_fire_light.light_energy = 2.8
	_fire_light.omni_range = 13.5
	_fire_light.omni_attenuation = 1.4
	world_root.add_child(_fire_light)

	# Warm tripod lantern glow
	_lantern_light = OmniLight3D.new()
	_lantern_light.position = LANTERN_POS
	_lantern_light.light_color = Color(1.0, 0.78, 0.42)
	_lantern_light.light_energy = 1.65
	_lantern_light.omni_range = 7.5
	world_root.add_child(_lantern_light)

	_build_campfire_particles(world_root)
	_build_camp_foliage(world_root)

func _build_campfire_particles(parent: Node3D) -> void:
	# Rising glowing sparks/embers
	var embers := GPUParticles3D.new()
	embers.position = FIRE_POS + Vector3(0, 0.15, 0)
	embers.amount = 24
	embers.lifetime = 1.9
	var pm := ParticleProcessMaterial.new()
	pm.direction = Vector3(0, 1, 0)
	pm.spread = 22.0
	pm.initial_velocity_min = 0.65
	pm.initial_velocity_max = 1.55
	pm.gravity = Vector3(0, 0.18, 0)
	pm.scale_min = 0.6
	pm.scale_max = 1.2
	pm.color = Color(1.0, 0.70, 0.24, 0.95)
	embers.process_material = pm
	var sp := SphereMesh.new()
	sp.radius = 0.032
	sp.height = 0.064
	var smat := StandardMaterial3D.new()
	smat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	smat.albedo_color = Color(1.0, 0.76, 0.28)
	smat.emission_enabled = true
	smat.emission = Color(1.0, 0.55, 0.12)
	smat.emission_energy_multiplier = 2.6
	sp.material = smat
	embers.draw_pass_1 = sp
	parent.add_child(embers)

	# Soft rising woodsmoke wisps
	var smoke := GPUParticles3D.new()
	smoke.position = FIRE_POS + Vector3(0, 0.65, 0)
	smoke.amount = 14
	smoke.lifetime = 3.2
	var spm := ParticleProcessMaterial.new()
	spm.direction = Vector3(0.08, 1.0, 0.05)
	spm.spread = 18.0
	spm.initial_velocity_min = 0.55
	spm.initial_velocity_max = 1.05
	spm.gravity = Vector3(0.12, 0.22, 0.06)
	spm.scale_min = 0.55
	spm.scale_max = 1.65
	smoke.process_material = spm
	var s2 := SphereMesh.new()
	s2.radius = 0.18
	s2.height = 0.36
	var sm2 := StandardMaterial3D.new()
	sm2.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	sm2.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	sm2.albedo_color = Color(0.72, 0.74, 0.78, 0.22)
	s2.material = sm2
	smoke.draw_pass_1 = s2
	parent.add_child(smoke)

func _build_camp_foliage(parent: Node3D) -> void:
	# Exact perimeter ring framing Silverpine Camp & Pinecrest Pond (keeps clearing, bridge, dock & track clear!)
	var pine_spots: Array[Vector3] = [
		Vector3(30.2, 0.90, 66.5), Vector3(31.8, 1.05, 72.8), Vector3(30.5, 0.95, 79.4),
		Vector3(27.8, 1.02, 84.5), Vector3(22.4, 1.08, 85.2), Vector3(13.8, 1.00, 84.8),
		Vector3(0.2, 0.85, 83.2),  Vector3(-4.2, 0.78, 78.6), Vector3(-3.8, 0.72, 71.2),
		Vector3(1.5, 0.72, 66.8),  Vector3(6.8, 0.68, 65.5),  Vector3(26.5, 0.85, 63.8),
		Vector3(34.0, 1.15, 68.5), Vector3(34.2, 1.25, 76.8), Vector3(29.2, 1.12, 86.2),
		Vector3(18.0, 0.95, 60.8), Vector3(8.5, 0.62, 57.5),  Vector3(22.5, 0.72, 57.8),
	]
	var bush_spots: Array[Vector3] = [
		Vector3(26.8, 0.90, 70.0), Vector3(27.4, 0.92, 75.5), Vector3(23.8, 0.92, 81.8),
		Vector3(15.8, 0.90, 82.8), Vector3(11.6, 0.82, 81.6), Vector3(2.4, 0.68, 81.2),
		Vector3(-1.2, 0.68, 75.2), Vector3(1.8, 0.65, 71.2),  Vector3(8.6, 0.65, 69.8),
		Vector3(24.2, 0.88, 67.4), Vector3(13.4, 0.85, 67.8), Vector3(18.2, 0.88, 65.2),
		Vector3(26.2, 0.92, 80.6), Vector3(16.4, 0.88, 72.2),
	]
	var rock_spots: Array[Vector3] = [
		Vector3(27.8, 0.88, 72.2), Vector3(21.2, 0.88, 82.6), Vector3(3.2, 0.60, 79.8),
		Vector3(1.4, 0.60, 74.2),  Vector3(7.4, 0.60, 71.4),  Vector3(12.2, 0.68, 72.8),
		Vector3(24.8, 0.85, 66.2), Vector3(29.0, 0.90, 77.2),
	]

	# 1. Pine trunks (1 MultiMesh draw call)
	var trunk_mesh := CylinderMesh.new()
	trunk_mesh.top_radius = 0.14
	trunk_mesh.bottom_radius = 0.24
	trunk_mesh.height = 2.6
	trunk_mesh.radial_segments = 7
	var trunk_mat := StandardMaterial3D.new()
	trunk_mat.albedo_color = Color(0.32, 0.21, 0.13)
	trunk_mat.roughness = 0.94
	trunk_mesh.material = trunk_mat
	var mm_trunk := MultiMesh.new()
	mm_trunk.transform_format = MultiMesh.TRANSFORM_3D
	mm_trunk.mesh = trunk_mesh
	mm_trunk.instance_count = pine_spots.size()
	for i in range(pine_spots.size()):
		var sc := 0.82 + float(i % 5) * 0.14
		var p := pine_spots[i]
		mm_trunk.set_instance_transform(i, Transform3D(Basis.IDENTITY.scaled(Vector3(sc, sc, sc)), p + Vector3(0, 1.15 * sc, 0)))
	var mmi_t := MultiMeshInstance3D.new()
	mmi_t.multimesh = mm_trunk
	parent.add_child(mmi_t)

	# 2. Stacked pine needle tiers with progressive GPU wind sway (3 MultiMesh draw calls)
	var tier_defs := [[2.15, 2.5, 2.8, 0.08], [1.65, 2.3, 4.3, 0.13], [1.10, 2.1, 5.6, 0.19]]
	for td in tier_defs:
		var cone := CylinderMesh.new()
		cone.top_radius = 0.08
		cone.bottom_radius = float(td[0])
		cone.height = float(td[1])
		cone.radial_segments = 7
		cone.material = WindSway.make_foliage_material(Color(0.14, 0.34, 0.18), float(td[3]), 1.32, 0.032)
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.mesh = cone
		mm.instance_count = pine_spots.size()
		for i in range(pine_spots.size()):
			var sc := 0.82 + float(i % 5) * 0.14
			var yaw := float(i) * 0.9
			var b := Basis(Vector3.UP, yaw).scaled(Vector3(sc, sc, sc))
			mm.set_instance_transform(i, Transform3D(b, pine_spots[i] + Vector3(0, float(td[2]) * sc, 0)))
		var mmi := MultiMeshInstance3D.new()
		mmi.multimesh = mm
		parent.add_child(mmi)

	# 3. Low leafy bushes (1 MultiMesh draw call)
	var bush_mesh := SphereMesh.new()
	bush_mesh.radius = 0.62
	bush_mesh.height = 0.92
	bush_mesh.radial_segments = 8
	bush_mesh.rings = 5
	var bmat := WindSway.make_foliage_material(Color(0.19, 0.42, 0.20), 0.06, 1.7, 0.020)
	bush_mesh.material = bmat
	var mm_bush := MultiMesh.new()
	mm_bush.transform_format = MultiMesh.TRANSFORM_3D
	mm_bush.mesh = bush_mesh
	mm_bush.instance_count = bush_spots.size()
	for i in range(bush_spots.size()):
		var sc := 0.72 + float(i % 4) * 0.18
		mm_bush.set_instance_transform(i, Transform3D(Basis.IDENTITY.scaled(Vector3(sc * 1.25, sc * 0.85, sc)), bush_spots[i] + Vector3(0, 0.25 * sc, 0)))
	var mmi_b := MultiMeshInstance3D.new()
	mmi_b.multimesh = mm_bush
	parent.add_child(mmi_b)

	# 4. Granite shoreline boulders (1 MultiMesh draw call)
	var rock_mesh := SphereMesh.new()
	rock_mesh.radius = 0.55
	rock_mesh.height = 0.72
	rock_mesh.radial_segments = 7
	rock_mesh.rings = 4
	var rmat := StandardMaterial3D.new()
	rmat.albedo_color = Color(0.46, 0.49, 0.53)
	rmat.roughness = 0.93
	rock_mesh.material = rmat
	var mm_rock := MultiMesh.new()
	mm_rock.transform_format = MultiMesh.TRANSFORM_3D
	mm_rock.mesh = rock_mesh
	mm_rock.instance_count = rock_spots.size()
	for i in range(rock_spots.size()):
		var sc := 0.7 + float(i % 3) * 0.35
		var b := Basis(Vector3.UP, float(i) * 1.2).scaled(Vector3(sc * 1.35, sc * 0.65, sc))
		mm_rock.set_instance_transform(i, Transform3D(b, rock_spots[i] + Vector3(0, 0.14 * sc, 0)))
	var mmi_r := MultiMeshInstance3D.new()
	mmi_r.multimesh = mm_rock
	parent.add_child(mmi_r)

func _process(delta: float) -> void:
	_t += minf(delta, 0.05)

	# Organic campfire flame flicker
	for i in range(_flames.size()):
		var fm := _flames[i]
		if is_instance_valid(fm):
			var bs := _flame_base_scale[i]
			var pulse := 1.0 + sin(_t * (9.5 + float(i) * 2.7)) * 0.12 + cos(_t * 17.3 + float(i)) * 0.06
			fm.scale = Vector3(bs.x * (0.94 + 0.06 * pulse), bs.y * pulse, bs.z * (0.94 + 0.06 * pulse))

	# Warm crackling campfire light flicker
	if _fire_light:
		_fire_light.light_energy = 2.6 + sin(_t * 8.4) * 0.45 + cos(_t * 15.1) * 0.25
	if _lantern_light:
		_lantern_light.light_energy = 1.6 + sin(_t * 3.1) * 0.12

	# Gentle lily pad bobbing on Pinecrest Pond
	for i in range(_lily_pads.size()):
		var lp := _lily_pads[i]
		if is_instance_valid(lp):
			lp.position.y = _lily_base_y[i] + sin(_t * 1.45 + float(i) * 0.9) * 0.022
