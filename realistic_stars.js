// Realistic Stars & Planets Mod for Sandboxels (v4.1)
(function() {
    function getStarFuelStatus(pixel) {
        const definition = elements[pixel.element];
        const maxFuel = pixel.fuelMax || definition.stellarFuelMax;
        if (!maxFuel || !Number.isFinite(pixel.fuel)) return "Fuel data unavailable";
        const fuel = Math.max(0, Math.ceil(pixel.fuel));
        return `${fuel}/${maxFuel} (${Math.max(0, Math.ceil((fuel / maxFuel) * 100))}%)`;
    }

    function emitSolarWind(pixel, chance) {
        if (pixelTicks % 12 !== 0 || Math.random() >= chance) return;
        const directions = [[-1,-1],[0,-1],[1,-1],[-1,0],[1,0],[-1,1],[0,1],[1,1]];
        const [dx, dy] = directions[Math.floor(Math.random() * directions.length)];
        if (!isEmpty(pixel.x + dx, pixel.y + dy)) return;
        const wind = tryCreate("solar_wind", pixel.x + dx, pixel.y + dy);
        if (wind) {
            wind.dx = dx;
            wind.dy = dy;
        }
    }

    function emitStellarLight(pixel, interval, chance) {
        if (pixelTicks % interval !== 0) return;
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
            if ((!dx && !dy) || Math.random() >= chance) continue;
            const x = pixel.x + dx, y = pixel.y + dy;
            if (isEmpty(x, y)) {
                createPixel("light", x, y);
                if (pixelMap[x][y]) pixelMap[x][y].color = pixel.color;
            }
        }
    }

    function emitAccretionGlow(pixel) {
        pixel.accretion = (pixel.accretion || 0) + 1;
        const count = Math.min(6, 1 + Math.floor(pixel.accretion / 2));
        for (let i = 0; i < count; i++) {
            const angle = Math.random() * Math.PI * 2;
            const distance = 2 + Math.floor(Math.random() * 2);
            const x = Math.round(pixel.x + Math.cos(angle) * distance);
            const y = Math.round(pixel.y + Math.sin(angle) * distance);
            if (isEmpty(x, y)) {
                const plasma = tryCreate("accretion_plasma", x, y);
                if (plasma) plasma.temp = 25000;
            }
        }
    }

    function addBlackHole(id, name, mass, radius, hawkingLifetime, radiationInterval, jets, desc) {
        elements[id] = {
            name, color: "#000000", behavior: behaviors.WALL, category: "blackholes",
            state: "solid", temp: -273, density: 999999999, isBlackHole: true,
            properties: { mass, initialMass: mass, accretion: 0, hawkingAge: 0, hawkingLifetime, hawkingTimer: hawkingLifetime },
            desc,
            onShiftSelect: function() {
                promptInput("Set Hawking lifetime in simulation ticks:", function(value) {
                    const lifetime = Number(value);
                    if (!Number.isSafeInteger(lifetime) || lifetime < 1) {
                        logMessage("Hawking lifetime must be a positive whole number.");
                        return;
                    }
                    currentElementProp = { hawkingLifetime: lifetime, hawkingTimer: lifetime, hawkingAge: 0 };
                }, "Black Hole Lifetime");
            },
            hoverStat: p => `Mass: ${p.mass.toFixed(1)} | Swallowed: ${p.accretion} | Hawking lifetime: ${Math.max(0, Math.ceil(p.hawkingTimer))} ticks`,
            tick: function(p) {
                if (!Number.isFinite(p.mass)) p.mass = mass;
                if (!Number.isFinite(p.initialMass) || p.initialMass <= 0) p.initialMass = mass;
                if (!Number.isFinite(p.accretion)) p.accretion = 0;
                if (!Number.isFinite(p.hawkingAge)) p.hawkingAge = 0;
                if (!Number.isFinite(p.hawkingLifetime) || p.hawkingLifetime < 1) p.hawkingLifetime = hawkingLifetime;

                p.hawkingAge++;
                const radiusSquared = radius * radius;
                const nearbyPixels = [];
                for (let dx = -radius; dx <= radius; dx++) for (let dy = -radius; dy <= radius; dy++) {
                    if ((!dx && !dy) || dx * dx + dy * dy > radiusSquared) continue;
                    const x = p.x + dx, y = p.y + dy;
                    if (isEmpty(x, y, true)) continue;
                    const target = pixelMap[x][y];
                    if (!target || elements[target.element].isBlackHole || target.element === "relativistic_jet" || target.element === "hawking_radiation") continue;
                    nearbyPixels.push({ target, x, y, dx, dy });
                }

                for (const { target, x, y, dx, dy } of nearbyPixels) {
                    if (pixelMap[x][y] !== target) continue;
                    const distance = Math.max(Math.abs(dx), Math.abs(dy));
                    if (distance <= 1) {
                        deletePixel(x, y);
                        p.mass += 1;
                        emitAccretionGlow(p);
                    } else if (distance <= 2 && target.element !== "accretion_plasma" && Math.random() < 0.15) {
                        changePixel(target, "accretion_plasma");
                    } else if (Math.random() < 0.3) {
                        tryMove(target, x - Math.sign(dx), y - Math.sign(dy));
                    }
                }

                p.hawkingTimer = p.hawkingLifetime * Math.pow(p.mass / p.initialMass, 3) - p.hawkingAge;
                if (p.hawkingTimer <= 0) {
                    explodeAt(p.x, p.y, Math.min(8, 3 + Math.floor(p.mass / p.initialMass)), "hawking_radiation");
                    changePixel(p, "hawking_radiation");
                    return;
                }

                if (pixelTicks % radiationInterval === 0) {
                    const dx = Math.floor(Math.random() * 3) - 1;
                    const dy = Math.floor(Math.random() * 3) - 1;
                    if ((dx || dy) && isEmpty(p.x + dx, p.y + dy)) {
                        createPixel("hawking_radiation", p.x + dx, p.y + dy);
                    }
                }

                if (jets && pixelTicks % 8 === 0) {
                    for (const direction of [-1, 1]) {
                        const jet = tryCreate("relativistic_jet", p.x, p.y + direction);
                        if (jet) jet.direction = direction;
                    }
                }
            }
        };
    }

    function addStar(id, name, color, temp, density, life, massive, death, radius, remnant, desc, windChance = 0.12) {
        elements[id] = {
            name, color, temp, density, desc, glow: true, stellarFuelMax: life,
            behavior: behaviors.WALL, category: "stars", state: "gas",
            properties: { fuel: life, fuelMax: life, stage: "Hydrogen Fusion (Main Sequence)" },
            tick: function(p) {
                if (!Number.isFinite(p.fuel)) p.fuel = life;
                if (!Number.isFinite(p.fuelMax) || p.fuelMax < 1) p.fuelMax = life;
                emitSolarWind(p, windChance);
                emitStellarLight(p, 4, Math.min(0.4, Math.max(0.05, temp / 100000)));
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
                    else if (death === "dwarf") changePixel(p, "black_dwarf");
                    else changePixel(p, "white_dwarf");
                }
            },
            hoverStat: p => `Stage: ${p.stage} | Fuel: ${getStarFuelStatus(p)}`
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
    addStar("l_type_brown_dwarf", "L-Type Brown Dwarf", ["#a64d33", "#cc704b"], 1800, 1800, 900, false, "dwarf", 0, null, "A substellar object that never sustains hydrogen fusion.", 0.01);
    addStar("wolf_rayet_star", "Wolf-Rayet Star", ["#b3ccff", "#ffffff"], 70000, 500, 90, true, "supernova", 18, "neutron_star", "A hot, massive star shedding its outer layers in a strong stellar wind.", 0.65);
    addStar("red_supergiant", "Red Supergiant", ["#ff5533", "#dd3311"], 3600, 650, 120, true, "supernova", 16, "neutron_star", "A cool, expanded massive star nearing core collapse.", 0.35);
    addStar("blue_hypergiant", "Blue Hypergiant", ["#6699ff", "#cceeff"], 30000, 450, 55, true, "supernova", 22, "stellar_black_hole", "An exceptionally luminous massive star with powerful stellar winds.", 0.8);
    addStar("carbon_star", "Carbon Star", ["#993322", "#cc4422"], 2800, 800, 140, false, "giant", 0, null, "An evolved giant with carbon-rich outer layers.", 0.25);
    addStar("helium_star", "Helium Star", ["#fff2cc", "#ffe699"], 25000, 800, 260, true, "supernova", 10, "neutron_star", "A hot star dominated by helium after losing its hydrogen envelope.", 0.3);
    addStar("t_tauri_star", "T Tauri Star", ["#ffbb77", "#ffddaa"], 4200, 1200, 320, false, "giant", 0, null, "A young, pre-main-sequence star with strong winds and magnetic activity.", 0.3);
    addStar("flare_star", "Flare Star", ["#ff6655", "#ff9977"], 3000, 1400, 2400, false, "giant", 0, null, "A cool dwarf that produces occasional energetic flares.", 0.18);
    addStar("blue_straggler", "Blue Straggler", ["#99ccff", "#ddeeff"], 14000, 1150, 500, false, "giant", 0, null, "A hot blue star rejuvenated by mass transfer or a stellar merger.", 0.2);
    addStar("yellow_supergiant", "Yellow Supergiant", ["#ffee88", "#fff2bb"], 6000, 700, 100, true, "supernova", 14, "neutron_star", "A luminous evolved star in a short-lived transition phase.", 0.3);
    addStar("luminous_blue_variable", "Luminous Blue Variable", ["#88bbff", "#ddeeff"], 22000, 400, 70, true, "supernova", 18, "stellar_black_hole", "An unstable massive star prone to powerful outbursts.", 0.75);

    elements.stellar_fuel_scanner = {
        name: "Stellar Fuel Scanner", color: ["#33ddff", "#aaffff"], category: "stars",
        canPlace: false, excludeRandom: true,
        desc: "Select this tool and tap a star to display its remaining fuel in the message log.",
        tool: function(pixel) {
            if (elements[pixel.element].stellarFuelMax) {
                logMessage(`${elements[pixel.element].name}: Fuel ${getStarFuelStatus(pixel)} | Stage: ${pixel.stage || "Unknown"}`);
            } else {
                logMessage("Fuel scanner: select a star to see its fuel.");
            }
        },
        toolHoverStat: function(pixel) {
            return elements[pixel.element].stellarFuelMax
                ? `Fuel: ${getStarFuelStatus(pixel)} | ${pixel.stage || "Unknown"}`
                : "Tap a star to inspect its fuel";
        }
    };

    // 2. PROTOSTAR NURSERY & EVOLVED PHASES
    elements.protostar = {
        name: "Protostar", color: ["#ff9966", "#ffcc99"], behavior: behaviors.WALL, category: "stars", state: "gas", temp: 1800, glow: true,
        properties: { timer: 120 },
        tick: function(p) {
            if (--p.timer <= 0) {
                let roll = Math.random();
                let star = roll < 0.4 ? "m_type_star" : roll < 0.65 ? "k_type_star" : roll < 0.82 ? "g_type_star" : roll < 0.92 ? "f_type_star" : roll < 0.97 ? "a_type_star" : roll < 0.99 ? "b_type_star" : "o_type_star";
                changePixel(p, star);
                const dx = Math.floor(Math.random() * 3) - 1;
                const dy = Math.floor(Math.random() * 3) - 1;
                if ((dx || dy) && isEmpty(p.x + dx, p.y + dy)) tryCreate("protoplanetary_disk", p.x + dx, p.y + dy);
            }
        }
    };

    elements.ice_giant = {
        name: "Ice Giant", color: ["#66bbcc", "#88ddee"], behavior: behaviors.WALL,
        category: "planets", state: "solid", density: 1600, temp: -170,
        desc: "A planet rich in volatile compounds, with a deep cold atmosphere."
    };

    elements.dwarf_planet = {
        name: "Dwarf Planet", color: ["#aa9988", "#776655"], behavior: behaviors.WALL,
        category: "planets", state: "solid", density: 2100, temp: -130,
        desc: "A small rounded world that has not cleared its orbital neighborhood."
    };

    elements.moon = {
        name: "Moon", color: ["#aaaaaa", "#ddddcc", "#777777"], behavior: behaviors.WALL,
        category: "planets", state: "solid", density: 3300, temp: -30,
        desc: "A natural satellite assembled from rocky debris."
    };

    elements.red_giant_core = {
        name: "Red Giant", color: ["#ff3300", "#cc2900"], behavior: behaviors.WALL, category: "stars", state: "gas", temp: 4200, glow: true,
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
        name: "Stellar Nebula", color: ["#ff66cc", "#66ffcc", "#6699ff"], behavior: behaviors.GAS, category: "stars", state: "gas", temp: 100, density: 0.5,
        reactions: { "nebula_gas": { elem1: "protostar", elem2: null, tempMax: 120, chance: 0.008 } },
        desc: "A diffuse cloud of stellar material. Cool, dense clouds can condense into protostars."
    };

    elements.molecular_cloud = {
        name: "Molecular Cloud", color: ["#5555aa", "#444488", "#7777bb"], behavior: behaviors.GAS,
        category: "stars", state: "gas", temp: 15, density: 0.8, properties: { collapse: 0 },
        desc: "Cold, dense interstellar gas. Collisions between cloud particles can seed a protostar.",
        reactions: {
            "molecular_cloud": { elem1: "protostar", elem2: null, tempMax: 40, chance: 0.004 },
            "cosmic_dust": { elem1: "protostar", elem2: null, tempMax: 80, chance: 0.003 }
        },
        tick: function(p) {
            let neighbors = 0;
            for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
                if (!dx && !dy) continue;
                const x = p.x + dx, y = p.y + dy;
                if (!isEmpty(x, y, true) && pixelMap[x][y].element === "molecular_cloud") neighbors++;
            }
            if (neighbors >= 4 && Math.random() < 0.004) changePixel(p, "protostar");
        }
    };

    elements.protoplanetary_disk = {
        name: "Protoplanetary Disk", color: ["#bb7755", "#ddaa66", "#885588"],
        behavior: behaviors.GAS, category: "planets", state: "gas", temp: 250, density: 1.2,
        reactions: {
            "cosmic_dust": { elem1: "asteroid", elem2: null, chance: 0.002 },
            "ice": { elem1: "comet", elem2: null, tempMax: 0, chance: 0.001 }
        },
        desc: "A rotating disk of gas and dust around a young star where planets and smaller bodies accrete."
    };

    elements.supernova_plasma = {
        name: "Supernova Ejecta", color: ["#ffffff", "#99ffff", "#ffccff"], behavior: behaviors.GAS, category: "remnants", state: "gas", temp: 50000, density: 2, glow: true,
        tempLow: 1500, stateLow: "nebula_gas",
        reactions: { "hydrogen": { elem1: "helium", elem2: "iron", chance: 0.3 } }
    };

    // 3. REMNANTS, TYPE Ia SUPERNOVA & ACCRETION DISK
    elements.white_dwarf = {
        name: "White Dwarf", color: ["#f2f9ff", "#ffffff"], behavior: behaviors.WALL, category: "remnants", state: "solid", temp: 12000, density: 1000000, glow: true,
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

    elements.black_dwarf = { name: "Black Dwarf", color: ["#1a1a24", "#222230"], behavior: behaviors.WALL, category: "remnants", state: "solid", temp: 10, density: 1000000 };

    elements.neutron_star = {
        name: "Neutron Star", color: ["#b3ffff", "#80ffff"], behavior: behaviors.WALL, category: "remnants", state: "solid", temp: 600000, density: 100000000, glow: true,
        properties: { mass: 8 },
        tick: function(p) {
            for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) {
                if (!dx && !dy) continue;
                let nx = p.x + dx, ny = p.y + dy;
                if (!isEmpty(nx, ny, true)) {
                    let t = pixelMap[nx][ny];
                    if (t && elements[t.element].behavior !== behaviors.WALL && t.element !== "neutron_star" && !elements[t.element].isBlackHole) {
                        if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) {
                            deletePixel(nx, ny);
                            p.mass = (p.mass || 8) + 1;
                        } else tryMove(t, nx - Math.sign(dx), ny - Math.sign(dy));
                    }
                }
            }
            if (p.mass >= 20) changePixel(p, "stellar_black_hole");
        }
    };

    elements.accretion_plasma = {
        name: "Accretion Disk", color: ["#ffaa00", "#ff5500", "#ffffaa"], behavior: behaviors.GAS,
        category: "remnants", state: "gas", temp: 25000, density: 1, glow: true,
        properties: { life: 80 },
        tick: function(p) {
            if (--p.life <= 0) deletePixel(p.x, p.y);
        }
    };

    elements.solar_wind = {
        name: "Solar Wind", color: ["#ffbb66", "#ffe0aa", "#ffffcc"], behavior: behaviors.GAS,
        category: "space", state: "gas", temp: 12000, density: 0.08, glow: true,
        properties: { dx: 1, dy: 0, life: 45 },
        desc: "A stream of charged particles flowing outward from a star.",
        tick: function(p) {
            if (--p.life <= 0) {
                deletePixel(p.x, p.y);
                return;
            }
            const x = p.x + (p.dx || 1), y = p.y + (p.dy || 0);
            if (isEmpty(x, y)) tryMove(p, x, y);
            else if (!isEmpty(x, y, true)) {
                const target = pixelMap[x][y];
                if (target && !elements[target.element].isBlackHole) {
                    target.temp += 2;
                    pixelTempCheck(target);
                }
                deletePixel(p.x, p.y);
            }
        }
    };

    elements.cosmic_dust = {
        name: "Cosmic Dust", color: ["#bbaa99", "#887766"], behavior: behaviors.POWDER,
        category: "space", state: "solid", density: 400, temp: -180,
        desc: "Tiny grains of interstellar dust that help molecular clouds and planetary disks clump together."
    };

    elements.cosmic_ray = {
        name: "Cosmic Ray", color: ["#66ffff", "#ccffff"], behavior: behaviors.GAS,
        category: "space", state: "gas", density: 0.01, temp: 100000, glow: true,
        properties: { dx: 1, dy: 0, life: 35 },
        tick: function(p) {
            if (--p.life <= 0) {
                deletePixel(p.x, p.y);
                return;
            }
            const x = p.x + (p.dx || 1), y = p.y + (p.dy || 0);
            if (isEmpty(x, y)) tryMove(p, x, y);
            else if (!isEmpty(x, y, true)) {
                const target = pixelMap[x][y];
                if (target && !elements[target.element].isBlackHole) {
                    target.temp += 25;
                    pixelTempCheck(target);
                }
                deletePixel(p.x, p.y);
            }
        }
    };

    elements.asteroid = {
        name: "Asteroid", color: ["#777777", "#999080", "#665d55"], behavior: behaviors.POWDER,
        category: "planets", state: "solid", density: 2600, temp: -100,
        desc: "A rocky minor body assembled from dust and debris."
    };

    elements.comet = {
        name: "Comet", color: ["#77ccdd", "#bbffff", "#eeeeff"], behavior: behaviors.POWDER,
        category: "planets", state: "solid", density: 900, temp: -150, tempHigh: 80, stateHigh: "steam",
        desc: "An icy body that releases vapor when heated."
    };

    elements.protoplanet = {
        name: "Protoplanet", color: ["#aa8866", "#ccaa77"], behavior: behaviors.POWDER,
        category: "planets", state: "solid", density: 3200, temp: -20,
        desc: "A growing planetary embryo formed by collisions in a young system."
    };

    elements.ice_asteroid = {
        name: "Icy Asteroid", color: ["#88bbcc", "#bbddee"], behavior: behaviors.POWDER,
        category: "planets", state: "solid", density: 1500, temp: -140, tempHigh: 50, stateHigh: "steam",
        desc: "An ice-rich minor body from the colder outer regions of a planetary system."
    };

    elements.rocky_planet = {
        name: "Rocky Planet", color: ["#668855", "#887766", "#445566"], behavior: behaviors.WALL,
        category: "planets", state: "solid", density: 5500, temp: 15,
        desc: "A rocky world assembled from planetesimals."
    };

    elements.gas_giant = {
        name: "Gas Giant", color: ["#ddaa77", "#bb8866", "#eedd99"], behavior: behaviors.WALL,
        category: "planets", state: "solid", density: 1300, temp: -100,
        desc: "A large planet composed mostly of hydrogen and helium."
    };

    elements.planetary_ring = {
        name: "Planetary Ring", color: ["#c9b99a", "#ded2b5"], behavior: behaviors.POWDER,
        category: "planets", state: "solid", density: 1800, temp: -120,
        desc: "A loose collection of orbiting ice and rock fragments."
    };

    elements.pulsar = {
        name: "Pulsar", color: ["#88ffff", "#ccffff"], behavior: behaviors.WALL,
        category: "remnants", state: "solid", temp: 800000, density: 100000000, glow: true,
        properties: { pulse: 0 },
        tick: function(p) {
            p.pulse = (p.pulse + 1) % 20;
            if (p.pulse === 0) {
                for (const dy of [-1, 1]) {
                    if (isEmpty(p.x, p.y + dy)) tryCreate("cosmic_ray", p.x, p.y + dy);
                }
            }
        },
        desc: "A rapidly rotating neutron star producing periodic beams of energetic particles."
    };

    elements.magnetar = {
        name: "Magnetar", color: ["#aaeeff", "#ffffff"], behavior: behaviors.WALL,
        category: "remnants", state: "solid", temp: 1200000, density: 100000000, glow: true,
        properties: { flare: 0 },
        tick: function(p) {
            p.flare++;
            if (p.flare % 240 === 0) {
                explodeAt(p.x, p.y, 3, "cosmic_ray");
                emitStellarLight(p, 1, 1);
            }
        },
        desc: "A neutron star with an extreme magnetic field and occasional energetic flares."
    };

    elements.quasar = {
        name: "Quasar", color: ["#fff2aa", "#ffeecc"], behavior: behaviors.WALL,
        category: "blackholes", state: "solid", temp: 200000, density: 999999999, glow: true,
        properties: { age: 0 },
        tick: function(p) {
            p.age++;
            emitStellarLight(p, 2, 0.8);
            if (pixelTicks % 10 === 0) {
                for (const dy of [-1, 1]) {
                    const jet = tryCreate("relativistic_jet", p.x, p.y + dy);
                    if (jet) jet.direction = dy;
                }
            }
            const hole = pixelMap[p.x][p.y];
            if (hole && p.age % 600 === 0) {
                const dx = Math.floor(Math.random() * 3) - 1;
                const dy = Math.floor(Math.random() * 3) - 1;
                if ((dx || dy) && isEmpty(p.x + dx, p.y + dy)) tryCreate("accretion_plasma", p.x + dx, p.y + dy);
            }
        },
        desc: "A bright active galactic nucleus powered by an accreting supermassive black hole."
    };

    elements.dark_matter = {
        name: "Dark Matter", color: ["#29233d", "#38304f"], behavior: behaviors.WALL,
        category: "space", state: "solid", density: 10000, temp: -270,
        desc: "An inert placeholder for invisible matter; it does not interact electromagnetically."
    };

    elements.hawking_radiation = {
        name: "Hawking Radiation", color: ["#ffb3ff", "#d580ff", "#ffffff"], behavior: behaviors.GAS,
        category: "remnants", state: "gas", temp: 1800, density: 0.1, glow: true,
        properties: { life: 60 },
        tick: function(p) {
            if (--p.life <= 0) deletePixel(p.x, p.y);
        }
    };

    elements.relativistic_jet = {
        name: "Relativistic Jet", color: ["#b3ffff", "#55ccff", "#ffffff"], behavior: behaviors.WALL,
        category: "blackholes", state: "gas", temp: 100000, density: 0.1, glow: true,
        properties: { direction: 1, life: 60 },
        tick: function(p) {
            if (--p.life <= 0) {
                deletePixel(p.x, p.y);
                return;
            }
            const x = p.x, y = p.y + p.direction;
            if (isEmpty(x, y)) {
                tryMove(p, x, y);
            } else if (!isEmpty(x, y, true)) {
                const target = pixelMap[x][y];
                if (target && !elements[target.element].isBlackHole) {
                    target.temp += 100;
                    pixelTempCheck(target);
                }
                deletePixel(p.x, p.y);
                return;
            }
            doDefaults(p);
        }
    };

    addBlackHole("stellar_black_hole", "Stellar Black Hole", 10, 6, 8000, 30, false, "A compact remnant that accretes nearby matter.");
    addBlackHole("primordial_black_hole", "Primordial Black Hole", 1, 3, 1800, 8, false, "A small black hole with comparatively rapid Hawking evaporation.");
    addBlackHole("intermediate_black_hole", "Intermediate-Mass Black Hole", 100, 8, 16000, 60, false, "An intermediate-mass black hole with a larger accretion radius.");
    addBlackHole("supermassive_black_hole", "Supermassive Black Hole", 1000, 10, 40000, 120, false, "A massive black hole with a very long Hawking lifetime.");
    addBlackHole("rotating_black_hole", "Rotating (Kerr) Black Hole", 25, 7, 12000, 30, true, "A spinning black hole that launches opposing relativistic jets.");

    // 4. CUSTOM PLANETS & HABITABLE BIOSPHERE
    elements.planet_core = {
        name: "Planet Gravity Core", color: ["#ff6600", "#cc3300"], behavior: behaviors.WALL, category: "planets", state: "solid", temp: 1200,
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
        name: "Habitable Biosphere", color: ["#33cc33", "#2eb82e", "#0099ff"], behavior: behaviors.POWDER, category: "planets", state: "solid", temp: 20,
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
