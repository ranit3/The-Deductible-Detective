extends CanvasLayer
class_name GameHUD

signal vehicle_selected(index: int)

var _controls_label: Label
var _controls_visible: bool = false
var _stats_label: Label
var _prompt_panel: PanelContainer
var _prompt_label: Label
var _toast_panel: PanelContainer
var _toast_label: Label
var _toast_timer: float = 0.0
var _crosshair: ColorRect
var _showroom_panel: PanelContainer
var _showroom_list: VBoxContainer

func _ready() -> void:
	layer = 10

	# Top-left translucent controls hint (non-intrusive PC game style)
	var hint_panel := PanelContainer.new()
	hint_panel.position = Vector2(14, 14)
	hint_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var hint_style := StyleBoxFlat.new()
	hint_style.bg_color = Color(0.05, 0.08, 0.13, 0.48)
	hint_style.corner_radius_top_left = 10
	hint_style.corner_radius_top_right = 10
	hint_style.corner_radius_bottom_left = 10
	hint_style.corner_radius_bottom_right = 10
	hint_style.content_margin_left = 12
	hint_style.content_margin_right = 12
	hint_style.content_margin_top = 8
	hint_style.content_margin_bottom = 8
	hint_panel.add_theme_stylebox_override("panel", hint_style)
	add_child(hint_panel)

	var vbox := VBoxContainer.new()
	vbox.add_theme_constant_override("separation", 3)
	hint_panel.add_child(vbox)

	_stats_label = Label.new()
	_stats_label.add_theme_font_size_override("font_size", 13)
	_stats_label.add_theme_color_override("font_color", Color(0.55, 0.88, 1.0, 0.95))
	vbox.add_child(_stats_label)

	_controls_label = Label.new()
	_controls_label.visible = false
	_controls_label.add_theme_font_size_override("font_size", 12)
	_controls_label.add_theme_color_override("font_color", Color(0.92, 0.95, 0.98, 0.82))
	_controls_label.text = ""
	vbox.add_child(_controls_label)

	# Bottom-center interaction prompt pill
	_prompt_panel = PanelContainer.new()
	_prompt_panel.visible = false
	_prompt_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var pstyle := StyleBoxFlat.new()
	pstyle.bg_color = Color(0.05, 0.09, 0.16, 0.78)
	pstyle.border_width_left = 1
	pstyle.border_width_right = 1
	pstyle.border_width_top = 1
	pstyle.border_width_bottom = 1
	pstyle.border_color = Color(0.32, 0.72, 1.0, 0.75)
	pstyle.corner_radius_top_left = 16
	pstyle.corner_radius_top_right = 16
	pstyle.corner_radius_bottom_left = 16
	pstyle.corner_radius_bottom_right = 16
	pstyle.content_margin_left = 16
	pstyle.content_margin_right = 16
	pstyle.content_margin_top = 8
	pstyle.content_margin_bottom = 8
	_prompt_panel.add_theme_stylebox_override("panel", pstyle)
	_prompt_panel.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	_prompt_panel.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_prompt_panel.offset_bottom = -28
	_prompt_panel.offset_top = -64
	add_child(_prompt_panel)

	_prompt_label = Label.new()
	_prompt_label.add_theme_font_size_override("font_size", 14)
	_prompt_label.add_theme_color_override("font_color", Color(0.96, 0.98, 1.0, 1.0))
	_prompt_panel.add_child(_prompt_label)

	# Top-center toast notification
	_toast_panel = PanelContainer.new()
	_toast_panel.visible = false
	_toast_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var tstyle := StyleBoxFlat.new()
	tstyle.bg_color = Color(0.07, 0.12, 0.20, 0.85)
	tstyle.corner_radius_top_left = 12
	tstyle.corner_radius_top_right = 12
	tstyle.corner_radius_bottom_left = 12
	tstyle.corner_radius_bottom_right = 12
	tstyle.content_margin_left = 16
	tstyle.content_margin_right = 16
	tstyle.content_margin_top = 7
	tstyle.content_margin_bottom = 7
	_toast_panel.add_theme_stylebox_override("panel", tstyle)
	_toast_panel.set_anchors_preset(Control.PRESET_CENTER_TOP)
	_toast_panel.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_toast_panel.offset_top = 18
	_toast_panel.offset_bottom = 52
	add_child(_toast_panel)

	_toast_label = Label.new()
	_toast_label.add_theme_font_size_override("font_size", 13)
	_toast_label.add_theme_color_override("font_color", Color(0.98, 0.93, 0.72, 1.0))
	_toast_panel.add_child(_toast_label)

	# Minimal crisp center crosshair dot (expands/brightens when holding Right-Click ADS!)
	_crosshair = ColorRect.new()
	_crosshair.visible = false
	_crosshair.color = Color(1.0, 0.95, 0.55, 0.90)
	_crosshair.custom_minimum_size = Vector2(5, 5)
	_crosshair.size = Vector2(5, 5)
	_crosshair.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_crosshair.set_anchors_preset(Control.PRESET_CENTER)
	_crosshair.offset_left = -2.5
	_crosshair.offset_top = -2.5
	_crosshair.offset_right = 2.5
	_crosshair.offset_bottom = 2.5
	add_child(_crosshair)

func set_crosshair_aiming(aiming: bool) -> void:
	if not _crosshair:
		return
	if aiming:
		_crosshair.color = Color(1.0, 0.35, 0.35, 0.98)
		_crosshair.offset_left = -3.5
		_crosshair.offset_top = -3.5
		_crosshair.offset_right = 3.5
		_crosshair.offset_bottom = 3.5
	else:
		_crosshair.color = Color(1.0, 0.95, 0.55, 0.90)
		_crosshair.offset_left = -2.5
		_crosshair.offset_top = -2.5
		_crosshair.offset_right = 2.5
		_crosshair.offset_bottom = 2.5

	# Auto Gallery Showroom Catalog modal (opened with [E] at reception desk)
	_showroom_panel = PanelContainer.new()
	_showroom_panel.visible = false
	var sstyle := StyleBoxFlat.new()
	sstyle.bg_color = Color(0.05, 0.08, 0.14, 0.92)
	sstyle.border_width_left = 1
	sstyle.border_width_right = 1
	sstyle.border_width_top = 1
	sstyle.border_width_bottom = 1
	sstyle.border_color = Color(0.22, 0.74, 0.98, 0.75)
	sstyle.corner_radius_top_left = 14
	sstyle.corner_radius_top_right = 14
	sstyle.corner_radius_bottom_left = 14
	sstyle.corner_radius_bottom_right = 14
	sstyle.content_margin_left = 20
	sstyle.content_margin_right = 20
	sstyle.content_margin_top = 16
	sstyle.content_margin_bottom = 16
	_showroom_panel.add_theme_stylebox_override("panel", sstyle)
	_showroom_panel.set_anchors_preset(Control.PRESET_CENTER)
	_showroom_panel.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_showroom_panel.grow_vertical = Control.GROW_DIRECTION_BOTH
	_showroom_panel.custom_minimum_size = Vector2(460, 0)
	add_child(_showroom_panel)

	var sr_vbox := VBoxContainer.new()
	sr_vbox.add_theme_constant_override("separation", 8)
	_showroom_panel.add_child(sr_vbox)

	var header := HBoxContainer.new()
	sr_vbox.add_child(header)
	var title := Label.new()
	title.text = "AUTO GALLERY MOTORS — VEHICLE CATALOG"
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	title.add_theme_font_size_override("font_size", 15)
	title.add_theme_color_override("font_color", Color(0.45, 0.85, 1.0, 1.0))
	header.add_child(title)
	var close_btn := Button.new()
	close_btn.text = "Close [Esc]"
	close_btn.pressed.connect(close_showroom_catalog)
	header.add_child(close_btn)

	var sub := Label.new()
	sub.text = "Click a vehicle (or press 1-6) to deliver an unlocked drivable unit outside on South Bay Drive."
	sub.add_theme_font_size_override("font_size", 11)
	sub.add_theme_color_override("font_color", Color(0.80, 0.86, 0.94, 0.85))
	sr_vbox.add_child(sub)

	_showroom_list = VBoxContainer.new()
	_showroom_list.add_theme_constant_override("separation", 6)
	sr_vbox.add_child(_showroom_list)

func open_showroom_catalog(catalog: Array[Dictionary]) -> void:
	for ch in _showroom_list.get_children():
		ch.queue_free()
	for i in range(catalog.size()):
		var spec := catalog[i]
		var row := Button.new()
		row.text = "[%d]  %s   —   %s   •   %s   (%s)" % [i + 1, String(spec.name), String(spec.price), String(spec.speed), String(spec.features)]
		row.alignment = HORIZONTAL_ALIGNMENT_LEFT
		var idx := i
		row.pressed.connect(func():
			vehicle_selected.emit(idx)
			close_showroom_catalog()
		)
		_showroom_list.add_child(row)
	_showroom_panel.visible = true

func close_showroom_catalog() -> void:
	if _showroom_panel:
		_showroom_panel.visible = false

func is_showroom_open() -> bool:
	return _showroom_panel != null and _showroom_panel.visible

func _process(delta: float) -> void:
	if _toast_timer > 0.0:
		_toast_timer -= delta
		if _toast_timer <= 0.0:
			_toast_panel.visible = false

func set_stats(text: String) -> void:
	_stats_label.text = text

func toggle_controls() -> bool:
	_controls_visible = not _controls_visible
	_controls_label.visible = _controls_visible
	return _controls_visible

func set_controls_hint(text: String) -> void:
	_controls_label.text = text
	_controls_label.visible = _controls_visible

func set_crosshair_visible(on: bool) -> void:
	if _crosshair:
		_crosshair.visible = on

func set_prompt(text: String) -> void:
	if text.is_empty():
		_prompt_panel.visible = false
	else:
		_prompt_label.text = text
		_prompt_panel.visible = true

func show_toast(text: String, duration: float = 2.8) -> void:
	_toast_label.text = text
	_toast_panel.visible = true
	_toast_timer = duration
