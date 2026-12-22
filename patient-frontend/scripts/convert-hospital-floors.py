"""Convert three Blender GLBs to the cutaway geometry used by the mini program.

Usage: python scripts/convert-hospital-floors.py floor1.glb floor2.glb floor3.glb
Requires numpy and shapely. Run from patient-frontend.
"""

import json
import math
import struct
import sys
from pathlib import Path

import numpy as np
import shapely as shp

OUTPUT = Path("src/features/indoor-navigation/hospital-floors.json")
CROPS = [(-15, -16, 18.5, 12), (3, -16, 43, 12), (3, -10.5, 43, 12)]
COMPONENTS = {5121: "u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
KINDS = {
    "IfcWall": "walls", "IfcWallStandardCase": "walls", "IfcColumn": "columns",
    "IfcDoor": "doors", "IfcWindow": "windows", "IfcStair": "stairs",
}


def read_floor(path, level):
    with open(path, "rb") as stream:
        magic, version, _, length, chunk = struct.unpack("<4sIIII", stream.read(20))
        if (magic, version, chunk) != (b"glTF", 2, 0x4E4F534A):
            raise ValueError(f"{path} must be a GLB 2.0 model")
        model = json.loads(stream.read(length))
        length, kind = struct.unpack("<II", stream.read(8))
        if kind != 0x004E4942:
            raise ValueError(f"{path} must contain embedded mesh data")
        binary = stream.read(length)

    def accessor(index):
        info = model["accessors"][index]
        view = model["bufferViews"][info["bufferView"]]
        dtype = np.dtype(COMPONENTS[info["componentType"]])
        size = 3 if info["type"] == "VEC3" else 1
        offset = view.get("byteOffset", 0) + info.get("byteOffset", 0)
        stride = view.get("byteStride", size * dtype.itemsize)
        return np.ndarray((info["count"], size), dtype, binary, offset, (stride, dtype.itemsize))

    def transform(node):
        if "matrix" in node:
            return np.array(node["matrix"]).reshape(4, 4).T
        x, y, z, w = node.get("rotation", (0, 0, 0, 1))
        rotation = np.array([
            [1 - 2*(y*y + z*z), 2*(x*y - z*w), 2*(x*z + y*w)],
            [2*(x*y + z*w), 1 - 2*(x*x + z*z), 2*(y*z - x*w)],
            [2*(x*z - y*w), 2*(y*z + x*w), 1 - 2*(x*x + y*y)],
        ])
        matrix = np.eye(4)
        matrix[:3, :3] = rotation * node.get("scale", (1, 1, 1))
        matrix[:3, 3] = node.get("translation", (0, 0, 0))
        return matrix

    angle = math.radians(5)
    cos, sin = math.cos(angle), math.sin(angle)
    elevation = (165.6112, 171.6112, 176.6112)[level - 1]
    cut = elevation + 1.2
    geometry = {key: [] for key in dict.fromkeys(KINDS.values())}
    lifts = []
    pending = [(index, np.eye(4)) for index in model["scenes"][model.get("scene", 0)]["nodes"]]
    while pending:
        index, parent = pending.pop()
        node = model["nodes"][index]
        matrix = parent @ transform(node)
        pending.extend((child, matrix) for child in node.get("children", ()))
        name = node.get("name", "")
        category = KINDS.get(name.partition("/")[0])
        if "MetricLandingDoor2" in name:
            x, _, z = matrix[:3, 3]
            lifts.append((round(cos*x + sin*z - 22, 3), round(cos*z - sin*x + 125, 3)))
        if not category or "mesh" not in node:
            continue
        faces = []
        for primitive in model["meshes"][node["mesh"]]["primitives"]:
            points = accessor(primitive["attributes"]["POSITION"]) @ matrix[:3, :3].T + matrix[:3, 3]
            x, y, z = points.T
            points = np.column_stack((cos*x + sin*z - 22, cos*z - sin*x + 125, y))
            if points[:, 2].min() > cut or points[:, 2].max() < elevation + .14:
                continue
            if category != "walls":
                faces.append(shp.MultiPoint(points[:, :2]).convex_hull)
                continue
            indices = accessor(primitive["indices"]).ravel() if "indices" in primitive else np.arange(len(points))
            tris = points[indices.reshape(-1, 3)]
            lines = []
            for tri in tris[(tris[:, :, 2].min(axis=1) < cut) & (tris[:, :, 2].max(axis=1) > cut)]:
                hits = []
                for a, b in zip(tri, np.roll(tri, -1, axis=0)):
                    if (a[2] > cut) != (b[2] > cut):
                        hits.append((a + (b-a) * (cut-a[2]) / (b[2]-a[2]))[:2].round(4))
                if len(hits) == 2 and not np.array_equal(*hits):
                    lines.append(shp.LineString(hits))
            faces.extend(lines)
        if not faces:
            continue
        polygon = shp.build_area(shp.union_all(faces)) if category == "walls" else shp.union_all(faces).convex_hull
        if not polygon.is_empty:
            geometry[category].append(polygon)
    return geometry, sorted(set(lifts))


def polygons(geometry):
    return [
        [round(float(value), 3) for point in list(p.exterior.coords)[:-1] for value in point]
        for p in shp.get_parts(geometry.simplify(.015))
        if p.geom_type == "Polygon" and p.area >= .008
    ]


def export(paths):
    output = {}
    for level, path in enumerate(paths, 1):
        geometry, lifts = read_floor(path, level)
        bounds = CROPS[level - 1]
        crop = shp.box(*bounds)
        full_bounds = shp.union_all(geometry["walls"] + geometry["columns"]).bounds
        output[level] = {
            "detail": {
                "bounds": bounds,
                **{kind: [p for item in items for p in polygons(item.intersection(crop))]
                   for kind, items in geometry.items()},
            },
            "full": {
                "bounds": [round(v, 2) for v in full_bounds],
                **{kind: [p for item in items for p in polygons(item)] for kind, items in geometry.items()},
            },
            "lifts": lifts,
        }
        print(level, {kind: len(items) for kind, items in geometry.items()})
    OUTPUT.write_text(json.dumps(output, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    export(sys.argv[1:])
