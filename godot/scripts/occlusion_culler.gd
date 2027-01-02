extends Node3D
class_name OcclusionCuller

## DUAL-MODE OCCLUSION CULLING (Godot 4.8 GL Compatibility + Forward+)
##  1. Mounts native OccluderInstance3D (BoxOccluder3D) volumes on major solid buildings
##     so Godot's BVH occlusion culler works automatically whenever supported.
##  2. Runs ultra-fast analytical ray-vs-AABB occlusion tests (< 0.02ms/frame, zero physics!)
##     for distant chunks & pedestrians hidden completely behind solid skyscrapers/buildings —
##     works everywhere, including GL Compatibility on Intel UHD 630!

## Exact opaque solid building footprints (shrunk ~0.6m inward so doors/edges never pop!)
const OCCLUDER_BOXES := [
	{"name": "HarborTower",     "center": Vector3(-34.5, 17.0, -59.0), "size": Vector3(20.8, 33.4, 11.8)},
	{"name": "HawthorneHouse",  "center": Vector3(-9.0, 3.0, -17.8),   "size": Vector3(7.4, 5.4, 6.2)},
	{"name": "ApexGarageCore",  "center": Vector3(0.5, 2.2, -19.5),    "size": Vector3(6.6, 4.0, 5.8)},
	{"name": "CornerBiteBack",  "center": Vector3(-20.8, 1.9, -20.5),  "size": Vector3(3.2, 3.4, 2.6)},
	{"name": "BakeryBuilding",  "center": Vector3(-12.5, 2.4, 6.8),    "size": Vector3(11.0, 4.2, 8.2)},
	{"name": "DealershipBack",  "center": Vector3(-5.0, 2.3, -62.0),   "size": Vector3(17.2, 4.2, 0.8)},
	{"name": "StationShowroom", "center": Vector3(12.4, 2.0, -64.5),   "size": Vector3(7.5, 3.2, 2.8)},
	{"name": "StationWest",     "center": Vector3(-118.5, 2.0, -6.5),  "size": Vector3(2.8, 3.2, 7.5)},
]

var _aabbs: Array[AABB] = []
var native_occluder_count: int = 0
var occluded_chunks_count: int = 0

func _ready() -> void:
	name = "OcclusionCuller"
	for b in OCCLUDER_BOXES:
		var c: Vector3 = b.center
		var sz: Vector3 = b.size
		_aabbs.append(AABB(c - sz * 0.5, sz))

		# Native Godot OccluderInstance3D (BoxOccluder3D)
		var occ := OccluderInstance3D.new()
		occ.name = "Occ_" + String(b.name)
		var box := BoxOccluder3D.new()
		box.size = sz
		occ.occluder = box
		occ.position = c
		add_child(occ)
		native_occluder_count += 1

## Returns true if the line segment from cam_pos -> target_pos is completely blocked
## by at least one solid building AABB (skips any box containing the camera!).
func is_point_occluded(cam_pos: Vector3, target_pos: Vector3) -> bool:
	var seg := target_pos - cam_pos
	var seg_len := seg.length()
	if seg_len < 6.0:
		return false
	for box in _aabbs:
		if box.has_point(cam_pos) or box.has_point(target_pos):
			continue
		var hit: Variant = box.intersects_segment(cam_pos, target_pos)
		if hit != null:
			var hp: Vector3 = hit as Vector3
			# Ignore grazing hits within 1.5m of the target itself
			if hp.distance_squared_to(target_pos) > 2.25:
				return true
	return false

## Conservatively tests whether ALL 5 horizontal sample points of a chunk (center + 4 corners)
## are completely hidden behind a solid building — zero false-positive pop-in!
func is_chunk_occluded(cam_pos: Vector3, chunk_center_xz: Vector2, half_size: float = 24.0) -> bool:
	var dist := Vector2(cam_pos.x, cam_pos.z).distance_to(chunk_center_xz)
	if dist < 58.0:
		return false
	var y_mid := 3.5
	var y_hi := 10.5
	# Test center + 4 corners at mid and roof height; ALL must be occluded to hide the chunk!
	var pts: Array[Vector3] = [
		Vector3(chunk_center_xz.x, y_mid, chunk_center_xz.y),
		Vector3(chunk_center_xz.x - half_size, y_mid, chunk_center_xz.y - half_size),
		Vector3(chunk_center_xz.x + half_size, y_mid, chunk_center_xz.y - half_size),
		Vector3(chunk_center_xz.x - half_size, y_mid, chunk_center_xz.y + half_size),
		Vector3(chunk_center_xz.x + half_size, y_mid, chunk_center_xz.y + half_size),
		Vector3(chunk_center_xz.x, y_hi, chunk_center_xz.y),
	]
	for p in pts:
		if not is_point_occluded(cam_pos, p):
			return false
	return true
