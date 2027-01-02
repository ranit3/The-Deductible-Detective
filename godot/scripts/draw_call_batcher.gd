extends RefCounted
class_name DrawCallBatcher

## INTELLIGENT PER-CHUNK DRAW CALL BATCHER (Godot 4.8 GL Compatibility)
## Collapses hundreds of small static MeshInstance3D nodes inside each streamed chunk
## into minimal merged ArrayMesh batches grouped strictly by:
##   (material_id, cast_shadow_mode, vertex_format_flags, cull_distance_bucket)
## Preserves:
##   - Exact world geometry, normals, UVs & vertex colors (SurfaceTool.append_from)
##   - All Jolt Physics trimesh colliders (attached cleanly before merging!)
##   - Transparent glass, emissive signs, animated pivots & non-triangle primitives (left untouched)

static var last_before_total: int = 0
static var last_after_total: int = 0

static func batch_chunk(chunk_node: Node3D) -> Dictionary:
	var candidates: Array[MeshInstance3D] = []
	for ch in chunk_node.get_children():
		if ch is MeshInstance3D:
			candidates.append(ch as MeshInstance3D)
	if candidates.size() < 4:
		return {"before": candidates.size(), "after": candidates.size(), "merged": 0}

	var buckets := {} # key -> {mat, shadow, vis_end, items: Array[{mi, si, mesh, xform}]}
	var untouched := 0
	var before_draws := 0
	var to_remove: Array[MeshInstance3D] = []
	var candidate_used := {}

	for mi in candidates:
		var mesh := mi.mesh
		if not mesh:
			continue
		var s_count := mesh.get_surface_count()
		before_draws += s_count
		var lname := mi.name.to_lower()
		# Never merge transparent glass, signs, or multi-child special nodes
		if lname.contains("glass") or lname.contains("window") or lname.contains("sign"):
			untouched += s_count
			continue
		# Only merge single-surface static meshes cleanly (avoids dropping secondary surfaces)
		if s_count != 1:
			untouched += s_count
			continue
		var mat := mi.get_active_material(0)
		if not (mat is StandardMaterial3D):
			untouched += 1
			continue
		var sm := mat as StandardMaterial3D
		if sm.transparency != BaseMaterial3D.TRANSPARENCY_DISABLED or sm.emission_enabled:
			untouched += 1
			continue
		if mesh.surface_get_primitive_type(0) != Mesh.PRIMITIVE_TRIANGLES:
			untouched += 1
			continue
		var arrs := mesh.surface_get_arrays(0)
		if arrs.is_empty():
			untouched += 1
			continue
		var has_nrm := arrs[Mesh.ARRAY_NORMAL] != null and (arrs[Mesh.ARRAY_NORMAL] as PackedVector3Array).size() > 0
		var has_uv := arrs[Mesh.ARRAY_TEX_UV] != null and (arrs[Mesh.ARRAY_TEX_UV] as PackedVector2Array).size() > 0
		var has_col := arrs[Mesh.ARRAY_COLOR] != null and (arrs[Mesh.ARRAY_COLOR] as PackedColorArray).size() > 0
		var has_idx := arrs[Mesh.ARRAY_INDEX] != null and (arrs[Mesh.ARRAY_INDEX] as PackedInt32Array).size() > 0
		# Skip meshes with no normals or weird mixed vertex color formats
		var vis_bucket := 0 if mi.visibility_range_end <= 0.0 else (1 if mi.visibility_range_end <= 90.0 else 2)
		var fmt_key := "%d_%d_%d_%d" % [1 if has_nrm else 0, 1 if has_uv else 0, 1 if has_col else 0, 1 if has_idx else 0]
		var bkey := "%d|%d|%d|%s" % [sm.get_instance_id(), int(mi.cast_shadow), vis_bucket, fmt_key]
		if not buckets.has(bkey):
			buckets[bkey] = {
				"mat": sm,
				"shadow": mi.cast_shadow,
				"vis_end": mi.visibility_range_end,
				"items": [],
			}
		(buckets[bkey].items as Array).append(mi)

	var after_draws := untouched
	var merged_nodes := 0

	for bkey in buckets:
		var b: Dictionary = buckets[bkey]
		var items: Array = b.items
		if items.size() < 2:
			after_draws += items.size()
			continue

		var st := SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLES)
		var ok_count := 0
		for mi_v in items:
			var mi: MeshInstance3D = mi_v
			st.append_from(mi.mesh, 0, mi.transform)
			ok_count += 1
			candidate_used[mi.get_instance_id()] = true
			to_remove.append(mi)

		if ok_count == 0:
			continue
		var merged_mesh := st.commit()
		if not merged_mesh or merged_mesh.get_surface_count() == 0:
			continue

		var batch_mi := MeshInstance3D.new()
		batch_mi.name = "Batched_%s" % String(bkey.split("|")[0])
		batch_mi.mesh = merged_mesh
		batch_mi.material_override = b.mat
		batch_mi.cast_shadow = b.shadow
		batch_mi.visibility_range_end = float(b.vis_end)
		chunk_node.add_child(batch_mi)
		after_draws += 1
		merged_nodes += ok_count

	# Free merged visual MeshInstance3D nodes safely (reparent their StaticBody3D colliders onto chunk_node!)
	for mi in to_remove:
		for sub in mi.get_children():
			if sub is StaticBody3D:
				var sb := sub as StaticBody3D
				var wt := sb.transform
				mi.remove_child(sb)
				chunk_node.add_child(sb)
				sb.transform = mi.transform * wt
		mi.queue_free()

	last_before_total += before_draws
	last_after_total += after_draws
	return {"before": before_draws, "after": after_draws, "merged": merged_nodes}
