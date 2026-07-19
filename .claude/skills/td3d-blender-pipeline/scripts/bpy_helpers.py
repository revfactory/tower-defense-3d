# TD3D Blender 헬퍼 — execute_blender_code로 이 파일 전체를 1회 실행하면 아래 함수·상수가 준비된다.
# 사용처: .claude/skills/td3d-blender-pipeline/SKILL.md §2
import bpy
import math
import os

PROJECT = "/Users/robin/Downloads/tower-defense-3d"

# 수정 골짜기(Crystal Valley) 팔레트 앵커 — 전 에셋은 이 hex에서만 색을 고른다 (팔레트 락)
PALETTE = {
    "grass":       0x6DBB58,  # 잔디 기본
    "grass_dark":  0x4E9A41,  # 잔디 변형/음영
    "path":        0xC9A66B,  # 흙길
    "path_dark":   0xA9854F,  # 길 경계
    "rock":        0x8D8D99,  # 바위/석재
    "rock_dark":   0x5F5F6B,  # 석재 음영
    "wood":        0x8B5A33,  # 목재
    "crystal":     0x59D6E6,  # 수정 (시그니처 색)
    "crystal_deep":0x2E8FBF,  # 수정 심부
    "arrow":       0x3E7BD6,  # 애로우 타워 포인트색
    "cannon":      0xD6743E,  # 캐논 타워 포인트색
    "frost":       0x9FE8F5,  # 프로스트 타워 포인트색
    "arcane":      0xA45AE0,  # 아케인 타워 포인트색
    "goblin":      0x7FBF3F,  # 고블린
    "orc":         0x4F8F3F,  # 오크
    "steel":       0x9AA4B5,  # 스틸 브루트
    "wasp":        0xE8C93E,  # 와스프 러너
    "golem":       0x6E5F73,  # 스톤 골렘 (보스)
    "danger":      0xD64545,  # 적 공통 포인트/HP색
    "gold":        0xF2C14E,  # 골드/보상
}


def hexrgb(h):
    """0xRRGGBB -> linear RGBA tuple (Principled BSDF base color용)."""
    r, g, b = ((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255
    def s2l(c):  # sRGB -> linear
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (s2l(r), s2l(g), s2l(b), 1.0)


def reset_scene():
    """씬 완전 리셋 — 매 에셋 제작 전 필수. 오브젝트·메쉬·머티리얼·액션 잔재를 제거한다."""
    bpy.ops.object.mode_set(mode="OBJECT") if bpy.context.object and bpy.context.object.mode != "OBJECT" else None
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.actions,
                 bpy.data.armatures, bpy.data.curves, bpy.data.images):
        for block in list(coll):
            if block.users == 0:
                coll.remove(block)
    print("scene reset ok")


def apply_mat(obj, name, hex_color, roughness=0.75, emission_hex=None, emission_strength=2.0):
    """단색 Principled 머티리얼 적용. 같은 name이 있으면 재사용(공유)."""
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        # 노드 이름은 UI 로케일에 따라 지역화된다(실측: 한국어 "프린시플드 BSDF") — 반드시 타입으로 찾는다
        bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        bsdf.inputs["Base Color"].default_value = hexrgb(hex_color)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = 0.0
        if emission_hex is not None:
            for sock, val in (("Emission Color", hexrgb(emission_hex)), ("Emission Strength", emission_strength)):
                if sock in bsdf.inputs:
                    bsdf.inputs[sock].default_value = val
    obj.data.materials.append(mat)
    return mat


def set_origin_bottom(objs):
    """오브젝트들을 합쳐 바닥 중심 피벗(접지면 Z=0, XY 중심 0)으로 정렬. 병합된 단일 오브젝트를 반환."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # 바운딩 박스 기준 바닥 중심으로 이동
    xs = [v[0] for v in obj.bound_box]; ys = [v[1] for v in obj.bound_box]; zs = [v[2] for v in obj.bound_box]
    cx, cy, z0 = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, min(zs)
    for v in obj.data.vertices:
        v.co.x -= cx; v.co.y -= cy; v.co.z -= z0
    obj.location = (0, 0, 0)
    return obj


def tri_count():
    """씬 전체 트라이앵글 수 (폴리 예산 검증용)."""
    total = 0
    for o in bpy.context.scene.objects:
        if o.type == "MESH":
            m = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
            m.calc_loop_triangles()
            total += len(m.loop_triangles)
    return total


def export_glb(key, category):
    """씬의 메쉬 전체를 assets/models/{category}/{key}.glb 로 export. 경로와 결과 크기를 출력."""
    out_dir = os.path.join(PROJECT, "assets", "models", category)
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, f"{key}.glb")
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True,
        export_animations=True, export_apply=True,
    )
    print("EXPORTED", path, os.path.getsize(path), "bytes, tris:", tri_count())
    return path


def frame_view():
    """뷰포트를 전체 오브젝트에 맞춘다 (스크린샷 검수 전 호출)."""
    for window in bpy.context.window_manager.windows:
        for area in window.screen.areas:
            if area.type == "VIEW_3D":
                for region in area.regions:
                    if region.type == "WINDOW":
                        with bpy.context.temp_override(window=window, area=area, region=region):
                            bpy.ops.object.select_all(action="SELECT")
                            bpy.ops.view3d.view_selected()
                        return True
    return False


def render_icon(key, size=256):
    """3/4 뷰 카메라 렌더로 투명 배경 아이콘 PNG 생성 -> assets/icons/{key}.png"""
    scene = bpy.context.scene
    cam_data = bpy.data.cameras.new("icon_cam")
    cam = bpy.data.objects.new("icon_cam", cam_data)
    scene.collection.objects.link(cam)
    # 대상 바운딩으로 거리 산출
    meshes = [o for o in scene.objects if o.type == "MESH"]
    zmax = max(max(v[2] for v in o.bound_box) * o.scale[2] + o.location[2] for o in meshes)
    r = max(1.5, zmax * 1.6)
    cam.location = (r, -r, zmax * 0.55 + r * 0.55)
    # 대상(높이 중간)을 바라보게
    import mathutils
    look = mathutils.Vector((0, 0, zmax * 0.45)) - cam.location
    cam.rotation_euler = look.to_track_quat("-Z", "Y").to_euler()
    sun = bpy.data.objects.new("icon_sun", bpy.data.lights.new("icon_sun", "SUN"))
    sun.rotation_euler = (math.radians(50), 0, math.radians(30))
    scene.collection.objects.link(sun)
    scene.camera = cam
    try:  # 4.2~4.x는 EEVEE_NEXT, 5.x는 다시 BLENDER_EEVEE (실측)
        scene.render.engine = "BLENDER_EEVEE"
    except TypeError:
        scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.film_transparent = True
    scene.render.resolution_x = scene.render.resolution_y = size
    out_dir = os.path.join(PROJECT, "assets", "icons")
    os.makedirs(out_dir, exist_ok=True)
    scene.render.filepath = os.path.join(out_dir, f"{key}.png")
    bpy.ops.render.render(write_still=True)
    # 정리
    for o in (cam, sun):
        bpy.data.objects.remove(o, do_unlink=True)
    print("ICON", scene.render.filepath)
    return scene.render.filepath


print("bpy_helpers loaded:", ", ".join(["reset_scene", "apply_mat", "set_origin_bottom",
      "tri_count", "export_glb", "frame_view", "render_icon", "PALETTE(%d)" % len(PALETTE)]))
