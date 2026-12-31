"""Builds apps/web/public/game/models from the two CC0 KayKit packs. Only needed when models are added.

python scripts/pack-game-models.py <unpacked Adventurers pack> <unpacked Medieval Hexagon pack>

Keeps the named parts and animations, drops materials (the page sets them), stores normals as bytes and
removes animation channels that never move, so the files stay small enough for mobile data.
"""
import glob, json, os, shutil, struct, sys

ADV, HEX = sys.argv[1:3]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "apps", "web", "public", "game", "models")
TOWN = """building_castle_blue building_barracks_blue building_mine_blue building_tavern_blue building_blacksmith_blue
building_home_A_blue building_home_B_blue building_archeryrange_blue building_tower_base_blue building_tower_A_blue
building_tower_B_blue building_scaffolding wall_straight tree_single_A tree_single_B trees_A_medium trees_B_small
rock_single_C rock_single_E mountain_A cloud_big cloud_small barrel crate_A_big crate_open
resource_lumber resource_stone flag_blue target tent weaponrack wheelbarrow building_well_blue sack waterlily_A""".split()
HEROES = {
    "batir": ("Knight", ["1H_Sword", "Round_Shield", "Knight_Helmet", "Knight_Cape"]),
    "archer": ("Rogue_Hooded", ["2H_Crossbow", "Rogue_Cape"]),
    "builder": ("Barbarian", ["1H_Axe"]),
}
CLIPS = """Idle Walking_A Running_A 1H_Melee_Attack_Chop 1H_Melee_Attack_Slice_Diagonal 2H_Ranged_Shoot Death_A Cheer Interact""".split()
TYPE = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
CODE = {5121: "B", 5123: "H", 5125: "I", 5126: "f"}


def load(path):
    if path.endswith(".glb"):
        d = open(path, "rb").read()
        n = struct.unpack("<I", d[12:16])[0]
        return json.loads(d[20:20 + n]), d[28 + n:]
    j = json.load(open(path))
    return j, open(os.path.join(os.path.dirname(path), j["buffers"][0]["uri"]), "rb").read()


class Pack:
    def __init__(self):
        self.j = {"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": []}], "nodes": [], "meshes": [], "accessors": [], "bufferViews": []}
        self.b = bytearray()

    def data(self, raw, **acc):
        while len(self.b) % 4: self.b.append(0)
        view = {"buffer": 0, "byteOffset": len(self.b), "byteLength": len(raw)}
        if acc.pop("stride", 0): view["byteStride"] = 4
        self.b += raw
        self.j["bufferViews"].append(view)
        self.j["accessors"].append({"bufferView": len(self.j["bufferViews"]) - 1, **acc})
        return len(self.j["accessors"]) - 1

    def copy(self, j, b, i, normal=False):
        a = j["accessors"][i]
        v = read(j, b, i)
        extra = {k: a[k] for k in ("min", "max", "normalized") if k in a}
        if normal:
            raw = b"".join(struct.pack("<4b", *(max(-127, min(127, round(c * 127))) for c in v[k:k + 3]), 0) for k in range(0, len(v), 3))
            self.j["extensionsUsed"] = self.j["extensionsRequired"] = ["KHR_mesh_quantization"]
            return self.data(raw, stride=1, componentType=5120, normalized=True, count=a["count"], type="VEC3")
        return self.data(struct.pack("<%d%s" % (len(v), CODE[a["componentType"]]), *v), componentType=a["componentType"], count=a["count"], type=a["type"], **extra)

    def mesh(self, j, b, i):
        prims = []
        for p in j["meshes"][i]["primitives"]:
            at = {k: self.copy(j, b, v, k == "NORMAL") for k, v in p["attributes"].items() if k in ("POSITION", "NORMAL", "TEXCOORD_0", "JOINTS_0", "WEIGHTS_0")}
            prims.append({"attributes": at, "indices": self.copy(j, b, p["indices"])})
        self.j["meshes"].append({"primitives": prims})
        return len(self.j["meshes"]) - 1

    def save(self, name):
        while len(self.b) % 4: self.b.append(0)
        self.j["buffers"] = [{"byteLength": len(self.b)}]
        head = json.dumps({k: v for k, v in self.j.items() if v}, separators=(",", ":")).encode()
        head += b" " * (-len(head) % 4)
        with open(os.path.join(OUT, name), "wb") as f:
            f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(head) + len(self.b)) + struct.pack("<I4s", len(head), b"JSON") + head + struct.pack("<I4s", len(self.b), b"BIN\0") + self.b)
        print(name, 28 + len(head) + len(self.b))


def read(j, b, i):
    a = j["accessors"][i]
    v = j["bufferViews"][a["bufferView"]]
    n, c = TYPE[a["type"]], CODE[a["componentType"]]
    size = n * struct.calcsize(c)
    step, at = v.get("byteStride", size), v.get("byteOffset", 0) + a.get("byteOffset", 0)
    out = []
    for k in range(a["count"]): out += struct.unpack_from("<%d%s" % (n, c), b, at + k * step)
    return out


def nodes(p, j, b, keep):
    """Copies the node tree; a mesh node that is not wanted loses its mesh."""
    base = len(p.j["nodes"])
    for n in j["nodes"]:
        m = {k: n[k] for k in ("name", "translation", "rotation", "scale") if k in n}
        if "children" in n: m["children"] = [base + c for c in n["children"]]
        if "mesh" in n and keep(n):
            m["mesh"] = p.mesh(j, b, n["mesh"])
            if "skin" in n: m["skin"] = 0
        p.j["nodes"].append(m)
    p.j["scenes"][0]["nodes"] += [base + n for n in j["scenes"][j.get("scene", 0)]["nodes"]]
    return base


town = Pack()
files = {os.path.basename(f)[:-5]: f for f in glob.glob(HEX + "/addons/*/Assets/gltf/**/*.gltf", recursive=True)}
for name in TOWN:
    j, b = load(files[name])
    nodes(town, j, b, lambda n: True)
town.save("town.glb")
shutil.copy(os.path.join(os.path.dirname(files["building_castle_blue"]), "hexagons_medieval.png"), os.path.join(OUT, "town.png"))

folder = glob.glob(ADV + "/addons/*/Characters/gltf")[0]
for name, (file, props) in HEROES.items():
    j, b = load(f"{folder}/{file}.glb")
    p = Pack()
    nodes(p, j, b, lambda n: "skin" in n or n["name"] in props)
    s = j["skins"][0]
    p.j["skins"] = [{"joints": s["joints"], "inverseBindMatrices": p.copy(j, b, s["inverseBindMatrices"])}]
    p.save(name + ".glb")
    shutil.copy(f"{folder}/{file.split('_')[0].lower()}_texture.png", os.path.join(OUT, name + ".png"))

j, b = load(folder + "/Knight.glb")
p = Pack()
nodes(p, j, b, lambda n: False)
p.j["animations"] = []
REST = {"translation": [0, 0, 0], "rotation": [0, 0, 0, 1], "scale": [1, 1, 1]}
for a in j["animations"]:
    if a["name"] not in CLIPS: continue
    out, times = {"name": a["name"], "channels": [], "samplers": []}, {}
    for c in a["channels"]:
        s, path = a["samplers"][c["sampler"]], c["target"]["path"]
        v, n = read(j, b, s["output"]), 4 if path == "rotation" else 3
        rest = j["nodes"][c["target"]["node"]].get(path, REST[path])
        if all(abs(v[k] - rest[k % n]) < 1e-4 for k in range(len(v))): continue
        if s["input"] not in times: times[s["input"]] = p.copy(j, b, s["input"])
        out["samplers"].append({"input": times[s["input"]], "output": p.copy(j, b, s["output"]), "interpolation": s.get("interpolation", "LINEAR")})
        out["channels"].append({"sampler": len(out["samplers"]) - 1, "target": c["target"]})
    p.j["animations"].append(out)
p.save("moves.glb")
with open(os.path.join(OUT, "LICENSE.txt"), "w") as f:
    f.write("3D models and animations: KayKit Adventurers 1.0 and Medieval Hexagon Pack 1.0 by Kay Lousberg\n(www.kaylousberg.com), Creative Commons Zero (CC0). Packed by scripts/pack-game-models.py.\n")
