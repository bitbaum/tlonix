"""Writes site/js/molecules-data.js: every molecule in the sky, from its real structure.

Each molecule is given as SMILES and goes through RDKit twice:
  - a 2D depiction (the skeletal formula a chemist would draw), for pictures that lie flat;
  - a 3D conformer (ETKDG, then MMFF), for the sky, where it turns slowly about a drifting axis.
Heavy atoms only, in units of one C-C bond (1.5 A). Aromatic rings are kekulized, so double bonds are real.
Two shapes are built by hand: the C60 cage (a truncated icosahedron) and a short turn of B-DNA,
drawn coarse-grained by its phosphates, sugars and paired bases.

Run (RDKit from nixpkgs):
  nix shell --impure --expr 'with import <nixpkgs> {}; python3.withPackages (p: [p.rdkit])' \
    -c python3 scripts/art/molecules.py [key ...]

With keys, only those are made anew (or added) and every other molecule stays exactly as it is.
Then distro/worlds/sync.sh carries them to the wallpaper.
"""

import itertools
import math
import os
import sys

from rdkit import Chem
from rdkit.Chem import AllChem, rdDepictor

OUT = os.path.join(os.path.dirname(__file__), "..", "..", "site", "js", "molecules-data.js")
UNIT = 1.5  # one C-C bond, in angstrom (RDKit's depiction uses the same length)

# key, name (the body's and science's molecules by their real names; the others by a name an insider knows), what it is, SMILES (PubChem's, checked against the formula below)
MOLS = [
    ("dmt", "Liana", "DMT", "CN(C)CCc1c[nH]c2ccccc12", "C12H16N2"),
    ("meo", "Bufo", "5-MeO-DMT", "CN(C)CCc1c[nH]c2ccc(OC)cc12", "C13H18N2O"),
    ("psilocybin", "Caro Deorum", "psilocybin", "CN(C)CCc1c[nH]c2cccc(OP(=O)(O)O)c12", "C12H17N2O4P"),
    ("serotonin", "Serotonin", "serotonin", "NCCc1c[nH]c2ccc(O)cc12", "C10H12N2O"),
    ("lsd", "Birota", "LSD", "CCN(CC)C(=O)[C@H]1CN([C@@H]2Cc3c[nH]c4cccc(C2=C1)c34)C", "C20H25N3O"),
    ("mdma", "Adam", "MDMA", "CC(NC)Cc1ccc2OCOc2c1", "C11H15NO2"),
    ("2cb", "Nexus", "2C-B", "COc1cc(CCN)c(OC)cc1Br", "C10H14BrNO2"),
    ("mescaline", "Porta", "mescaline", "COc1cc(CCN)cc(OC)c1OC", "C11H17NO3"),
    ("ketamine", "Foramen", "ketamine", "CNC1(CCCCC1=O)c1ccccc1Cl", "C13H16ClNO"),
    ("oxytocin", "Oxytocin", "oxytocin",
     "CC[C@H](C)[C@H]1C(=O)N[C@H](C(=O)N[C@H](C(=O)N[C@@H](CSSC[C@@H](C(=O)N[C@H](C(=O)N1)CC2=CC=C(C=C2)O)N)"
     "C(=O)N3CCC[C@H]3C(=O)N[C@@H](CC(C)C)C(=O)NCC(=O)N)CC(=O)N)CCC(=O)N", "C43H66N12O12S2"),
    ("caffeine", "Caffeine", "caffeine", "CN1C=NC2=C1C(=O)N(C(=O)N2C)C", "C8H10N4O2"),
    ("dopamine", "Dopamine", "dopamine", "NCCc1ccc(O)c(O)c1", "C8H11NO2"),
    ("anandamide", "Anandamide", "anandamide", "CCCCC/C=C\\C/C=C\\C/C=C\\C/C=C\\CCCC(=O)NCCO", "C22H37NO2"),
    ("atp", "ATP", "ATP",
     "Nc1ncnc2c1ncn2[C@@H]1O[C@H](COP(=O)(O)OP(=O)(O)OP(=O)(O)O)[C@@H](O)[C@H]1O", "C10H16N5O13P3"),
]


def formula(m):
    from rdkit.Chem.rdMolDescriptors import CalcMolFormula
    return CalcMolFormula(m)


def principal(xyz):
    """Centre on the centroid and turn onto the principal axes, broadest face first."""
    n = len(xyz)
    c = [sum(p[i] for p in xyz) / n for i in range(3)]
    q = [[p[i] - c[i] for i in range(3)] for p in xyz]
    cov = [[sum(p[i] * p[j] for p in q) for j in range(3)] for i in range(3)]
    axes = []
    m = [row[:] for row in cov]
    for _ in range(3):  # power iteration with deflation; plenty for a 3x3
        v = [1.0, 0.7, 0.3]
        for a in axes:
            d = sum(v[i] * a[i] for i in range(3)); v = [v[i] - d * a[i] for i in range(3)]
        for _ in range(200):
            w = [sum(m[i][j] * v[j] for j in range(3)) for i in range(3)]
            for a in axes:
                d = sum(w[i] * a[i] for i in range(3)); w = [w[i] - d * a[i] for i in range(3)]
            nrm = math.sqrt(sum(x * x for x in w)) or 1
            v = [x / nrm for x in w]
        axes.append(v)
    return [[sum(p[i] * a[i] for i in range(3)) for a in axes] for p in q]


def centre2(xy):
    n = len(xy)
    cx, cy = sum(p[0] for p in xy) / n, sum(p[1] for p in xy) / n
    return [[p[0] - cx, p[1] - cy] for p in xy]


def from_smiles(smi, want):
    m = Chem.MolFromSmiles(smi)
    got = formula(m)
    assert got == want, f"{smi}: {got} != {want}"
    Chem.Kekulize(m, clearAromaticFlags=True)
    rdDepictor.SetPreferCoordGen(True)
    rdDepictor.Compute2DCoords(m)
    c2 = m.GetConformer()
    xy = [[c2.GetAtomPosition(i).x, c2.GetAtomPosition(i).y] for i in range(m.GetNumAtoms())]
    mean = sum(math.dist(xy[b.GetBeginAtomIdx()], xy[b.GetEndAtomIdx()]) for b in m.GetBonds()) / m.GetNumBonds()
    xy = [[x / mean, y / mean] for x, y in xy]  # the depiction's own bond length, whatever the layout engine uses
    mh = Chem.AddHs(m)
    ps = AllChem.ETKDGv3(); ps.randomSeed = 7
    cids = list(AllChem.EmbedMultipleConfs(mh, numConfs=24, params=ps))
    assert cids, smi
    AllChem.MMFFOptimizeMoleculeConfs(mh, maxIters=2000)
    # of the low-energy shapes, the most open one: in vacuum a chain like anandamide's curls into a ball,
    # which says less about it than the stretched shape it also takes
    def gyration(cid):
        c = mh.GetConformer(cid); ps3 = [c.GetAtomPosition(i) for i in range(m.GetNumAtoms())]
        cx = sum(q.x for q in ps3) / len(ps3); cy = sum(q.y for q in ps3) / len(ps3); cz = sum(q.z for q in ps3) / len(ps3)
        return sum((q.x - cx) ** 2 + (q.y - cy) ** 2 + (q.z - cz) ** 2 for q in ps3)
    c3 = mh.GetConformer(max(cids, key=gyration))
    xyz = [[c3.GetAtomPosition(i).x / UNIT, c3.GetAtomPosition(i).y / UNIT, c3.GetAtomPosition(i).z / UNIT] for i in range(m.GetNumAtoms())]
    els = [a.GetSymbol() for a in m.GetAtoms()]
    bonds = [(b.GetBeginAtomIdx(), b.GetEndAtomIdx(), int(b.GetBondTypeAsDouble())) for b in m.GetBonds()]
    return els, centre2(xy), principal(xyz), bonds


def c60():
    phi = (1 + 5 ** 0.5) / 2
    base = [(0, 1, 3 * phi), (1, 2 + phi, 2 * phi), (phi, 2, 2 * phi + 1)]
    pts = set()
    for b in base:
        for p in [(b[0], b[1], b[2]), (b[1], b[2], b[0]), (b[2], b[0], b[1])]:  # the even permutations
            for s in itertools.product([1, -1], repeat=3):
                pts.add(tuple(round(p[i] * s[i], 6) for i in range(3)))
    pts = sorted(pts)
    assert len(pts) == 60
    edges = [(i, j) for i in range(60) for j in range(i + 1, 60) if abs(math.dist(pts[i], pts[j]) - 2) < 1e-3]
    assert len(edges) == 90
    # the 30 bonds between two hexagons are the double ones: every bond that is no side of a pentagon
    nb = {i: {j for e in edges for j in e if i in e and j != i} for i in range(60)}
    in5 = set()
    for a in range(60):
        for b in nb[a]:
            for c in nb[b] - {a}:
                for d in nb[c] - {a, b}:
                    for e in nb[d] - {a, b, c}:
                        if a in nb[e]:
                            ring = [a, b, c, d, e]
                            in5 |= {tuple(sorted((ring[k], ring[(k + 1) % 5]))) for k in range(5)}
    bonds = [(i, j, 1 if (i, j) in in5 else 2) for i, j in edges]
    assert sum(1 for b in bonds if b[2] == 2) == 30
    xyz = principal([[c / 2 for c in p] for p in pts])  # edge 2 -> one bond
    xy = centre2([[p[0], p[1]] for p in xyz])
    return ["C"] * 60, xy, xyz, bonds


def dna(pairs=11):
    """One turn of B-DNA and a step more: per base pair a phosphate and a sugar on each strand, and the two bases
    meeting in the middle. 10.5 pairs a turn, 3.38 A apart; phosphates at 8.9 A from the axis, sugars at 5.9 A;
    the second strand runs the other way, 144 degrees round (the minor groove)."""
    els, xyz, bonds = [], [], []
    def add(el, r, a, z):
        els.append(el); xyz.append([r * math.cos(a) / UNIT, r * math.sin(a) / UNIT, z / UNIT]); return len(els) - 1
    prev = None
    for i in range(pairs):
        t, z = math.radians(360 / 10.5 * i), 3.38 * i - 3.38 * (pairs - 1) / 2
        pa, sa = add("P", 8.9, t, z), add("C", 5.9, t + math.radians(18), z)
        pb, sb = add("P", 8.9, t + math.radians(144), z), add("C", 5.9, t + math.radians(126), z)
        ba, bb = add("N", 2.6, t + math.radians(40), z), add("N", 2.6, t + math.radians(104), z)
        bonds += [(pa, sa, 1), (sa, ba, 1), (ba, bb, 1), (bb, sb, 1), (sb, pb, 1)]
        if prev:
            bonds += [(prev[0], pa, 1), (prev[1], pb, 1)]
        prev = (pa, pb)
    xyz = [[p[2], p[0], p[1]] for p in xyz]  # lying down, the long way across
    return els, centre2([[p[0], p[1]] for p in xyz]), xyz, bonds


def js(key, name, what, els, xy, xyz, bonds):
    ids = [f"{e}{i}" for i, e in enumerate(els)]
    f = lambda v: f"{v:.2f}".rstrip("0").rstrip(".") if abs(v) >= 0.005 else "0"
    atoms = ", ".join(f"{ids[i]}: [{f(p[0])}, {f(p[1])}]" for i, p in enumerate(xy))
    xyzs = ", ".join(f"[{f(p[0])}, {f(p[1])}, {f(p[2])}]" for p in xyz)
    bs = ", ".join(f'["{ids[a]}", "{ids[b]}"' + (f", {o}]" if o != 1 else "]") for a, b, o in bonds)
    k = key if key.isidentifier() else f'"{key}"'
    return f'  {k}: {{ name: "{name}", what: "{what}",\n    atoms: {{ {atoms} }},\n    xyz: [{xyzs}],\n    bonds: [{bs}] }},\n'


def some(keys):
    with open(OUT) as fh:
        text = fh.read()
    for key, name, what, smi, want in MOLS:
        if key not in keys:
            continue
        head, new = f"\n  {key if key.isidentifier() else chr(34) + key + chr(34)}: {{", js(key, name, what, *from_smiles(smi, want))
        if head in text:
            i = text.index(head) + 1
            text = text[:i] + new + text[text.index("] },\n", i) + 5:]
        else:
            i = text.index("\n  oxytocin: {") + 1  # beside its own kind, before the body's
            text = text[:i] + new + text[i:]
    with open(OUT, "w") as fh:
        fh.write(text)


def main():
    if sys.argv[1:]:
        return some(sys.argv[1:])
    out = ["// Generated by tools/art/molecules.py from each molecule's real structure (RDKit). Do not edit by hand.\n",
           "// atoms: the 2D skeletal formula, in bonds (y up); xyz: a 3D conformer in the same atom order, on its principal axes;\n",
           "// an atom's id starts with its element. [a, b, 2] is a double bond.\n",
           "const MOLECULES = {\n"]
    for key, name, what, smi, want in MOLS:
        out.append(js(key, name, what, *from_smiles(smi, want)))
    out.append(js("c60", "Buckminsterfullerene", "buckminsterfullerene, C60", *c60()))
    out.append(js("dna", "DNA", "a turn of DNA", *dna()))
    out.append("};\n")
    with open(OUT, "w") as fh:
        fh.write("".join(out))
    print("wrote", os.path.normpath(OUT), sum(len(s) for s in out), "bytes")


if __name__ == "__main__":
    main()
