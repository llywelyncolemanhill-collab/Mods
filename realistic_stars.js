// Realistic Stars & Planets Mod for Sandboxels (v2.0)
(function() {
    function addStar(id, name, color, temp, density, life, massive, death, radius, remnant, desc) {
        elements[id] = {
            name, color, temp, density, desc, glow: true,
            behavior: behaviors.WALL, category: "stellar", state: "gas",
            properties: { fuel: life, stage: "Hydrogen Fusion (Main Sequence)" },
            tick: function(p) {
                for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
                    if (!dx && !dy) continue;
                    let nx = p.x + dx, ny = p.y + dy;
                    if (!isEmpty(nx, ny, true) && pixelMap[nx][ny]?.temp < p.temp) {
                        pixelMap[nx][ny].temp += (p.temp - pixelMap[nx][ny].temp) * 0.15;
                    }
                }
                p.fuel--;
                let r = p.fuel / life;
                if (r <= 0.35 && r > 0.15) p.stage = massive ? "Helium & Carbon Burning" : "Helium Shell Burning";
                else if (r <= 0.15 && r > 0.05) p.stage = massive ? "Neon, Oxygen & Silicon Burning" : "Asymptotic Giant Branch";
                else if (r <= 0.05 && r > 0) p.stage = massive ? "Iron Core Collapse Imminent!" : "Planetary Nebula Ejection";

                if (p.fuel <= 0) {
                    if (death === "supernova") { explodeAt(p.x, p.y, radius, "supernova_plasma"); changePixel(p, remnant); }
                    else if (death === "giant") changePixel(p, "red_giant_core");
                    else changePixel(p, "white_dwarf");
                }
            },
            hoverStat: p => `${p.stage} | Fuel: ${Math.max(0, Math.ceil((p.fuel / life) * 100))}%`
        };
    }

    // 1. SPECTRAL MAIN SEQUENCE STARS (O, B, A, F, G, K, M)
    addStar("m_type_star", "M-Type Red Dwarf", ["#ff4d4d", "#e62e00"], 3200, 1500, 6000, false, "dwarf", 0, null, "Long-lived red dwarf.");
    addStar("k_type_star", "K-Type Orange Dwarf", ["#ff944d", "#ff8533"], 4600, 1400, 3200, false, "giant", 0, null, "Stable orange star.");
    addStar("g_type_star", "G-Type Yellow Dwarf", ["#fff066", "#ffe600"], 5800, 1410, 1800, false, "giant", 0, null, "Solar-type star.");
    addStar("f_type_star", "F-Type Yellow-White Star", ["#ffffcc", "#ffffff"], 6800, 1300, 1100, false, "giant", 0, null, "Hot yellow-white star.");
    addStar("a_type_star", "A-Type White Star", ["#e6f2ff", "#cce6ff"], 8800, 1200, 650, false, "giant", 0, null, "Bright white star.");
    addStar("b_type_star", "B-Type Blue Giant", ["#80bfff", "#66b3ff"], 20000, 900, 320, true, "supernova", 12, "neutron_star", "Collapses into a neutron star.");
    addStar("o_type_star", "O-Type Blue Supergiant", ["#4d88ff", "#3377ff"], 38000, 700, 150, true, "supernova", 20, "stellar_black_hole", "Collapses into a black hole.");

    // 2. PROTOSTAR NURSERY & EVOLVED PHASES
    elements.protostar = {
        name: "Protostar", color: ["#ff9966", "#ffcc99"], behavior: behaviors.WALL, category: "stellar", state: "gas", temp: 1800, glow: true,
        properties: { timer: 120 },
        tick: function(p) {
            if (--p.timer <= 0) {
                let roll = Math.random();
                let star = roll < 0.4 ? "m_type_star" : roll < 0.65 ? "k_type_star" : roll < 0.82 ? "g_type_star" : roll < 0.92 ? "f_type_star" : roll < 0.97 ? "a_type_star" : roll < 0.99 ? "b_type_star" : "o_type_star";
                changePixel(p, star);
            }
        }
    };

    elements.red_giant_core = {
        name: "Red Giant", color: ["#ff3300", "#cc2900"], behavior: behaviors.WALL, category: "stellar", state: "gas", temp: 4200, glow: true,
        properties: { timer: 400 },
        tick: function(p) {
            if (Math.random() < 0.1) {
                let rx = p.x + Math.floor(Math.random() * 5) - 2, ry = p.y + Math.floor(Math.random() * 5) - 2;
                if (isEmpty(rx, ry)) tryCreate("nebula_gas", rx, ry);
            }
            if (--p.timer <= 0) changePixel(p, "white_dwarf");
        }
    };

    elements.nebula_gas = {
        name: "Stellar Nebula", color: ["#ff66cc", "#66ffcc", "#6699ff"], behavior: behaviors.GAS, category: "stellar", state: "gas", temp: 100, density: 0.5,
        reactions: { "nebula_gas": { elem1: "protostar", elem2: null, tempMax: 120, chance: 0.008 } }
    };

    elements.supernova_plasma = {
        name: "Supernova Ejecta", color: ["#ffffff", "#99ffff", "#ffccff"], behavior: behaviors.GAS, category: "stellar", state: "gas", temp: 50000, density: 2,
        tempLow: 1500, stateLow: "nebula_gas",
        reactions: { "hydrogen": { elem1: "helium", elem2: "iron", chance: 0.3 } }
    };

    // 3. REMNANTS, TYPE Ia SUPERNOVA & ACCRETION DISK
    elements.white_dwarf = {
        name: "White Dwarf", color: ["#f2f9ff", "#ffffff"], behavior: behaviors.WALL, category: "stellar", state: "solid", temp: 12000, density: 1000000, glow: true,
        tempLow: 300, stateLow: "black_dwarf",
        tick: function(p) {
            if (p.temp > 250) p.temp -= 2;
            for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
                let t = !isEmpty(p.x + dx, p.y + dy, true) ? pixelMap[p.x + dx][p.y + dy] : null;
                if (t && (t.element === "red_giant_core" || t.element === "hydrogen")) {
                    explodeAt(p.x, p.y, 16, "supernova_plasma"); // Chandrasekhar Type Ia Supernova!
                    deletePixel(p.x, p.y);
                    return;
                }
            }
        }
    };

    elements.black_dwarf = { name: "Black Dwarf", color: ["#1a1a24", "#222230"], behavior: behaviors.WALL, category: "stellar", state: "solid", temp: 10, density: 1000000 };

    elements.neutron_star = {
        name: "Neutron Star", color: ["#b3ffff", "#80ffff"], behavior: behaviors.WALL, category: "stellar", state: "solid", temp: 600000, density: 100000000, glow: true,
        tick: function(p) {
            for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) {
                if (!dx && !dy) continue;
                let nx = p.x + dx, ny = p.y + dy;
                if (!isEmpty(nx, ny, true)) {
                    let t = pixelMap[nx][ny];
                    if (t && elements[t.element].behavior !== behaviors.WALL && t.element !== "neutron_star" && t.element !== "stellar_black_hole") {
                        Math.abs(dx) <= 1 && Math.abs(dy) <= 1 ? deletePixel(nx, ny) : tryMove(t, nx - Math.sign(dx), ny - Math.sign(dy));
                    }
                }
            }
        }
    };

    elements.accretion_plasma = { name: "Accretion Disk", color: ["#ffaa00", "#ff5500", "#ffffaa"], behavior: behaviors.GAS, category: "stellar", state: "gas", temp: 25000, density: 1 };

    elements.stellar_black_hole = {
        name: "Stellar Black Hole", color: "#000000", behavior: behaviors.WALL, category: "stellar", state: "solid", temp: -273, density: 999999999,
        tick: function(p) {
            for (let dx = -6; dx <= 6; dx++) for (let dy = -6; dy <= 6; dy++) {
                if (!dx && !dy) continue;
                let nx = p.x + dx, ny = p.y + dy;
                if (!isEmpty(nx, ny, true)) {
                    let t = pixelMap[nx][ny];
                    if (t && t.element !== "stellar_black_hole") {
                        if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) deletePixel(nx, ny);
                        else if (Math.abs(dx) <= 2 && Math.abs(dy) <= 2 && Math.random() < 0.15) changePixel(t, "accretion_plasma");
                        else if (Math.random() < 0.3) tryMove(t, nx - Math.sign(dx), ny - Math.sign(dy));
                    }
                }
            }
        }
    };

    // 4. CUSTOM PLANETS & HABITABLE BIOSPHERE
    elements.planet_core = {
        name: "Planet Gravity Core", color: ["#ff6600", "#cc3300"], behavior: behaviors.WALL, category: "stellar", state: "solid", temp: 1200,
        desc: "Pulls nearby rock, water, dirt, or gas inward to form a spherical planet.",
        tick: function(p) {
            for (let dx = -5; dx <= 5; dx++) for (let dy = -5; dy <= 5; dy++) {
                if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) continue;
                let nx = p.x + dx, ny = p.y + dy;
                if (!isEmpty(nx, ny, true)) {
                    let t = pixelMap[nx][ny];
                    if (t && elements[t.element].behavior !== behaviors.WALL && Math.random() < 0.35) {
                        tryMove(t, nx - Math.sign(dx), ny - Math.sign(dy));
                    }
                }
            }
        }
    };

    elements.biosphere = {
        name: "Habitable Biosphere", color: ["#33cc33", "#2eb82e", "#0099ff"], behavior: behaviors.POWDER, category: "stellar", state: "solid", temp: 20,
        tempHigh: 85, stateHigh: "ash", tempLow: -30, stateLow: "ice",
        desc: "Thrives in a star's Goldilocks zone (0°C–50°C), freezes in deep space, and scorches when a star becomes a Red Giant.",
        tick: function(p) {
            if (p.temp > 5 && p.temp < 45 && Math.random() < 0.02) {
                let rx = p.x + Math.floor(Math.random() * 3) - 1, ry = p.y + Math.floor(Math.random() * 3) - 1;
                if (!isEmpty(rx, ry, true) && (pixelMap[rx][ry].element === "dirt" || pixelMap[rx][ry].element === "water")) {
                    changePixel(pixelMap[rx][ry], "biosphere");
                }
            }
        }
    };
})();
