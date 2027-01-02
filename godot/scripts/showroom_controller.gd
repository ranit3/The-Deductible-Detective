extends Node3D
class_name ShowroomController

## AUTO GALLERY MOTORS — LUXURY GLASS CAR DEALERSHIP
## Restores full showroom logic in Godot 4.8:
##  - All 6 display-locked showroom vehicles on their exact plinths/floor positions
##  - Smoothly rotating hero elevated turntable (LED spokes + 1991 Honda NSX together)
##  - Roof & skylight cutaway when the player walks inside
##  - Interactive Reception Desk [E] catalog to spawn fresh unlocked cars on South Bay Drive!

const BOUNDS := {
	"min_x": -14.0,
	"max_x": 4.0,
	"min_z": -62.4,
	"max_z": -52.2,
	"floor_y": 0.14,
	"turntable_x": -5.0,
	"turntable_z": -56.9,
	"turntable_top_y": 0.28,
}

const DESK_INTERACT_POS := Vector3(-5.0, 0.14, -59.95)
const ROAD_SPAWN_POS := Vector3(-5.0, 0.22, -44.2)
const ROAD_SPAWN_YAW := PI * 0.5 # Facing East straight down South Bay Drive

const CATALOG: Array[Dictionary] = [
	{
		"id": "nsx_red",
		"name": "1991 Honda NSX (NA1)",
		"model": "res://assets/models/cars/honda_nsx.glb",
		"price": "$98,500",
		"speed": "117 km/h",
		"color": Color(0.86, 0.15, 0.15),
		"metallic": 0.28,
		"features": "Mid-Engine V6 • Flagship Coupe",
		"display_pos": Vector3(-5.0, 0.28, -56.9),
		"display_yaw": 0.42,
		"is_hero": true,
	},
	{
		"id": "porsche_930",
		"name": "Porsche 930 Turbo",
		"model": "res://assets/models/cars/porsche_930.glb",
		"price": "$124,000",
		"speed": "132 km/h",
		"color": Color(0.78, 0.11, 0.13),
		"metallic": 0.30,
		"features": "Doors • Frunk • Whale-Tail Turbo",
		"display_pos": Vector3(-10.9, 0.14, -55.4),
		"display_yaw": 0.24,
	},
	{
		"id": "sedan_silver",
		"name": "Mercedes W210 Silver Sedan",
		"model": "res://assets/models/cars/executive_sedan.glb",
		"price": "$38,900",
		"speed": "92 km/h",
		"color": Color(0.76, 0.79, 0.84),
		"metallic": 0.52,
		"features": "4 Doors • Hood • Trunk • V6",
		"display_pos": Vector3(-10.8, 0.14, -59.1),
		"display_yaw": 0.85,
	},
	{
		"id": "mini_sage",
		"name": "British Sage Mini Cooper S",
		"model": "res://assets/models/cars/mini_cooper.glb",
		"price": "$34,500",
		"speed": "94 km/h",
		"color": Color(0.30, 0.49, 0.35),
		"metallic": 0.28,
		"features": "Doors • Clamshell Hood • Nimble",
		"display_pos": Vector3(0.9, 0.14, -58.8),
		"display_yaw": -0.45,
	},
	{
		"id": "civic_yellow",
		"name": "Honda Civic EK9 Type R",
		"model": "res://assets/models/cars/civic_ek9.glb",
		"price": "$28,400",
		"speed": "104 km/h",
		"color": Color(0.92, 0.72, 0.08),
		"metallic": 0.20,
		"features": "Doors • Hood • Tailgate • VTEC",
		"display_pos": Vector3(-1.1, 0.14, -54.0),
		"display_yaw": -0.32,
	},
	{
		"id": "bike_h2r",
		"name": "Kawasaki Ninja H2R",
		"model": "res://assets/models/cars/kawasaki_h2r.glb",
		"price": "$54,000",
		"speed": "135 km/h",
		"color": Color(0.10, 0.64, 0.29),
		"metallic": 0.45,
		"features": "Supercharged • Hyperbike Display",
		"display_pos": Vector3(1.5, 0.26, -54.4),
		"display_yaw": -0.62,
	},
]

var display_cars: Array[CarController] = []
var hero_car: CarController = null
var turntable_pivot: Node3D = null
var roof_nodes: Array[Node3D] = []
var is_cutaway: bool = false

func setup(world_root: Node3D, turntable_meshes: Array[MeshInstance3D], showroom_roof_nodes: Array[Node3D]) -> void:
	name = "AutoGalleryShowroom"
	roof_nodes = showroom_roof_nodes

	# Create rotating pivot centered on the elevated hero turntable
	turntable_pivot = Node3D.new()
	turntable_pivot.name = "HeroTurntablePivot"
	turntable_pivot.position = Vector3(BOUNDS.turntable_x, 0.0, BOUNDS.turntable_z)
	world_root.add_child(turntable_pivot)

	for mi in turntable_meshes:
		if mi and mi.get_parent():
			var wt := mi.global_transform
			mi.get_parent().remove_child(mi)
			turntable_pivot.add_child(mi)
			mi.global_transform = wt

	# Spawn all 6 display-locked showroom vehicles!
	for spec in CATALOG:
		if not ResourceLoader.exists(String(spec.model)):
			continue
		var car := CarController.new()
		car.display_name = String(spec.name) + " (Display)"
		car.model_path = String(spec.model)
		car.paint_color = spec.color
		car.paint_metallic = float(spec.metallic)
		car.is_display_locked = true
		car.position = spec.display_pos
		car.rotation.y = float(spec.display_yaw)
		world_root.add_child(car)
		display_cars.append(car)
		if spec.get("is_hero", false):
			hero_car = car

func _process(delta: float) -> void:
	var dt := minf(delta, 0.05)
	var step := 0.24 * dt # ~26 seconds per graceful 360° showcase revolution
	if turntable_pivot:
		turntable_pivot.rotation.y += step
	if hero_car:
		hero_car.rotation.y += step

func is_player_inside(player_pos: Vector3) -> bool:
	return (
		player_pos.x >= float(BOUNDS.min_x) and player_pos.x <= float(BOUNDS.max_x)
		and player_pos.z >= float(BOUNDS.min_z) and player_pos.z <= float(BOUNDS.max_z)
		and absf(player_pos.y - float(BOUNDS.floor_y)) < 4.0
	)

func update_cutaway(player_pos: Vector3) -> void:
	var inside := is_player_inside(player_pos)
	if inside == is_cutaway:
		return
	is_cutaway = inside
	for rn in roof_nodes:
		if is_instance_valid(rn):
			rn.visible = not is_cutaway

func is_near_reception_desk(player_pos: Vector3) -> bool:
	if absf(player_pos.y - float(BOUNDS.floor_y)) > 1.8:
		return false
	return Vector2(player_pos.x - DESK_INTERACT_POS.x, player_pos.z - DESK_INTERACT_POS.z).length() <= 2.6

func find_nearest_display_car(player_pos: Vector3) -> CarController:
	var best: CarController = null
	var best_d := 3.6
	for c in display_cars:
		if absf(player_pos.y - c.global_position.y) > 1.8:
			continue
		var d := player_pos.distance_to(c.global_position)
		if d < best_d:
			best_d = d
			best = c
	return best

func spawn_purchased_vehicle(world_root: Node3D, index: int) -> CarController:
	if index < 0 or index >= CATALOG.size():
		return null
	var spec := CATALOG[index]
	if not ResourceLoader.exists(String(spec.model)):
		return null
	var car := CarController.new()
	car.display_name = String(spec.name)
	car.model_path = String(spec.model)
	car.paint_color = spec.color
	car.paint_metallic = float(spec.metallic)
	car.is_display_locked = false
	car.position = ROAD_SPAWN_POS
	car.rotation.y = ROAD_SPAWN_YAW
	world_root.add_child(car)
	return car
