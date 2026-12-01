"""Regions for the Local side feed (owner design, 2026-12-01).

A reader sets a location by ZIP code. The ZIP maps to its rough
region: a metro where one is defined for its three digit prefix,
else the state region the prefix belongs to. True ZIP precision is
not feasible at zero dollars (Orion's feasibility analysis, same
day): local stories carry no structured location, so the region is
the honest unit, and the reader is told so in the product copy.

This module is the single source of truth. The pipeline generator
emits web/data/side/regions.json from it, and the web client maps
ZIP to region from that file, so the two can never disagree.

Coverage, stated plainly: every US ZIP prefix resolves to a state
region (all 50 states plus DC, Puerto Rico, and Guam), and the
metros below override their prefixes. A ZIP outside every metro
gets its state's region, never nothing.
"""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(frozen=True)
class Region:
    id: str            # slug, also the data file stem
    name: str          # display name, e.g. "Tucson" or "Arizona"
    state: str         # state name
    kind: str          # "metro" | "state"
    query: str         # Google News search query for this region

    def to_public(self) -> dict:
        return {"id": self.id, "name": self.name, "state": self.state,
                "kind": self.kind}


# --- Metros -----------------------------------------------------------------
# id, name, state, Google News query. The query names the place the
# way local outlets do; Google News geo search does the rest.
METROS: list[Region] = [
    Region("new-york-ny", "New York City", "New York", "metro", "New York City"),
    Region("los-angeles-ca", "Los Angeles", "California", "metro", "Los Angeles"),
    Region("chicago-il", "Chicago", "Illinois", "metro", "Chicago"),
    Region("houston-tx", "Houston", "Texas", "metro", "Houston Texas"),
    Region("dallas-tx", "Dallas Fort Worth", "Texas", "metro", "Dallas Fort Worth"),
    Region("san-francisco-ca", "San Francisco Bay Area", "California", "metro", "San Francisco Bay Area"),
    Region("san-diego-ca", "San Diego", "California", "metro", "San Diego"),
    Region("phoenix-az", "Phoenix", "Arizona", "metro", "Phoenix Arizona"),
    Region("tucson-az", "Tucson", "Arizona", "metro", "Tucson Arizona"),
    Region("atlanta-ga", "Atlanta", "Georgia", "metro", "Atlanta Georgia"),
    Region("boston-ma", "Boston", "Massachusetts", "metro", "Boston Massachusetts"),
    Region("seattle-wa", "Seattle", "Washington", "metro", "Seattle"),
    Region("denver-co", "Denver", "Colorado", "metro", "Denver Colorado"),
    Region("miami-fl", "Miami", "Florida", "metro", "Miami Florida"),
    Region("philadelphia-pa", "Philadelphia", "Pennsylvania", "metro", "Philadelphia"),
    Region("washington-dc", "Washington DC", "District of Columbia", "metro", "Washington DC"),
    Region("minneapolis-mn", "Minneapolis St. Paul", "Minnesota", "metro", "Minneapolis St. Paul"),
    Region("portland-or", "Portland", "Oregon", "metro", "Portland Oregon"),
    Region("las-vegas-nv", "Las Vegas", "Nevada", "metro", "Las Vegas"),
    Region("austin-tx", "Austin", "Texas", "metro", "Austin Texas"),
    Region("san-antonio-tx", "San Antonio", "Texas", "metro", "San Antonio Texas"),
    Region("nashville-tn", "Nashville", "Tennessee", "metro", "Nashville Tennessee"),
    Region("charlotte-nc", "Charlotte", "North Carolina", "metro", "Charlotte North Carolina"),
    Region("columbus-oh", "Columbus", "Ohio", "metro", "Columbus Ohio"),
    Region("indianapolis-in", "Indianapolis", "Indiana", "metro", "Indianapolis Indiana"),
    Region("milwaukee-wi", "Milwaukee", "Wisconsin", "metro", "Milwaukee Wisconsin"),
    Region("salt-lake-city-ut", "Salt Lake City", "Utah", "metro", "Salt Lake City"),
    Region("albuquerque-nm", "Albuquerque", "New Mexico", "metro", "Albuquerque"),
    Region("oklahoma-city-ok", "Oklahoma City", "Oklahoma", "metro", "Oklahoma City"),
    Region("new-orleans-la", "New Orleans", "Louisiana", "metro", "New Orleans"),
    Region("memphis-tn", "Memphis", "Tennessee", "metro", "Memphis Tennessee"),
    Region("st-louis-mo", "St. Louis", "Missouri", "metro", "St. Louis Missouri"),
    Region("kansas-city-mo", "Kansas City", "Missouri", "metro", "Kansas City"),
    Region("pittsburgh-pa", "Pittsburgh", "Pennsylvania", "metro", "Pittsburgh Pennsylvania"),
    Region("cleveland-oh", "Cleveland", "Ohio", "metro", "Cleveland Ohio"),
    Region("cincinnati-oh", "Cincinnati", "Ohio", "metro", "Cincinnati Ohio"),
    Region("sacramento-ca", "Sacramento", "California", "metro", "Sacramento California"),
    Region("orlando-fl", "Orlando", "Florida", "metro", "Orlando Florida"),
    Region("tampa-fl", "Tampa", "Florida", "metro", "Tampa Florida"),
    Region("jacksonville-fl", "Jacksonville", "Florida", "metro", "Jacksonville Florida"),
    Region("detroit-mi", "Detroit", "Michigan", "metro", "Detroit Michigan"),
    Region("baltimore-md", "Baltimore", "Maryland", "metro", "Baltimore Maryland"),
    Region("richmond-va", "Richmond", "Virginia", "metro", "Richmond Virginia"),
    Region("boise-id", "Boise", "Idaho", "metro", "Boise Idaho"),
    Region("des-moines-ia", "Des Moines", "Iowa", "metro", "Des Moines Iowa"),
    Region("little-rock-ar", "Little Rock", "Arkansas", "metro", "Little Rock Arkansas"),
    Region("jackson-ms", "Jackson", "Mississippi", "metro", "Jackson Mississippi"),
    Region("birmingham-al", "Birmingham", "Alabama", "metro", "Birmingham Alabama"),
    Region("louisville-ky", "Louisville", "Kentucky", "metro", "Louisville Kentucky"),
    Region("charleston-sc", "Charleston", "South Carolina", "metro", "Charleston South Carolina"),
    Region("columbia-sc", "Columbia", "South Carolina", "metro", "Columbia South Carolina"),
    Region("knoxville-tn", "Knoxville", "Tennessee", "metro", "Knoxville Tennessee"),
    Region("el-paso-tx", "El Paso", "Texas", "metro", "El Paso Texas"),
    Region("wichita-ks", "Wichita", "Kansas", "metro", "Wichita Kansas"),
    Region("omaha-ne", "Omaha", "Nebraska", "metro", "Omaha Nebraska"),
    Region("tulsa-ok", "Tulsa", "Oklahoma", "metro", "Tulsa Oklahoma"),
    Region("fresno-ca", "Fresno", "California", "metro", "Fresno California"),
    Region("inland-empire-ca", "Inland Empire", "California", "metro", "Inland Empire California"),
    Region("honolulu-hi", "Honolulu", "Hawaii", "metro", "Honolulu Hawaii"),
    Region("anchorage-ak", "Anchorage", "Alaska", "metro", "Anchorage Alaska"),
    Region("reno-nv", "Reno", "Nevada", "metro", "Reno Nevada"),
    Region("spokane-wa", "Spokane", "Washington", "metro", "Spokane Washington"),
    Region("madison-wi", "Madison", "Wisconsin", "metro", "Madison Wisconsin"),
    Region("fargo-nd", "Fargo", "North Dakota", "metro", "Fargo North Dakota"),
    Region("sioux-falls-sd", "Sioux Falls", "South Dakota", "metro", "Sioux Falls South Dakota"),
    Region("raleigh-nc", "Raleigh Durham", "North Carolina", "metro", "Raleigh Durham"),
    Region("grand-rapids-mi", "Grand Rapids", "Michigan", "metro", "Grand Rapids Michigan"),
]

# Three digit ZIP prefixes (as integers, leading zeros dropped by
# int()) that belong to each metro. A prefix belongs to exactly one
# metro; anything unlisted falls through to its state.
METRO_PREFIXES: dict[str, list[int]] = {
    "new-york-ny": [100, 101, 102, 103, 104, 105, 106, 107, 108, 109,
                    110, 111, 112, 113, 114, 115, 116, 117, 118, 119],
    "los-angeles-ca": [900, 901, 902, 903, 904, 905, 906, 907, 908,
                       910, 911, 912, 913, 914, 915, 916, 917, 918],
    "chicago-il": [600, 601, 602, 603, 604, 605, 606, 607, 608],
    "houston-tx": [770, 771, 772, 773, 774, 775],
    "dallas-tx": [750, 751, 752, 753, 760, 761],
    "san-francisco-ca": [940, 941, 942, 943, 944, 945, 946, 947, 948,
                         949, 950, 951],
    "san-diego-ca": [919, 920, 921],
    "phoenix-az": [850, 851, 852, 853],
    "tucson-az": [856, 857],
    "atlanta-ga": [300, 301, 302, 303],
    "boston-ma": [18, 19, 20, 21, 22, 24],
    "seattle-wa": [980, 981],
    "denver-co": [800, 801, 802],
    "miami-fl": [330, 331, 332],
    "philadelphia-pa": [190, 191],
    "washington-dc": [200, 201, 202, 203, 204, 205],
    "minneapolis-mn": [551, 553, 554],
    "portland-or": [970, 971, 972],
    "las-vegas-nv": [891],
    "austin-tx": [787],
    "san-antonio-tx": [782],
    "nashville-tn": [372],
    "charlotte-nc": [282],
    "columbus-oh": [432],
    "indianapolis-in": [462],
    "milwaukee-wi": [532],
    "salt-lake-city-ut": [841],
    "albuquerque-nm": [871],
    "oklahoma-city-ok": [731],
    "new-orleans-la": [701],
    "memphis-tn": [381],
    "st-louis-mo": [631],
    "kansas-city-mo": [641],
    "pittsburgh-pa": [152],
    "cleveland-oh": [441],
    "cincinnati-oh": [452],
    "sacramento-ca": [958],
    "orlando-fl": [328],
    "tampa-fl": [336],
    "jacksonville-fl": [322],
    "detroit-mi": [482],
    "baltimore-md": [212],
    "richmond-va": [232],
    "boise-id": [837],
    "des-moines-ia": [503],
    "little-rock-ar": [722],
    "jackson-ms": [392],
    "birmingham-al": [352],
    "louisville-ky": [402],
    "charleston-sc": [294],
    "columbia-sc": [292],
    "knoxville-tn": [379],
    "el-paso-tx": [799],
    "wichita-ks": [672],
    "omaha-ne": [681],
    "tulsa-ok": [741],
    "fresno-ca": [937],
    "inland-empire-ca": [923, 925],
    "honolulu-hi": [968],
    "anchorage-ak": [995],
    "reno-nv": [895],
    "spokane-wa": [992],
    "madison-wi": [537],
    "fargo-nd": [581],
    "sioux-falls-sd": [571],
    "raleigh-nc": [276, 277],
    "grand-rapids-mi": [495],
}

# --- States -------------------------------------------------------------------
# (state code, state name) for every state region, plus DC and the
# two territories with meaningful ZIP populations.
STATES: list[tuple[str, str]] = [
    ("al", "Alabama"), ("ak", "Alaska"), ("az", "Arizona"),
    ("ar", "Arkansas"), ("ca", "California"), ("co", "Colorado"),
    ("ct", "Connecticut"), ("de", "Delaware"), ("dc", "District of Columbia"),
    ("fl", "Florida"), ("ga", "Georgia"), ("hi", "Hawaii"),
    ("id", "Idaho"), ("il", "Illinois"), ("in", "Indiana"),
    ("ia", "Iowa"), ("ks", "Kansas"), ("ky", "Kentucky"),
    ("la", "Louisiana"), ("me", "Maine"), ("md", "Maryland"),
    ("ma", "Massachusetts"), ("mi", "Michigan"), ("mn", "Minnesota"),
    ("ms", "Mississippi"), ("mo", "Missouri"), ("mt", "Montana"),
    ("ne", "Nebraska"), ("nv", "Nevada"), ("nh", "New Hampshire"),
    ("nj", "New Jersey"), ("nm", "New Mexico"), ("ny", "New York"),
    ("nc", "North Carolina"), ("nd", "North Dakota"), ("oh", "Ohio"),
    ("ok", "Oklahoma"), ("or", "Oregon"), ("pa", "Pennsylvania"),
    ("ri", "Rhode Island"), ("sc", "South Carolina"), ("sd", "South Dakota"),
    ("tn", "Tennessee"), ("tx", "Texas"), ("ut", "Utah"),
    ("vt", "Vermont"), ("va", "Virginia"), ("wa", "Washington"),
    ("wv", "West Virginia"), ("wi", "Wisconsin"), ("wy", "Wyoming"),
    ("pr", "Puerto Rico"), ("gu", "Guam"),
]

STATE_REGIONS: list[Region] = [
    Region(code, name, name, "state", f"{name} news")
    for code, name in STATES
]

# Three digit prefix ranges by state code, inclusive on both ends.
# Sectional center geography; close enough for a rough region,
# which is all the design promises. Prefixes are integers, so
# 005-009 (Long Island IRS / territories) read as 5-9.
PREFIX_STATE_RANGES: list[tuple[int, int, str]] = [
    (0, 4, "ny"),  # unassigned block before 005; resolves to NY
    (5, 5, "ny"), (6, 9, "pr"),
    (10, 27, "ma"), (28, 29, "ri"), (30, 38, "nh"), (39, 49, "me"),
    (50, 59, "vt"), (60, 69, "ct"), (70, 89, "nj"),
    (90, 99, "nj"),  # APO/FPO and territories mail: NJ processing
    (100, 149, "ny"), (150, 196, "pa"), (197, 199, "de"),
    (200, 205, "dc"), (206, 219, "md"), (220, 246, "va"),
    (247, 268, "wv"), (269, 269, "va"), (270, 289, "nc"), (290, 299, "sc"),
    (300, 319, "ga"), (320, 349, "fl"), (350, 369, "al"),
    (370, 385, "tn"), (386, 399, "ms"), (400, 427, "ky"),
    (428, 429, "ky"),
    (430, 459, "oh"), (460, 479, "in"), (480, 499, "mi"),
    (500, 528, "ia"), (529, 529, "ia"), (530, 549, "wi"), (550, 567, "mn"),
    (568, 569, "mn"), (570, 577, "sd"), (578, 579, "sd"),
    (580, 588, "nd"), (589, 589, "nd"), (590, 599, "mt"),
    (600, 629, "il"), (630, 658, "mo"), (659, 659, "mo"), (660, 679, "ks"),
    (680, 693, "ne"), (694, 699, "ne"), (700, 714, "la"), (715, 715, "la"),
    (716, 729, "ar"), (730, 749, "ok"), (750, 799, "tx"),
    (800, 816, "co"), (817, 819, "tx"), (820, 831, "wy"), (832, 838, "id"),
    (839, 839, "id"), (840, 847, "ut"), (848, 849, "ut"),
    (850, 865, "az"), (866, 869, "az"), (870, 884, "nm"),
    (885, 885, "tx"),  # El Paso APO range rides Texas
    (886, 888, "nm"), (889, 898, "nv"), (899, 899, "nv"),
    (900, 961, "ca"), (962, 966, "ca"),
    (967, 968, "hi"), (969, 969, "gu"), (970, 979, "or"),
    (980, 994, "wa"), (995, 999, "ak"),
]

ALL_REGIONS: list[Region] = METROS + STATE_REGIONS
REGIONS_BY_ID: dict[str, Region] = {r.id: r for r in ALL_REGIONS}

_PREFIX_TO_METRO: dict[int, str] = {}
for _rid, _prefixes in METRO_PREFIXES.items():
    for _p in _prefixes:
        _PREFIX_TO_METRO[_p] = _rid


def state_for_prefix(prefix: int) -> str | None:
    for lo, hi, code in PREFIX_STATE_RANGES:
        if lo <= prefix <= hi:
            return code
    return None


def region_for_zip(zip_code: str) -> Region | None:
    """ZIP (any common written form) to its rough region.

    Metro first, then the state region. None only for input that
    is not a US ZIP at all; every real ZIP prefix resolves.
    """
    digits = "".join(ch for ch in str(zip_code or "") if ch.isdigit())
    if len(digits) < 3:
        return None
    prefix = int(digits[:3])
    metro = _PREFIX_TO_METRO.get(prefix)
    if metro and metro in REGIONS_BY_ID:
        return REGIONS_BY_ID[metro]
    code = state_for_prefix(prefix)
    if code and code in REGIONS_BY_ID:
        return REGIONS_BY_ID[code]
    return None


def public_regions_doc() -> dict:
    """The client copy: every region plus the prefix tables the
    browser needs to map a ZIP without a server."""
    return {
        "regions": [r.to_public() for r in ALL_REGIONS],
        "metro_prefixes": {
            str(p): rid for p, rid in sorted(_PREFIX_TO_METRO.items())
        },
        "state_ranges": [
            {"lo": lo, "hi": hi, "code": code}
            for lo, hi, code in PREFIX_STATE_RANGES
        ],
    }
