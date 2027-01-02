extends CanvasLayer
class_name SettingsMenu

## Sleek translucent Escape Pause & Settings Menu for Godot 4.8
## Live graphics presets, sky lighting presets, shadows, V-Sync, fullscreen,
## FOV, mouse sensitivity, camera mode, and persistent user://settings.cfg!

signal resumed
signal settings_changed(cfg: Dictionary)
signal quit_requested

const CFG_PATH := "user://settings.cfg"

var cfg: Dictionary = {
	"quality": "balanced", # "fast", "balanced", "high"
	"sky": "day",          # "day", "golden", "overcast", "night"
	"shadows": true,
	"vsync": true,
	"fullscreen": false,
	"fov": 62.0,
	"sensitivity": 1.0,
}

var _backdrop: ColorRect
var _btn_quality: Button
var _btn_sky: Button
var _btn_shadows: Button
var _btn_vsync: Button
var _btn_fullscreen: Button
var _lbl_fov: Label
var _slider_fov: HSlider
var _lbl_sens: Label
var _slider_sens: HSlider

func _ready() -> void:
	layer = 20
	load_settings()
	_build_ui()
	_sync_labels()
	visible = false

func open_menu() -> void:
	_sync_labels()
	visible = true

func close_menu() -> void:
	visible = false
	save_settings()
	resumed.emit()

func is_open() -> bool:
	return visible

func load_settings() -> void:
	var cf := ConfigFile.new()
	if cf.load(CFG_PATH) == OK:
		cfg["quality"] = String(cf.get_value("gfx", "quality", cfg["quality"]))
		cfg["sky"] = String(cf.get_value("gfx", "sky", cfg["sky"]))
		cfg["shadows"] = bool(cf.get_value("gfx", "shadows", cfg["shadows"]))
		cfg["vsync"] = bool(cf.get_value("gfx", "vsync", cfg["vsync"]))
		cfg["fullscreen"] = bool(cf.get_value("gfx", "fullscreen", cfg["fullscreen"]))
		cfg["fov"] = float(cf.get_value("cam", "fov", cfg["fov"]))
		cfg["sensitivity"] = float(cf.get_value("cam", "sensitivity", cfg["sensitivity"]))

func save_settings() -> void:
	var cf := ConfigFile.new()
	cf.set_value("gfx", "quality", cfg["quality"])
	cf.set_value("gfx", "sky", cfg["sky"])
	cf.set_value("gfx", "shadows", cfg["shadows"])
	cf.set_value("gfx", "vsync", cfg["vsync"])
	cf.set_value("gfx", "fullscreen", cfg["fullscreen"])
	cf.set_value("cam", "fov", cfg["fov"])
	cf.set_value("cam", "sensitivity", cfg["sensitivity"])
	cf.save(CFG_PATH)

func _build_ui() -> void:
	_backdrop = ColorRect.new()
	_backdrop.color = Color(0.02, 0.04, 0.08, 0.62)
	_backdrop.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(_backdrop)

	var center := CenterContainer.new()
	center.set_anchors_preset(Control.PRESET_FULL_RECT)
	_backdrop.add_child(center)

	var panel := PanelContainer.new()
	panel.custom_minimum_size = Vector2(520, 0)
	var st := StyleBoxFlat.new()
	st.bg_color = Color(0.05, 0.08, 0.14, 0.94)
	st.border_width_left = 1
	st.border_width_right = 1
	st.border_width_top = 1
	st.border_width_bottom = 1
	st.border_color = Color(0.32, 0.72, 1.0, 0.55)
	st.corner_radius_top_left = 16
	st.corner_radius_top_right = 16
	st.corner_radius_bottom_left = 16
	st.corner_radius_bottom_right = 16
	st.content_margin_left = 26
	st.content_margin_right = 26
	st.content_margin_top = 22
	st.content_margin_bottom = 22
	panel.add_theme_stylebox_override("panel", st)
	center.add_child(panel)

	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 10)
	panel.add_child(vb)

	var title := Label.new()
	title.text = "PAUSED — SETTINGS"
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	title.add_theme_font_size_override("font_size", 22)
	title.add_theme_color_override("font_color", Color(0.55, 0.88, 1.0, 1.0))
	vb.add_child(title)

	var sub := Label.new()
	sub.text = "Adjust graphics, lighting & controls • Saved automatically"
	sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	sub.add_theme_font_size_override("font_size", 12)
	sub.add_theme_color_override("font_color", Color(0.76, 0.83, 0.92, 0.82))
	vb.add_child(sub)

	vb.add_child(HSeparator.new())

	# 1. Graphics Quality Preset
	_btn_quality = _add_row_button(vb, "Graphics Quality", "BALANCED", _cycle_quality)
	# 2. Sky / Time-of-Day Preset
	_btn_sky = _add_row_button(vb, "Time & Lighting", "DAY", _cycle_sky)
	# 3. Sun Shadows
	_btn_shadows = _add_row_button(vb, "Sun Shadows", "ON", _toggle_shadows)
	# 4. V-Sync
	_btn_vsync = _add_row_button(vb, "V-Sync", "ON", _toggle_vsync)
	# 5. Fullscreen
	_btn_fullscreen = _add_row_button(vb, "Display Mode", "WINDOWED", _toggle_fullscreen)

	# 6. Camera FOV Slider
	var fov_row := HBoxContainer.new()
	fov_row.add_theme_constant_override("separation", 12)
	vb.add_child(fov_row)
	_lbl_fov = Label.new()
	_lbl_fov.custom_minimum_size = Vector2(180, 0)
	_lbl_fov.add_theme_font_size_override("font_size", 14)
	fov_row.add_child(_lbl_fov)
	_slider_fov = HSlider.new()
	_slider_fov.min_value = 50.0
	_slider_fov.max_value = 90.0
	_slider_fov.step = 1.0
	_slider_fov.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_slider_fov.value_changed.connect(func(v: float):
		cfg["fov"] = v
		_sync_labels()
		_emit_change()
	)
	fov_row.add_child(_slider_fov)

	# 7. Mouse Sensitivity Slider
	var sens_row := HBoxContainer.new()
	sens_row.add_theme_constant_override("separation", 12)
	vb.add_child(sens_row)
	_lbl_sens = Label.new()
	_lbl_sens.custom_minimum_size = Vector2(180, 0)
	_lbl_sens.add_theme_font_size_override("font_size", 14)
	sens_row.add_child(_lbl_sens)
	_slider_sens = HSlider.new()
	_slider_sens.min_value = 0.4
	_slider_sens.max_value = 2.5
	_slider_sens.step = 0.1
	_slider_sens.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_slider_sens.value_changed.connect(func(v: float):
		cfg["sensitivity"] = snappedf(v, 0.1)
		_sync_labels()
		_emit_change()
	)
	sens_row.add_child(_slider_sens)

	vb.add_child(HSeparator.new())

	# Action buttons
	var actions := HBoxContainer.new()
	actions.add_theme_constant_override("separation", 12)
	vb.add_child(actions)

	var resume_btn := Button.new()
	resume_btn.text = "RESUME GAME [Esc]"
	resume_btn.custom_minimum_size = Vector2(0, 40)
	resume_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	resume_btn.pressed.connect(close_menu)
	actions.add_child(resume_btn)

	var quit_btn := Button.new()
	quit_btn.text = "QUIT GAME"
	quit_btn.custom_minimum_size = Vector2(140, 40)
	quit_btn.pressed.connect(func(): quit_requested.emit())
	actions.add_child(quit_btn)

func _add_row_button(parent: VBoxContainer, label_text: String, btn_text: String, callback: Callable) -> Button:
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 12)
	parent.add_child(row)
	var lbl := Label.new()
	lbl.text = label_text
	lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	lbl.add_theme_font_size_override("font_size", 14)
	row.add_child(lbl)
	var btn := Button.new()
	btn.text = btn_text
	btn.custom_minimum_size = Vector2(170, 32)
	btn.pressed.connect(callback)
	row.add_child(btn)
	return btn

func _cycle_quality() -> void:
	var order := ["fast", "balanced", "high"]
	var i := order.find(String(cfg["quality"]))
	cfg["quality"] = order[(i + 1) % order.size()]
	_sync_labels()
	_emit_change()

func _cycle_sky() -> void:
	var order := ["day", "golden", "overcast", "night"]
	var i := order.find(String(cfg["sky"]))
	cfg["sky"] = order[(i + 1) % order.size()]
	_sync_labels()
	_emit_change()

func _toggle_shadows() -> void:
	cfg["shadows"] = not bool(cfg["shadows"])
	_sync_labels()
	_emit_change()

func _toggle_vsync() -> void:
	cfg["vsync"] = not bool(cfg["vsync"])
	_sync_labels()
	_emit_change()

func _toggle_fullscreen() -> void:
	cfg["fullscreen"] = not bool(cfg["fullscreen"])
	_sync_labels()
	_emit_change()

func _sync_labels() -> void:
	if not _btn_quality:
		return
	var q_map := {"fast": "FAST (Best FPS)", "balanced": "BALANCED", "high": "HIGH QUALITY"}
	_btn_quality.text = q_map.get(String(cfg["quality"]), "BALANCED")
	var s_map := {"day": "DAY", "golden": "GOLDEN HOUR", "overcast": "OVERCAST", "night": "NIGHT"}
	_btn_sky.text = s_map.get(String(cfg["sky"]), "DAY")
	_btn_shadows.text = "ON" if bool(cfg["shadows"]) else "OFF (Faster)"
	_btn_vsync.text = "ON" if bool(cfg["vsync"]) else "OFF"
	_btn_fullscreen.text = "FULLSCREEN" if bool(cfg["fullscreen"]) else "WINDOWED"
	_lbl_fov.text = "Camera FOV: %d°" % int(cfg["fov"])
	_slider_fov.set_value_no_signal(float(cfg["fov"]))
	_lbl_sens.text = "Mouse Sensitivity: %.1f×" % float(cfg["sensitivity"])
	_slider_sens.set_value_no_signal(float(cfg["sensitivity"]))

func _emit_change() -> void:
	save_settings()
	settings_changed.emit(cfg)
