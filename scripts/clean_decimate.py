"""
Blender headless script: clean up and decimate a single .glb file.

Steps (same as doing it by hand in the UI):
  1. Edit Mode (Tab) > select all > Mesh > Clean Up > Merge by Distance
  2. Modifier > Decimate (Collapse, ratio) > Apply
  3. Export as .glb

Usage (normally called from clean_decimate.sh):
  blender -b --factory-startup -P clean_decimate.py -- IN.glb OUT.glb [RATIO] [MERGE_DIST]
"""
import sys

import bpy


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if len(argv) < 2:
        print("usage: blender -b -P clean_decimate.py -- IN.glb OUT.glb [RATIO] [MERGE_DIST]")
        sys.exit(2)
    src, dst = argv[0], argv[1]
    ratio = float(argv[2]) if len(argv) > 2 else 0.1
    merge_dist = float(argv[3]) if len(argv) > 3 else 0.0001  # Blender's default
    return src, dst, ratio, merge_dist


def mesh_objects():
    return [o for o in bpy.context.scene.objects if o.type == "MESH"]


def tri_count(objs):
    total = 0
    for o in objs:
        for p in o.data.polygons:
            total += len(p.vertices) - 2
    return total


def merge_by_distance(objs, dist):
    """Edit Mode > Select All > Mesh > Clean Up > Merge by Distance, on every mesh at once."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]

    before = sum(len(o.data.vertices) for o in objs)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.reveal()
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=dist)
    bpy.ops.object.mode_set(mode="OBJECT")
    after = sum(len(o.data.vertices) for o in objs)
    print(f"  merge by distance ({dist}): removed {before - after} vertices")


def decimate(obj, ratio):
    """Modifier > Decimate (Collapse) > Apply."""
    if obj.data.shape_keys:
        # Blender refuses to apply a modifier on a mesh with shape keys (morph targets).
        print(f"  WARNING: '{obj.name}' has shape keys, decimate skipped for this mesh")
        return

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    mod = obj.modifiers.new(name="Decimate", type="DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = ratio
    # Put it first so it is applied on the base mesh (e.g. before an Armature modifier).
    bpy.ops.object.modifier_move_to_index(modifier=mod.name, index=0)
    # single_user: meshes shared by several objects must be made unique to apply.
    bpy.ops.object.modifier_apply(modifier=mod.name, single_user=True)


def main():
    src, dst, ratio, merge_dist = parse_args()

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)

    objs = mesh_objects()
    if not objs:
        print(f"  no meshes in {src}, exporting unchanged")
    else:
        tris_before = tri_count(objs)
        merge_by_distance(objs, merge_dist)
        for o in objs:
            decimate(o, ratio)
        tris_after = tri_count(mesh_objects())
        print(f"  triangles: {tris_before} -> {tris_after}")

    bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB")
    print(f"  saved {dst}")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # make Blender exit non-zero so the shell script notices
        print(f"ERROR: {e}")
        sys.exit(1)
