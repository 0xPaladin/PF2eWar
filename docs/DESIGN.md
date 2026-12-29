# PF2eWar — Open-Source Tactical Wargame Engine Design Document

> [!IMPORTANT]
> **Executive Summary & Design Mandate:** **PF2eWar** is an open-source, setting-agnostic tactical skirmish wargame engine. Players never edit raw unit stats or see Pathfinder 2e creation tables directly. All units, factions, weapons, armors, utility gadgets, and spells are authored **behind the curtain** using strict Pathfinder 2e benchmark math (`Tables 2–2 through 2–12`). Player expression comes entirely from **Strike Force list-building**, **Modular Slot loadouts**, **Forge Variant unlocks**, and **in-match Hero Degradation choices**.

This document defines both the **authoritative rules & math specification** (Sections 1–14 and Appendices A–H) and the **reference TypeScript/React/Canvas web simulation architecture** (Section 15) used by downstream games and settings built on top of `PF2eWar`.

---

## 1. The Core Math Engine (Row $\times$ Column Resolution)

Every combat calculation resolves via a **2D Lookup** on the PF2e Creature Building tables (`Levels 2 to 10`):

```mermaid
flowchart LR
    Row["1. Equipped Gear Level\n(Sets PF2e Table ROW: Lv.2–Lv.10)"]
    Col["2. Unit Chassis Aptitude\n(Sets PF2e Table COLUMN: Low → Extreme)"]
    Gate["3. Soft-Gate Training Check\n(Trained = Full Column | Untrained = Capped at LOW + Penalties)"]
    Row & Col --> Gate --> Out["Final Stat Block Output\n(AC, Attack Bonus, Damage Dice, Spell DC)"]
```

### Rule 1.1: Fixed Level Bands by Unit Tier
Units and wargear operate across **Levels 2–10** (with `Lv.0–1` for degradation overflow and `Lv.11` for `+1 Level` Forge Variant overflow):

| Unit Tier | Allowed Hidden PF2e Level ($L$) | Intra-Tier Sub-Classes | Core HP Formula (`Table 2–7`) | Modularity Scope | Can Degrade Gear? |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Minion Group** *(Troop)* | **Levels 2 – 4** | `Lv.2 Light` • `Lv.3 Standard` • `Lv.4 Heavy` | **`100%` of `High(L)`** *(Split into 3 Cohesion Segments)* | **1 Minor Slot** *(1 Kit Swap OR 1 Boost)* | **NO** *(Loses Cohesion Segments)* |
| **Elite** *(Specialist)* | **Levels 4 – 7** | `Lv.4–5 Operative` • `Lv.6–7 Veteran/Prime` | **`75%` of `Chosen Benchmark(L)`** | **3 Universal Slots** *(Shares Hero Gear Pool)* | **NO** *(Takes Raw HP Damage)* |
| **Hero** *(Anchor)* | **Levels 6 – 10** | `Lv.6–7 Standard` • `Lv.8–9 Commander` • `Lv.10 Apex` | **`45%` of `Chosen Benchmark(L)`** | **3, 4, or 5 Universal Slots** | **YES** *(Sacrifices Gear Pips / Spells)* |

> [!NOTE]
> **Why the `Lv.6–7` Elite / Hero Overlap Works:** A **Level 7 Prime Elite** has the same baseline accuracy and saves as a **Level 7 Hero** at a lower point cost (`-12 pts`), **but** is capped at 3 slots, has `0 Extreme` aptitudes, and **cannot degrade gear** to survive hits. Meanwhile, **Level 9–10 Apex Heroes** serve as high-cost army centerpieces (`Max 1 Lv.9–10 Hero per Strike Force`).

---

## 2. Hard Rules for Building Hero & Elite Chassis

When designing a new Hero or Elite chassis, you must adhere to the **Slot-to-Aptitude Budget**. A chassis with more slots **must** have lower peak aptitudes so 5-slot Heroes do not out-stat 3-slot Specialists.

### Rule 2.1: Chassis Slot & Aptitude Budgets (`Levels 4–10`)
Every Hero/Elite chassis is assigned four **Combat Aptitudes** (`Melee`, `Ranged`, `Defense`, `Spell`) and three **Saving Throws** (`Fortitude`, `Reflex`, `Will`) plus `Perception`. Following PF2e's *Extreme Increases* law, **Level 9–10 Apex Heroes** unlock one additional tier upgrade:

| Archetype Tier | Slot Count | Max Allowed `Extreme` Aptitudes | Max Allowed `High` Aptitudes | Required `Low` Aptitudes | Save Distribution Rule (`Fort / Ref / Will`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **3-Slot Specialist Hero (`Lv.6–8`)** | **3 Slots** | **1 `Extreme`** | Up to **1 `High`** | At least **1 `Low`** | `1 Extreme`, `1 Moderate`, `1 Low` |
| **3-Slot Apex Specialist (`Lv.9–10`)** | **3 Slots** | **Up to 2 `Extreme`** *(Unlinked)* | Up to **1 `High`** | At least **1 `Low`** | `1 Extreme`, `1 High`, `1 Low` |
| **4-Slot Standard Hero (`Lv.6–8`)** | **4 Slots** | **1 `Extreme`** *OR* **0 `Extreme`** | Up to **2 `High`** *(3 if 0 Extreme)* | At least **1 `Low`** | `1 High/Extreme`, `1 Moderate`, `1 Low` |
| **4-Slot Apex Commander (`Lv.9–10`)** | **4 Slots** | **1 `Extreme`** | Up to **2 `High`** | At least **1 `Low`** | `1 Extreme`, `1 High`, `1 Low` |
| **5-Slot Versatile Hero (`Lv.6–10`)** | **5 Slots** | **0 `Extreme` (Hard Cap)** | Up to **3 `High`** | At least **1 `Low`** | `2 High`, `1 Moderate` *(No Low required)* |
| **3-Slot Modular Elite (`Lv.4–7`)** | **3 Slots** | **0 `Extreme` (Hard Cap)** | **1 `High` (`Lv.4–5`)** / **2 `High` (`Lv.6–7`)** | At least **1 `Low`** | `1 High`, `1 Moderate`, `1 Low` |

* **Push & Pull Validation Rule:** A chassis **may never** have both `Extreme` Defense and `High` Core HP, nor `Extreme` Attack Bonus and `Extreme` innate damage bonus. On a `Lv.9–10` 3-Slot Apex Specialist with 2 `Extreme` stats, one must be offensive (`Melee`, `Ranged`, or `Spell`) and the other must be a Save or `Perception`.

### Rule 2.2: Weight Class Training Allocations
Every chassis must explicitly declare boolean (`Trained` / `Untrained`) flags across the **4 Armor Weight Classes** and **4 Weapon Weight Classes** according to its role budget:

| Chassis Role | Allowed Armor Training (`Cloth`, `Light`, `Medium`, `Heavy`) | Allowed Weapon Training (`Catalyst`, `Finesse`, `Martial 1H`, `Heavy 2H`) |
| :--- | :--- | :--- |
| **Pure Spellcaster** | `Cloth`, `Light` *(Max 2)* | `Catalyst`, `Finesse` *(Max 2)* |
| **Skirmisher / Sniper** | `Cloth`, `Light` *(Max 2)* | `Finesse`, `Martial 1H`, `Heavy 2H (Ranged Only)` |
| **Versatile / Hybrid** | `Cloth`, `Light`, `Medium` *(Max 3)* | Any **3** Weapon Weight Classes |
| **Heavy Frontliner** | `Cloth`, `Light`, `Medium`, `Heavy` *(All 4)* | `Finesse`, `Martial 1H`, `Heavy 2H` *(No Catalyst)* |

### Rule 2.3: Standardized Slot Anatomy (Arm Slots vs. Body/Aux Slots)
Every Hero and Elite chassis has a standardized anatomical slot layout so that **Two-Handed (`[2H]`) weapons physically lock out the Off-Arm slot**:
* **Slot 1 — Main Arm (`[1H]` or `[2H]`):** Primary Weapon, Catalyst Staff, or Held Power Focus.
* **Slot 2 — Off-Arm (`[1H]` Only — Locked by `[2H]`):** Sidearm, Shield, Off-Hand Blade, or Held Power Focus. **If Slot 1 contains a `[2H]` weapon, Slot 2 is automatically locked into `[2H Grip]`** (see Rule 5.2).
* **Slot 3 — Torso (`[Armor]`):** Cloth Robes, Light Leather, Medium Harness, or Heavy Siege Plate.
* **Slot 4 (4–5 Slot Heroes) & Slot 5 (5-Slot Heroes) — Auxiliary / Utility (`[Hands-Free Gear]`):** Belt, Shoulder, Neural, or Back-mounted Utility Gear (Jump Jets, Grenade Rigs, Telemetry Banners, Reflex Gyros). **Never locked by `[2H]` weapons.**

---

## 3. The Soft-Gate Law (Untrained Equipment Penalties)

Players are **never hard-locked** from equipping an item that fits a slot type (`Weapon`, `Armor`, `Utility`, `Triple Focus`). Instead, equipping an item whose **Weight Class** the chassis is `Untrained` in triggers deterministic **Soft-Gate Penalties**:

> [!WARNING]
> **Hardcoded Engine Penalties for Untrained Gear**
> 1. **Untrained Armor Penalty:**
>    * **Column Cap:** The unit's effective `Defense` aptitude is forced to **`LOW`** on that Armor's Level Row (regardless of the unit's innate Defense aptitude).
>    * **Encumbrance:** **`-10 ft Speed`** and **`-1 Reflex Save Tier`**.
>    * **Somatic Lock (Medium or Heavy Armor Only):** **`-2 status penalty to Spell DC & Spell Attack`**, and **all Spells cost `+1 extra Action` to cast** (minimum 2A, max 3A). *(Does NOT penalize reskinned Utility Gear!)*
> 2. **Untrained Weapon Penalty:**
>    * **Column Cap:** The unit's effective attack and damage column on `Table 2–10` is forced to **`LOW`**.
>    * **Inaccuracy:** **`-2 penalty to Attack Rolls`**.
>    * **Unwieldy (Heavy 2H Weapons Only):** Basic Strikes with the weapon cost **`2 Actions` instead of `1 Action`**, and the weapon's 2-Action special activity is **Locked**.

---

## 4. Hard Rules for Building Armor (The 4 Weight Classes)

To ensure **Robes, Light Leather, Medium Harness, and Heavy Plate** never blur together, every armor item (`Item Level 4 to 10`) **must** conform to the physics template of its Weight Class:

| Armor Weight Class | Base Ablative Pips | Flat Physical DR | Magic / Elemental Resist | Mandatory Passive Push / Pull | Mandatory Degradation / Break Physics |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1. Cloth / Vestments** `[cloth]` | **1 Pip** *(Fragile)* | **`0` DR** | **`Resist 4–7`** vs. Magic/Elemental | **`+1 Spell DC` (Mana Conduit)** & `+1 Will Save Tier` | **Phase Blink:** When its 1 Pip breaks to negate a hit, the Hero immediately **Teleports 3 tiles** ignoring reactions. |
| **2. Light / Skirmish** `[light]` | **2 Pips** | **`0` DR** *(Up to `2` via Variant)* | **`Resist 2–3`** vs. Area/Splash | **`+5 ft Speed`** & `+1 Reflex Save Tier` | **Smoke Eject:** Losing its 1st Pip deploys a 2-tile **Smoke Cloud** (`Concealed` 20% miss chance for 1 round). |
| **3. Medium / Tactical** `[medium]` | **2 Pips** *(Up to `3` via Variant)* | **`DR 2–3`** *(Physical)* | **`0` Resist** | **`+1 Fortitude Save Tier`**, `0 ft` Speed change | **Ablative Crack:** 1st Pip lost drops Armor Row by `-1 Lv` and disables Flat DR; 2nd Pip jettisons armor. |
| **4. Heavy / Siege Plate** `[heavy]` | **3 Pips** *(Fortress)* | **`DR 4–5`** *(Up to `7` via Variant)* | **`0` Resist** | **`+1 AC Tier` (up to `Extreme`)**, **`-5 ft Speed`**, **`-1 Reflex Tier` (except Bulwark vs. AoE)** | **3-Stage Shedding:** Absorbs 3 separate hits (`3/3 → 2/3 → 1/3 → 0/3`). Each lost pip drops Armor Row by `-1 Lv` and `-1 DR`. When `0/3` (Shed), **the `-5 ft Speed` and `-1 Reflex` penalties are removed!** |

---

## 5. Hard Rules for Building Weapons (The 4 Weight Classes)

Every weapon must be assigned an **Item Level (`Lv.4` to `Lv.10`)**—which locks its damage ceiling to that exact row of `Table 2–10`—and one of the **4 Weapon Weight Classes**:

| Weapon Weight Class | Handedness & Slot Usage | Governing Aptitude | Base Ablative Pips | Action & MAP Profile | Mandatory Category Rule |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1. Arcane Catalyst** `[catalyst]` *(Wands, Staves, Orbs)* | **`[1H]`** *(or `[2H]` Greatstaff)* | **`Spell` Aptitude** *(Not Ranged/Melee!)* | **1 Pip** | `1A Elemental Bolt` (`0 / -5 / -10` MAP) | **Spell Amplifier:** Grants **`+1 Spell DC`** (or `+2 tile Spell Range`) to the Hero's Power Focus while intact. Shattering triggers a 2-tile knockback pulse. |
| **2. Finesse / Sidearm** `[finesse_ranged]` *(Carbines, Pistols, Daggers)* | **`[1H]`** *(Can Dual-Wield)* | `Ranged` or `Melee` | **1 Pip** | **Agile (`0 / -3 / -6` MAP)** | **High Tempo:** Must include a mobility, stealth, or point-blank benefit. Low durability (1 Pip). |
| **3. Martial Balanced** `[martial_1h]` *(Swords, Spears, Rifles)* | **`[1H]`** *(Leaves Off-Arm Free)* | `Melee` or `Ranged` | **2 Pips** | Standard (`0 / -5 / -10` MAP) | **Tactical Versatility:** Grants a 1A or 2A tactical posture (`Parry +1 AC`, `Reach 2`, `Sweep`, or `Overwatch`). Losing 1st Pip drops Weapon Row by **`-2 Item Levels`** and locks special traits. |
| **4. Heavy 2H Ordnance** `[heavy_2h]` *(Greataxes, Gauss Rifles, Hammers)* | **`[2H]` (LOCKS OFF-ARM SLOT 2!)** | `Melee` or `Ranged` | **2 Weapon Pips + 1 Off-Arm Grip Pip (3 Total)** | Standard (`1A` if Trained; **`2A Unwieldy` if Untrained**) | **High Impact + Mandatory Push/Pull:** Locks Off-Arm Slot 2. Must inflict armor shred, cover destruction, or line AoE, **AND carry a Chassis Drawback** (`-5 ft Speed`, `-1 AC Tier`, or `Reload 1`). |

### Rule 5.1: Dice Variance Tuning Within a Table Row
When authoring a weapon at Level $L$, its average damage **must** match `Table 2–10` for Row $L$, using standard die averages ($\text{d}4=2.5, \text{d}6=3.5, \text{d}8=4.5, \text{d}10=5.5, \text{d}12=6.5$), with roughly 50% from dice and 50% from flat modifier:
* **Precision / Consistent Weapons** shift toward smaller dice + higher flat modifier (e.g., Lv.7 High = `3d6+10` [avg 20.5, range 13–28]).
* **Brutal / High-Variance Weapons** shift toward larger dice + lower flat modifier (e.g., Lv.7 High = `2d12+7` [avg 20, range 9–31]).

### Rule 5.2: The Two-Handed (`[2H]`) Off-Arm Lock & Grip Degradation Law
When a Hero or Elite equips a `[2H]` weapon in **Slot 1 (Main Arm)**:
1. **Off-Arm Lockout:** **Slot 2 (Off-Arm)** is automatically locked to **`[2H Brace / Off-Hand Grip]`** (`0 pts`). The unit **cannot** equip a Shield, Sidearm, Off-Hand Weapon, or Hand-Held Power Focus in Slot 2.
2. **Ablative Parity (`+1 Grip Pip`):** Because the `[2H]` weapon consumes **both** Arm Slots, **Slot 2 (`[2H Brace]`) holds 1 Ablative Grip Pip** (giving the 2H setup `2 Weapon Pips + 1 Grip Pip = 3 Pips` across Slots 1 & 2, matching a `1H Weapon [2 Pips] + Off-Hand [1 Pip]` loadout).
3. **What Happens When the Off-Arm `[2H Grip]` Pip is Degraded:**
   * If a Hero sacrifices their **Slot 2 (`[2H Grip]`) Pip** to negate an incoming hit (representing an injured off-arm or broken foregrip/bipod):
     * The `[2H]` weapon's **2-Action Signature Activity** (*Cleaving Arc*, *Guillotine*, *Rail Piercer*) is immediately **Locked**.
     * The Hero is forced to wield the `[2H]` weapon one-handed, suffering **`-2 Attack`** and **`+1 Action Cost (2A Unwieldy Strike)`** for the rest of the match!

### Rule 5.3: Dual-Wielding (`[1H] + [1H]`) & The `1A Paired Strike` Law
When a Hero or Elite equips two **`[1H]` Weapons** simultaneously (`Slot 1: Main Arm [1H Weapon]` + `Slot 2: Off-Arm [1H Weapon]`):
1. **Unlocks `1A Paired Strike` (`1 Action`, `1/Turn`, Flourish):**
   * Once per turn for **`1 Action`**, the unit makes **two consecutive Strikes**—one with their `Slot 1 (Main Arm)` weapon and one with their `Slot 2 (Off-Arm)` weapon!
2. **MAP & Combined Damage Resolution:**
   * **Main Arm Strike:** Rolled at the unit's current Multiple Attack Penalty (`+0` if first attack of the turn).
   * **Off-Arm Strike:** Rolled at **`-2` penalty** if the Off-Arm weapon is **`[Finesse / Agile]`** (or **`-4` penalty** if the Off-Arm weapon is **`[Martial 1H]`** or **`[Catalyst]`**).
   * **Armor DR Penetration:** If both Strikes hit the same target, **sum their damage together before subtracting the target's Flat Physical Armor DR** (allowing dual-wielders to punch through Heavy Plate DR when both hits connect).
   * **Post-Action MAP Advance:** After `1A Paired Strike` resolves, both attacks count toward the unit's turn MAP (so any subsequent attack action that turn is at the 3rd-attack penalty `-10` / `-6`).
3. **Hybrid Dual-Wielding (`Melee [1H]` + `Ranged/Catalyst [1H]`):**
   * If a unit pairs a `[1H Melee Blade]` with a `[1H Sidearm Carbine / Pistol / Catalyst Wand]`, `1A Paired Strike` may either focus both hits on an adjacent enemy (ignoring ranged point-blank cover penalties) or split the melee hit onto an adjacent enemy and the ranged shot onto a second target within `4 tiles`.
4. **Degradation Lockout:**
   * Each `[1H]` weapon tracks its own Ablative Pips independently (`1–2 Pips` in Slot 1 + `1–2 Pips` in Slot 2).
   * The moment **either** `[1H]` weapon is **Shattered (`0 Pips`)**, `1A Paired Strike` is permanently **Locked** for the remainder of the match.

---

## 6. Hard Rules for Spellcaster "Triple Slots" (Power Focuses)

A **Power Focus** (*Grimoire*, *Reliquary*, *Totem*, *Greatstaff*) has an explicit **Item Level (`Lv.5` to `Lv.10`)** and acts as a **3-Spell Container**:

### Rule 6.1: Mandatory 3-Sub-Slot Structure
Every Power Focus must hold **3 distinct spells** following the **1-1-1 Action Diversity Law** (to prevent casters from having three identical 2A nukes):
1. **Sub-Slot 1 — Signature Burst (`2 Actions`, Limited / Cooldown):** Area or multi-target offensive spell scaled to **`Table 2–12: Limited Use Area Damage`** for the Focus's Item Level. (If the spell also applies a debuff like `Slowed` or `Pull`, reduce its damage row by **2 Levels**).
2. **Sub-Slot 2 — Tactical Control / Battlefield Shaping (`1 or 2 Actions`):** Non-lethal control, smoke/wall terrain, buff, or action-denial spell (resolved against the Focus's `Table 2–11 Spell DC`).
3. **Sub-Slot 3 — At-Will Cantrip / Sustainment (`1 Action`, Unlimited):** Reliable 1-action filler spell (single-target elemental ray scaled to `Table 2–12 Unlimited Area` or a 1/turn minor heal/push) so the caster always has a productive 3rd action.

### Rule 6.2: Triple-Slot Degradation (Spell Burnout)
* A Power Focus always holds **3 Spell Burn Pips**—**1 Pip per prepared Spell**.
* When a Spellcaster Hero chooses to degrade their Power Focus to negate an incoming hit:
  1. The player selects **1 unburned Spell** inside the Focus and marks it **BURNED OUT** (it cannot be cast for the remainder of the match).
  2. Each burned spell reduces the Focus's effective **Spell DC Level Row by `-1 Level`** (representing magical exhaustion as the focus cracks).
  3. When all 3 spells are burned (`0/3`), the Power Focus is **Shattered**.

### Rule 6.3: `[1H]` Standard Power Focuses vs. `[2H]` Greatstaff Power Focuses
Spellcasters can build their Arm Slots (`Slot 1` & `Slot 2`) around two distinct Power Focus architectures:

| Focus Architecture | Arm Slot Usage | Total Ablative Pips (`Slots 1 + 2`) | Built-In Amplifier & Strike Profile | Degradation Behavior |
| :--- | :--- | :--- | :--- | :--- |
| **1. `[1H]` Standard Power Focus** *(Grimoire, Reliquary, Orb, Idol)* | Occupies **1 Arm Slot** (`Slot 1`), leaving **`Slot 2 (Off-Arm)` Free** for a `[1H]` Catalyst Wand, Sidearm, or Shield. | **3 Spell Burn Pips** *(plus `1–2 Pips` from whatever is equipped in Off-Arm Slot 2)*. | **Focus Only:** Grants the 3 prepared spells. Requires equipping a separate `[1H]` Catalyst in Slot 2 to gain `+1 Spell DC` or `1A Elemental Bolt`. | Degrading Slot 1 burns `1 Spell`. Degrading Slot 2 damages the Off-Arm item independently. |
| **2. `[2H]` Greatstaff Power Focus** *(Arch-Staff, Conduit Spire, Runic Polearm)* | Occupies **`Slot 1 (Main Arm)` AND locks `Slot 2 (Off-Arm)`** into **`[2H Staff Grip]`** (`+4 pts` base cost over a `1H` Focus). | **3 Spell Burn Pips (`Slot 1`) + 1 Staff Grip Pip (`Slot 2`) = 4 Pips Total!** | **Integrated Triple Focus + Catalyst + Weapon:** Automatically grants **`+1 status bonus to Spell DC`**, **`+2 Tile Spell Range`**, AND a built-in **`1A` Catalyst Strike** (`Reach 2` Melee OR `8-Tile` Arcane Bolt scaled to `Table 2–10` at Focus Level $\times$ `Spell` Aptitude!). | **Grip-First Buffer:** The Hero can sacrifice the **Slot 2 (`[2H Staff Grip]`) Pip** to block a hit **without burning any of their 3 spells!** Once the Grip Pip is broken, the Greatstaff loses its `+2 Tile Spell Range` and `Reach 2` properties, and `2A` Burst Spells suffer **`-1 Spell DC` (Unbraced)**. |

---

## 7. Hard Rules for Reskinning Spells into Utility Gear

Non-caster Heroes and Elites (Soldiers, Brutes, Snipers, Skirmishers) gain tactical depth by equipping **Utility Gear** (Grenades, Jump Jets, Stim-Injectors, Force-Domes, Cloaking Rigs) in their **Auxiliary Slots (`Slots 4–5`)** or **Off-Arm (`Slot 2`)**. Behind the curtain, **every Utility Gear module is a reskinned PF2e Spell** governed by four strict conversion laws:

### Rule 7.1: Spell Focus (Casters) vs. Utility Gear (Everyone)
Why does a Caster use a Triple Slot while a Martial uses Utility Gear?

| Mechanic | Spellcaster "Triple Slot" (Power Focus) | Reskinned Spell "Utility Gear" (Gadgets / Rigs) |
| :--- | :--- | :--- |
| **Spells per Slot** | **3 Spells in 1 Arm Slot** *(High Slot Efficiency)* | **1 Reskinned Spell in 1 Aux/Off-Arm Slot** |
| **Governing Stat for DC/Attack** | **Character's `Spell` Aptitude** (`High` or `Extreme`) | **Fixed Hardware Benchmark** (`Table 2–11 Moderate DC` of Item Level; `High` via Forge Variant) |
| **Heavy Armor Somatic Lock?** | **YES** *(Penalized `-2 DC` & `+1A Cast Cost` in Med/Heavy Armor)* | **NO (Immune!)** *(A Juggernaut in Siege Plate can throw a Flashbang or fire Jump Jets at full DC/Action speed!)* |
| **Handedness** | Requires **1 Free Arm Slot** (`Slot 1` or `Slot 2`) | **Hands-Free (`[Aux]` Belt/Shoulder/Back)** — usable even with a `[2H]` Greataxe or Gauss Rifle! |

### Rule 7.2: The PF2e Spell Rank $\rightarrow$ Gear Level Formula
In PF2e, a creature of Level $L$ casts spells of max Rank $R = \lceil L / 2 \rceil$. When converting any PF2e spell of **Rank $R$ (`1` to `5`)** into a Utility Gear item, set its **Gear Item Level ($L_{\text{item}}$)**, **Usage Limit**, and **Action Cost** using this table:

| Source PF2e Spell Rank | Target Gear Item Level ($L_{\text{item}}$) | Hardware DC & Damage Benchmark (`Tables 2–11 & 2–12`) | Mandatory Usage Limit | Ablative Pips & Degradation Link |
| :--- | :--- | :--- | :--- | :--- |
| **Cantrip / Rank 1 Spell** *(Shield, Guidance, Jump, Grease)* | **Level 4–5 Gear** *(6–8 pts)* | `Lv.4–5 Moderate DC (18–19)` / `Lv.4–5 Unlimited Area (3d6–2d10)` | **Reusable (`1-Turn Cooldown`)** | **1 Pip** *(or **2 Pips** if Defensive like a Shield Generator)*. Works indefinitely until sacrificed to block a hit. |
| **Rank 2 Spell** *(Mist/Darkness, Faerie Fire, Shatter, Blur)* | **Level 5–6 Gear** *(8–10 pts)* | `Lv.5–6 Moderate DC (19–21)` / `Lv.5–6 Unlimited Area (2d10–4d6)` | **Reusable (`2-Turn Cooldown`)** | **1 Pip.** Degrading breaks the projector/emitter permanently. |
| **Rank 3 Spell** *(Fireball, Haste, Slow, Stinking Cloud)* | **Level 6–7 Gear** *(10–13 pts)* | `Lv.6–7 Moderate DC (21–22)` / `Lv.6–7 Limited Area (7d6–8d6)` *(Drop -2 Lv if it applies Slowed/Stunned)* | **`1/Match Charge`** *(Consumable Ordnance/Stim)* | **1 Shared Charge/Pip (See Rule 7.3!).** |
| **Rank 4 Spell** *(Dimension Door, Wall of Stone, Resilient Sphere)* | **Level 7–8 Gear** *(13–16 pts)* | `Lv.7–8 Moderate DC (22–23)` / `Lv.7–8 Limited Area (8d6–9d6)` | **`1/Match Charge`** *(Tactical Relic Device)* | **1 Shared Charge/Pip (See Rule 7.3!).** |
| **Rank 5 Spell** *(Cone of Cold, Flame Strike, Wall of Force, Cloudkill)* | **Level 9–10 Gear** *(18–21 pts)* | `Lv.9–10 Moderate DC (25–26)` / `Lv.9–10 Limited Area (10d6–11d6)` | **`1/Match Charge`** *(Apex Orbital / Super-Ordnance)* | **1 Shared Charge/Pip (See Rule 7.3!).** |

### Rule 7.3: The "Shared Charge / Volatile Sacrifice" Law for `1/Match` Gear
For high-impact **`1/Match`** Utility Gear (converted from Rank 3–4 spells like *Thermal Detonators [Fireball]*, *Combat Stims [Haste]*, or *Blink Displacers [Dimension Door]*):
1. **Using the Gear in Combat Does NOT Destroy Its Ablative Pip:** Once spent, the empty casing/harness remains on the Hero's body as **1 Ablative Scrap Pip** that can still be sacrificed later to block a hit!
2. **Sacrificing an UNSPENT (`Charged`) Gadget Triggers an Emergency Discharge:** If a Hero sacrifices a **`1/Match` Utility Gear item while it still has its live charge** to negate an incoming hit, the player gets a **Volatile Discharge Bonus** as the item is destroyed:
   * *Charged Thermal/Concussion Rig Sacrificed:* Negates the hit **AND** detonates a 1-tile point-blank blast dealing `Low` Splash damage (`10 dmg`) to adjacent enemies.
   * *Charged Stim-Injector Sacrificed:* Negates the hit **AND** injects emergency adrenaline (`+10 ft Speed` on the Hero's next turn).
   * *Charged Blink Displacer Sacrificed:* Negates the hit **AND** short-range blinks the Hero `2 tiles` away.

### Rule 7.4: Master Spell-to-Utility Gear Conversion Reference
Use these 10 canonical conversions as templates when authoring new Utility Gear drops:

| Source PF2e Spell | Reskinned Wargame Utility Gear | Gear Level & Cost | Actions & Usage | Mechanical Effect (Behind-the-Curtain PF2e Math) |
| :--- | :--- | :--- | :--- | :--- |
| ***Jump / Fleet Step*** *(Rank 1)* | **Vector Jump Jets** `[Aux]` | `Lv.6` *(10p)* | `1A` • Cooldown 1T | Leap/Fly `4 tiles` ignoring difficult terrain and Overwatch reactions. |
| ***Mist / Obscuring Mist*** *(Rank 2)* | **Aether Smoke Canister** `[Aux]` | `Lv.5` *(8p)* | `1A` • Cooldown 2T | Deploys a 3-tile Smoke cloud (`Concealed` 20% miss chance, blocks Distant LoS) for 2 rounds. |
| ***Revealing Light / Faerie Fire*** *(Rank 2)* | **Telemetry Flare Pod** `[Aux]` | `Lv.5` *(8p)* | `1A` • Cooldown 1T | 2-tile burst within 8 tiles (`Lv.5 Mod Reflex DC 19`). Negates `Concealed/Hidden` and strips Cover bonus. |
| ***Shield / Sanctuary*** *(Cantrip/R1)* | **Holofield Buckler Emitter** `[Off-Arm / Aux]` | `Lv.6` *(11p)* | `1A` • At-Will | `+2 circumstance AC` + Reaction: *Shield Block*. Has **2 Ablative Pips**. |
| ***Grease / Web*** *(Rank 1–2)* | **Cryo-Foam Sprayer** `[Aux]` | `Lv.5` *(8p)* | `1A` • Cooldown 2T | 2-tile zone becomes Difficult Terrain; enemies entering roll `Lv.5 Mod Reflex DC 19` or fall `Prone / Off-Guard`. |
| ***Fireball*** *(Rank 3)* | **Thermal Satchel Charge** `[Aux]` | `Lv.6` *(11p)* | `2A` • `1/Match` | 2-tile burst within 6 tiles. Deals `Lv.6 Limited Area (7d6 [25] Fire)` vs. `Lv.6 Mod Reflex DC 21`. |
| ***Slow / Paralyze*** *(Rank 3)* | **Stasis Net Projector** `[Aux]` | `Lv.6` *(11p)* | `1A` • `1/Match` | Target within 5 tiles rolls `Lv.6 Mod Fort DC 21`: Failure = `Slowed 1` & `-10 ft Speed` (Crit Fail = `Immobilized`). |
| ***Haste*** *(Rank 3)* | **Combat Adrenaline Injector** `[Aux]` | `Lv.6` *(12p)* | `1A` • `1/Match` | Self or adjacent ally gains `Quickened 1` (`+1 Action` per turn for Stride or basic Strike) for 2 rounds. |
| ***Dimension Door*** *(Rank 4)* | **Personal Blink Displacer** `[Aux]` | `Lv.7` *(14p)* | `1A` • `1/Match` | Teleport up to `6 tiles` to any visible unoccupied tile. |
| ***Wall of Stone*** *(Rank 4)* | **Drop-Pod Aegis Barricade** `[Aux]` | `Lv.7` *(14p)* | `2A` • `1/Match` | Deploys a 3-tile line of heavy destructible cover (`AC 18, 40 HP`, grants `+4 Greater Cover`). |

---

## 8. Hard Rules for Minion Groups (Single-Unit Troops)

Minions **never** deploy or activate as individual single-model units. Every Minion entry is a **Single-Unit Troop Group**:

1. **Single Activation & Shared Action Pool:** The entire group shares **3 Actions per turn** and moves as a single formation footprint (`2×2` tiles, shrinking to `1×1` at `1/3` Cohesion).
2. **No Reactions & No Gear Degradation:** Minion Groups may never be given Reactions (keeping turn flow fast) and cannot sacrifice gear to block hits.
3. **3-Segment Cohesion Track:**
   * **Segment 3 (`100% – 67% HP`):** Group attacks use the chassis's base Aptitude column (typically `High`).
   * **Segment 2 (`66% – 34% HP`):** Group attacks step down **`-1 Damage Column`** (`High → Moderate`).
   * **Segment 1 (`33% – 1% HP`):** Group attacks step down **`-2 Damage Columns`** (`High → Low`) and footprint shrinks to `1×1`.
4. **Mandatory Troop Vulnerability & Resistance (`Table 2–8`):**
   * Every Minion Group must have **`Weakness: Area & Splash Damage`** equal to the `Table 2–8 Minimum` for its level (`4 to 6`).
   * Every Minion Group must have **`Resistance: Single-Target Precision`** equal to `3 to 5`.
5. **Minor Modularity Cap (1 Slot Only):** Each Minion Group template may offer at most **3 mutually exclusive Minor Kit options** (`0 to +5 pts`):
   * *Option A (0 pts):* Default Group Weapon Kit.
   * *Option B (+3 to +5 pts):* Alternate Weapon Kit (swaps range/area profile, e.g., Rifles $\rightarrow$ Cone Flamers).
   * *Option C (+3 to +4 pts):* Tactical Support Boost (e.g., *1A Spotter Paint Target* or *Interlocking Shield Screen*).

---

## 9. Hard Rules for Faction Design & Trait Laws

In Pathfinder 2e, creature family traits ([Trait Abilities](https://2e.aonprd.com/Rules.aspx?ID=1039)) grant universal sensory, defensive, and thematic ability packages while enforcing clear counter-play weaknesses. In this wargame engine, **a Faction is a zero-sum Trait Package** applied across all units in a Strike Force (`0 pts` net cost shift).

### Rule 9.1: The 4 Mandatory Faction Components
Every Faction must be constructed from exactly four standardized mechanical components:

```mermaid
flowchart TD
    F["Faction Trait Package (Zero-Sum Budget)"]
    C1["1. Biology / Construction Profile\n(Passive Senses, Resistances, & Condition Immunities)"]
    C2["2. Mandatory Counter-Play Hook\n(Damage Weakness OR Behavioral Tactical Vulnerability)"]
    C3["3. Squad Synergy Doctrine\n(1 Action-Economy or Formation Rule linking Heroes & Troops)"]
    C4["4. Hero Degradation Twist\n(1 Universal Side-Effect triggered when a Hero sacrifices a Pip)"]
    F --> C1 & C2 & C3 & C4
```

---

### Rule 9.2: Faction Biology & Defensive Balance Laws (`Table 2–8`)
Following PF2e's *Immunities, Weaknesses, and Resistances* guidelines (the *"Skeleton Resistance vs. Zombie High-HP + Weakness"* rule), every Faction must select **one** of three zero-sum defensive profiles:

| Defensive Profile | Faction-Wide Benefit | Mandatory Compensating Offset |
| :--- | :--- | :--- |
| **Profile A: Hardened / Resistant** *(Armored, Synthetic, or Planar)* | All units gain a **Broad Resistance** equal to `Table 2–8 Minimum` (`3 to 5` across Levels 3–7) with at least one bypass exception (e.g., *Resist Physical 4 except Piercing/Armor-Piercing*), **OR** a **Narrow Elemental Immunity/Resistance** (`Table 2–8 Maximum`: `6 to 10`). | **Reduced Vitality:** All units in the Faction have their Core/Group HP reduced by **`-10% to -15%`**, OR suffer a universal **`-1 Save Tier` on Reflex**. |
| **Profile B: High-Vitality / Vulnerable** *(Mutant, Undead, or Behemoth)* | All units gain **`+15% to +20%` Bonus Core/Group HP** (equivalent to `2×` to `3×` the `Table 2–8 Maximum` Weakness value). | **Mandatory Vulnerability:** Must have either a common **Damage Type Weakness** equal to `Table 2–8 Maximum` (`6 to 10`) **OR** an exploitable **Tactical Vulnerability** (Rule 9.3). |
| **Profile C: Elusive / Sensory** *(Raider, Spectral, or Recon)* | Standard HP (`0%` shift). All units gain **Enhanced Senses** (`Imprecise Motion/Life Sense 4–6 tiles` to detect hidden units behind cover/smoke) + **`+2 Initiative`** (or `+5 ft Speed` on Round 1). | **Fragile Frame:** Faction cannot train Heavy Armor on more than 1 Hero chassis, and all Minion Groups have `Low` Fortitude saves. |

#### Condition Immunity Budget Law
* A Faction may grant blanket immunity to non-damaging biological conditions (e.g., `Immune: Bleed, Poison, Disease, Sleep/Paralyze`, or `Immune: Mental/Morale`).
* **Mandatory Trade-Off:** For every 2 condition immunities granted, the Faction must enforce one structural restriction:
  1. **Incompatibility with Standard Healing:** Units cannot be healed by standard biological/medical abilities and require dedicated Faction repair/sustainment actions; **OR**
  2. **Elemental Overload Weakness:** Units take bonus Weakness damage (`Table 2–8 Minimum`, `4–6`) from a specific energy type (such as Electricity, Sonic, or Radiant/Vitality) that also inflicts `Slowed 1` on a critical hit.

---

### Rule 9.3: Mandatory Counter-Play Hook (Damage Weakness vs. Tactical Vulnerability)
Every Faction must give the opponent a way to outplay them on the grid. A Faction must define **either** a **Material/Energy Weakness** **or** a **Behavioral Tactical Vulnerability** (modeled on PF2e's *Sin/Virtue Vulnerability* rules):

| Counter-Play Type | Trigger / Exploitation Condition | Penalty Inflicted When Exploited |
| :--- | :--- | :--- |
| **1. Material / Energy Weakness** | Opponent hits the unit with the specified damage type or Forge Variant element. | Deals bonus flat damage equal to **`Table 2–8 Maximum`** (`6` on Troops, `8–10` on Elites/Heroes). |
| **2. Tactical Vulnerability (Easy Trigger)** | Triggered by routine opponent positioning or action denial (e.g., *Unit ends turn without attacking or moving closer to an enemy*, or *Unit is Isolated $>4$ tiles from any ally*). | Unit takes **`Table 2–8 Minimum` (`4–5`) unmitigated Morale/Feedback damage** OR becomes **`Off-Guard (-2 AC)`** until its next turn. |
| **3. Tactical Vulnerability (Hard Trigger)** | Triggered by a coordinated opponent play (e.g., *A friendly Minion Group is routed within 4 tiles*, *Unit is Flanked by 2+ enemies*, or *Unit critically misses a Strike*). | Unit takes **`Table 2–8 Maximum` (`8–10`) unmitigated damage** OR suffers **`Slowed 1` / `-2 to all Saves`** for 1 round. |

---

### Rule 9.4: Squad Synergy Doctrine (1 Action-Economy Rule per Faction)
Each Faction receives **exactly one** universal tactical doctrine that governs how its units coordinate on the grid. It must fit one of four templates:

1. **Command Relay (`1 Action`, Hero/Elite $\rightarrow$ Minion Group):** A Hero or Elite spends `1 Action` to command a friendly Minion Group within `6 tiles` to immediately `Step 1 tile` or make a `1A Basic Group Strike` as a free action (max 1 relay per Minion Group per round).
2. **Formation Screen (Passive Positional Link):** While a Hero or Elite is adjacent to a friendly Minion Group (or within `2 tiles` of another Faction unit), both units gain `+1 circumstance bonus to AC or Saves` against ranged/area attacks (or share Line-of-Sight/Telemetry for ignoring Concealment).
3. **Contagion / Condition Amplification (Synergy Payoff):** Whenever a Faction unit hits an enemy already suffering from a specific Faction-favored condition (`Off-Guard`, `Slowed`, `Dazzled`, `Frightened`, or `Persistent Bleed/Fire`), the attack gains bonus flat damage equal to `Table 2–8 Minimum` (`4–5`) or extends the condition by 1 round.
4. **Death / Destruction Trigger (Automatic Ability):** Whenever a Faction Minion Group or Elite is destroyed, it triggers an automatic non-action effect in a `1–2 tile emanation` (e.g., *Volatile Explosion* dealing `Table 2–10 Low` splash damage, *Hazardous Terrain Cloud*, or *Martyr Morale Surge* granting adjacent allies a free `Step`).

---

### Rule 9.5: Hero Degradation Twists (The 4 Allowed Templates)
Because only Heroes can degrade gear/powers to negate hits, **every Faction modifies the Hero Degradation reaction** using one of four balanced templates:

| Degradation Twist Template | Mechanical Effect When a Hero Sacrifices a Pip / Spell | Hard Balance Constraint |
| :--- | :--- | :--- |
| **Template 1: Escort Redirection** *(Bodyguard / Tether)* | Instead of degrading their own equipped slot, a Hero within `2 tiles` of a friendly Minion Group may redirect the hit to the Minion Group, dropping the group by **`-1 Cohesion Segment`**. | Cannot be used against Area/Splash attacks that hit both the Hero and the Minion Group simultaneously. |
| **Template 2: Offensive Tempo Surge** *(Adrenaline / Overdrive)* | Whenever a Hero degrades a slot or burns a spell to negate a hit, they gain **`Quickened 1` (`+1 Action` next turn for basic Stride/Strike)** OR **`+1 Damage Column Shift`** on their next Strike. | The Hero cannot use defensive actions (*Raise Shield*, *Take Cover*, *Brace*) during that surged turn. |
| **Template 3: Volatile Feedback** *(Shrapnel / Arc Vent)* | Whenever a Hero degrades or shatters a slot to negate a hit, the damaged component vents in a `1-tile emanation`, dealing automatic **`Table 2–10 Low` splash damage (`8–12 dmg`)** (Basic Reflex save). | Deals friendly-fire splash damage to any friendly units standing adjacent to the Hero. |
| **Template 4: Evasive Disengage** *(Phase / Decoy Shed)* | Whenever a Hero degrades a slot or burns a spell to negate a hit, they may immediately **`Step 2 tiles` ignoring reactions** (or leave a 1-round decoy that grants `Concealed`). | Only triggers once per round; cannot be used while `Immobilized` or `Grabbed`. |

---

### Rule 9.6: Faction Roster & Wargear Exclusivity Quotas
When building a complete Faction release, enforce these exact content ratios:
1. **Minimum Launch Roster (7 Unit Templates):**
   * **3 Hero Chassis:** One `3-Slot Specialist` (`1 Extreme` aptitude), one `4-Slot Standard`, and one `5-Slot Versatile` (`0 Extreme` aptitudes).
   * **2 Elite Chassis:** Both `3-Slot Modular` (`0 Extreme` aptitudes, `Cannot Degrade`).
   * **2 Minion Troop Groups:** One `Ranged / Support Group` (`Lv.2–3`) and one `Melee / Frontline Screen Group` (`Lv.3–4`).
2. **The `70% Universal / 30% Faction-Stamped` Wargear Law:**
   * **70% of all Weapons, Armors, and Reskinned Utility Gear** are **Universal Pool** items (usable by any Faction, gated only by Chassis Weight Class Training).
   * **30% of modules (or 1 of the 3 Forge Variants on universal items)** are **Faction-Stamped**—explicitly triggering or amplifying that Faction's Synergy Doctrine, Counter-Play Hook, or Degradation Twist.

### Rule 9.7: Sub-Faction Doctrines (The 1-Component Swap Law)
To give each Faction multiple list-building playstyles without breaking its core counter-play contract, every Faction supports **2 to 3 Sub-Faction Doctrines** (`0 pts` selection at Strike Force creation):
1. **Immutable Core Identity (Components 1 & 2 Locked):** A Sub-Faction Doctrine **may never** alter Component 1 (**Biology / Construction Profile**) or Component 2 (**Mandatory Counter-Play Hook**). An opponent facing any sub-faction of a Faction will always face the exact same resistances, condition immunities, and exploitable weakness/vulnerability.
2. **The 1-Component Swap (Component 3 OR Component 4):** A Sub-Faction Doctrine swaps **either**:
   * **Component 3 (Squad Synergy Doctrine):** e.g., swapping a Faction's default *Formation Screen* doctrine for an aggressive *Command Relay* doctrine; **OR**
   * **Component 4 (Hero Degradation Twist):** e.g., swapping a Faction's default *Escort Redirection* twist for an *Offensive Tempo Surge* or *Volatile Feedback* twist.
3. **Mutual Exclusivity:** A Sub-Faction Doctrine may only swap **one** of the two tactical components (never both simultaneously), and all units in the Strike Force must share the chosen Sub-Faction Doctrine.

---

## 10. Hard Rules for Tactical Grid, Cover, & Turn Structure

These laws govern how Pathfinder 2e's 3-Action Economy, Degrees of Success (`±10`), and Senses translate onto a tactical battlefield (grid or continuous 2D measurement).

### Rule 10.1: Scale, Unit Footprints, & Movement
* **Tile Scale (`1 Tile = 5 Feet` / `1"`):**
  * `20 ft Speed` (Heavy / Encumbered) = **`4 Tiles`** (`4"`) per `1A Stride`
  * `25 ft Speed` (Standard Baseline) = **`5 Tiles`** (`5"`) per `1A Stride`
  * `30 ft Speed` (Light / Skirmisher) = **`6 Tiles`** (`6"`) per `1A Stride`
  * **Diagonal Movement (Grid Mode):** Follows PF2e `1–2–1–2` diagonal counting (`1st diagonal = 1 tile`, `2nd diagonal = 2 tiles`) so circle radii and flanking distances cannot be exploited on a square grid.
* **Unit Footprints:**
  * **Heroes & Elites:** **`1×1 Tile`** (`Medium`, or circular base `Size 1–3`).
  * **Minion Troop Groups:** **`2×2 Tiles`** (`Large Formation`) while at `3/3` and `2/3` Cohesion (or multi-token formation in continuous 2D mode). When reduced to **`1/3 Cohesion (Scattered Remnant)`**, the group's grid footprint immediately shrinks to **`1×1 Tile`** (the owning player removes 3 of the 4 occupied tiles).
  * **Formation Squeezing:** A `2×2` Minion Group may move through a `1-tile-wide` corridor or doorway by spending `+1 extra Tile of movement` for each constricted tile entered, reforming into `2×2` as soon as space permits.

---

### Rule 10.2: Initiative & Alternating Unit Activations
To prevent one-sided alpha strikes while preserving the value of PF2e `Perception` and `Stealth` (`Appendix B`), combat uses **Round-Based Alternating Activations**:

```mermaid
flowchart LR
    Init["1. Round Start: Command Initiative\n(Highest Hero Perception/Stealth d20 Roll)"]
    TurnA["2. Winner Activates 1 Unit\n(Spends 3 Actions; Refreshes 1 Reaction)"]
    TurnB["3. Opponent Activates 1 Unit\n(Spends 3 Actions; Refreshes 1 Reaction)"]
    End["4. Round End Phase\n(Tick Persistent Damage, Cooldowns, & Tactical Vulnerabilities)"]
    Init --> TurnA --> TurnB
    TurnB -- "Alternate until all units activate" --> TurnA
    TurnB --> End
```

1. **Command Initiative Check:** At the start of each Round, both players roll `1d20 + Highest Living Hero's Perception` (or `Stealth` if that Hero is deployed in Cover/Concealment). The winner chooses who activates first this Round.
2. **Single-Unit Activation:** On your turn, select **1 unactivated Unit** (`1 Hero`, `1 Elite`, or `1 Minion Group`).
   * The unit refreshes its **`1 Reaction`** (Heroes and Elites only; Minion Groups have `0 Reactions`).
   * The unit receives **`3 Actions (3A)`** (`2A` if `Slowed 1`; `4A` if `Quickened 1`).
3. **Outnumbered Pass Tokens:** If Player A has fewer living units than Player B at the start of a Round, Player A receives **Pass Tokens** equal to the difference (`Max 2`). Spending a Pass Token allows Player A to pass an activation turn without activating a unit.

---

### Rule 10.3: The 3-Action Economy & Multiple Attack Penalty (MAP)
Every action a unit performs on the grid costs `1A` or `2A` (`3A` activities are forbidden on combat units per Section 14).

| Attack Sequence in Same Turn | Standard Weapon / Spell MAP | `[Finesse / Agile]` Weapon MAP | Versatile Dual-Mode Chassis *(Melee $\leftrightarrow$ Ranged)* |
| :--- | :---: | :---: | :---: |
| **1st Attack Action** | **`+0`** *(Full Bonus)* | **`+0`** *(Full Bonus)* | **`+0`** *(Full Bonus)* |
| **2nd Attack Action** | **`-5`** | **`-3`** | **`-2`** *(If switching Melee $\leftrightarrow$ Ranged)* |
| **3rd Attack Action** | **`-10`** | **`-6`** | **`-7`** |

#### Core 1-Action Grid Tactical Options (The "3rd Action" Menu)
Because a 3rd-action attack at `-10` has a very low hit/crit probability, the 3rd action is designed to drive tactical positioning:
* **`1A Stride`:** Move up to the unit's Speed in tiles/inches. (Triggers enemy *Overwatch* or *Melee Reactive Strikes*).
* **`1A Step`:** Cautiously move **`1 Tile`**. **Never triggers Overwatch or Reactive Strikes.**
* **`1A Take Cover / Hunker Down`:** While adjacent to Standard Cover (`+2`), upgrades your directional cover to **Greater Cover (`+4 circumstance bonus to AC & Reflex`)** until you move.
* **`1A Raise Shield / Parry`:** Requires an equipped Shield or `[Parry]` weapon. Grants **`+1` or `+2 circumstance bonus to AC`** until your next turn and unlocks the **`Shield Block` Reaction**.
* **`1A Recon Scan`:** Roll `Perception` against an enemy's `Stealth DC` (or `Will DC`). On a Success, strips **`Concealed / Hidden`** for 1 round and highlights the target's **Lowest Save & Faction Vulnerability** in the UI.
* **`1A Command / Demoralize`:** Trigger your Faction's *Command Relay* (if applicable) or roll `Intimidation (Appendix H)` vs. an enemy's `Will DC` within `6 tiles` to inflict **`Frightened 1` (`-1 status penalty to all checks, DCs, and AC` for 1 round)**.

---

### Rule 10.4: Degrees of Success (`±10` System) & Hero Degradation Windows
All attack rolls (`1d20 + Attack Bonus vs. Target AC`, or `2d10 + Accuracy vs. DEF` in the reference 2D tabletop sandbox) and saving throws resolve into four degrees of success:

| Degree of Success | Roll Threshold | Direct Strike Resolution | Basic Saving Throw Resolution *(AoE Spells / Ordnance)* | Hero Degradation Cost to Negate |
| :--- | :--- | :--- | :--- | :--- |
| **Critical Success** | $\ge \text{DC/AC} + 10$ *(Nat 20 upgrades 1 step)* | **Double Damage (`2×`)** + Weapon/Variant Crit Effect. | **`0` Damage** *(No effect)*. | **2 Ablative Pips** to negate completely (`0 dmg`), **OR 1 Pip** to downgrade to a **Normal Hit (`1×` dmg to Core HP)**. |
| **Success** | $\ge \text{DC/AC}$ | **Normal Damage (`1×`)** + On-Hit traits. | **Half Damage (`0.5×`)** *(No rider condition)*. | **1 Ablative Pip** (or **1 Burned Spell**) to negate completely (`0 dmg`). |
| **Failure** | $< \text{DC/AC}$ | **Miss (`0` Damage)**. | **Full Damage (`1×`)** + Rider condition (`Slowed`, `Dazzled`, etc.). | **1 Ablative Pip** (on failed AoE save) to negate damage & condition. |
| **Critical Failure** | $\le \text{DC/AC} - 10$ *(Nat 1 downgrades 1 step)* | **Critical Miss** *(Triggers enemy Duelist/Riposte Reactions!)*. | **Double Damage (`2×`)** + Severe condition. | **2 Ablative Pips** (on crit-failed AoE save) to negate completely, **OR 1 Pip** to downgrade to Failure (`1×` dmg). |

---

### Rule 10.5: Directional Cover, Flanking (`Off-Guard`), & Destructible Terrain
Cover on the battlefield is **directional** (determined by tracing rays from the center of the attacker's position to the defender's footprint):

| Cover State | AC & Reflex Save Bonus | Battlefield Condition | Destructible Terrain Stats |
| :--- | :---: | :--- | :--- |
| **Exposed / Flanked** | **`+0`** *(and **`-2 AC Off-Guard`** if Cover-Flanked!)* | Line of attack does not cross a cover edge between attacker and defender. | — |
| **Standard Cover** *(Low Wall / Barricade / Friendly Phalanx Troop)* | **`+2 Circumstance Bonus`** to AC & Reflex vs. AoE | Defender is behind a low cover polygon/edge (or friendly `Phalanx Minion Group`) intersecting the line of attack. | **`AC 14` • `20 HP` • `Flat DR 3`** |
| **Greater Cover** *(High Wall Corner / Hunkered Down)* | **`+4 Circumstance Bonus`** to AC & Reflex vs. AoE | Defender is behind heavy fortified cover OR spent **`1A Take Cover`** behind Standard Cover. | **`AC 16` • `40 HP` • `Flat DR 5`** |

#### The Cover-Flanking & Melee Flanking Law (`Off-Guard: -2 AC`)
A unit suffers the **`Off-Guard` (`-2 circumstance penalty to AC`)** condition in two ways:
1. **Melee Flanking:** Two enemy units (or a single `2×2` Minion Troop Group) are adjacent to the target on opposite sides or opposite corners.
2. **Ranged Cover-Flanking:** If a defender is positioned against a Cover edge (or has used `1A Take Cover`) and an attacker shoots them from a tile with a clear line of sight that **bypasses that cover edge (>90° angle)**, the defender not only gets `+0 Cover` against that shot, they also suffer **`Off-Guard (-2 AC)`** against the flanking shot!

---

### Rule 10.6: Telegraphed Overwatch & Reactive Threat Zones
In compliance with PF2e's ban on invisible "gotcha" reactions, all reactive zones are **visibly rendered on the battlefield** when set:

1. **Setting Overwatch (`2 Actions`, or `1 Action` with Dedicated Overwatch Weapons):**
   * The unit places a visible **`90° Directional Cone`** extending up to its weapon's effective range (capped at `8 tiles`).
   * **Trigger:** The first enemy unit that executes a **`1A Stride`**, **`Ranged Strike`**, or **`2A Spell Cast`** while inside that cone triggers the Overwatch unit's **`Reaction: Overwatch Strike`** (resolved at **`-2 Attack`** before the triggering action completes).
2. **Four Hard Counter-Plays to Overwatch:**
   * **`1A Step` (`1 Tile`):** Stepping 1 tile into cover or out of the cone **never** triggers Overwatch.
   * **Smoke / Line-of-Sight Break:** Deploying a Smoke Cloud (`Concealed`) across the cone blocks Overwatch targeting beyond `2 tiles`.
   * **Armor Screen:** Moving a `Heavy Phalanx Minion Group` or a `3-Pip Heavy Plate Hero` into the cone first to absorb the single Reaction shot, clearing the lane for fragile Elites/Casters.
   * **Stagger / Degrade Cancel:** Inflicting `Dazzled`, `Slowed`, `Stunned`, or `Prone` on the Overwatch unit—**or forcing an Overwatch Hero to degrade their equipped Ranged Weapon Pip to block a hit**—immediately collapses their active Overwatch cone!

---

### Rule 10.7: Elevation & High Ground Advantages
Battlefield maps support three vertical tiers: **`Level 0 (Ground)`**, **`Level +1 (Ridge / Walkway)`**, and **`Level +2 (Tower / Rooftop)`**.

1. **High Ground Ranged & Spell Advantage:**
   * A unit making a Ranged Strike or Spell Attack against a target at a lower Elevation Level gains **`+1 circumstance bonus to Attack Rolls`** and **`+1 Tile effective Range`** (`+2 Tiles` if two levels higher).
2. **High Ground Ledge Cover:**
   * A unit standing adjacent to an elevated ledge edge automatically receives **Standard Cover (`+2 circumstance bonus to AC & Reflex`)** against attacks originating from a lower Elevation Level (unless the attacker is directly adjacent to the base of a `Level +1` ledge with a Reach melee weapon).
3. **Vertical Movement & Forced Fall Damage:**
   * **Ramps / Stairs / Ladders:** Cost standard movement (`1 Tile` per step).
   * **Scaling a Ledge:** Climbing up a `Level +1` sheer edge without a ladder costs **`+2 extra Tiles of movement`** during a `Stride`. Units using `[Jump Jets]` or `Phase Blink` ignore vertical climb costs completely.
   * **Forced Ledge Drop:** Shoving or pulling (`Shove`, *Telekinetic Pulse*, *Shockwave*) an enemy off an elevated ledge inflicts **`6 bludgeoning damage per Elevation Level dropped`** and lands the target **`Prone` (`Off-Guard`)** in the lower tile.

---

### Rule 10.8: Zero Core HP — Instant Elimination vs. Hero Downed State
Reaching `0 HP` resolves differently depending on whether the unit has Heroic grit:

* **Minion Groups & Elites (`0 HP = Instant Elimination`):**
  * When a Minion Group or Elite reaches `0 HP`, it is immediately destroyed and removed from the battlefield (triggering any Faction *Death / Destruction Trigger*).
* **Heroes (`0 Core HP = Downed / Bleeding Out`):**
  * When a Hero's Core HP is reduced to `0`, they are **not** immediately removed. Instead, they enter the **Downed State** (`Prone`, `Unconscious`, `Off-Guard`) in their tile with a **1-Round Bleedout Timer**:
    1. **Heroic Self-Sacrifice Revival (On the Hero's Activation):** If the Downed Hero still has at least **1 Intact Module Slot or Unburned Spell** (because they gambled on taking an earlier hit to Core HP instead of degrading), at the start of their activation they may **Shatter 1 Intact Slot completely (`All Pips → 0`)** and spend `2 Actions` to surge back to their feet at **`25% Core HP`** (with `1 Action` remaining to act)!
    2. **Ally Stabilization (`2 Actions`, Adjacent):** Any friendly Hero, Elite, or Minion Group adjacent to a Downed Hero may spend `2 Actions` (or a `1A Healing Ability`) to revive the Hero at **`25% Core HP`** (`Slowed 1` for 1 round).
    3. **Enemy Execution / Coup de Grâce:** An adjacent enemy unit can spend **`1 Action` (Melee)**—or an enemy within `3 tiles` can spend **`2 Actions` (Ranged)**—to **Execute** a Downed Hero, permanently eliminating them from the match (unless intercepted by a friendly *Shield Block* reaction or Faction *Escort Redirection*).
    4. **Bleedout Expiration:** If a Downed Hero reaches the end of their next activation without reviving or being stabilized, they bleed out and are eliminated.

---

### Rule 10.9: Line-of-Sight (LoS), Senses, & Fog of War
Directly adapting Pathfinder 2e's **Precise vs. Imprecise Senses** and **4 Degrees of Detection** (`Observed`, `Concealed`, `Hidden`, `Undetected`), the battlefield supports dynamic **Shared Squad Fog of War**.

#### 1. Vision Radius & Imprecise Sense Radius (`Appendix B: Perception`)
All friendly units share their vision and sensor data across the Strike Force. Each unit projects two concentric detection rings based on its **Chassis `Perception` Tier**:

| Chassis `Perception` Tier | **Precise Vision Radius** *(Clear Line-of-Sight Required)* | **Imprecise Sense Radius** *(Audio / Tremor / Radar — Ignores Walls & Smoke!)* | Elevation & Lighting Modifiers |
| :--- | :---: | :---: | :--- |
| **`Terrible / Low` Perception** *(Brutes, Heavy Phalanxes)* | **`8 Tiles`** *(40 ft)* | **`4 Tiles`** *(20 ft)* | **High Ground:** `+2 Tiles` Precise Vision per Elevation Level (`+1` / `+2`). |
| **`Moderate` Perception** *(Standard Heroes, Infantry Troops)* | **`10 Tiles`** *(50 ft)* | **`6 Tiles`** *(30 ft)* | **Low-Light / Night Map:** `-4 Tiles` Precise Vision unless unit has `Darkvision` or target is illuminated. |
| **`High / Extreme` Perception** *(Snipers, Recon Elites)* | **`14 Tiles`** *(70 ft)* | **`8 Tiles`** *(40 ft)* *(or `Precise 4 Tiles` with Faction Lifesense/Motion Sense)* | **Firing Loud Ordnance:** Any unit making a non-suppressed Ranged/AoE attack reveals its tile as a `Hidden Blip` up to `16 Tiles` away! |

#### 2. Line-of-Sight (LoS) Raycasting & Corner-Peeking
* **Raycasting Rule:** A unit has Line-of-Sight to a target if a straight line can be traced from the center of the unit's position to the defender's center or perpendicular base-edge offsets without passing through a **Blocking Obstacle**.
* **Corner-Peeking:** A unit standing directly adjacent to the edge/corner of a **Greater Cover (`High Wall / Pillar`)** obstacle may trace its Line-of-Sight cleanly out of cover within `1.5"` (`1–2 tiles`) while retaining cover against return fire crossing that obstacle.
* **What Blocks Line-of-Sight:**
  1. **Blocking / Greater Cover (`High Walls, Pillars, Closed Doors`):** Completely blocks Line-of-Sight.
  2. **Elevation Ledges:** A unit on `Level 0` cannot see past the first `1 tile` of a `Level +1` plateau unless within `2 tiles` of the ledge edge (whereas the unit on `Level +1` has full High-Ground LoS looking down).
  3. **Dense Smoke (`2+ Smoke Tiles`):** Looking **into** or through **1 Smoke tile** inflicts `Concealed (20% miss)`. Tracing a line through **2 or more Smoke tiles** (or targeting a unit $>2$ tiles behind a Smoke Cloud) **completely blocks Line-of-Sight**!
  4. **Troop Formation Screening:** A `2×2` **Minion Troop Group** blocks Line-of-Sight along `Level 0` to `1×1` friendly Heroes/Elites standing directly behind it (unless the attacker is on `Elevation +1` or `+2`).

#### 3. The 4 Detection States in Fog of War

```mermaid
flowchart LR
    U["4. Undetected (Deep Fog)\nInvisible on Grid; Untargetable"]
    H["3. Hidden (Radar/Audio Blip)\nTile Blip Only; 50% Miss / AoE Targetable"]
    C["2. Concealed (Smoke/Foliage)\nModel Visible; 20% Flat Miss Check"]
    O["1. Observed (Clear LoS)\nFull Model & Loadout Visible; 0% Miss"]
    U -- "Enters Imprecise Radius or Fires" --> H
    H -- "Enters Precise LoS or 1A Recon Scan" --> O
    O -- "1A Smoke / Cover + Hide" --> C & H
```

| Detection State | Grid UI Representation | Condition Trigger | Targeting & Attack Resolution Rules |
| :--- | :--- | :--- | :--- |
| **1. `Observed`** | Full unit model, health/pip bar, and active stance icons visible. | Target is within a friendly unit's **Precise Vision Radius** with unobstructed LoS. | Standard targeting (`0%` flat miss chance). Eligible for Overwatch and all single-target abilities. |
| **2. `Concealed`** | Unit model visible with a **Smoke / Shimmer Overlay** (`20% Miss`). | Target is in LoS, but inside **1 Smoke tile**, **Low-Light/Foliage**, or attacker is **`Dazzled`**. | Targetable, **but single-target Strikes & Spells must pass a `20% Flat Miss Check` (`5+ on 1d20`)** before rolling vs. AC. **Area (`AoE`) attacks ignore Concealment.** |
| **3. `Hidden` *(Radar / Audio Blip)*** | Unit model hidden in Fog of War; **exact tile displays a pulsing Red Sensor Blip** *(Identity & Loadout hidden)*. | Target lacks LoS (behind a High Wall or Dense Smoke) **but** is inside a friendly unit's **Imprecise Sense Radius** (or fired an unsuppressed weapon this round). | **Cannot be targeted by single-target Ranged Strikes/Spells** without LoS. **CAN be targeted by Indirect Area (`AoE`) blasts** (*Grenades, Cinder Barrage, Satchel Charges*). Melee or blind-fire attacks into a `Hidden` tile must pass a **`50% Flat Miss Check` (`11+ on 1d20`)**! |
| **4. `Undetected` *(Deep Fog)*** | **Completely hidden** (no model, no sensor blip on the grid). | Target is outside both Precise LoS and Imprecise Sense Radius (or passed a **`1A Hide / Sneak`** check outside direct LoS). | Cannot be targeted directly. Players may blind-fire an Area (`AoE`) ability onto an empty Fog tile, move a spotter closer, or use **`1A Recon Scan`** to reveal them. |

#### 4. Active Stealth (`1A Hide`) vs. Active Scouting (`1A Recon Scan`)
* **`1A Hide / Cloak`:** A unit in Standard/Greater Cover or Concealment (or equipped with a *Chameleon / Mirage Forge Variant*) may spend `1 Action` to roll `Stealth (Appendix H)` against the highest enemy `Perception DC` (`10 + Perception Bonus`) that currently has LoS:
  * **Success:** Unit becomes **`Hidden`** (or **`Undetected`** if it subsequently `Strides/Steps` out of direct LoS behind cover/smoke).
  * **Ambush Payoff:** When a `Hidden` or `Undetected` unit makes an attack, the target is caught **`Off-Guard (-2 circumstance penalty to AC)`** against that attack, after which the attacker becomes `Observed` (unless using a *Whisper Suppressor Forge Variant*).
* **`1A Recon Scan` (Counter-Play):** Any unit may spend `1 Action` to sweep a `6-tile Directional Cone` (or `4-tile Emanation`), rolling `Perception` against the `Stealth DC` (`10 + Stealth`) of all `Concealed`, `Hidden`, or `Undetected` enemies in the zone:
  * **Success:** Upgrades `Undetected → Hidden (Blip)` and `Hidden / Concealed → Observed` for `1 Round`, **AND reveals the enemy's full Equipped Wargear Loadout, Lowest Save, and Faction Vulnerability** to the player.

---

## 11. Hard Rules for Status Conditions & Afflictions Reference

To keep web tactical combat fast and readable, the engine restricts all buffs, debuffs, and afflictions to **two modifier types** and **10 canonical Status Conditions**. Designers may not invent custom one-off numeric modifiers outside this system.

### Rule 11.1: The Golden Stacking Law (Circumstance vs. Status)
Following Pathfinder 2e's tight math rules, every temporary modifier in combat belongs to one of two categories:

| Modifier Category | Source of Modifier | Stacking Rule | Canonical Examples |
| :--- | :--- | :--- | :--- |
| **1. Circumstance Modifiers** | Positional grid geometry, cover, elevation, or physical posture. | **Highest Only** *(Two circumstance bonuses or two circumstance penalties never stack with each other).* | `Standard Cover (+2 AC/Ref)`, `Greater Cover (+4 AC/Ref)`, `Raise Shield (+2 AC)`, `High Ground (+1 Ranged Atk)`, `Off-Guard (-2 AC)`, `Prone (-2 Atk)`. |
| **2. Status Modifiers** | Spells, morale, trauma surges, somatic lock, or afflictions. | **Highest Only** *(Two status bonuses or two status penalties never stack with each other).* | `Frightened 1/2 (-1/-2 All)`, `Sanctuary (+2 AC)`, `Somatic Lock (-2 Spell DC)`, `Trauma Surge (+3 Dmg)`. |

> [!TIP]
> **Cross-Category Combo Play:** Because **Circumstance** and **Status** modifiers *do* stack with each other, tactical teamwork revolves around pairing **1 Positional Circumstance Penalty** (`Off-Guard: -2 AC` via Cover-Flanking) with **1 Status Penalty** (`Frightened 1: -1 AC` via Demoralize) for a **`-3 total AC swing`**—increasing both hit chance and PF2e `+10` Critical Hit chance by **`+15%`**!

---

### Rule 11.2: Master Tactical Conditions Reference (The 10 Canonical Conditions)

| Condition | Mechanical Effect on the Battlefield | Duration & Removal Rule | Hero Degradation Interaction |
| :--- | :--- | :--- | :--- |
| **1. `Off-Guard`** *(PF2e Flat-Footed)* | **`-2 circumstance penalty to AC`**. | Lasts while Melee-Flanked, Cover-Flanked, `Prone`, or `Grabbed` (or `1 Round` from Flash/Stagger). | Negating a hit via Pip sacrifice also prevents any on-hit `Off-Guard` rider. |
| **2. `Frightened X`** *(`1` or `2`)* | **`-X status penalty to ALL Attack Rolls, Saves, Skill Checks, DCs, and AC`**. | Automatically reduces by **`-1` at the end of the affected unit's activation**. | Cannot be negated by armor pips if applied by a non-damaging `Will` check (*Demoralize*). |
| **3. `Slowed X`** *(`1` or `2`)* | Unit loses **`X Actions`** at the start of its activation (`3A → 2A`). **Immediately cancels active Overwatch cones.** | Lasts `1 Round` (removed after actions are deducted on the unit's next turn). | Can be prevented by sacrificing `1 Pip` when hit by a `Slow`-inducing attack/spell. |
| **4. `Quickened 1`** | Unit gains **`+1 extra Action`** (`3A → 4A`) at the start of its activation. | The bonus action may **only** be spent on a basic `1A Stride`, `1A Step`, or `1A Strike`. | Granted by *Combat Stims [Haste]* or Faction *Offensive Tempo Surge* degradation twist. |
| **5. `Dazzled`** *(Sensory Overload)* | All targets are **`Concealed` (`20% flat miss chance`)** to this unit. **Unit cannot set or maintain Overwatch.** | Lasts `1 Round` (or until `1A Clear Optics/Wipe` is spent). | Negated if the Hero sacrifices `1 Pip` against the triggering flash/radiant hit. |
| **6. `Concealed`** *(Smoke / Mirage)* | Single-target Strikes and Spells targeting this unit must pass a **`20% Flat Miss Check` (`1–4 on 1d20` misses automatically)**. Blocks Overwatch beyond `2 tiles`. | Lasts while inside a Smoke tile or until stripped by `1A Recon Scan` / *Telemetry Flare*. | **Bypassed by Area (`AoE`) attacks.** Granted when Light Armor loses its 1st Pip (*Smoke Eject*). |
| **7. `Immobilized` / `Grabbed`** | Unit **cannot use `Stride`, `Step`, or Evasive Disengage actions** (`Speed = 0`). If `Grabbed`, unit is also **`Off-Guard (-2 AC)`**. | Lasts `1 Round` or until unit spends **`1A Escape`** (`Fortitude` or `Reflex` vs. Source DC). | While `Immobilized`, Cloth Robe *Phase Blink* still functions, but *Step* twists do not. |
| **8. `Prone`** | **`Off-Guard (-2 AC)` vs. Melee**, **`-2 circumstance penalty to Attack Rolls`**, `+2 circumstance AC` vs. Ranged (unless Cover-Flanked). | Must spend **`1A Stand`** (which triggers adjacent melee reactions) to clear. | Heroes entering the **Downed State (`0 Core HP`)** automatically fall `Prone`. |
| **9. `Persistent X [Type]`** *(`Bleed`, `Fire`, `Acid`)* | At the **end of the unit's activation**, it takes **`X` flat damage** (typically `4 to 8`, reduced only by matching Elemental/Type Resistance). | After taking the damage tick, roll a **Flat Recovery Check (`15+ on 1d20`, or `10+` if an ally spent `1A Aid/Douse`)** to end it. | **HARD COUNTER TO PIP TANKS:** A Hero **cannot** sacrifice an Ablative Pip to block end-of-turn Persistent Damage ticks—only the initial hit that applied it! |
| **10. `Sundered`** *(Armor Shred)* | Unit's **Flat Physical Armor DR is reduced to `0`** and it suffers **`-1 circumstance penalty to AC`**. | Lasts `1 Round` or until repaired. | Inflicted by Heavy `[2H]` Ordnance or when Medium/Heavy Armor loses an Ablative Pip. |

---

### Rule 11.3: Condition Conversion Law for Minion Troop Groups
Because a Minion Group is a multi-model `2×2` formation rather than a single individual:
1. **Single-Target `Prone` or `Grabbed` Conversion:** If a single-target ability would knock a `2×2` Minion Group `Prone` or `Grabbed`, it instead inflicts **`Slowed 1` and `-10 ft Speed`** on the formation for 1 round (representing part of the squad being pinned while the rest keep fighting).
2. **Area (`AoE`) Control Full Effect:** If an Area effect (*Cryo-Foam*, *Gravity Rift*, *Concussion Flare*) covers at least **2 tiles** of the `2×2` Minion Group's footprint, the group suffers the full condition (`Immobilized`, `Prone`, or `Dazzled`) and takes its mandatory **Troop Area Weakness bonus damage (`+4 to +6`)**.

---

## 12. Hard Rules for Gear Unlocks & Forge Variants

To ensure horizontal variety without pay-to-win power creep, every Weapon and Armor pattern follows the **Base + 3 Forge Variants** rule:

```mermaid
flowchart TD
    Base["Base Wargear Pattern (Lv.L)\nUnlocked by Default (Base Cost: P pts)"]
    VA["Forge Variant A: Elemental / Tactical Shift (+2 to +3 pts)\nConverts damage type or adds condition on hit/crit (triggers Weaknesses)"]
    VB["Forge Variant B: Reinforced / Defensive (+3 to +4 pts)\nAdds +1 Ablative Pip OR +2 Flat Physical DR / +1 Parry AC"]
    VC["Forge Variant C: Overclocked / Ergonomic (+2 to +3 pts)\nRemoves the item's Push/Pull penalty (-5ft Speed or -1 AC) OR +1 Item Level Row"]
    Base --> VA & VB & VC
```

* **Hard Cap on Variant Power:** A Forge Variant **may never** increase an item's effective Level Row by more than `+1 Level` (and if it does, it must cost at least `+3 pts`), nor add more than `+1 Ablative Pip`.

---

## 13. Deterministic Point-Cost Formulas

Use these exact formulas when pricing new content so all units and modules stay mathematically balanced within a **200–250 Point Strike Force**:

### 13.1 Unit Chassis Base Cost
$$\text{Chassis Base Cost} = (\text{Unit Level } L \times 5) + (\text{Slot Count} \times 3) + \text{Tier Modifier}$$
* **Tier Modifier:**
  * **Hero (`Can Degrade`):** `+5 pts` (`+8 pts` if chassis has an innate `Extreme` aptitude)
  * **Elite (`Cannot Degrade`):** `-12 pts`
  * **Minion Group (`Troop Formation, No Slots`):** $\text{Base Cost} = (\text{Unit Level } L \times 6) + 2$

### 13.2 Wargear & Module Point Cost
$$\text{Module Cost} = (\text{Item Level } L_{\text{item}} - 2) \times 3 + \text{Pip Modifier} + \text{Category Modifier}$$
* **Pip Modifier:** `+0 pts` for `1 Pip` | `+2 pts` for `2 Pips` | `+4 pts` for `3 Pips` (Heavy Plate / Triple Focus).
* **Category Modifier:**
  * Standard Weapon / Armor / Utility: `+0 pts`
  * **Spellcaster Triple Focus** (grants 3 spells): `+4 pts`
  * **Forge Variant Upgrade:** `+2 pts` (Ergonomic/Status), `+3 pts` (+1 Pip or +1 Level Row), `+4 pts` (+2 Flat DR).

---

## 14. Pre-Flight Checklist for Designing Any New Ability
Before adding any special action to a Chassis, Weapon, or Spell Focus, verify it passes all four PF2e *Design Abilities* checks:
1. **No Invisible Math Actions:** Never create an action that only grants a silent numeric buff (e.g., *"1A: Gain +2 to hit"*). Tie every action to movement, terrain, conditions, or a visible posture.
2. **Action Economy Budget:** Never put a Hero's defining ability on a **3-Action Activity** (a single `Slowed 1` condition makes 3-Action abilities unusable). Reserve 2-Action activities for signature bursts/cleaves, and 1-Action activities for mobility, shields, and commands.
3. **Telegraphed Reactions Only:** Every Reaction must either require a visible 1-Action setup on the unit's turn (like *Raise Shield* or *Overwatch Cone*) or trigger only on an extraordinary event (like an enemy *Critically Missing* in melee).
4. **Hit vs. Crit Degradation Parity:** A **Normal Hit** is always negated by sacrificing **1 Ablative Pip** (or burning **1 Spell**). A **PF2e Critical Hit (`AC + 10`)** always requires sacrificing **2 Ablative Pips** (or **1 Pip + taking normal non-crit HP damage**).

---

## 15. Reference Simulation & Web Engine Architecture

The `PF2eWar` codebase provides a headless, deterministic TypeScript simulation core coupled to a thin React/Tailwind/HTML5 Canvas tabletop client, intentionally structured so any downstream setting (sci-fi, fantasy, post-apocalyptic, or homebrew) can swap data packs without touching simulation logic.

```mermaid
flowchart LR
    DATA["Pluggable Data Layer (src/data/)\nFactionMeta · Hero & Minion Rosters\nGearCardDef · InstantCardDef · Scenario"] --> SIM
    SIM["Pure TypeScript Simulation Core (src/sim/)\ntypes.ts · geometry.ts · derivedStats.ts\ncombat.ts · engine.ts"] <--> STORE["Turn State Machine (src/store/)\ngameStore.ts (Zustand)\nStrict vs. Sandbox · Dice Tester"]
    STORE <--> UI["2D Canvas & HUD (src/components/)\nBattlefieldCanvas · CardTray · CombatLog\nDefenseModal · BreachModal · InstantSwapModal"]
```

### 15.1 Module Responsibilities
1. **Simulation Core (`src/sim/` — zero UI dependencies):**
   * `types.ts`: Canonical types for `FactionMeta`, `HeroUnit`, `MinionSquadUnit`, `GearCardDef`, `GearCardInstance`, `HeroSlot`, `InstantCardDef`, `TerrainPolygon`, `ObjectiveMarker`, `GameState`, and `VfxEvent`.
   * `geometry.ts`: Continuous 2D board geometry (`1" = 24px`), edge-to-edge circular base measurements (`32mm / 45mm / 60mm`), multi-ray Line-of-Sight raycasting against `BLOCKING` / `HEAVY` / `LIGHT` terrain polygons, valid placement checks, and forced movement (`PUSH`, `PULL`, `SLIDE`) collision sweeps.
   * `derivedStats.ts`: Computes live effective Defense, Speed, Accuracy, tether status (`4"` tether aura), and Minion combined volley output from base chassis stats + `INTACT` equipped cards + active status effects.
   * `combat.ts`: Resolves attack previews (`100` equiprobable `2d10` outcomes), hit classification (`MISS`, `SOLID_HIT`, `BREACH_CRIT`), Minion HP-segment model removal, and data-driven Hero degradation burst lookups (`getHeroDegradeBurstParams`).
   * `engine.ts`: Pure immutable state transition functions (`createInitialGameState`, `activateUnit`, `moveUnit`, `performAim`, `initiateAttack`, `resolveDefenseChoice`, `resolveBreachTarget`, `performFieldSwap`, `performFieldRepair`, `performMinionSacrificeRepair`, `useUtilityCard`, `useCorePower`, `playInstantCard`, `endActivation`, `advanceRound`).
2. **Pluggable Data Layer (`src/data/`):**
   * `registry.ts`: Exports `FACTION_META`, `ALL_GEAR_DEFS`, `ALL_INSTANT_DEFS`, `GEAR_CARD_MAP`, `INSTANT_CARD_MAP`, and `createDefaultRoster()`.
   * `scenario.ts`: Defines battlefield terrain polygons (`SCENARIO_TERRAIN`) and objective markers (`SCENARIO_OBJECTIVES`).
   * `factions/*.ts`: Setting-agnostic starter templates (`vanguard.ts` and `outriders.ts`) demonstrating modular field-kit swaps vs. volatile degradation & minion sacrifice mechanics.
3. **Turn State Machine (`src/store/gameStore.ts`):**
   * Zustand store managing interactive UI modes (`IDLE`, `MOVE`, `ATTACK`, `UTILITY_TARGET`, `SWAP`, `MINION_SACRIFICE`, `INSTANT_TARGET`, `INSTANT_SWAP`), `STRICT` vs. `SANDBOX` turn enforcement, camera pan/zoom, and deterministic `2d10` dice overrides.
4. **2D Renderer & Reactive HUD (`src/components/`):**
   * `BattlefieldCanvas.tsx`: Renders the `36" × 24"` tabletop, terrain polygons, objective zones, tether links, movement/range overlays, LoS cover rays, and transient combat VFX.
   * `CardTray.tsx`, `TopBar.tsx`, `CombatLog.tsx`, `DefenseModal.tsx`, `BreachModal.tsx`, and `InstantSwapModal.tsx`: Present Hero chassis, Equipped slots (`INTACT` / `DAMAGED` / `SHATTERED`), protected Backpack reserves, Momentum (`M`) Instant hands, and reactive hit/breach resolution prompts.

---

## Appendix: Required Pathfinder 2e Benchmark Tables

All numerical values in this rulebook are pulled directly from the Pathfinder 2e *Gamemastery Guide* ([Building Creatures](https://2e.aonprd.com/Rules.aspx?ID=995) & [Design Abilities](https://2e.aonprd.com/Rules.aspx?ID=1024)).

> [!NOTE]
> **Active Wargame Band (`Levels 2–10`):** Core units and gear operate within **Levels 2–10** (`Minions: Lv.2–4`, `Elites: Lv.4–7`, `Heroes: Lv.6–10`, highlighted in bold below), with **Levels 0–1** and **Level 11** included as overflow rows for `-2 Level` item degradation and `+1 Level` Forge Variants. The full `-1 to 24` scales are preserved for future expansion.

### Appendix A: Armor Class (`Table 2–5`)
*Row = Equipped Armor Item Level (`Lv.L`) | Column = Chassis `Defense` Aptitude (`LOW` if Untrained)*

| Level | Extreme | High | Moderate | Low |
| :--- | :---: | :---: | :---: | :---: |
| –1 | 18 | 15 | 14 | 12 |
| 0 *(Degrade Overflow)* | 19 | 16 | 15 | 13 |
| 1 *(Degrade Overflow)* | 19 | 16 | 15 | 13 |
| **2 (Minion Base)** | **21** | **18** | **17** | **15** |
| **3 (Minion Base)** | **22** | **19** | **18** | **16** |
| **4 (Minion / Elite)** | **24** | **21** | **20** | **18** |
| **5 (Elite / Gear)** | **25** | **22** | **21** | **19** |
| **6 (Elite / Hero)** | **27** | **24** | **23** | **21** |
| **7 (Elite / Hero)** | **28** | **25** | **24** | **22** |
| **8 (Hero / Gear)** | **30** | **27** | **26** | **24** |
| **9 (Hero / Gear)** | **31** | **28** | **27** | **25** |
| **10 (Apex Hero / Gear)** | **33** | **30** | **29** | **27** |
| 11 *(Variant Overflow)* | 34 | 31 | 30 | 28 |
| 12 | 36 | 33 | 32 | 30 |
| 13 | 37 | 34 | 33 | 31 |
| 14 | 39 | 36 | 35 | 33 |
| 15 | 40 | 37 | 36 | 34 |
| 16 | 42 | 39 | 38 | 36 |
| 17 | 43 | 40 | 39 | 37 |
| 18 | 45 | 42 | 41 | 39 |
| 19 | 46 | 43 | 42 | 40 |
| 20 | 48 | 45 | 44 | 42 |
| 21 | 49 | 46 | 45 | 43 |
| 22 | 51 | 48 | 47 | 45 |
| 23 | 52 | 49 | 48 | 46 |
| 24 | 54 | 51 | 50 | 48 |

---

### Appendix B: Saving Throws & Perception (`Tables 2–2 & 2–6`)
*Used for Fortitude, Reflex, Will, and Perception (Initiative / Recon).*

| Level | Extreme | High | Moderate | Low | Terrible |
| :--- | :---: | :---: | :---: | :---: | :---: |
| –1 | +9 | +8 | +5 | +2 | +0 |
| 0 | +10 | +9 | +6 | +3 | +1 |
| 1 | +11 | +10 | +7 | +4 | +2 |
| **2** | **+12** | **+11** | **+8** | **+5** | **+3** |
| **3** | **+14** | **+12** | **+9** | **+6** | **+4** |
| **4** | **+15** | **+14** | **+11** | **+8** | **+6** |
| **5** | **+17** | **+15** | **+12** | **+9** | **+7** |
| **6** | **+18** | **+17** | **+14** | **+11** | **+8** |
| **7** | **+20** | **+18** | **+15** | **+12** | **+10** |
| **8** | **+21** | **+19** | **+16** | **+13** | **+11** |
| **9** | **+23** | **+21** | **+18** | **+15** | **+12** |
| **10** | **+24** | **+22** | **+19** | **+16** | **+14** |
| 11 | +26 | +24 | +21 | +18 | +15 |
| 12 | +27 | +25 | +22 | +19 | +16 |
| 13 | +29 | +26 | +23 | +20 | +18 |
| 14 | +30 | +28 | +25 | +22 | +19 |
| 15 | +32 | +29 | +26 | +23 | +20 |
| 16 | +33 | +30 | +28 | +25 | +22 |
| 17 | +35 | +32 | +29 | +26 | +23 |
| 18 | +36 | +33 | +30 | +27 | +24 |
| 19 | +38 | +35 | +32 | +29 | +26 |
| 20 | +39 | +36 | +33 | +30 | +27 |
| 21 | +41 | +38 | +35 | +32 | +28 |
| 22 | +43 | +39 | +36 | +33 | +30 |
| 23 | +44 | +40 | +37 | +34 | +31 |
| 24 | +46 | +42 | +38 | +36 | +32 |

---

### Appendix C: Hit Points (`Table 2–7`)
*In the wargame engine: **Minion Groups (`Lv.2–4`)** use `100%` of `High` (split into 3 Cohesion segments); **Elites (`Lv.4–7`)** use `75%` of their benchmark; **Heroes (`Lv.6–10`)** use `45%` of their benchmark as Core HP (compensated by Ablative Gear Pips).*

| Level | High | Moderate | Low |
| :--- | :---: | :---: | :---: |
| –1 | 9 | 8–7 | 6–5 |
| 0 | 20–17 | 16–14 | 13–11 |
| 1 | 26–24 | 21–19 | 16–14 |
| **2** | **40–36** | **32–28** | **25–21** |
| **3** | **59–53** | **48–42** | **37–31** |
| **4** | **78–72** | **63–57** | **48–42** |
| **5** | **97–91** | **78–72** | **59–53** |
| **6** | **123–115** | **99–91** | **75–67** |
| **7** | **148–140** | **119–111** | **90–82** |
| **8** | **173–165** | **139–131** | **105–97** |
| **9** | **198–190** | **159–151** | **120–112** |
| **10** | **223–215** | **179–171** | **135–127** |
| 11 | 248–240 | 199–191 | 150–142 |
| 12 | 273–265 | 219–211 | 165–157 |
| 13 | 298–290 | 239–231 | 180–172 |
| 14 | 323–315 | 259–251 | 195–187 |
| 15 | 348–340 | 279–271 | 210–202 |
| 16 | 373–365 | 299–291 | 225–217 |
| 17 | 398–390 | 319–311 | 240–232 |
| 18 | 423–415 | 339–331 | 255–247 |
| 19 | 448–440 | 359–351 | 270–262 |
| 20 | 473–465 | 379–371 | 285–277 |
| 21 | 505–495 | 405–395 | 305–295 |
| 22 | 544–532 | 436–424 | 329–317 |
| 23 | 581–569 | 466–454 | 351–339 |
| 24 | 633–617 | 508–492 | 383–367 |

---

### Appendix D: Strike Attack Bonus (`Table 2–9`)
*Row = Unit Level | Column = Weapon Governing Aptitude (`LOW` if Untrained; subtract `-2` for Untrained or Degraded `[2H Grip]`).*

| Level | Extreme | High | Moderate | Low |
| :--- | :---: | :---: | :---: | :---: |
| –1 | +10 | +8 | +6 | +4 |
| 0 | +10 | +8 | +6 | +4 |
| 1 | +11 | +9 | +7 | +5 |
| **2** | **+13** | **+11** | **+9** | **+7** |
| **3** | **+14** | **+12** | **+10** | **+8** |
| **4** | **+16** | **+14** | **+12** | **+9** |
| **5** | **+17** | **+15** | **+13** | **+11** |
| **6** | **+19** | **+17** | **+15** | **+12** |
| **7** | **+20** | **+18** | **+16** | **+13** |
| **8** | **+22** | **+20** | **+18** | **+15** |
| **9** | **+23** | **+21** | **+19** | **+16** |
| **10** | **+25** | **+23** | **+21** | **+17** |
| 11 | +27 | +24 | +22 | +19 |
| 12 | +28 | +26 | +24 | +20 |
| 13 | +29 | +27 | +25 | +21 |
| 14 | +31 | +29 | +27 | +23 |
| 15 | +32 | +30 | +28 | +24 |
| 16 | +34 | +32 | +30 | +25 |
| 17 | +35 | +33 | +31 | +27 |
| 18 | +37 | +35 | +33 | +28 |
| 19 | +38 | +36 | +34 | +29 |
| 20 | +40 | +38 | +36 | +31 |
| 21 | +41 | +39 | +37 | +32 |
| 22 | +43 | +41 | +39 | +33 |
| 23 | +44 | +42 | +40 | +35 |
| 24 | +46 | +44 | +42 | +36 |

---

### Appendix E: Strike Damage (`Table 2–10`)
*Row = Equipped Weapon Item Level (`-2 Levels` if Degraded) | Column = Character Aptitude (`LOW` if Untrained).*

| Level | Extreme | High | Moderate | Low |
| :--- | :--- | :--- | :--- | :--- |
| –1 | `1d6+1 (4)` | `1d4+1 (3)` | `1d4 (3)` | `1d4 (2)` |
| 0 | `1d6+3 (6)` | `1d6+2 (5)` | `1d4+2 (4)` | `1d4+1 (3)` |
| 1 | `1d8+4 (8)` | `1d6+3 (6)` | `1d6+2 (5)` | `1d4+2 (4)` |
| **2** | **`1d12+4 (11)`** | **`1d10+4 (9)`** | **`1d8+4 (8)`** | **`1d6+3 (6)`** |
| **3** | **`1d12+8 (15)`** | **`1d10+6 (12)`** | **`1d8+6 (10)`** | **`1d6+5 (8)`** |
| **4** | **`2d10+7 (18)`** | **`2d8+5 (14)`** | **`2d6+5 (12)`** | **`2d4+4 (9)`** |
| **5** | **`2d12+7 (20)`** | **`2d8+7 (16)`** | **`2d6+6 (13)`** | **`2d4+6 (11)`** |
| **6** | **`2d12+10 (23)`** | **`2d8+9 (18)`** | **`2d6+8 (15)`** | **`2d4+7 (12)`** |
| **7** | **`2d12+12 (25)`** | **`2d10+9 (20)`** | **`2d8+8 (17)`** | **`2d6+6 (13)`** |
| **8** | **`2d12+15 (28)`** | **`2d10+11 (22)`** | **`2d8+9 (18)`** | **`2d6+8 (15)`** |
| **9** | **`2d12+17 (30)`** | **`2d10+13 (24)`** | **`2d8+11 (20)`** | **`2d6+9 (16)`** |
| **10** | **`2d12+20 (33)`** | **`2d12+13 (26)`** | **`2d10+11 (22)`** | **`2d6+10 (17)`** |
| 11 *(Variant Overflow)* | `2d12+22 (35)` | `2d12+15 (28)` | `2d10+12 (23)` | `2d8+10 (19)` |
| 12 | `3d12+19 (38)` | `3d10+14 (30)` | `3d8+12 (25)` | `3d6+10 (20)` |
| 13 | `3d12+21 (40)` | `3d10+16 (32)` | `3d8+14 (27)` | `3d6+11 (21)` |
| 14 | `3d12+24 (43)` | `3d10+18 (34)` | `3d8+15 (28)` | `3d6+13 (23)` |
| 15 | `3d12+26 (45)` | `3d12+17 (36)` | `3d10+14 (30)` | `3d6+14 (24)` |
| 16 | `3d12+29 (48)` | `3d12+18 (37)` | `3d10+15 (31)` | `3d6+15 (25)` |
| 17 | `3d12+31 (50)` | `3d12+19 (38)` | `3d10+16 (32)` | `3d6+16 (26)` |
| 18 | `3d12+34 (53)` | `3d12+20 (40)` | `3d10+17 (33)` | `3d6+17 (27)` |
| 19 | `4d12+29 (55)` | `4d10+20 (42)` | `4d8+17 (35)` | `4d6+14 (28)` |
| 20 | `4d12+32 (58)` | `4d10+22 (44)` | `4d8+19 (37)` | `4d6+15 (29)` |
| 21 | `4d12+34 (60)` | `4d10+24 (46)` | `4d8+20 (38)` | `4d6+17 (31)` |
| 22 | `4d12+37 (63)` | `4d10+26 (48)` | `4d8+22 (40)` | `4d6+18 (32)` |
| 23 | `4d12+39 (65)` | `4d12+24 (50)` | `4d10+20 (42)` | `4d6+19 (33)` |
| 24 | `4d12+42 (68)` | `4d12+26 (52)` | `4d10+22 (44)` | `4d6+21 (35)` |

---

### Appendix F: Spell DC and Spell Attack Bonus (`Table 2–11`)
*Row = Power Focus / Utility Gear Item Level (`-1 Level` per Burned Spell in a Triple Focus) | Column = `Spell` Aptitude (`Moderate` fixed for Utility Hardware).*

| Level | Extreme DC / Atk | High DC / Atk | Moderate DC / Atk |
| :--- | :---: | :---: | :---: |
| –1 | 19 / +11 | 16 / +8 | 13 / +5 |
| 0 | 19 / +11 | 16 / +8 | 13 / +5 |
| 1 | 20 / +12 | 17 / +9 | 14 / +6 |
| **2** | **22 / +14** | **18 / +10** | **15 / +7** |
| **3** | **23 / +15** | **20 / +12** | **17 / +9** |
| **4** | **25 / +17** | **21 / +13** | **18 / +10** |
| **5** | **26 / +18** | **22 / +14** | **19 / +11** |
| **6** | **27 / +19** | **24 / +16** | **21 / +13** |
| **7** | **29 / +21** | **25 / +17** | **22 / +14** |
| **8** | **30 / +22** | **26 / +18** | **23 / +15** |
| **9** | **32 / +24** | **28 / +20** | **25 / +17** |
| **10** | **33 / +25** | **29 / +21** | **26 / +18** |
| 11 *(Variant Overflow)* | 34 / +26 | 30 / +22 | 27 / +19 |
| 12 | 36 / +28 | 32 / +24 | 29 / +21 |
| 13 | 37 / +29 | 33 / +25 | 30 / +22 |
| 14 | 39 / +31 | 34 / +26 | 31 / +23 |
| 15 | 40 / +32 | 36 / +28 | 33 / +25 |
| 16 | 41 / +33 | 37 / +29 | 34 / +26 |
| 17 | 43 / +35 | 38 / +30 | 35 / +27 |
| 18 | 44 / +36 | 40 / +32 | 37 / +29 |
| 19 | 46 / +38 | 41 / +33 | 38 / +30 |
| 20 | 47 / +39 | 42 / +34 | 39 / +31 |
| 21 | 48 / +40 | 44 / +36 | 41 / +33 |
| 22 | 50 / +42 | 45 / +37 | 42 / +34 |
| 23 | 51 / +43 | 46 / +38 | 43 / +35 |
| 24 | 52 / +44 | 48 / +40 | 45 / +37 |

---

### Appendix G: Area Damage (`Table 2–12`)
*Used for 2-Action Spells, Line/Cone Heavy Weapons, and Reskinned Utility Ordnance. Drop by `-2 Levels` if the ability also inflicts a major condition (`Slowed`, `Stunned`, `Immobilized`).*

| Level | Unlimited Use | Limited Use *(Cooldown / 1-per-Match)* |
| :--- | :--- | :--- |
| –1 | `1d4 (2)` | `1d6 (4)` |
| 0 | `1d6 (4)` | `1d10 (6)` |
| 1 | `2d4 (5)` | `2d6 (7)` |
| **2** | **`2d6 (7)`** | **`3d6 (11)`** |
| **3** | **`2d8 (9)`** | **`4d6 (14)`** |
| **4** | **`3d6 (11)`** | **`5d6 (18)`** |
| **5** | **`2d10 (12)`** | **`6d6 (21)`** |
| **6** | **`4d6 (14)`** | **`7d6 (25)`** |
| **7** | **`4d6 (15)`** | **`8d6 (28)`** |
| **8** | **`5d6 (17)`** | **`9d6 (32)`** |
| **9** | **`5d6 (18)`** | **`10d6 (35)`** |
| **10** | **`6d6 (20)`** | **`11d6 (39)`** |
| 11 *(Variant Overflow)* | `6d6 (21)` | `12d6 (42)` |
| 12 | `5d8 (23)` | `13d6 (46)` |
| 13 | `7d6 (24)` | `14d6 (49)` |
| 14 | `4d12 (26)` | `15d6 (53)` |
| 15 | `6d8 (27)` | `16d6 (56)` |
| 16 | `8d6 (28)` | `17d6 (60)` |
| 17 | `8d6 (29)` | `18d6 (63)` |
| 18 | `9d6 (30)` | `19d6 (67)` |
| 19 | `7d8 (32)` | `20d6 (70)` |
| 20 | `6d10 (33)` | `21d6 (74)` |
| 21 | `10d6 (35)` | `22d6 (77)` |
| 22 | `8d8 (36)` | `23d6 (81)` |
| 23 | `11d6 (38)` | `24d6 (84)` |
| 24 | `11d6 (39)` | `25d6 (88)` |

---

### Appendix H: Resistances & Weaknesses (`Table 2–8`) and Skills (`Table 2–3`)
*Used for Faction Traits, Armor DR/Magic Resist ceilings, Troop Area Weaknesses, and Reconnaissance/Demoralize Skill Checks.*

| Level | Res/Weak Max (`Table 2–8`) | Res/Weak Min (`Table 2–8`) | Skill Extreme (`Table 2–3`) | Skill High (`Table 2–3`) | Skill Moderate (`Table 2–3`) | Skill Low (`Table 2–3`) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| –1 | 1 | 1 | +8 | +5 | +4 | +2 to +1 |
| 0 | 3 | 1 | +9 | +6 | +5 | +3 to +2 |
| 1 | 3 | 2 | +10 | +7 | +6 | +4 to +3 |
| **2** | **5** | **2** | **+11** | **+8** | **+7** | **+5 to +4** |
| **3** | **6** | **3** | **+13** | **+10** | **+9** | **+7 to +5** |
| **4** | **7** | **4** | **+15** | **+12** | **+10** | **+8 to +7** |
| **5** | **8** | **4** | **+16** | **+13** | **+12** | **+10 to +8** |
| **6** | **9** | **5** | **+18** | **+15** | **+13** | **+11 to +9** |
| **7** | **10** | **5** | **+20** | **+17** | **+15** | **+13 to +11** |
| **8** | **11** | **6** | **+21** | **+18** | **+16** | **+14 to +12** |
| **9** | **12** | **6** | **+23** | **+20** | **+18** | **+16 to +13** |
| **10** | **13** | **7** | **+25** | **+22** | **+19** | **+17 to +15** |
| 11 *(Variant Overflow)* | 14 | 7 | +26 | +23 | +21 | +19 to +16 |
| 12 | 15 | 8 | +28 | +25 | +22 | +20 to +17 |
| 13 | 16 | 8 | +30 | +27 | +24 | +22 to +19 |
| 14 | 17 | 9 | +31 | +28 | +25 | +23 to +20 |
| 15 | 18 | 9 | +33 | +30 | +27 | +25 to +21 |
| 16 | 19 | 9 | +35 | +32 | +28 | +26 to +23 |
| 17 | 19 | 10 | +36 | +33 | +30 | +28 to +24 |
| 18 | 20 | 10 | +38 | +35 | +31 | +29 to +25 |
| 19 | 21 | 11 | +40 | +37 | +33 | +31 to +27 |
| 20 | 22 | 11 | +41 | +38 | +34 | +32 to +28 |
| 21 | 23 | 12 | +43 | +40 | +36 | +34 to +29 |
| 22 | 24 | 12 | +45 | +42 | +37 | +35 to +31 |
| 23 | 25 | 13 | +46 | +43 | +38 | +36 to +32 |
| 24 | 26 | 13 | +48 | +45 | +40 | +38 to +33 |
