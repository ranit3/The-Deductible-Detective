extends RefCounted
class_name WorldInteractions

## Exact seat, barstool, patio chair, sofa, dining chair, and bed coordinates
## mirrored directly from StreetCafe.ts & HawthorneHouse.ts!

static func get_all_seats() -> Array[Dictionary]:
	var seats: Array[Dictionary] = []

	# === CORNER BITE CAFE (PLOT 01: kx=-20.85, kw=3.70, kz=-19.05, floorY=0.10, deckY=0.16) ===
	var cafe_stool_x := -20.85 - 3.70 * 0.5 - 0.82 # -23.52
	for row in [[-1.8, "Cafe Bar Stool 1"], [-0.3, "Cafe Bar Stool 2"], [1.2, "Cafe Bar Stool 3"]]:
		var sz: float = -19.05 + float(row[0])
		seats.append({
			"label": row[1],
			"kind": "sit",
			"pos": Vector3(cafe_stool_x, 0.10, sz),
			"exit_pos": Vector3(cafe_stool_x - 0.65, 0.15, sz),
			"yaw": PI * 0.5,
			"floor_y": 0.10,
			"seat_height": 0.71,
			"radius": 1.35,
		})

	for tbl in [[-23.15, -14.1, "Patio Table 1"], [-20.45, -14.1, "Patio Table 2"]]:
		var tx: float = tbl[0]
		var tz: float = tbl[1]
		var nm: String = tbl[2]
		seats.append({
			"label": nm + " West Chair",
			"kind": "sit",
			"pos": Vector3(tx - 0.78, 0.16, tz),
			"exit_pos": Vector3(tx - 0.78, 0.22, tz + 0.88),
			"yaw": PI * 0.5,
			"floor_y": 0.16,
			"seat_height": 0.475,
			"radius": 1.25,
		})
		seats.append({
			"label": nm + " East Chair",
			"kind": "sit",
			"pos": Vector3(tx + 0.78, 0.16, tz),
			"exit_pos": Vector3(tx + 0.78, 0.22, tz + 0.88),
			"yaw": -PI * 0.5,
			"floor_y": 0.16,
			"seat_height": 0.475,
			"radius": 1.25,
		})

	# === HAWTHORNE RESIDENCE (f1=0.16, f2=3.14) ===
	var f1 := 0.16
	var f2 := 3.14

	# Porch chair
	seats.append({
		"label": "Porch Chair",
		"kind": "sit",
		"pos": Vector3(-6.25, f1, -13.35),
		"exit_pos": Vector3(-7.05, f1 + 0.05, -13.35),
		"yaw": 0.35,
		"floor_y": f1,
		"seat_height": 0.40,
		"radius": 1.45,
	})

	# Living room sofa (3 cushions)
	for sz in [-16.65, -16.10, -15.55]:
		seats.append({
			"label": "Living Room Sofa",
			"kind": "sit",
			"pos": Vector3(-10.38, f1, sz),
			"exit_pos": Vector3(-9.42, f1 + 0.05, sz),
			"yaw": -PI * 0.5,
			"floor_y": f1,
			"seat_height": 0.42,
			"radius": 1.50,
		})

	# Kitchen island barstools
	for sx in [-10.92, -10.18]:
		seats.append({
			"label": "Kitchen Barstool",
			"kind": "sit",
			"pos": Vector3(sx, f1, -18.78),
			"exit_pos": Vector3(sx, f1 + 0.05, -18.12),
			"yaw": PI,
			"floor_y": f1,
			"seat_height": 0.60,
			"radius": 1.25,
		})

	# Dining chairs
	for d in [
		[0.0, -0.78, 0.0, -7.45, -20.85],
		[-0.78, 0.0, PI * 0.5, -7.65, -20.25],
		[0.78, 0.0, -PI * 0.5, -5.45, -19.25],
	]:
		seats.append({
			"label": "Dining Chair",
			"kind": "sit",
			"pos": Vector3(-6.32 + float(d[0]), f1, -20.25 + float(d[1])),
			"exit_pos": Vector3(float(d[3]), f1 + 0.05, float(d[4])),
			"yaw": float(d[2]),
			"floor_y": f1,
			"seat_height": 0.44,
			"radius": 1.25,
		})

	# Upstairs Four-Poster Bed (sleep!)
	for bz in [-17.42, -18.18]:
		var ez := -16.45 if bz > -17.8 else -19.15
		seats.append({
			"label": "Four-Poster Bed",
			"kind": "sleep",
			"pos": Vector3(-11.55, f2, bz),
			"exit_pos": Vector3(-11.2, f2 + 0.05, ez),
			"yaw": PI * 0.5,
			"floor_y": f2,
			"seat_height": 0.64,
			"radius": 1.9,
		})

	# === SILVERPINE LAKESIDE CAMP (terraceY=0.88, campfire at 19.30, 74.60) ===
	var camp_y := 0.88
	var fire_x := 19.30
	var fire_z := 74.60
	for b in [
		[20.70, 72.84, "Campfire Log Bench 1"],
		[20.98, 76.17, "Campfire Log Bench 2"],
		[17.75, 76.17, "Campfire Log Bench 3"],
	]:
		var bx: float = b[0]
		var bz: float = b[1]
		var yaw_to_fire := atan2(fire_x - bx, fire_z - bz)
		var out_dir := Vector2(bx - fire_x, bz - fire_z).normalized()
		seats.append({
			"label": b[2],
			"kind": "sit",
			"pos": Vector3(bx, camp_y, bz),
			"exit_pos": Vector3(bx + out_dir.x * 0.75, camp_y + 0.08, bz + out_dir.y * 0.75),
			"yaw": yaw_to_fire,
			"floor_y": camp_y,
			"seat_height": 0.44,
			"radius": 1.65,
		})

	for pb in [
		[20.38, 68.59, "Picnic Bench North", 0.35, -0.65],
		[20.82, 69.81, "Picnic Bench South", PI + 0.35, 0.65],
	]:
		seats.append({
			"label": pb[2],
			"kind": "sit",
			"pos": Vector3(float(pb[0]), camp_y, float(pb[1])),
			"exit_pos": Vector3(float(pb[0]), camp_y + 0.08, float(pb[1]) + float(pb[4])),
			"yaw": float(pb[3]),
			"floor_y": camp_y,
			"seat_height": 0.46,
			"radius": 1.55,
		})

	return seats

static func find_nearest_seat(player_pos: Vector3, seats: Array[Dictionary]) -> Dictionary:
	var best: Dictionary = {}
	var best_d := 999.0
	for s in seats:
		var spos: Vector3 = s.pos
		if absf(player_pos.y - spos.y) > 1.35:
			continue
		var d := Vector2(player_pos.x - spos.x, player_pos.z - spos.z).length()
		if d <= float(s.radius) and d < best_d:
			best_d = d
			best = s
	return best
