# TD3D 스킨 헬퍼 — execute_blender_code로 이 파일 전체를 1회 실행하면 아래 함수가 준비된다.
# bpy_helpers.py(팔레트·reset_scene·render_icon)도 함께 로드된다.
# 사용처: .claude/skills/td3d-texture-skin/SKILL.md §4
import bpy
import math
import os

_SKILLS = "/Users/robin/Downloads/tower-defense-3d/.claude/skills"
exec(open(os.path.join(_SKILLS, "td3d-blender-pipeline/scripts/bpy_helpers.py")).read())

PILOT_DIR = os.path.join(PROJECT, "_workspace", "skin_pilot")
SHOTS_DIR = os.path.join(PROJECT, "_workspace", "shots")

# 게임 카메라 계약(src/scene/camera.js §5.2): fov 45, 오프셋 (0,14,10) [game y-up]
# → Blender z-up 변환: (x, y, z)_game = (x, -z, y)_blender 이므로 오프셋은 (0,-10,14).
GAME_CAM_DIR = (0.0, -10.0, 14.0)
GAME_CAM_FOV = 45.0
# 게임 화면에서 타워는 세로 ~58px를 차지한다(1280x720 캔버스, 거리 17.2u, fov45 기준).
# 프리뷰를 같은 픽셀 크기로 렌더해야 "게임에서 실제로 보이는 해상도"를 판정할 수 있다.
GAME_PX_TARGET = 58


# ══════════════════════════ 임포트·보존 검증 ══════════════════════════

def import_asset(key, category, src_dir=None):
    """원본 GLB를 씬에 복원한다. 파츠 이름·클립을 그대로 가져오는 것이 목적이므로 반드시 reset_scene() 후에 호출.

    ※ 스킨본을 다시 스킨하면 안 된다(실측 사고 2026-07-31): 롤아웃으로 assets/models/를 덮어쓴 뒤 같은 키를
      다시 임포트하면 이미 아틀라스로 병합된 모델을 읽게 되어, 파츠별 색이 사라진 채 이중 베이크된다.
      그래서 assets/models_pre_skin/ 백업이 있으면 **항상 그쪽을 소스로 쓴다.**
    """
    pre = os.path.join(PROJECT, "assets", "models_pre_skin", category, f"{key}.glb")
    path = src_dir and os.path.join(src_dir, f"{key}.glb") or (pre if os.path.exists(pre)
           else os.path.join(PROJECT, "assets", "models", category, f"{key}.glb"))
    print("SOURCE:", path)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == "MESH"]
    print("IMPORTED", key, "| objects:", [o.name for o in new])
    print("  meshes:", [o.name for o in meshes], "| clips:", clip_names())
    return meshes


def clip_names():
    """씬에 살아있는 클립 이름 집합(액티브 액션 + NLA 스트립). 게이트 1(클립 보존)의 기준선."""
    names = set()
    for o in bpy.data.objects:
        ad = o.animation_data
        if not ad:
            continue
        if ad.action:
            names.add(ad.action.name)
        for t in ad.nla_tracks:
            names.add(t.name)
            for s in t.strips:
                if s.action:
                    names.add(s.action.name)
    return sorted(names)


def restore_nla():
    """액티브 액션만 있고 NLA가 비어 있으면 트랙으로 push down. glTF exporter는 NLA 트랙명을 클립명으로 쓴다."""
    n = 0
    for o in bpy.data.objects:
        ad = o.animation_data
        if not ad or not ad.action or len(ad.nla_tracks) > 0:
            continue
        act = ad.action
        t = ad.nla_tracks.new()
        t.name = act.name
        t.strips.new(act.name, int(act.frame_range[0]), act)
        ad.action = None
        n += 1
    print("restored NLA strips:", n, "| clips:", clip_names())
    return n


def part_colors(meshes):
    """파츠별 (오브젝트, 머티리얼, baseColor hex) 목록. 스킨은 이 색을 곱셈 변조할 뿐 대체하지 않는다(팔레트 락)."""
    out = []
    for o in meshes:
        for slot in o.material_slots:
            m = slot.material
            if not m or not m.use_nodes:
                continue
            bsdf = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if not bsdf:
                continue
            c = bsdf.inputs["Base Color"].default_value

            def l2s(v):  # linear -> sRGB
                return 12.92 * v if v <= 0.0031308 else 1.055 * (v ** (1 / 2.4)) - 0.055
            hx = (int(round(l2s(c[0]) * 255)) << 16) | (int(round(l2s(c[1]) * 255)) << 8) | int(round(l2s(c[2]) * 255))
            out.append((o.name, m.name, "#%06X" % hx))
    for row in out:
        print("  PART", row)
    return out


# ══════════════════════════ UV 아틀라스 ══════════════════════════

def unwrap_atlas(meshes, margin=0.02, angle_deg=66):
    """여러 오브젝트를 한 UV 공간에 함께 팩(멀티오브젝트 에디트). 실패 시 오브젝트별 UV 슬롯 분할로 폴백."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
        if not o.data.uv_layers:
            o.data.uv_layers.new(name="UVMap")
    bpy.context.view_layer.objects.active = meshes[0]
    try:
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(angle_deg), island_margin=margin)
        bpy.ops.object.mode_set(mode="OBJECT")
        print("unwrap_atlas ok (multi-object):", [o.name for o in meshes])
        return True
    except Exception as e:
        try:
            bpy.ops.object.mode_set(mode="OBJECT")
        except Exception:
            pass
        print("unwrap_atlas multi-object FAILED:", e, "-> 오브젝트별 슬롯 분할 폴백")
        return _unwrap_slots(meshes, margin)


def _unwrap_slots(meshes, margin=0.02):
    """폴백: 오브젝트마다 개별 언랩 후 UV를 N등분 슬롯에 밀어넣어 겹침을 막는다."""
    n = len(meshes)
    cols = max(1, int(math.ceil(math.sqrt(n))))
    rows = int(math.ceil(n / cols))
    for i, o in enumerate(meshes):
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=margin)
        bpy.ops.object.mode_set(mode="OBJECT")
        cx, cy = (i % cols) / cols, (i // cols) / rows
        uv = o.data.uv_layers.active.data
        for lp in uv:
            lp.uv[0] = cx + lp.uv[0] / cols
            lp.uv[1] = cy + lp.uv[1] / rows
    print("unwrap_slots ok:", n, "objects ->", cols, "x", rows)
    return True


# ══════════════════════════ 스킨 노드 ══════════════════════════

# 머티리얼 이름 → 재질 패턴. 전 에셋 45종 머티리얼 이름을 실조사해 만든 표(2026-07-31).
# 순서가 우선순위다 — 먼저 매칭되는 항목이 이긴다(예: 'darkstone'은 stone, 'steeldk'는 metal).
_PATTERN_KEYS = (
    ("glow", ("glow", "core", "ember", "lava", "eye", "goalcry", "arcbolt", "orbcore",
              "fl_gold", "fl_danger", "fl_crystal", "cavedark", "blk")),
    ("crystal", ("ice", "cry", "crystal", "orb", "gem")),
    ("wood", ("wood", "plank", "beam", "haft", "hilt", "shaft")),
    ("metal", ("metal", "steel", "iron", "bronze", "blade", "tip", "arrow", "armor", "plate")),
    ("stone", ("rock", "stone", "brick", "golem", "cliff", "tusk")),
    ("foliage", ("grass", "leaf", "bush", "moss")),
    ("hide", ("gob", "orc", "wasp", "hide", "skin", "flesh")),
)


def guess_pattern(mat_name):
    """머티리얼 이름으로 재질 패턴을 추정. 못 찾으면 'none'.

    'glow'는 **의도적으로 텍스처를 얹지 않는 분류**다 — 발광부(코어·용암·눈·수정 광채)에 무늬를 씌우면
    시그니처 색이 탁해지고 게임에서 "빛나는 부분"이라는 신호가 죽는다. 깨끗한 단색이 정보다.
    """
    nm = (mat_name or "").lower()
    for pat, keys in _PATTERN_KEYS:
        if any(k in nm for k in keys):
            return pat
    return "none"


def apply_skin(meshes, style="A", ao=0.60, ao_dist=0.5, edge=0.30, noise=0.14, top=0.0,
               pattern="auto", grad=0.0, height=None):
    """각 머티리얼의 Base Color 앞에 스킨 곱셈 체인을 삽입한다.

    style 'A' = AO + 커브처(에지 하이라이트) + 미세 노이즈 / 'B' = A + 재질 패턴 + 상단 밝기
    ao/edge/noise/top = 0~1 강도. 0이면 해당 항 생략.

    ※ 실측(2026-07-31): AO만으로는 244 tris 로우폴리에서 변화가 거의 안 보인다.
      파츠 간 접촉면에만 음영이 생기기 때문이다. **에지 항(Bevel 노드 커브처)이 형태를 읽히게 하는 주력**이고,
      AO는 보조다. edge=0이면 시안 A가 원본과 구분되지 않는다.
    """
    if style == "B":
        top = top or 0.18
    if style == "D":  # 대면적 높이 그라디언트 — 게임 거리에서 유일하게 읽히는 항(실측)
        grad = grad or 0.38
    if grad > 0 and height is None:
        height = _asset_height(meshes)
    done = 0
    for o in meshes:
        for slot in o.material_slots:
            m = slot.material
            if not m or not m.use_nodes:
                continue
            pat = guess_pattern(m.name) if pattern == "auto" else pattern
            _skin_material(m, ao, ao_dist, edge, noise, top,
                           pat if style in ("B", "D") else "none", grad, height)
            done += 1
    print("apply_skin style", style, "| materials:", done,
          "| ao", ao, "edge", edge, "noise", noise, "top", top, "grad", grad, "h", height)
    return done


def _skin_material(mat, ao, ao_dist, edge, noise, top, pattern, grad=0.0, height=None,
                   tex_img=None, tex_scale=1.6, tex_strength=0.55, tex_mode="value", tex_mean=None):
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if not bsdf:
        return
    base = bsdf.inputs["Base Color"]
    if base.is_linked:  # 이미 스킨이 적용된 머티리얼 — 중복 삽입 금지
        return
    rgb = nt.nodes.new("ShaderNodeRGB")
    rgb.outputs[0].default_value = base.default_value
    rgb.location = (-800, 0)

    factor = None

    def chain(sock):
        nonlocal factor
        if factor is None:
            factor = sock
        else:
            mm = nt.nodes.new("ShaderNodeMath")
            mm.operation = "MULTIPLY"
            mm.location = (-350, -200)
            nt.links.new(mm.inputs[0], factor)
            nt.links.new(mm.inputs[1], sock)
            factor = mm.outputs[0]

    def mad(sock, mul, add, loc):
        """sock*mul + add — 0~1 값을 1 주변으로 옮겨 곱셈 변조에 쓴다."""
        n = nt.nodes.new("ShaderNodeMath")
        n.operation = "MULTIPLY_ADD"
        n.location = loc
        nt.links.new(n.inputs[0], sock)
        n.inputs[1].default_value = mul
        n.inputs[2].default_value = add
        return n.outputs[0]

    if ao > 0:
        aon = nt.nodes.new("ShaderNodeAmbientOcclusion")
        aon.location = (-700, 300)
        if "Distance" in aon.inputs:
            aon.inputs["Distance"].default_value = ao_dist
        chain(mad(aon.outputs["AO"], ao, 1.0 - ao, (-520, 300)))

    if edge > 0:
        # 커브처 마스크: Bevel 노드의 뭉갠 노멀과 실제 노멀의 내적 — 모서리에서 1보다 작아진다.
        # 로우폴리에서 형태를 읽히게 하는 주력 항(실측). Cycles 베이크에서만 유효하다.
        bev = nt.nodes.new("ShaderNodeBevel")
        bev.location = (-900, 480)
        bev.inputs["Radius"].default_value = 0.04
        geo2 = nt.nodes.new("ShaderNodeNewGeometry")
        geo2.location = (-900, 620)
        dot = nt.nodes.new("ShaderNodeVectorMath")
        dot.operation = "DOT_PRODUCT"
        dot.location = (-720, 520)
        nt.links.new(dot.inputs[0], bev.outputs["Normal"])
        nt.links.new(dot.inputs[1], geo2.outputs["Normal"])
        # 1 - dot = 모서리 강도 → 밝게(볼록 모서리 하이라이트)
        inv = nt.nodes.new("ShaderNodeMath")
        inv.operation = "SUBTRACT"
        inv.location = (-600, 520)
        inv.inputs[0].default_value = 1.0
        nt.links.new(inv.inputs[1], dot.outputs["Value"])
        chain(mad(inv.outputs["Value"], edge * 2.2, 1.0, (-460, 520)))

    if noise > 0:
        nz = nt.nodes.new("ShaderNodeTexNoise")
        nz.location = (-700, 100)
        nz.inputs["Scale"].default_value = 16.0
        if "Detail" in nz.inputs:
            nz.inputs["Detail"].default_value = 2.0
        chain(mad(nz.outputs["Fac"], noise, 1.0 - noise * 0.5, (-520, 100)))

    if top > 0:  # 노멀 Z(위를 향한 면)를 밝게 — 하늘빛을 구워 넣는 효과. 스케일 무관.
        geo = nt.nodes.new("ShaderNodeNewGeometry")
        geo.location = (-900, -150)
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        sep.location = (-720, -150)
        nt.links.new(sep.inputs[0], geo.outputs["Normal"])
        chain(mad(sep.outputs["Z"], top, 1.0, (-520, -150)))

    if grad > 0 and height:
        # 월드 Z 기반 대면적 명암 — 바닥은 어둡게, 위는 밝게. 파츠 경계와 무관하게 연속적이라
        # 에셋 전체가 하나의 입체로 읽힌다. 축소(게임 거리 ~60px)에서도 살아남는 유일한 항(실측).
        geo3 = nt.nodes.new("ShaderNodeNewGeometry")
        geo3.location = (-900, -420)
        sep3 = nt.nodes.new("ShaderNodeSeparateXYZ")
        sep3.location = (-740, -420)
        nt.links.new(sep3.inputs[0], geo3.outputs["Position"])
        norm = nt.nodes.new("ShaderNodeMath")  # z / height -> 0~1
        norm.operation = "DIVIDE"
        norm.location = (-600, -420)
        nt.links.new(norm.inputs[0], sep3.outputs["Z"])
        norm.inputs[1].default_value = float(height)
        chain(mad(norm.outputs["Value"], grad * 1.35, 1.0 - grad, (-460, -420)))

    if pattern != "none":
        chain(_pattern_socket(nt, pattern))

    color_src = rgb.outputs[0]
    if tex_img is not None:
        # 오브젝트 좌표 박스 프로젝션 — UV 언랩 결과와 무관하게 파츠 표면에 균일한 재질 스케일을 얹는다.
        # (UV는 베이크 타겟용이라 섬 크기가 제각각이라서, 소스 텍스처를 UV로 깔면 파츠마다 배율이 튄다.)
        tc = nt.nodes.new("ShaderNodeTexCoord")
        tc.location = (-1500, -150)
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.location = (-1330, -150)
        for i in (3,):  # Scale 소켓
            try:
                mp.inputs["Scale"].default_value = (tex_scale, tex_scale, tex_scale)
            except Exception:
                mp.inputs[i].default_value = (tex_scale, tex_scale, tex_scale)
        nt.links.new(mp.inputs["Vector"], tc.outputs["Object"])
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = tex_img
        tex.projection = "BOX"
        tex.projection_blend = 0.3
        tex.location = (-1150, -150)
        nt.links.new(tex.inputs["Vector"], mp.outputs["Vector"])
        if tex_mode == "color":
            color_src = tex.outputs["Color"]
        elif tex_mode == "detail":
            # 디테일 전사 — 텍스처를 자기 평균색으로 나눠 1 주변으로 재중심화한 뒤 팔레트 색에 곱한다.
            # 무늬(명암 + 상대적 색 변화)는 그대로 오고 **색상(hue)은 팔레트가 지배한다**.
            # 45종 머티리얼이 청동·수정·초록 등 제각각인 전량 롤아웃에서 color 모드를 못 쓰는 이유가 이것이다.
            mean = tex_mean or (0.5, 0.5, 0.5)
            div = nt.nodes.new("ShaderNodeVectorMath")
            div.operation = "DIVIDE"
            div.location = (-950, -150)
            nt.links.new(div.inputs[0], tex.outputs["Color"])
            div.inputs[1].default_value = mean
            lerp = nt.nodes.new("ShaderNodeVectorMath")
            lerp.operation = "MULTIPLY_ADD"  # t*strength + (1-strength)
            lerp.location = (-800, -150)
            nt.links.new(lerp.inputs[0], div.outputs["Vector"])
            lerp.inputs[1].default_value = (tex_strength,) * 3
            lerp.inputs[2].default_value = (1.0 - tex_strength,) * 3
            mulc = nt.nodes.new("ShaderNodeVectorMath")
            mulc.operation = "MULTIPLY"
            mulc.location = (-620, 0)
            nt.links.new(mulc.inputs[0], rgb.outputs[0])
            nt.links.new(mulc.inputs[1], lerp.outputs["Vector"])
            color_src = mulc.outputs["Vector"]
        else:  # value — 텍스처를 흑백 명암 변조로만 사용 (색 변화까지 버린다)
            bw = nt.nodes.new("ShaderNodeRGBToBW")
            bw.location = (-950, -150)
            nt.links.new(bw.inputs[0], tex.outputs["Color"])
            chain(mad(bw.outputs["Val"], 2.0 * tex_strength, 1.0 - tex_strength, (-800, -150)))

    if factor is None:
        if color_src is not rgb.outputs[0]:
            nt.links.new(base, color_src)
        return
    vm = nt.nodes.new("ShaderNodeVectorMath")
    vm.operation = "MULTIPLY"
    vm.location = (-180, 0)
    nt.links.new(vm.inputs[0], color_src)
    nt.links.new(vm.inputs[1], factor)  # 스칼라 → 벡터 브로드캐스트
    nt.links.new(base, vm.outputs["Vector"])


def _pattern_socket(nt, pattern):
    """재질 패턴 노드를 만들어 1 주변 곱셈 계수 소켓을 반환. 좌표는 Generated(오브젝트 공간) 기본값.

    ※ 스케일은 **게임 거리(에셋 세로 ~58px)에서 보이는 크기**로 잡는다(실측). 파츠당 특징 3~6개가 상한이고,
      그보다 잘게 넣으면 축소 시 균일한 노이즈로 뭉개져 퀄리티가 아니라 지저분함이 된다.
    """
    if pattern == "wood":  # 판자 결 — 파츠당 4~6줄
        n = nt.nodes.new("ShaderNodeTexWave")
        n.inputs["Scale"].default_value = 5.0
        if "Distortion" in n.inputs:
            n.inputs["Distortion"].default_value = 1.5
        src, mul, add = n.outputs["Fac"], 0.20, 0.90
    elif pattern == "stone":  # 석재 블록 — 파츠당 3~4칸
        n = nt.nodes.new("ShaderNodeTexVoronoi")
        n.feature = "DISTANCE_TO_EDGE"
        n.inputs["Scale"].default_value = 3.5
        src, mul, add = n.outputs["Distance"], 0.70, 0.78
    else:  # metal — 넓은 광택 밴드
        n = nt.nodes.new("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value = 8.0
        if "Detail" in n.inputs:
            n.inputs["Detail"].default_value = 1.0
        src, mul, add = n.outputs["Fac"], 0.18, 0.92
    n.location = (-700, -350)
    m = nt.nodes.new("ShaderNodeMath")
    m.operation = "MULTIPLY_ADD"
    m.location = (-520, -350)
    nt.links.new(m.inputs[0], src)
    m.inputs[1].default_value = mul
    m.inputs[2].default_value = add
    return m.outputs[0]


_MEAN_CACHE = {}


def image_mean(img):
    """이미지 평균 RGB(선형). detail 모드에서 텍스처를 1 주변으로 재중심화하는 제수."""
    key = img.name
    if key in _MEAN_CACHE:
        return _MEAN_CACHE[key]
    import numpy as np
    a = np.empty(len(img.pixels), dtype=np.float32)
    img.pixels.foreach_get(a)
    a = a.reshape(-1, 4)[:, :3]
    m = tuple(float(max(0.02, v)) for v in a.mean(axis=0))
    _MEAN_CACHE[key] = m
    print("   mean", key, tuple(round(v, 3) for v in m))
    return m


def apply_skin_textured(meshes, tex_map, scale=1.6, strength=0.55, mode="value",
                        ao=0.45, ao_dist=0.5, edge=0.20, grad=0.32, height=None):
    """시안 E — 외부 이미지(생성 텍스처 등)를 재질별로 얹고 아틀라스에 굽는다.

    tex_map: {'wood': '/경로/tex_wood.png', 'stone': ..., 'metal': ..., 'none': ...} — guess_pattern 결과로 선택.
    mode 'value' = 텍스처를 명암 변조로만 사용(팔레트 hex 100% 유지, 권장) / 'color' = 텍스처 색을 그대로 사용.

    ※ 소스 이미지는 GLB에 실리지 않는다. 최종 산출물은 구워진 아틀라스 1장뿐이므로 소스는 1024든 2048이든
      런타임 비용이 0이다. 생성 텍스처를 쓰는 근거가 이것이다.
    """
    imgs, means = {}, {}
    for k, p in (tex_map or {}).items():
        imgs[k] = bpy.data.images.load(p, check_existing=True)
        means[k] = image_mean(imgs[k])
    if grad > 0 and height is None:
        height = _asset_height(meshes)
    done, used = 0, {}
    for o in meshes:
        for slot in o.material_slots:
            m = slot.material
            if not m or not m.use_nodes:
                continue
            pat = guess_pattern(m.name)
            if pat == "glow":
                # 발광부는 스킨도 아틀라스 병합도 하지 않는다 — collapse_to_atlas가 이 분류를 보존한다.
                used[m.name] = (pat, "(보존)")
                continue
            img = imgs.get(pat)  # 매칭 없으면 텍스처 없이 AO·그라디언트만
            _skin_material(m, ao, ao_dist, edge, 0.0, 0.0, "none", grad, height,
                           tex_img=img, tex_scale=scale, tex_strength=strength, tex_mode=mode,
                           tex_mean=means.get(pat))
            used[m.name] = (pat, img.name if img else "-")
            done += 1
    print("apply_skin_textured | materials:", done, "| mode", mode, "| scale", scale,
          "| strength", strength, "| grad", grad)
    for k, v in used.items():
        print("   ", k, "->", v)
    return done


def apply_material_split(meshes, metal_rough=(0.25, 0.28), wood_rough=0.95, stone_rough=0.85, glow=1.4):
    """시안 C — 텍스처 없이 파츠별 metallic·roughness·발광만 분리한다. 용량 증가 0.

    ※ metallic 상한 0.25 (실측 근거): 런타임에 **환경맵이 없다**(src/scene/renderer.js — PMREM·scene.environment 미설정).
      three.js MeshStandardMaterial은 반사할 환경이 없으면 metallic이 높을수록 어두워진다. 금속감은
      metallic이 아니라 **roughness 대비**(거친 목재 0.95 ↔ 매끈한 금속 0.28)로 만든다.
      Blender EEVEE는 월드 배경을 반사하므로 금속이 실제보다 좋아 보인다 — 금속 판정은 반드시 게임에서 한다.
    """
    n = 0
    for o in meshes:
        for slot in o.material_slots:
            m = slot.material
            if not m or not m.use_nodes:
                continue
            bsdf = next((x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED"), None)
            if not bsdf:
                continue
            pat = guess_pattern(m.name)
            if pat == "metal":
                bsdf.inputs["Metallic"].default_value = metal_rough[0]
                bsdf.inputs["Roughness"].default_value = metal_rough[1]
            elif pat == "wood":
                bsdf.inputs["Roughness"].default_value = wood_rough
            elif pat == "stone":
                bsdf.inputs["Roughness"].default_value = stone_rough
            if "Emission Strength" in bsdf.inputs and bsdf.inputs["Emission Strength"].default_value > 0:
                bsdf.inputs["Emission Strength"].default_value *= glow
            n += 1
    print("apply_material_split | materials:", n)
    return n


# ══════════════════════════ 베이크 ══════════════════════════

def _bake_targets(meshes, img):
    for o in meshes:
        for slot in o.material_slots:
            m = slot.material
            if not m or not m.use_nodes:
                continue
            nt = m.node_tree
            tex = next((x for x in nt.nodes if x.type == "TEX_IMAGE" and x.label == "__bake"), None)
            if tex is None:
                tex = nt.nodes.new("ShaderNodeTexImage")
                tex.label = "__bake"
                tex.location = (-1000, 400)
            tex.image = img
            for x in nt.nodes:
                x.select = False
            tex.select = True
            nt.nodes.active = tex


def _select(meshes):
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]


def _cycles(samples):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    try:
        sc.cycles.device = "CPU"
        sc.cycles.samples = samples
    except Exception as e:
        print("cycles setting warn:", e)


def bake_atlas(meshes, size=512, samples=16, name="skin_atlas"):
    """모든 파츠의 Base Color 체인을 아틀라스 1장에 굽는다(DIFFUSE/COLOR — 조명 성분 없음)."""
    img = bpy.data.images.get(name)
    if img:
        bpy.data.images.remove(img)
    img = bpy.data.images.new(name, size, size, alpha=False)
    _bake_targets(meshes, img)
    _select(meshes)
    _cycles(samples)
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"COLOR"}, use_clear=True,
                        margin=max(4, size // 64))
    print("BAKED color atlas", name, size, "px | samples", samples)
    return img


def bake_ao_pass(meshes, size=512, samples=32, name="skin_ao"):
    """AO 전용 베이크(폴백 사다리 1단계). multiply_into로 컬러 아틀라스에 합쳐 1장을 유지한다."""
    img = bpy.data.images.get(name)
    if img:
        bpy.data.images.remove(img)
    img = bpy.data.images.new(name, size, size, alpha=False)
    _bake_targets(meshes, img)
    _select(meshes)
    _cycles(samples)
    bpy.ops.object.bake(type="AO", use_clear=True, margin=max(4, size // 64))
    print("BAKED ao", name, size, "px")
    return img


def multiply_into(dst, src, strength=1.0):
    """dst 픽셀에 src를 곱한다(텍스처 장수를 1장으로 유지). strength<1이면 src를 흰색 쪽으로 완화."""
    import numpy as np
    a = np.empty(len(dst.pixels), dtype=np.float32)
    dst.pixels.foreach_get(a)
    b = np.empty(len(src.pixels), dtype=np.float32)
    src.pixels.foreach_get(b)
    a = a.reshape(-1, 4)
    b = b.reshape(-1, 4)
    f = 1.0 - strength + strength * b[:, :3]
    a[:, :3] *= f
    dst.pixels.foreach_set(a.reshape(-1))
    dst.update()
    print("multiplied", src.name, "into", dst.name, "| strength", strength)
    return dst


def atlas_variance(img):
    """아틀라스의 밝기 분산 — AO/패턴이 실제로 실렸는지 판정한다(단색이면 ~0)."""
    import numpy as np
    a = np.empty(len(img.pixels), dtype=np.float32)
    img.pixels.foreach_get(a)
    a = a.reshape(-1, 4)[:, :3]
    lum = a.mean(axis=1)
    v = float(lum.std())
    print("atlas variance:", round(v, 5), "(<0.01 이면 디테일 미반영 — 폴백 사다리 §6)")
    return v


def collapse_to_atlas(meshes, img, roughness=0.75, name="skin_mat", keep_glow=True):
    """비발광 파츠 머티리얼을 아틀라스 참조 단일 머티리얼로 교체.

    ※ **발광 머티리얼은 보존한다**(실측 사고 2026-07-31): 전부 병합하면 emissiveFactor·emissiveStrength가
      통째로 사라져 Lv3 광채·수정 발광·적 눈빛이 죽는다. 베이크(DIFFUSE/COLOR)는 발광을 담지 않으므로
      아틀라스로는 복원되지 않는다. 슬롯 목록과 순서는 그대로 두고 **슬롯의 머티리얼만 교체**해야
      폴리곤의 material_index가 어긋나지 않는다(슬롯을 지우면 파츠 색이 뒤섞인다).
    """
    mat = bpy.data.materials.get(name)
    if mat:
        bpy.data.materials.remove(mat)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    tex.location = (-400, 0)
    nt.links.new(bsdf.inputs["Base Color"], tex.outputs["Color"])
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = 0.0
    kept = []
    for o in meshes:
        for slot in o.material_slots:
            m = slot.material
            if not m:
                continue
            if keep_glow and guess_pattern(m.name) == "glow":
                kept.append(m.name)
                continue
            slot.material = mat
    print("collapsed to atlas material:", name, "| objects:", len(meshes),
          "| 발광 보존:", sorted(set(kept)) or "없음")
    return mat


# ══════════════════════════ 검수 렌더 ══════════════════════════

def _render_env(bg=0x9BA7B0, ground=None):
    """월드 배경 + 게임 조명(Hemi 근사 + Sun)을 세팅하고 정리용 오브젝트 목록을 반환."""
    sc = bpy.context.scene
    world = sc.world or bpy.data.worlds.new("skin_world")
    sc.world = world
    world.use_nodes = True
    bgn = next((n for n in world.node_tree.nodes if n.type == "BACKGROUND"), None)
    if bgn:
        bgn.inputs[0].default_value = hexrgb(bg)
        bgn.inputs[1].default_value = 0.9
    temp = []
    sun = bpy.data.objects.new("skin_sun", bpy.data.lights.new("skin_sun", "SUN"))
    sun.data.energy = 3.0
    # 게임 조명 방향(8,22,12)_game → (8,-12,22)_blender
    import mathutils
    d = mathutils.Vector((8, -12, 22)).normalized()
    sun.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(sun)
    temp.append(sun)
    if ground is not None:
        bpy.ops.mesh.primitive_plane_add(size=6, location=(0, 0, 0))
        pl = bpy.context.active_object
        pl.name = "skin_ground"
        apply_mat(pl, "skin_ground_mat", ground, roughness=1.0)
        temp.append(pl)
    try:
        sc.render.engine = "BLENDER_EEVEE"
    except TypeError:
        sc.render.engine = "BLENDER_EEVEE_NEXT"
    return temp


def _place_cam(dist, look_z, fov=GAME_CAM_FOV):
    import mathutils
    sc = bpy.context.scene
    cam = bpy.data.objects.new("skin_cam", bpy.data.cameras.new("skin_cam"))
    cam.data.lens_unit = "FOV"
    cam.data.angle = math.radians(fov)
    v = mathutils.Vector(GAME_CAM_DIR).normalized() * dist
    cam.location = (v.x, v.y, v.z)
    look = mathutils.Vector((0, 0, look_z)) - cam.location
    cam.rotation_euler = look.to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(cam)
    sc.camera = cam
    return cam


def _asset_height(meshes):
    return max(max((o.matrix_world @ mathutils_vec(v)).z for v in o.bound_box) for o in meshes)


def mathutils_vec(v):
    import mathutils
    return mathutils.Vector(v)


def _render_to(path, size_x, size_y):
    sc = bpy.context.scene
    os.makedirs(os.path.dirname(path), exist_ok=True)
    sc.render.resolution_x, sc.render.resolution_y = size_x, size_y
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = False
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print("SHOT", path)
    return path


def render_preview(name, meshes=None, size=512):
    """근접 3/4 뷰 — 스킨 디테일 자체를 본다. 게임 판정 근거는 render_gameview 쪽이다."""
    meshes = meshes or [o for o in bpy.context.scene.objects if o.type == "MESH"]
    h = _asset_height(meshes)
    temp = _render_env(ground=None)
    cam = _place_cam(dist=max(2.0, h * 2.6), look_z=h * 0.5)
    temp.append(cam)
    path = _render_to(os.path.join(SHOTS_DIR, f"skin_{name}.png"), size, size)
    for o in temp:
        bpy.data.objects.remove(o, do_unlink=True)
    return path


def render_gameview(name, meshes=None, size=400):
    """게임 카메라 각도·거리로 렌더 — 에셋이 화면에서 실제로 차지하는 픽셀 수(GAME_PX_TARGET)를 재현한다.

    이 그림에서 나아 보이지 않으면 그 스킨은 게임에서 나아 보이지 않는다. 채택 판정의 근거는 이쪽이다.
    """
    meshes = meshes or [o for o in bpy.context.scene.objects if o.type == "MESH"]
    h = _asset_height(meshes)
    # px = size * h / (2*d*tan(fov/2))  →  d = size*h / (px*2*tan(fov/2))
    d = size * h / (GAME_PX_TARGET * 2 * math.tan(math.radians(GAME_CAM_FOV / 2)))
    temp = _render_env(ground=PALETTE["grass"])
    cam = _place_cam(dist=d, look_z=h * 0.45)
    temp.append(cam)
    path = _render_to(os.path.join(SHOTS_DIR, f"skingame_{name}.png"), size, size)
    for o in temp:
        bpy.data.objects.remove(o, do_unlink=True)
    return path


# ══════════════════════════ export ══════════════════════════

def export_skinned(key, category, out_dir=None, suffix="", pack=True):
    """텍스처 임베드 + 클립 유지 export. 파일럿은 out_dir=PILOT_DIR로 — 승인 전 원본을 덮어쓰지 않는다."""
    if pack:
        for img in bpy.data.images:
            if img.users and not img.packed_file and img.source in {"GENERATED", "FILE"}:
                try:
                    img.pack()
                except Exception as e:
                    print("pack warn", img.name, e)
    d = out_dir or os.path.join(PROJECT, "assets", "models", category)
    os.makedirs(d, exist_ok=True)
    path = os.path.join(d, f"{key}{suffix}.glb")
    bpy.ops.object.select_all(action="SELECT")
    # export_apply=False — 임포트 모델엔 모디파이어가 없고, True는 애니메이션 오브젝트에서 사고를 낸다
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True,
                              export_animations=True, export_apply=False)
    print("EXPORTED_SKIN", path, os.path.getsize(path), "bytes | clips:", clip_names(),
          "| tris:", tri_count())
    return path


def skin_asset(key, category, tex_map, size=256, scale=1.2, strength=0.85, mode="detail",
               ao=0.45, ao_dist=0.5, edge=0.20, grad=0.32, icon=False, out_dir=None, suffix=""):
    """키 1개에 대한 스킨 전 사이클(롤아웃 단위). 리셋→임포트→UV→스킨→베이크→치환→export.

    out_dir 기본값은 `assets/models/{category}` — 즉 **원본을 덮어쓴다**. 승인 전에는 out_dir=PILOT_DIR을 준다.
    소스는 import_asset이 models_pre_skin 백업을 자동 우선 선택하므로, 재실행해도 이중 베이크가 나지 않는다.
    """
    reset_scene()
    meshes = import_asset(key, category)
    if not meshes:
        print("SKIP(no mesh)", key)
        return None
    before = clip_names()
    unwrap_atlas(meshes, margin=0.03)
    apply_skin_textured(meshes, tex_map, scale=scale, strength=strength, mode=mode,
                        ao=ao, ao_dist=ao_dist, edge=edge, grad=grad)
    img = bake_atlas(meshes, size=size, samples=24, name=f"atlas_{key}")
    collapse_to_atlas(meshes, img, roughness=0.8)
    if icon:
        render_icon(key)
    restore_nla()
    path = export_skinned(key, category, out_dir=out_dir, suffix=suffix)
    after = clip_names()
    if set(before) != set(after):
        print("!! CLIP MISMATCH", key, before, "->", after)
    return path


print("bpy_skin loaded:", ", ".join([
    "import_asset", "clip_names", "restore_nla", "part_colors", "unwrap_atlas",
    "apply_skin", "apply_material_split", "bake_atlas", "bake_ao_pass", "multiply_into",
    "atlas_variance", "collapse_to_atlas", "render_preview", "render_gameview", "export_skinned"]))
