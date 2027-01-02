extends Node3D
class_name TrainController

## 3-CAR ARTICULATED COMMUTER TRAIN ("SILVERPINE EXPRESS")
## Follows the exact 30-point RAIL_CONTROL_POINTS loop from Three.js RailNetwork.ts,
## smoothly brakes into all 3 stations, dwells 8 seconds, slides doors open if present,
## and lets the player board/exit with [E] for a scenic panoramic ride!

const RAIL_CONTROL_POINTS: Array[Vector3] = [
	# Station 1: Auto Gallery Central (beside showroom & South Bay Crossing)
	Vector3(-4.0, 0.26, -70.0),
	Vector3(18.0, 0.26, -70.0),
	Vector3(40.0, 0.26, -70.0),
	# Curve into Southeast Ridge Tunnel #1
	Vector3(56.0, 0.45, -67.0),
	Vector3(70.0, 0.85, -56.0),
	Vector3(76.0, 1.25, -40.0),
	Vector3(70.0, 1.48, -22.0),
	# Open valley track past East Riverside
	Vector3(62.0, 1.45, -4.0),
	Vector3(58.0, 1.38, 12.0),
	# Oakridge East Crossing
	Vector3(57.0, 1.28, 24.2),
	# River bridge across Silverpine River
	Vector3(59.0, 1.55, 42.0),
	Vector3(59.0, 1.72, 56.0),
	# Silverpine Knoll Tunnel #2
	Vector3(51.0, 1.88, 72.0),
	Vector3(41.0, 2.00, 84.0),
	Vector3(28.0, 2.08, 91.0),
	# Station 3: Silverpine Pond Halt
	Vector3(16.0, 2.10, 92.0),
	Vector3(6.0, 2.10, 92.0),
	Vector3(-14.0, 2.10, 92.0),
	# Grand sweeping Western Express arc
	Vector3(-48.0, 2.08, 90.0),
	Vector3(-86.0, 1.85, 82.0),
	Vector3(-114.0, 1.20, 62.0),
	Vector3(-124.0, 0.50, 34.0),
	# Station 2: Westside Central
	Vector3(-124.0, 0.28, 10.0),
	Vector3(-124.0, 0.28, -6.5),
	Vector3(-124.0, 0.28, -24.0),
	# Wide South-West return curve
	Vector3(-120.0, 0.26, -50.0),
	Vector3(-102.0, 0.26, -72.0),
	Vector3(-72.0, 0.26, -80.0),
	Vector3(-40.0, 0.26, -78.0),
	Vector3(-18.0, 0.26, -72.0),
]

const STATION_DEFS: Array[Dictionary] = [
	{"id": "rail_station_showroom", "name": "AUTO GALLERY CENTRAL", "target": Vector3(12.4, 0.26, -70.0), "side": 1.0},
	{"id": "rail_station_west", "name": "WESTSIDE CENTRAL", "target": Vector3(-124.0, 0.28, -6.5), "side": 1.0},
	{"id": "rail_station_pond", "name": "SILVERPINE POND HALT", "target": Vector3(6.0, 2.10, 92.0), "side": 1.0},
]

const CAR_OFFSETS: Array[float] = [9.8, 0.0, -9.8]
const MAX_SPEED: float = 11.2 # ~40 km/h
const ACCEL_RATE: float = 2.6
const BRAKE_RATE: float = 3.1
const DWELL_DURATION: float = 8.0

var distance: float = 0.0
var speed: float = 0.0
var state: String = "dwelling" # "cruising", "braking", "dwelling"
var dwell_timer: float = DWELL_DURATION
var stop_cooldown: float = 0.0
var total_length: float = 1.0
var is_player_aboard: bool = false

var _samples: Array[Dictionary] = []
var _stations: Array[Dictionary] = []
var _active_station: Dictionary = {}
var _next_station_idx: int = 1
var _cars: Array[Node3D] = []
var _gangways: Array[Node3D] = []
var _ride_pose: Dictionary = {
	"position": Vector3.ZERO,
	"forward": Vector3(1, 0, 0),
	"right": Vector3(0, 0, 1),
	"up": Vector3.UP,
}

func _ready() -> void:
	name = "SilverpineExpressTrain"
	_build_track_samples()
	_resolve_stations()
	_load_train_model()

	# Start parked cleanly at AUTO GALLERY CENTRAL right beside the showroom!
	if _stations.size() > 0:
		distance = float(_stations[0].dist)
		_active_station = _stations[0]
		_next_station_idx = 1 % _stations.size()
		state = "dwelling"
		dwell_timer = DWELL_DURATION
	_apply_consist_transforms()

func _build_track_samples() -> void:
	var n := RAIL_CONTROL_POINTS.size()
	var sub_steps := 14
	var raw_pts: Array[Vector3] = []
	for i in range(n):
		var p0 := RAIL_CONTROL_POINTS[(i - 1 + n) % n]
		var p1 := RAIL_CONTROL_POINTS[i]
		var p2 := RAIL_CONTROL_POINTS[(i + 1) % n]
		var p3 := RAIL_CONTROL_POINTS[(i + 2) % n]
		for s in range(sub_steps):
			var t := float(s) / float(sub_steps)
			raw_pts.append(_catmull_rom(p0, p1, p2, p3, t, 0.42))

	var accum := 0.0
	var count := raw_pts.size()
	for i in range(count):
		var p := raw_pts[i]
		var p_prev := raw_pts[(i - 1 + count) % count]
		var p_next := raw_pts[(i + 1) % count]
		if i > 0:
			accum += p_prev.distance_to(p)
		var tan := (p_next - p_prev).normalized()
		var right := Vector3(-tan.z, 0.0, tan.x).normalized()
		_samples.append({"pos": p, "tan": tan, "right": right, "dist": accum})
	total_length = accum + raw_pts[count - 1].distance_to(raw_pts[0])

func _catmull_rom(p0: Vector3, p1: Vector3, p2: Vector3, p3: Vector3, t: float, alpha_t: float) -> Vector3:
	# Smooth closed centripetal-like spline matching Three.js CatmullRomCurve3(tension=0.42)
	var t2 := t * t
	var t3 := t2 * t
	var m1 := (p2 - p0) * (0.5 * (1.0 - alpha_t * 0.16))
	var m2 := (p3 - p1) * (0.5 * (1.0 - alpha_t * 0.16))
	var h00 := 2.0 * t3 - 3.0 * t2 + 1.0
	var h10 := t3 - 2.0 * t2 + t
	var h01 := -2.0 * t3 + 3.0 * t2
	var h11 := t3 - t2
	return p1 * h00 + m1 * h10 + p2 * h01 + m2 * h11

func _sample_at(d: float) -> Dictionary:
	var count := _samples.size()
	if count == 0:
		return {"pos": Vector3.ZERO, "tan": Vector3(1, 0, 0), "right": Vector3(0, 0, 1)}
	var wd := fposmod(d, total_length)
	# Binary search on monotonic cumulative distance
	var lo := 0
	var hi := count - 1
	while lo < hi:
		var mid := (lo + hi + 1) >> 1
		if float(_samples[mid].dist) <= wd:
			lo = mid
		else:
			hi = mid - 1
	var s0 := _samples[lo]
	var s1 := _samples[(lo + 1) % count]
	var d0 := float(s0.dist)
	var d1 := float(s1.dist) if lo + 1 < count else total_length
	var span := maxf(0.001, d1 - d0)
	var t := clampf((wd - d0) / span, 0.0, 1.0)
	var pos: Vector3 = (s0.pos as Vector3).lerp(s1.pos as Vector3, t)
	var tan: Vector3 = (s0.tan as Vector3).lerp(s1.tan as Vector3, t).normalized()
	var right := Vector3(-tan.z, 0.0, tan.x).normalized()
	return {"pos": pos, "tan": tan, "right": right}

func _resolve_stations() -> void:
	for sd in STATION_DEFS:
		var target: Vector3 = sd.target
		var best_d := 0.0
		var best_err := 99999.0
		var best_s := _samples[0]
		for s in _samples:
			var sp: Vector3 = s.pos
			var err := Vector2(sp.x - target.x, sp.z - target.z).length()
			if err < best_err:
				best_err = err
				best_d = float(s.dist)
				best_s = s
		_stations.append({
			"id": sd.id,
			"name": sd.name,
			"dist": best_d,
			"pos": best_s.pos,
			"tan": best_s.tan,
			"side": float(sd.side),
		})
	_stations.sort_custom(func(a, b): return float(a.dist) < float(b.dist))

func _load_train_model() -> void:
	if not ResourceLoader.exists("res://assets/models/train.glb"):
		return
	var sc: PackedScene = load("res://assets/models/train.glb")
	if not sc:
		return
	var root := sc.instantiate()
	add_child(root)

	# Extract the 3 articulated car rigs & 2 gangway bellows; recenter each onto a clean Node3D pivot
	var lead: Node3D = null
	var coach: Node3D = null
	var tail: Node3D = null
	var found_gangways: Array[Node3D] = []

	var stack: Array[Node] = [root]
	while stack.size() > 0:
		var n: Node = stack.pop_back()
		if n is Node3D:
			var nm := String(n.name)
			if nm == "TrainCar_lead_01":
				lead = n as Node3D
			elif nm == "TrainCar_coach_02":
				coach = n as Node3D
			elif nm == "TrainCar_tail_03":
				tail = n as Node3D
			elif nm.begins_with("TrainGangwayBellows"):
				found_gangways.append(n as Node3D)
		for ch in n.get_children():
			stack.append(ch)

	# Reparent each car cleanly directly under TrainController with zero double-offset transform
	for car_node in [lead, coach, tail]:
		if car_node:
			if car_node.get_parent() != self:
				car_node.get_parent().remove_child(car_node)
				add_child(car_node)
			car_node.transform = Transform3D.IDENTITY
			_cars.append(car_node)

	for gw in found_gangways:
		if gw.get_parent() != self:
			gw.get_parent().remove_child(gw)
			add_child(gw)
		gw.transform = Transform3D.IDENTITY
		_gangways.append(gw)

	# Free empty wrapper shell
	if root.get_parent() == self and root.get_child_count() == 0:
		root.queue_free()

func _process(delta: float) -> void:
	if _cars.size() == 0 or _samples.size() == 0:
		return
	var dt := minf(delta, 0.05)
	stop_cooldown = maxf(0.0, stop_cooldown - dt)

	if _stations.size() > 0:
		if state == "dwelling":
			speed = 0.0
			dwell_timer = maxf(0.0, dwell_timer - dt)
			if dwell_timer <= 0.0:
				state = "cruising"
				stop_cooldown = 8.0
				_active_station = {}
		else:
			var next_st := _stations[_next_station_idx]
			var dist_to_next := float(next_st.dist) - distance
			while dist_to_next < 0.0:
				dist_to_next += total_length
			var stop_dist := (speed * speed) / (2.0 * BRAKE_RATE)
			if stop_cooldown <= 0.0 and dist_to_next <= maxf(1.2, stop_dist + 2.5):
				state = "braking"
				var decel := maxf(0.8, (speed * speed) / (2.0 * maxf(0.25, dist_to_next))) if dist_to_next > 0.35 else BRAKE_RATE * 2.5
				speed = maxf(0.0, speed - decel * dt)
				if dist_to_next <= 0.45 or speed <= 0.12:
					distance = float(next_st.dist)
					speed = 0.0
					state = "dwelling"
					dwell_timer = DWELL_DURATION
					_active_station = next_st
					_next_station_idx = (_next_station_idx + 1) % _stations.size()
			else:
				state = "cruising"
				speed = minf(MAX_SPEED, speed + ACCEL_RATE * dt)

	distance = fposmod(distance + speed * dt, total_length)
	_apply_consist_transforms()

func _apply_consist_transforms() -> void:
	for i in range(_cars.size()):
		var car := _cars[i]
		var off := CAR_OFFSETS[i] if i < CAR_OFFSETS.size() else 0.0
		var s := _sample_at(distance + off)
		var tan: Vector3 = s.tan
		var local_right := Vector3.UP.cross(tan).normalized()
		var local_up := tan.cross(local_right).normalized()
		# Align car local +Z forward along track tangent (matches train.glb orientation!)
		car.transform = Transform3D(Basis(local_right, local_up, tan), s.pos)

		if i == 1:
			_ride_pose["forward"] = tan
			_ride_pose["right"] = local_right
			_ride_pose["up"] = local_up
			_ride_pose["position"] = (s.pos as Vector3) + local_right * -0.72 + local_up * 1.48 + tan * 0.45

	# Center both articulated rubber gangway bellows midway between adjacent cars
	for i in range(mini(2, _gangways.size())):
		if i + 1 >= _cars.size():
			break
		var a := _cars[i].position
		var b := _cars[i + 1].position
		var mid := (a + b) * 0.5
		var fwd := (a - b).normalized()
		var local_right := Vector3.UP.cross(fwd).normalized()
		var local_up := fwd.cross(local_right).normalized()
		_gangways[i].transform = Transform3D(Basis(local_right, local_up, fwd), mid)

func get_boarding_info(player_pos: Vector3) -> Dictionary:
	if is_player_aboard or state != "dwelling" or _active_station.is_empty():
		return {}
	for car in _cars:
		var dx := player_pos.x - car.global_position.x
		var dz := player_pos.z - car.global_position.z
		var dy := absf(player_pos.y - (car.global_position.y + 0.72))
		if dx * dx + dz * dz <= 6.8 * 6.8 and dy <= 2.4:
			var next_name := String(_stations[_next_station_idx].name) if _stations.size() > 0 else "LOOP LINE"
			return {
				"station_name": String(_active_station.name),
				"next_station": next_name,
				"dwell_remaining": dwell_timer,
			}
	return {}

func board() -> bool:
	if is_player_aboard or state != "dwelling" or _active_station.is_empty():
		return false
	is_player_aboard = true
	return true

func try_exit() -> Dictionary:
	if not is_player_aboard or state != "dwelling" or _active_station.is_empty():
		return {}
	var st := _active_station
	var tan: Vector3 = st.tan
	var rx := -tan.z
	var rz := tan.x
	var side := float(st.side)
	var sp: Vector3 = st.pos
	is_player_aboard = false
	return {
		"position": Vector3(sp.x + rx * side * 3.15, sp.y + 0.75, sp.z + rz * side * 3.15),
		"station_name": String(st.name),
	}

func get_ride_pose() -> Dictionary:
	var next_name := String(_stations[_next_station_idx].name) if _stations.size() > 0 else "LOOP LINE"
	return {
		"position": _ride_pose.position,
		"forward": _ride_pose.forward,
		"right": _ride_pose.right,
		"up": _ride_pose.up,
		"speed_kmh": int(speed * 3.6),
		"state": state,
		"station_name": String(_active_station.get("name", "")),
		"next_station": next_name,
		"dwell_remaining": dwell_timer,
	}

func push_out_player(player: CharacterBody3D) -> void:
	if is_player_aboard:
		return
	var min_dist := 1.65
	for i in range(_cars.size()):
		var car := _cars[i]
		var dx := player.global_position.x - car.global_position.x
		var dz := player.global_position.z - car.global_position.z
		if absf(player.global_position.y - car.global_position.y) > 3.2:
			continue
		if dx * dx + dz * dz > 26.0:
			continue
		var s := _sample_at(distance + (CAR_OFFSETS[i] if i < CAR_OFFSETS.size() else 0.0))
		var tan: Vector3 = s.tan
		var right: Vector3 = s.right
		var local_z := dx * tan.x + dz * tan.z
		var local_x := dx * right.x + dz * right.z
		if absf(local_z) < 4.7 and absf(local_x) < min_dist:
			var sgn := 1.0 if local_x >= 0.0 else -1.0
			var push := min_dist - absf(local_x)
			player.global_position.x += right.x * sgn * push
			player.global_position.z += right.z * sgn * push
