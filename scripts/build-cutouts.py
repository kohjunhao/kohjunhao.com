"""Cuts the foreground trees of the harbour scene out of the 1828 engraving.

usage: python3 -I scripts/build-cutouts.py [name ...]     (no name builds all five)

Reads data/raw/singapore-1828.jpg and data/cutouts/*.png, and writes public/harbour/*.webp.
The red channel is the tone of the print, the alpha channel is the mask.

data/cutouts holds rough masks at scan size, white where the first hand cut kept the print.
They only say which trees belong to a layer. The edges come from the ink in the scan, and,
where a trunk crosses houses of its own tone, from the outlines traced in CUTS below.
"""
import sys
from io import BytesIO
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.special import ndtri

ROOT = Path(__file__).resolve().parent.parent
SCAN = ROOT / "data" / "raw" / "singapore-1828.jpg"
GUIDES = ROOT / "data" / "cutouts"
OUT = ROOT / "public" / "harbour"

# Greys of solid ink and bare paper in the scan, and what they become in the files.
SCAN_INK, SCAN_PAPER = 56.0, 232.0
FILE_INK, FILE_PAPER = 30.0, 238.0
# Scan pixels read around each crop, so filters have real print past the edge.
MARGIN = 24
# How far a leaf may sit from the rough mask and still belong to the tree, in scan pixels.
REACH = 62
# Share of the way from the paper round a leaf to solid ink at which the leaf starts.
LEAF_EDGE = 0.17
SMALLEST_LEAF = 26
SMALLEST_GAP = 9
# Bare paper along an edge is cut away until the first ink, up to this far in, in scan pixels.
RIM = 2.6
# 1 prints pure ink and paper, 0 keeps the greys of the scan.
CRISPNESS = 0.75
# The scene's shader turns lightness into ink between these two values.
SHADER_INK, SHADER_PAPER = 0.13, 0.86
# The scan is flat: open the mid tones a little, and lift each leaf off the one behind it.
OPEN_TONES = 1.2
LEAF_RELIEF = 0.75

# All coordinates are scan pixels inside the layer's own crop.
#   box     x, y, width, height of the crop in the scan
#   size    pixel size of the file
#   leaves  areas where foliage and twigs stand against open sky or sea
#   dense   crowns whose sunlit leaves are as pale as the sky, where the rough mask is trusted
#   skip    parts of those areas that belong to something else
#   trunks  outlines as (y, left, right), snapped to the nearest edge of the print
#   keep    areas inside the mask whatever their tone
CUTS = {
    "left": {
        "box": (691, 105, 1432, 1128),
        "size": (3000, 2361),
        "small": (1500, 1180),
        "quality": 18,
        "small_quality": 12,
        "leaves": [
            [(0, 0), (1432, 0), (1432, 380), (1370, 385), (1303, 430), (1303, 480), (1297, 520),
             (1299, 560), (1330, 610), (1330, 650), (1309, 675), (1309, 712), (1180, 730),
             (1060, 727), (950, 727), (950, 690), (0, 690)],
            [(945, 770), (1010, 770), (1012, 850), (1000, 872), (1000, 975), (956, 976), (945, 960)],
            [(1066, 988), (1119, 988), (1119, 1030), (1066, 1030)],
        ],
        "dense": [[(560, 100), (780, 100), (780, 150), (925, 140), (925, 320), (1085, 310), (1085, 420),
                   (1040, 495), (965, 495), (880, 440), (780, 400), (560, 430)],
                  [(945, 764), (985, 764), (985, 975), (945, 960)]],
        "skip": [[(0, 330), (215, 330), (215, 470), (150, 520), (215, 560), (150, 690), (0, 690)],
                 [(1012, 864), (994, 872), (986, 880), (988, 888), (1001, 897), (1004, 915), (1002, 926), (1012, 926)]],
        "trunks": [
            [(575, 927, 949), (600, 923, 943), (640, 921, 941), (680, 921, 941), (700, 921, 942),
             (730, 923, 945), (760, 925, 948), (780, 925, 947), (850, 925, 942), (900, 925, 940),
             (920, 925, 943), (940, 925, 948), (960, 924, 951), (1000, 923, 953), (1020, 920, 954),
             (1035, 914, 954), (1050, 908, 955)],
            [(560, 1060, 1072), (600, 1053, 1068), (640, 1049, 1067), (680, 1046, 1067),
             (720, 1043, 1066), (740, 1041, 1064), (760, 1036, 1060), (780, 1031, 1057),
             (820, 1024, 1049), (860, 1015, 1041), (900, 1011, 1037), (940, 1007, 1034),
             (980, 1003, 1032), (1000, 1002, 1032), (1020, 1000, 1035), (1040, 997, 1039)],
            [(728, 1130, 1154), (760, 1128, 1150), (800, 1122, 1143), (850, 1116, 1138),
             (870, 1115, 1138), (900, 1117, 1140), (940, 1119, 1142), (980, 1119, 1141),
             (1010, 1118, 1140), (1030, 1116, 1145)],
            [(728, 1191, 1206), (760, 1192, 1206), (800, 1192, 1208), (840, 1191, 1208),
             (880, 1188, 1205), (920, 1187, 1205), (950, 1189, 1208), (980, 1192, 1212),
             (1000, 1195, 1218), (1018, 1196, 1224)],
        ],
        "keep": [
            [(935, 780), (948, 780), (948, 940), (951, 960), (940, 950)],
            [(690, 1128), (690, 1050), (708, 1048), (722, 1046), (729, 1040), (731, 1032), (738, 1028),
             (747, 1030), (751, 1037), (749, 1045), (752, 1053), (760, 1054), (762, 1039), (765, 1030),
             (772, 1026), (779, 1029), (782, 1036), (780, 1048), (792, 1046), (800, 1041), (802, 1031),
             (806, 1025), (813, 1025), (819, 1032), (816, 1044), (821, 1052), (850, 1048), (880, 1047),
             (908, 1047), (955, 1050), (975, 1046), (998, 1043), (1025, 1031), (1040, 1029), (1060, 1027),
             (1072, 1020), (1080, 1012), (1095, 1007), (1119, 1005), (1141, 1019), (1165, 1024), (1192, 1019), (1230, 1011),
             (1250, 1012), (1300, 1014), (1320, 1020), (1340, 1025), (1360, 1019), (1380, 1011),
             (1400, 1010), (1432, 1012), (1432, 1128)],
        ],
        # Below this row and left of this column the rough mask is used as it is.
        "guide_only": [(0, 690), (690, 690), (690, 1128), (0, 1128)],
        "guide_wide": [(690, 690), (945, 690), (945, 990), (690, 1000)],
        # The home view hides everything left of about x 830 at every window shape, so the part well
        # inside that is kept softer to save weight.
        "unseen": (690, 770),
        # The fold of the book, a pale rule down the plate.
        "fold": (478, 512),
    },
    "right": {
        "box": (2481, 105, 1017, 1128),
        "size": (2130, 2361),
        "small": (1065, 1180),
        "quality": 20,
        "small_quality": 12,
        "leaves": [[(0, 0), (1017, 0), (1017, 440), (985, 460), (985, 690), (0, 690)]],
        "skip": [[(0, 0), (60, 0), (40, 60), (0, 70)], [(0, 440), (250, 440), (250, 690), (0, 690)]],
        "trunks": [
            [(405, 477, 513), (420, 471, 511), (440, 469, 511), (480, 465, 507), (510, 461, 508),
             (540, 452, 512), (570, 453, 512), (600, 457, 506), (640, 457, 505), (660, 453, 507),
             (680, 451, 507), (700, 453, 508), (720, 459, 512), (740, 464, 515), (760, 467, 521),
             (780, 467, 527), (800, 468, 531), (840, 470, 533), (870, 471, 534), (900, 469, 537),
             (920, 467, 538), (940, 464, 538), (960, 462, 537), (980, 455, 542), (990, 448, 549),
             (1000, 434, 560), (1010, 420, 588)],
        ],
        "keep": [
            [(0, 1128), (52, 1092), (104, 1056), (150, 1032), (185, 1011), (205, 1001), (225, 997),
             (250, 995), (290, 995), (310, 1001), (340, 1004), (380, 1001), (433, 999), (560, 1001),
             (590, 1009), (620, 1011), (700, 1011), (760, 1014), (800, 1014), (850, 1016), (931, 1020),
             (934, 1015), (939, 1012), (935, 1007), (935, 1001), (941, 999), (947, 1001), (947, 1008),
             (944, 1013), (950, 1018), (955, 1018), (956, 1009), (961, 1003), (959, 998), (963, 995),
             (968, 997), (969, 1005), (973, 1019), (1017, 1019), (1017, 1128)],
        ],
    },
    "tree1": {
        "box": (1987, 470, 344, 642),
        "size": (480, 896),
        "quality": 30,
        "leaves": [[(0, 0), (344, 0), (344, 420), (235, 430), (215, 480), (165, 456), (130, 456), (0, 440)]],
        "skip": [[(0, 0), (344, 0), (344, 5), (0, 5)], [(0, 236), (30, 236), (34, 300), (0, 310)], [(0, 380), (88, 380), (88, 440), (0, 440)],
                 [(222, 398), (344, 398), (344, 480), (222, 480)]],
        "trunks": [
            [(448, 137, 161), (470, 141, 157), (500, 143, 158), (540, 143, 159), (580, 142, 159),
             (620, 139, 159), (642, 137, 160)],
        ],
        "keep": [],
    },
    "tree2": {
        "box": (3477, 499, 280, 659),
        "size": (390, 920),
        "quality": 30,
        "leaves": [[(0, 0), (280, 0), (280, 240), (225, 262), (225, 340), (145, 378), (95, 378), (0, 355)]],
        "skip": [],
        "trunks": [
            [(376, 106, 117), (395, 100, 109), (420, 97, 105), (450, 93, 99), (470, 85, 95),
             (500, 80, 91), (540, 76, 88), (580, 72, 87), (620, 68, 85), (659, 65, 85)],
        ],
        "keep": [],
    },
    "bush": {
        "box": (161, 958, 146, 136),
        "size": (306, 285),
        "quality": 30,
        "leaves": [],
        "skip": [[(146, 40), (124, 42), (133, 55), (140, 66), (142, 78), (137, 88), (126, 97), (146, 100)],
                 [(0, 40), (18, 50), (8, 61), (3, 73), (5, 85), (13, 97), (0, 104)],
                 [(146, 104), (128, 112), (140, 120), (136, 136), (146, 136)]],
        "trunks": [],
        "keep": [],
        "guide_only": [(0, 0), (146, 0), (146, 136), (0, 136)],
    },
}


def blur(img, sigma):
    return cv2.GaussianBlur(img, (0, 0), sigma, borderType=cv2.BORDER_REFLECT)


def ramp(x, lo, hi):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def area(shape, polygons):
    """Mask of a list of polygons, in scan pixels."""
    out = np.zeros(shape, np.uint8)
    for p in polygons:
        cv2.fillPoly(out, [np.round(np.array(p) * 16).astype(np.int32)], 1, shift=4)
    return out > 0


def paper_around(img, tree, near=None):
    """Tone of the sky or sea behind each pixel, spread in from where no tree stands."""
    open_ = (~tree).astype(np.float32)
    if near is not None:
        # Lean towards the brighter side of what is left, because stray leaves are always darker than sky.
        open_ *= np.exp(np.clip((img - near) / 8, -6, 3))
    total = np.zeros_like(img)
    weight = np.full_like(img, 1e-9)
    for sigma, trust in ((10, 1.0), (30, 1e-2), (90, 1e-4)):
        total += trust * blur(img * open_, sigma)
        weight += trust * blur(open_, sigma)
    return total / weight


def drop_small(mask, smallest):
    label, n = ndi.label(mask)
    if not n:
        return mask
    size = ndi.sum_labels(mask, label, np.arange(n + 1))
    return (size >= smallest)[label] & mask


def leaves(soft, guide, where, dense):
    """Foliage and twigs against open sky: positive inside, in units of tone."""
    tree = ndi.binary_dilation(guide, iterations=18)
    field = None
    paper = paper_around(soft, tree)
    for _ in range(4):
        paper = paper_around(soft, tree, paper)
        edge = paper - LEAF_EDGE * (paper - SCAN_INK)
        field = edge - soft
        dark = drop_small((field > 0) & where, SMALLEST_LEAF)
        tree = ndi.binary_dilation(dark, iterations=3)
    near = ndi.distance_transform_edt(~guide) < REACH
    label, n = ndi.label(dark, np.ones((3, 3)))
    touching = np.zeros(n + 1, bool)
    touching[np.unique(label[near & dark])] = True
    touching[0] = False
    dark = touching[label]
    # Sunlit leaves and bark inside a tree are as pale as the sky: only a gap that is truly sky stays open.
    gap, n = ndi.label(~dark)
    if n:
        ids = np.arange(n + 1)
        size = ndi.sum_labels(np.ones_like(soft), gap, ids)
        lift = ndi.maximum(soft - paper, gap, ids)
        shut = (size < SMALLEST_GAP) | ((size < 400) & (lift < -24))
        dark |= shut[gap]
    dark |= dense & guide & where
    field = np.where(dark, np.maximum(field, 1.5), np.minimum(field, -1.5))
    return np.where(where, field, -40)


def snap(soft, rows, side, reach=4):
    """Follows one side of a trunk down the print, within a few pixels of its traced outline."""
    ys = np.arange(rows[0][0], min(rows[-1][0] + 1, soft.shape[0]))
    trace = np.interp(ys, [r[0] for r in rows], [r[side] for r in rows])
    steps = np.arange(-reach, reach + 0.01, 0.5)
    outward = -1 if side == 1 else 1
    x = (trace[:, None] + steps[None]).astype(np.float32)
    y = np.repeat(ys[:, None], len(steps), 1).astype(np.float32)
    at = lambda dx: cv2.remap(soft, x + np.float32(dx), y, cv2.INTER_LINEAR)
    cost = -(at(1.5 * outward) - at(-1.5 * outward)) + 1.2 * np.abs(steps)[None]
    best = cost.copy()
    back = np.zeros(cost.shape, int)
    turn = 14.0 * np.abs(steps[:, None] - steps[None])
    for i in range(1, len(ys)):
        ways = best[i - 1][None] + turn
        back[i] = ways.argmin(1)
        best[i] += ways.min(1)
    k = int(best[-1].argmin())
    path = np.zeros(len(ys))
    for i in range(len(ys) - 1, -1, -1):
        path[i] = trace[i] + steps[k]
        k = back[i][k]
    return ys, ndi.gaussian_filter1d(path, 1.2)


def distance(mask):
    """Signed distance to the edge of a mask, positive inside."""
    m = np.pad(mask, 1, mode="edge")
    d = ndi.distance_transform_edt(m) - ndi.distance_transform_edt(~m)
    return d[1:-1, 1:-1].astype(np.float32)


def mask_field(scan, guide, cut):
    """The mask as a smooth field over the scan, zero at the edge, about one per pixel."""
    soft = cv2.bilateralFilter(blur(scan, 1.15), 7, 26, 2.2)
    skip = area(scan.shape, cut["skip"])
    where = area(scan.shape, cut["leaves"]) & ~skip
    field = np.full(scan.shape, -9.0, np.float32)
    if where.any():
        field = np.maximum(field, np.clip(leaves(soft, guide, where, area(scan.shape, cut.get("dense", []))) / 9.0, -3, 3))
    solid = area(scan.shape, cut["keep"])
    for rows in cut["trunks"]:
        ys, a = snap(soft, rows, 1)
        _, b = snap(soft, rows, 2)
        outline = [*zip(a + 0.3, ys), *zip(b[::-1] - 0.3, ys[::-1])]
        solid |= area(scan.shape, [outline])
    rough = np.zeros(scan.shape, bool)
    if "guide_only" in cut:
        rough |= area(scan.shape, [cut["guide_only"]]) & guide & ~skip
    if "guide_wide" in cut:
        rough |= area(scan.shape, [cut["guide_wide"]]) & guide
    if rough.any():
        # The rough masks sit a little outside the ink, so they are drawn in to the first dark grain.
        paper = paper_around(soft, ndi.binary_dilation(rough, iterations=3))
        inked = ndi.binary_opening(soft < paper - 0.2 * (paper - SCAN_INK), iterations=1)
        deep = distance(rough) > 5
        solid |= drop_small(ndi.binary_fill_holes(rough & (inked | deep)), 60)
    if solid.any():
        field = np.maximum(field, np.clip(blur(distance(solid), 0.6), -3, 3))
    return field


def flatten_fold(scan, x0, x1):
    """Takes the pale rule of the book's fold out, column by column, against its neighbours."""
    out = scan.copy()
    tone = cv2.blur(scan, (1, 121))
    base = cv2.GaussianBlur(tone, (0, 0), 14, sigmaY=1)
    ridge = tone - base
    fade = np.zeros(scan.shape[1], np.float32)
    fade[x0:x1] = 1
    out -= ridge * ndi.gaussian_filter1d(fade, 2)[None]
    return out


def along_lines(img, reach=4, passes=2):
    """Smooths along strokes and never across them, so an edge firms up and its width stays."""
    for _ in range(passes):
        gx, gy = cv2.Sobel(img, cv2.CV_32F, 1, 0) / 8, cv2.Sobel(img, cv2.CV_32F, 0, 1) / 8
        xx, yy, xy = blur(gx * gx, 2.6), blur(gy * gy, 2.6), blur(gx * gy, 2.6)
        angle = 0.5 * np.arctan2(2 * xy, xx - yy) + np.pi / 2
        gap = np.sqrt((xx - yy) ** 2 + 4 * xy * xy)
        sure = ramp(gap / (xx + yy + 4), 0.35, 0.75).astype(np.float32)
        h, w = img.shape
        gridx, gridy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
        dx, dy = np.cos(angle).astype(np.float32), np.sin(angle).astype(np.float32)
        total, weight = img.copy(), 1.0
        for s in range(1, reach + 1):
            k = float(np.exp(-0.5 * (s / (reach / 2)) ** 2))
            for sign in (-s, s):
                total += k * cv2.remap(img, gridx + sign * dx, gridy + sign * dy, cv2.INTER_LINEAR,
                                       borderMode=cv2.BORDER_REFLECT)
            weight += 2 * k
        img = img + sure * (total / weight - img)
    return img


def shader_ink(tone):
    """Ink the scene prints for a tone, where 0 is solid ink and 1 is bare paper."""
    return 1 - ramp((FILE_INK + tone * (FILE_PAPER - FILE_INK)) / 255, SHADER_INK, SHADER_PAPER)


def print_again(tone, scale, crispness):
    """Turns the grey, soft grain of the scan back into ink on paper.

    Each pixel is ink or paper by its rank among its neighbours, and the cut-off is set so that
    the share of ink equals the grey the scan has there. Tone and line width stay, blur goes.
    """
    line = along_lines(blur(tone, 0.25 * scale))
    reach = 2.6 * scale
    mean = blur(line, reach)
    spread = np.sqrt(np.maximum(blur(line * line, reach) - mean * mean, 0))
    relief = LEAF_RELIEF * (blur(line, 1.6 * scale) - blur(line, 9 * scale))
    share = lambda grey: np.clip((SCAN_PAPER - grey) / (SCAN_PAPER - SCAN_INK), 0, 1)
    want = share(mean + relief) ** OPEN_TONES
    grey = 1 - share(line + relief)
    trust = crispness * ramp(spread, 3, 10)
    soft = np.maximum(spread * 0.5, 2.5)
    cutoff = mean + spread * ndtri(np.clip(want, 0.02, 0.98)).astype(np.float32)
    for _ in range(4):
        crisp = 1 / (1 + np.exp(np.clip(-(line - cutoff) / soft * 1.7, -30, 30)))
        out = grey + trust * (crisp - grey)
        # The greys left in shift the balance, so measure what the scene would print and correct it.
        cutoff += 1.4 * spread * (want - blur(shader_ink(out), reach))
    return out


def trim_rim(field, tone, scale):
    """Cuts bare paper off the edge of the mask, so every leaf and trunk ends in ink."""
    inside = field > 0
    depth = ndi.distance_transform_edt(np.pad(inside, 1, mode="edge"))[1:-1, 1:-1]
    inked = drop_small(shader_ink(blur(tone, 0.25 * scale)) > 0.36, int(1.5 * scale * scale))
    from_ink = ndi.distance_transform_edt(~inked)
    paper = inside & (from_ink > 0.25 * scale)
    rim = paper & (depth < RIM * scale)
    # Only paper that touches the outside goes. Pale leaves enclosed by ink stay.
    label, n = ndi.label(rim)
    outer = np.zeros(n + 1, bool)
    outer[np.unique(label[rim & (depth < 1.5)])] = True
    outer[0] = False
    kept = drop_small(inside & ~outer[label], int(SMALLEST_LEAF * scale * scale * 0.6))
    return blur(np.clip(distance(kept), -4, 4), 0.3 * scale)


def bleed(tone, alpha):
    """Carries the tone just inside the edge outward, so no paper shows through a soft edge."""
    inside = alpha > 0.97
    if not inside.any():
        return tone
    near = ndi.distance_transform_edt(~inside, return_distances=False, return_indices=True)
    spread = blur(tone * inside, 2.0) / np.maximum(blur(inside.astype(np.float32), 2.0), 1e-3)
    return np.where(inside, tone, spread[tuple(near)])


def build(name, plate):
    cut = CUTS[name]
    x, y, w, h = cut["box"]
    out_w, out_h = cut["size"]
    # Work at no less than twice the scan, then come down to the size of the file.
    k = max(1, int(np.ceil(2 * w / out_w)))
    big_w, big_h = out_w * k, out_h * k
    padded = cv2.copyMakeBorder(plate, MARGIN, MARGIN, MARGIN, MARGIN, cv2.BORDER_REFLECT)
    scan = padded[y : y + h + 2 * MARGIN, x : x + w + 2 * MARGIN].copy()
    if "fold" in cut:
        scan = flatten_fold(scan, cut["fold"][0] + MARGIN, cut["fold"][1] + MARGIN)
    guide = cv2.imread(str(GUIDES / f"{name}.png"), 0) > 127

    sx, sy = big_w / w, big_h / h
    enlarge = lambda img, dx, dy: cv2.warpAffine(
        img, np.float32([[sx, 0, (0.5 - dx) * sx - 0.5], [0, sy, (0.5 - dy) * sy - 0.5]]),
        (big_w, big_h), flags=cv2.INTER_LANCZOS4 if dx else cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)

    crispness = CRISPNESS
    if "unseen" in cut:
        a, b = (edge * sx for edge in cut["unseen"])
        crispness = CRISPNESS * (0.2 + 0.8 * ramp(np.arange(big_w, dtype=np.float32), a, b))[None]
    tone = print_again(enlarge(scan, MARGIN, MARGIN), (sx + sy) / 2, crispness)
    field = enlarge(mask_field(scan[MARGIN:-MARGIN, MARGIN:-MARGIN], guide, cut), 0, 0)
    field = trim_rim(blur(field, 0.35 * sx), tone, sx)
    slope = np.hypot(cv2.Sobel(field, cv2.CV_32F, 1, 0), cv2.Sobel(field, cv2.CV_32F, 0, 1)) / 8
    alpha = np.clip(0.5 + field / np.maximum(blur(slope, 1.0), 0.3) / (1.3 * k), 0, 1)
    if k > 1:
        tone = cv2.resize(tone, (out_w, out_h), interpolation=cv2.INTER_AREA)
        alpha = cv2.resize(alpha, (out_w, out_h), interpolation=cv2.INTER_AREA)
        alpha *= ndi.binary_dilation(drop_small(alpha > 0.4, 20), iterations=2)
    tone = bleed(tone.astype(np.float32), alpha)
    return FILE_INK + tone * (FILE_PAPER - FILE_INK), alpha


def save(name, tone, alpha, quality):
    grey = np.clip(np.round(tone), 0, 255).astype(np.uint8)
    a = np.clip(np.round(alpha * 255), 0, 255).astype(np.uint8)
    buf = BytesIO()
    Image.fromarray(np.dstack([grey, grey, grey, a]), "RGBA").save(
        buf, "WEBP", quality=quality, alpha_quality=100, method=6, exact=True)
    path = OUT / f"{name}.webp"
    path.write_bytes(buf.getvalue())
    print(f"{path.relative_to(ROOT)}  {grey.shape[1]}x{grey.shape[0]}  {len(buf.getvalue()) / 1024:.0f} KB")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    plate = cv2.imread(str(SCAN), cv2.IMREAD_GRAYSCALE).astype(np.float32)
    for name in sys.argv[1:] or CUTS:
        cut = CUTS[name]
        tone, alpha = build(name, plate)
        save(name, tone, alpha, cut["quality"])
        if "small" in cut:
            half = lambda img: cv2.resize(img.astype(np.float32), cut["small"], interpolation=cv2.INTER_AREA)
            save(f"{name}-small", half(tone), half(alpha), cut["small_quality"])


if __name__ == "__main__":
    main()
