#%%
import re
import json
from urllib.parse import urlparse, parse_qs
import csv
import os

# ---------------- ID MAPPINGS ----------------

TROOPS = {
    0: "Barbarian", 1: "Archer", 2: "Goblin", 3: "Giant",
    4: "Wall Breaker", 5: "Balloon", 6: "Wizard", 7: "Healer",
    8: "Dragon", 9: "P.E.K.K.A", 10: "Minion", 11: "Hog Rider",
    12: "Valkyrie", 13: "Golem", 15: "Witch", 17: "Lava Hound",
    22: "Bowler", 23: "Baby Dragon", 24: "Miner",
    26: "Super Barbarian", 27: "Super Archer",
    28: "Super Wall Breaker", 29: "Super Giant",
    51: "Wall Wrecker", 52: "Battle Blimp", 53: "Yeti",
    55: "Sneaky Goblin", 56: "Super Miner",
    57: "Rocket Balloon", 58: "Ice Golem",
    59: "Electro Dragon", 62: "Stone Slammer",
    63: "Inferno Dragon", 64: "Super Valkyrie",
    65: "Dragon Rider", 66: "Super Witch",
    75: "Siege Barracks", 76: "Ice Hound",
    80: "Super Bowler", 81: "Super Dragon",
    82: "Headhunter", 83: "Super Wizard",
    84: "Super Minion", 87: "Log Launcher",
    91: "Flame Flinger", 92: "Battle Drill",
    95: "Electro Titan", 97: "Apprentice Warden",
    98: "Super Hog Rider", 109: "Ruin Witch",
    110: "Root Rider", 123: "Druid", 132: "Thrower",
    135: "Troop Launcher", 147: "Super Yeti",
    150: "Furnace", 177: "Meteor Golem",
    188: "Sky Wagon"
}

SPELLS = {
    0: "Lightning Spell", 1: "Healing Spell", 2: "Rage Spell",
    3: "Jump Spell", 5: "Freeze Spell", 9: "Poison Spell",
    10: "Earthquake Spell", 11: "Haste Spell", 16: "Clone Spell",
    17: "Skeleton Spell", 28: "Bat Spell",
    35: "Invisibility Spell", 53: "Recall Spell",
    70: "Overgrowth Spell", 98: "Revive Spell",
    109: "Ice Block Spell", 120: "Totem Spell",
    123: "Angry Spell", 153: "Heroic Spell"
}

HEROES = {
    "0": "Barbarian King",
    "1": "Archer Queen",
    "2": "Grand Warden",
    "2m1": "Grand Warden",
    "4": "Royal Champion",
    "6": "Minion Prince",
    "7": "Dragon Duke"
}

PETS = {
    0: "Lassi", 1: "Mighty Yak", 2: "Electro Owl",
    3: "Unicorn", 4: "Phoenix", 7: "Poison Lizard",
    8: "Diggy", 9: "Frosty", 10: "Spirit Fox",
    11: "Angry Jelly", 16: "Sneezy", 17: "Greedy Raven"
}

EQUIPMENT = {
    0: "Barbarian Puppet", 1: "Rage Vial",
    2: "Archer Puppet", 3: "Invisibility Vial",
    4: "Eternal Tome", 5: "Life Gem",
    6: "Seeking Shield", 7: "Royal Gem",
    8: "Earthquake Boots", 9: "Hog Rider Puppet",
    10: "Giant Gauntlet", 11: "Vampstache",
    12: "Haste Vial", 13: "Rocket Spear",
    14: "Spiky Ball", 15: "Frozen Arrow",
    16: "Monolith Arrow", 17: "Giant Arrow",
    19: "Heroic Torch", 20: "Healer Puppet",
    22: "Fireball", 24: "Rage Gem",
    32: "Snake Bracelet", 34: "Healing Tome",
    35: "Dark Crown", 39: "Magic Mirror",
    40: "Electro Boots", 41: "Lavaloon Puppet",
    42: "Henchmen Puppet", 43: "Dark Orb",
    44: "Metal Pants", 47: "Noble Iron",
    48: "Action Figure", 49: "Meteor Staff",
    50: "Frost Flake", 51: "Stick Horse",
    52: "Fire Heart", 53: "Rocket Backpack",
    56: "Stun Blaster", 57: "Flame Blower",
    59: "Electro Fangs", 60: "Revenge Deck",
    61: "Portal Pendant"
}


# ---------------- PARSING ----------------

def decode_army(team, stars, dest, time, link):

    # Extract army parameter from URL
    if "army=" in link:
        army = parse_qs(urlparse(link).query).get("army", [None])[0]
        if army is None:
            army = link.split("army=", 1)[1].split("&")[0]
    else:
        army = link

    sections = dict(re.findall(r'([hidsu])([^hidsu]*)', army))

    result = {
        "Team": team,
        "Stars": stars,
        "Destruction": dest,
        "Time": time,
        "Heroes": {},
        "Spells": {},
        "Troops": {}
    }

    # ---------------- HEROES ----------------

    hero_data = sections.get("h", "")

    hero_pattern = r'(\d+m\d+|\d+)p(\d+)e(\d+)_(\d+)'

    for hero_id, pet_id, equip1, equip2 in re.findall(
        hero_pattern, hero_data
    ):
        hero_name = HEROES.get(hero_id, f"Unknown Hero {hero_id}")

        result["Heroes"][hero_name] = [
            EQUIPMENT.get(int(equip1), f"Unknown Equipment {equip1}"),
            EQUIPMENT.get(int(equip2), f"Unknown Equipment {equip2}"),
            PETS.get(int(pet_id), f"Unknown Pet {pet_id}")
        ]

    # ---------------- TROOPS ----------------

    def parse_units(data, mapping, destination):

        # Format: Amount x ID
        pattern = r'(\d+)x(\d+)'

        for amount, unit_id in re.findall(pattern, data):
            unit_id = int(unit_id)
            amount = int(amount)

            name = mapping.get(unit_id, f"Unknown ID {unit_id}")

            destination[name] = destination.get(name, 0) + amount

    # Regular troops + Clan Castle troops
    parse_units(sections.get("u", ""), TROOPS, result["Troops"])
    parse_units(sections.get("i", ""), TROOPS, result["Troops"])

    # Regular spells + Clan Castle spells
    parse_units(sections.get("s", ""), SPELLS, result["Spells"])
    parse_units(sections.get("d", ""), SPELLS, result["Spells"])

    return result


# ---------------- EXECUTION ----------------


def import_csv_to_json(csv_file="data.csv", json_file="data.json"):

    # Load existing JSON (preserve all existing entries)
    if os.path.exists(json_file):
        with open(json_file, "r", encoding="utf-8") as f:
            data = json.load(f)
    else:
        data = []

    added = 0

    with open(csv_file, "r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)

        for row in reader:

            # Extract actual URL from Markdown links
            link = row["Link"].strip()
            match = re.search(r'\]\((https?://[^)]+)\)', link)

            if match:
                link = match.group(1)
            else:
                link = link.strip("[]")

            # Decode army
            decoded = decode_army(
                team=row["Team"].strip(),
                stars=int(row["Stars"]),
                dest=int(row["Destruction"]),
                time=row["Time"].strip(),
                link=link
            )

            data.append(decoded)
            added += 1

    # Save complete JSON, including previous entries
    with open(json_file, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)

    print(f"Imported {added} attacks. Total entries: {len(data)}")


# ---------------- EXECUTION ----------------
#%%