extends Node3D
class_name BakedAOLighting

## GL-COMPATIBILITY BAKED AO & INTERIOR BOUNCE LIGHTING
## True Vulkan LightmapGI requires Forward+ + authored UV2 lightmap unwraps and freezes
## one static time-of-day. This layer delivers the rich grounded GI look on Intel UHD 630
## while keeping live DAY / GOLDEN HOUR / OVERCAST / NIGHT switching 100% intact:
##   1. Pre-baked soft radial/box Ambient Occlusion contact-shadow pads under all major buildings
##   2. Warm shadow-free bounce-fill OmniLight3Ds inside Cafe, Showroom, Garage & House interiors

const BUILDING_AO_PADS := [
	{"name": "HarborTower",     "pos": Vector3(-34.5, 0.03, -59.0), "size": Vector2(27.0, 18.0), "alpha": 0.44},
	{"name": "AutoGallery",     "pos": Vector3(-5.0, 0.03, -57.3),  "size": Vector2(22.5, 14.5), "alpha": 0.36},
	{"name": "HawthorneHouse",  "pos": Vector3(-9.0, 0.03, -17.8),  "size": Vector2(11.5, 10.5), "alpha": 0.38},
	{"name": "ApexGarage",      "pos": Vector3(0.5, 0.03, -18.5),   "size": Vector2(10.5, 10.0), "alpha": 0.36},
	{"name": "CornerBiteCafe",  "pos": Vector3(-20.8, 0.03, -19.0), "size": Vector2(7.5, 9.0),   "alpha": 0.34},
	{"name": "Bakery",          "pos": Vector3(-12.5, 0.03, 6.8),   "size": Vector2(15.0, 12.0), "alpha": 0.36},
	{"name": "StationShowroom", "pos": Vector3(12.4, 0.28, -64.5),  "size": Vector2(12.0, 6.5),  "alpha": 0.32},
	{"name": "StationWest",     "pos": Vector3(-118.5, 0.30, -6.5), "size": Vector2(6.5, 12.0),  "alpha": 0.32},
]

const INTERIOR_LIGHTS := [
	{"name": "CafeWarmBounce",     "pos": Vector3(-21.2, 2.35, -18.9), "color": Color(1.0, 0.80, 0.54), "range": 9.0,  "day": 0.75, "night": 2.6},
	{"name": "ShowroomGI1",        "pos": Vector3(-8.5, 3.6, -57.0),   "color": Color(0.92, 0.96, 1.0), "range": 14.0, "day": 1.05, "night": 2.8},
	{"name": "ShowroomGI2",        "pos": Vector3(-1.5, 3.6, -57.0),   "color": Color(0.92, 0.96, 1.0), "range": 14.0, "day": 1.05, "night": 2.8},
	{"name": "GarageBayBounce",    "pos": Vector3(0.5, 3.1, -18.5),    "color": Color(0.86, 0.93, 1.0), "range": 11.0, "day": 0.85, "night": 2.4},
	{"name": "HouseLivingBounce",  "pos": Vector3(-9.0, 2.4, -16.8),   "color": Color(1.0, 0.86, 0.66), "range": 8.5,  "day": 0.65, "night": 2.3},
	{"name": "HouseBedroomBounce", "pos": Vector3(-10.5, 5.1, -17.8),  "color": Color(1.0, 0.84, 0.64), "range": 7.5,  "day": 0.50, "night": 1.9},
	{"name": "HarborLobbyBounce",  "pos": Vector3(-34.5, 3.2, -52.0),  "color": Color(0.96, 0.92, 0.84),"range": 12.0, "day": 0.70, "night": 2.5},
	{"name": "BakeryWarmBounce",   "pos": Vector3(-12.5, 2.8, 6.2),    "color": Color(1.0, 0.84, 0.62), "range": 10.0, "day": 0.65, "night": 2.2},
]

var _ao_tex: ImageTexture
var _lights: Array[Dictionary] = []

func _ready() -> void:
	name = "BakedAOLighting"
	_ao_tex = _bake_soft_ao_texture()
	_build_ao_pads()
	_build_interior_bounce_lights()
	set_sky_mode("day")

func _bake_soft_ao_texture() -> ImageTexture:
	# Smooth rounded-box ambient occlusion falloff texture baked once at startup
	var img := Image.create(64, 64, false, Image.FORMAT_RGBA8)
	for py in range(64):
		for px in range(64):
			var u := absf((float(px) - 31.5) / 31.5)
			var v := absf((float(py) - 31.5) / 31.5)
			var d := maxf(u, v) * 0.78 + sqrt(u * u + v * v) * 0.22
			var a := 1.0 - smoothstep(0.42, 1.0, d)
			img.set_pixel(px, py, Color(0.02, 0.03, 0.06, a))
	return ImageTexture.create_from_image(img)

func _build_ao_pads() -> void:
	for p in BUILDING_AO_PADS:
		var sz: Vector2 = p.size
		var quad := QuadMesh.new()
		quad.size = sz
		quad.orientation = PlaneMesh.FACE_Y
		var mat := StandardMaterial3D.new()
		mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		mat.albedo_texture = _ao_tex
		mat.albedo_color = Color(1.0, 1.0, 1.0, float(p.alpha))
		mat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
		quad.material = mat
		var mi := MeshInstance3D.new()
		mi.name = "AO_" + String(p.name)
		mi.mesh = quad
		mi.position = p.pos
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(mi)

func _build_interior_bounce_lights() -> void:
	for l in INTERIOR_LIGHTS:
		var ol := OmniLight3D.new()
		ol.name = String(l.name)
		ol.position = l.pos
		ol.light_color = l.color
		ol.omni_range = float(l.range)
		ol.omni_attenuation = 1.35
		ol.shadow_enabled = false # shadow-free baked-GI style fill!
		ol.light_energy = float(l.day)
		add_child(ol)
		_lights.append({"node": ol, "day": float(l.day), "night": float(l.night)})

func set_sky_mode(mode: String) -> void:
	var blend := 0.0
	if mode == "night":
		blend = 1.0
	elif mode == "golden":
		blend = 0.55
	elif mode == "overcast":
		blend = 0.35
	for entry in _lights:
		var ol: OmniLight3D = entry.node
		if is_instance_valid(ol):
			ol.light_energy = lerpf(float(entry.day), float(entry.night), blend)
