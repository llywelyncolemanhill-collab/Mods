// Realistic Stars & Planets Mod for Sandboxels (v5.4)
(function() {
    function getStarFuelStatus(pixel) {
        const definition = elements[pixel.element];
        const maxFuel = pixel.fuelMax || definition.stellarFuelMax;
        if (!maxFuel || !Number.isFinite(pixel.fuel)) return "Fuel data unavailable";
        const fuel = Math.max(0, Math.ceil(pixel.fuel));
        return `${fuel}/${maxFuel} (${Math.max(0, Math.ceil((fuel / maxFuel) * 100))}%)`;
    }

    function getMeterBar(value, maxValue) {
        const ratio = Number.isFinite(value) && Number.isFinite(maxValue) && maxValue > 0
            ? Math.max(0, Math.min(1, value / maxValue))
            : 0;
        const filled = Math.round(ratio * 10);
        return `[${"#".repeat(filled)}${"-".repeat(10 - filled)}]`;
    }

    function getBlackHoleReach(pixel) {
        const definition = elements[pixel.element];
        const baseMass = definition.blackHoleMass || 1;
        const baseRadius = definition.blackHoleRadius || 1;
        const mass = Math.max(baseMass, Number(pixel.mass) || baseMass);
        const scale = Number.isFinite(pixel.radiusScale) ? pixel.radiusScale : 1;
        return Math.min(24, Math.max(baseRadius, Math.ceil(baseRadius * Math.sqrt(mass / baseMass) * scale)));
    }

    runAfterLoad(function() {
        const statsDiv = document.getElementById("stats");
        if (!statsDiv) return;

        const updateSpaceMeter = function() {
            if (typeof mousePos === "undefined" || typeof pixelMap === "undefined") return;
            const x = mousePos && mousePos.x;
            const y = mousePos && mousePos.y;
            const pixel = pixelMap[x] && pixelMap[x][y];
            const definition = pixel && elements[pixel.element];
            let text = "";

            if (definition && definition.stellarFuelMax) {
                const maxFuel = pixel.fuelMax || definition.stellarFuelMax;
                const currentFuel = Number.isFinite(pixel.fuel) ? pixel.fuel : maxFuel;
                text = `Fuel ${getMeterBar(currentFuel, maxFuel)} ${getStarFuelStatus(pixel)}`;
            } else if (definition && definition.isBlackHole) {
                const weight = Math.max(0, Number(pixel.weight) || Number(pixel.mass) || definition.blackHoleMass || 0);
                const reach = getBlackHoleReach(pixel);
                text = `Weight ${getMeterBar(reach, 24)} ${weight.toFixed(1)} | Gravity ${reach}px`;
            }

            let meter = document.getElementById("stat-space-meter");
            if (!text) {
                if (meter) meter.remove();
                return;
            }
            if (!meter) {
                meter = document.createElement("span");
                meter.id = "stat-space-meter";
                meter.className = "stat";
                meter.style.whiteSpace = "nowrap";
            }
            if (meter.textContent !== text) meter.textContent = text;
            meter.title = text;
            const temperature = document.getElementById("stat-temperature");
            if (temperature && (meter.parentNode !== statsDiv || meter.nextElementSibling !== temperature)) {
                statsDiv.insertBefore(meter, temperature);
            }
            else if (!meter.parentNode) statsDiv.appendChild(meter);
        };

        if (typeof MutationObserver !== "undefined") {
            new MutationObserver(updateSpaceMeter).observe(statsDiv, { childList: true });
        }
        document.addEventListener("mousemove", updateSpaceMeter);
        document.addEventListener("touchmove", updateSpaceMeter, { passive: true });
        runEveryTick(updateSpaceMeter);
        updateSpaceMeter();
    });

    runEveryTick(function() {
        if (pixelTicks % 6 !== 0 || !currentPixels || !pixelMap) return;

        const attractors = [];
        const orbiting = [];
        const wormholes = [];
        for (const pixel of currentPixels) {
            if (!pixel || pixel.del) continue;
            const definition = elements[pixel.element];
            if (!definition) continue;
            if (attractors.length < 40 && (definition.isBlackHole || definition.spaceGravityMass)) {
                attractors.push(pixel);
            }
            if (orbiting.length < 300 && definition.spaceOrbiting) orbiting.push(pixel);
            if (wormholes.length < 50 && definition.isWormhole) wormholes.push(pixel);
            if (attractors.length === 40 && orbiting.length === 300 && wormholes.length === 50) break;
        }

        for (const body of orbiting) {
            if (body.del || !pixelMap[body.x] || pixelMap[body.x][body.y] !== body) continue;
            let source = null;
            let strongest = 0;
            for (const attractor of attractors) {
                if (attractor === body || attractor.del) continue;
                const dx = attractor.x - body.x;
                const dy = attractor.y - body.y;
                const distanceSquared = dx * dx + dy * dy;
                if (distanceSquared < 4) continue;
                const definition = elements[attractor.element];
                const mass = definition.isBlackHole
                    ? Math.max(definition.blackHoleMass, Number(attractor.mass) || definition.blackHoleMass)
                    : definition.spaceGravityMass;
                const reach = definition.isBlackHole ? getBlackHoleReach(attractor) : definition.spaceGravityReach;
                if (distanceSquared > reach * reach) continue;
                const force = mass / distanceSquared;
                if (force > strongest) {
                    strongest = force;
                    source = { pixel: attractor, dx, dy, distanceSquared, mass };
                }
            }
            if (!source) {
                delete body.orbitSource;
                delete body.orbitVx;
                delete body.orbitVy;
                delete body.orbitX;
                delete body.orbitY;
                continue;
            }

            const distance = Math.sqrt(source.distanceSquared);
            const sourceId = `${source.pixel.element}:${source.pixel.x}:${source.pixel.y}`;
            body.orbitTarget = source.pixel;
            if (body.orbitSource !== sourceId || !Number.isFinite(body.orbitVx) || !Number.isFinite(body.orbitVy)) {
                const speed = Math.min(0.45, Math.sqrt(0.03 * source.mass / distance));
                body.orbitVx = -(source.dy / distance) * speed;
                body.orbitVy = (source.dx / distance) * speed;
                body.orbitX = 0;
                body.orbitY = 0;
                body.orbitSource = sourceId;
            }

            const acceleration = Math.min(0.08, 0.03 * source.mass / source.distanceSquared);
            body.orbitVx += (source.dx / distance) * acceleration * 6;
            body.orbitVy += (source.dy / distance) * acceleration * 6;
            body.orbitVx = Math.max(-0.5, Math.min(0.5, body.orbitVx));
            body.orbitVy = Math.max(-0.5, Math.min(0.5, body.orbitVy));
            body.orbitX = Math.max(-1, Math.min(1, body.orbitX + body.orbitVx * 6));
            body.orbitY = Math.max(-1, Math.min(1, body.orbitY + body.orbitVy * 6));

            const stepX = Math.abs(body.orbitX) >= 1 ? Math.sign(body.orbitX) : 0;
            const stepY = Math.abs(body.orbitY) >= 1 ? Math.sign(body.orbitY) : 0;
            if (!stepX && !stepY) continue;
            if (tryMove(body, body.x + stepX, body.y + stepY)) {
                body.orbitX -= stepX;
                body.orbitY -= stepY;
                body.orbitTrail = body.orbitTrail || [];
                body.orbitTrail.push([body.x, body.y]);
                if (body.orbitTrail.length > 12) body.orbitTrail.shift();
            } else {
                body.orbitVx *= -0.5;
                body.orbitVy *= -0.5;
                body.orbitX = 0;
                body.orbitY = 0;
            }
        }

        if (pixelTicks % 12 === 0 && wormholes.length > 1) {
            const paired = new Set();
            for (const entrance of wormholes) {
                if (paired.has(entrance) || entrance.del) continue;
                const exit = wormholes.find(candidate =>
                    candidate !== entrance &&
                    !paired.has(candidate) &&
                    !candidate.del &&
                    (candidate.channel || 0) === (entrance.channel || 0)
                );
                if (!exit) continue;
                paired.add(entrance);
                paired.add(exit);

                let transported = false;
                for (let dx = -1; dx <= 1 && !transported; dx++) for (let dy = -1; dy <= 1 && !transported; dy++) {
                    if (!dx && !dy) continue;
                    const sourceX = entrance.x + dx, sourceY = entrance.y + dy;
                    if (isEmpty(sourceX, sourceY, true)) continue;
                    const traveller = pixelMap[sourceX] && pixelMap[sourceX][sourceY];
                    if (!traveller || elements[traveller.element].isWormhole || elements[traveller.element].isBlackHole) continue;
                    const destinationX = exit.x + dx, destinationY = exit.y + dy;
                    if (isEmpty(destinationX, destinationY)) {
                        transported = tryMove(traveller, destinationX, destinationY);
                    }
                }
            }
        }
    });

    if (typeof renderPrePixel === "function") {
        renderPrePixel(function(ctx) {
            let rendered = 0;
            for (const body of currentPixels) {
                if (rendered >= 120) break;
                const trail = body.orbitTrail;
                if (!trail || trail.length < 2 || body.del) continue;
                const color = elements[body.element].isBlackHole ? "#a879ff" : "#62dfff";
                for (const point of trail) {
                    drawSquare(ctx, color, point[0], point[1], 1, 0.35);
                }
                rendered++;
            }
            ctx.globalAlpha = 1;
        });
    }

    if (typeof renderPostPixel === "function") {
        renderPostPixel(function(ctx) {
            let rendered = 0;
            for (const pixel of currentPixels) {
                if (rendered >= 160) break;
                if (!pixel || pixel.del || !pixelMap[pixel.x] || pixelMap[pixel.x][pixel.y] !== pixel) continue;

                const definition = elements[pixel.element];
                if (!definition || (!definition.isBlackHole && !definition.isWormhole && !definition.isWhiteHole)) continue;
                const centerColor = definition.isBlackHole ? "#090610" : definition.isWhiteHole ? "#ffffff" : "#101024";
                const pulse = Math.floor(pixelTicks / 12) % 2;
                const radius = definition.isWormhole || definition.isWhiteHole
                    ? 2
                    : Math.min(4, Math.max(1, Math.ceil(Math.log2(Math.max(1, (Number(pixel.mass) || definition.blackHoleMass) / definition.blackHoleMass)))) + Math.floor(Math.log2(Math.max(1, Number(pixel.radiusScale) || 1))));

                for (let layer = radius; layer >= 1; layer--) {
                    const color = definition.isWhiteHole
                        ? (layer % 2 ? "#b8f5ff" : "#ffffff")
                        : definition.isWormhole
                        ? (layer % 2 ? "#32f4ff" : "#ff66fa")
                        : (layer % 2 ? "#b27cff" : "#59e5ff");
                    const opacity = layer === radius ? 0.85 : 0.65;
                    for (let offset = -layer; offset <= layer; offset++) {
                        if (Math.abs(offset) === layer || ((offset + pixelTicks) % 2 === 0)) {
                            drawSquare(ctx, color, pixel.x + offset, pixel.y - layer, 1, opacity);
                            drawSquare(ctx, color, pixel.x + offset, pixel.y + layer, 1, opacity);
                            drawSquare(ctx, color, pixel.x - layer, pixel.y + offset, 1, opacity);
                            drawSquare(ctx, color, pixel.x + layer, pixel.y + offset, 1, opacity);
                        }
                    }
                }
                if (definition.isBlackHole && (Number(pixel.accretion) || 0) > 0) {
                    for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
                        const distanceSquared = dx * dx + dy * dy;
                        if (distanceSquared < 3 || distanceSquared > 6) continue;
                        const color = (dx + dy + pulse) % 2 === 0 ? "#ffb347" : "#ff6d3a";
                        drawSquare(ctx, color, pixel.x + dx, pixel.y + dy, 1, 0.8);
                    }
                }
                drawSquare(ctx, centerColor, pixel.x, pixel.y);
                if (definition.isWormhole || definition.isWhiteHole) {
                    drawSquare(ctx, pulse ? "#ffffff" : "#32f4ff", pixel.x, pixel.y, 0.55);
                }
                rendered++;
            }
        });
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
        const count = Math.min(3, 1 + Math.floor(pixel.accretion / 4));
        for (let i = 0; i < count; i++) {
            const angle = Math.random() * Math.PI * 2;
            const distance = 2;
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
            name, color: ["#302044", "#3b2855", "#281b3d"], behavior: behaviors.WALL, category: "blackholes", spaceOrbiting: true,
            state: "solid", temp: -273, density: 999999999, isBlackHole: true, glow: true,
            blackHoleMass: mass, blackHoleRadius: radius,
            properties: { mass, weight: mass, initialMass: mass, accretion: 0, radiusScale: 1, hawkingAge: 0, hawkingLifetime, hawkingTimer: hawkingLifetime },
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
            hoverStat: p => `Weight ${getMeterBar(getBlackHoleReach(p), 24)} ${(Number(p.mass) || mass).toFixed(1)} | Gravity reach: ${getBlackHoleReach(p)}px | Swallowed: ${p.accretion} | Hawking lifetime: ${Math.max(0, Math.ceil(p.hawkingTimer))} ticks`,
            tick: function(p) {
                if (!Number.isFinite(p.mass)) p.mass = mass;
                if (!Number.isFinite(p.initialMass) || p.initialMass <= 0) p.initialMass = mass;
                if (!Number.isFinite(p.accretion)) p.accretion = 0;
                if (!Number.isFinite(p.hawkingAge)) p.hawkingAge = 0;
                if (!Number.isFinite(p.hawkingLifetime) || p.hawkingLifetime < 1) p.hawkingLifetime = hawkingLifetime;

                p.hawkingAge++;
                p.weight = p.mass;
                if (pixelTicks % 4 === 0) {
                    const captureRadius = getBlackHoleReach(p);
                    const radiusSquared = captureRadius * captureRadius;
                    const nearbyPixels = [];
                    for (let dx = -captureRadius; dx <= captureRadius; dx++) for (let dy = -captureRadius; dy <= captureRadius; dy++) {
                        if ((!dx && !dy) || dx * dx + dy * dy > radiusSquared) continue;
                        const x = p.x + dx, y = p.y + dy;
                        if (isEmpty(x, y, true)) continue;
                        const target = pixelMap[x][y];
                        if (!target || target.element === "relativistic_jet" || target.element === "hawking_radiation") continue;
                        nearbyPixels.push({ target, x, y, dx, dy });
                    }

                    for (const { target, x, y, dx, dy } of nearbyPixels) {
                        if (pixelMap[x][y] !== target) continue;
                        const distance = Math.max(Math.abs(dx), Math.abs(dy));
                        const targetDefinition = elements[target.element];
                        if (!targetDefinition.isBlackHole && Number.isFinite(target.start) && pixelTicks - target.start < 90) continue;
                        if (targetDefinition.isBlackHole) {
                            const targetMass = Math.max(targetDefinition.blackHoleMass, Number(target.mass) || targetDefinition.blackHoleMass);
                            const winsTie = p.mass === targetMass && (p.y < target.y || (p.y === target.y && p.x < target.x));
                            if (p.mass < targetMass || (p.mass === targetMass && !winsTie)) continue;
                            if (distance <= 1) {
                                p.mass += targetMass;
                                p.weight = p.mass;
                                p.accretion += Number(target.accretion) || 0;
                                p.radiusScale = (Number(p.radiusScale) || 1) * 2;
                                deletePixel(x, y);
                                emitAccretionGlow(p);
                            } else if (Math.random() < 0.35) {
                                tryMove(target, x - Math.sign(dx), y - Math.sign(dy));
                            }
                            continue;
                        }
                        if (distance <= 1) {
                            deletePixel(x, y);
                            p.mass += 1;
                            p.weight = p.mass;
                            p.radiusScale = (Number(p.radiusScale) || 1) + 0.01;
                            emitAccretionGlow(p);
                        } else if (target.element === "accretion_plasma" || targetDefinition.spaceOrbiting) {
                            continue;
                        } else if (Math.random() < (distance <= 2 ? 0.06 : 0.025)) {
                            tryMove(target, x - Math.sign(dx), y - Math.sign(dy));
                        }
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
                        const jet = tryCreate("relativistic_jet", p.x, p.y + direction * 3);
                        if (jet) jet.direction = direction;
                    }
                } else if (p.accretion > 0 && pixelTicks % 24 === 0) {
                    const jet = tryCreate("relativistic_jet", p.x, p.y + 3);
                    if (jet) jet.direction = 1;
                }
            }
        };
    }

    function addStar(id, name, color, temp, density, life, massive, death, radius, remnant, desc, windChance = 0.12) {
        elements[id] = {
            name, color, temp, density, desc, glow: true, stellarFuelMax: life,
            spaceGravityMass: Math.max(2, Math.round(temp / 1000)),
            spaceGravityReach: 14,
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
            hoverStat: p => `Stage: ${p.stage} | Fuel ${getMeterBar(p.fuel, p.fuelMax || life)} ${getStarFuelStatus(p)}`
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
        category: "planets", state: "solid", density: 1600, temp: -170, spaceGravityMass: 8, spaceGravityReach: 11,
        desc: "A planet rich in volatile compounds, with a deep cold atmosphere."
    };

    elements.dwarf_planet = {
        name: "Dwarf Planet", color: ["#aa9988", "#776655"], behavior: behaviors.WALL,
        category: "planets", state: "solid", density: 2100, temp: -130,
        desc: "A small rounded world that has not cleared its orbital neighborhood."
    };

    elements.moon = {
        name: "Moon", color: ["#aaaaaa", "#ddddcc", "#777777"], behavior: behaviors.WALL,
        category: "planets", state: "solid", density: 3300, temp: -30, spaceGravityMass: 1, spaceGravityReach: 6,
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
        spaceGravityMass: 30, spaceGravityReach: 12,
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
        properties: { life: 32 },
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
        category: "planets", state: "solid", density: 5500, temp: 15, spaceGravityMass: 5, spaceGravityReach: 9,
        desc: "A rocky world assembled from planetesimals."
    };

    elements.gas_giant = {
        name: "Gas Giant", color: ["#ddaa77", "#bb8866", "#eedd99"], behavior: behaviors.WALL,
        category: "planets", state: "solid", density: 1300, temp: -100, spaceGravityMass: 12, spaceGravityReach: 13,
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
        spaceGravityMass: 30, spaceGravityReach: 12,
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
        spaceGravityMass: 40, spaceGravityReach: 14,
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
        spaceGravityMass: 2000, spaceGravityReach: 24,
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

    [
        "asteroid", "comet", "protoplanet", "ice_asteroid", "rocky_planet",
        "gas_giant", "ice_giant", "dwarf_planet", "moon", "planetary_ring",
        "protoplanetary_disk", "cosmic_dust"
    ].forEach(function(id) {
        elements[id].spaceOrbiting = true;
    });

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

    elements.white_hole = {
        name: "White Hole", color: ["#ffffff", "#d9f7ff", "#b8ddff"], behavior: behaviors.WALL,
        category: "blackholes", state: "solid", temp: 100000, density: 999999999, glow: true,
        spaceGravityMass: 25, spaceGravityReach: 12, spaceOrbiting: true, isWhiteHole: true,
        properties: { age: 0 },
        tick: function(pixel) {
            pixel.age++;
            if (pixel.age % 12 !== 0) return;
            for (let i = 0; i < 3; i++) {
                const angle = Math.random() * Math.PI * 2;
                const x = pixel.x + Math.round(Math.cos(angle) * 2);
                const y = pixel.y + Math.round(Math.sin(angle) * 2);
                if (isEmpty(x, y)) tryCreate(Math.random() < 0.5 ? "light" : "cosmic_ray", x, y);
            }
        },
        desc: "A hypothetical object that ejects matter and radiation rather than allowing anything to enter."
    };

    elements.wormhole = {
        name: "Wormhole", color: "#21eaff", behavior: behaviors.WALL,
        category: "space", state: "solid", temp: 20, density: 999999, glow: true,
        isWormhole: true, spaceOrbiting: false, properties: { channel: 0, age: 0 },
        onShiftSelect: function() {
            promptInput("Wormhole channel (matching channels connect):", function(value) {
                const channel = Number(value);
                if (!Number.isSafeInteger(channel) || channel < 0) {
                    logMessage("Wormhole channel must be a non-negative whole number.");
                    return;
                }
                currentElementProp = { channel };
            }, "Wormhole Channel");
        },
        hoverStat: pixel => `Channel: ${pixel.channel || 0} | Pair with another endpoint on this channel`,
        tick: function(pixel) {
            pixel.age++;
            pixel.color = pixel.age % 12 < 6 ? "#38e6ff" : "#b67bff";
        },
        desc: "Pair two wormholes on the same channel; nearby matter travels between their mouths."
    };

    elements.quasi_star = {
        name: "Quasi-Star", color: ["#ffb347", "#ff6d3a", "#ffe4a8"], behavior: behaviors.WALL, stellarFuelMax: 1200,
        category: "stars", state: "gas", temp: 12000, density: 500, glow: true,
        properties: { age: 0, fuel: 1200, fuelMax: 1200 },
        tick: function(pixel) {
            pixel.age++;
            pixel.fuel = Math.max(0, pixel.fuel - 1);
            emitStellarLight(pixel, 3, 0.45);
            if (pixelTicks % 14 === 0) {
                const angle = Math.random() * Math.PI * 2;
                const x = pixel.x + Math.round(Math.cos(angle) * 2);
                const y = pixel.y + Math.round(Math.sin(angle) * 2);
                if (isEmpty(x, y)) tryCreate("accretion_plasma", x, y);
            }
            if (pixel.fuel <= 0) changePixel(pixel, "stellar_black_hole");
        },
        hoverStat: pixel => `Envelope fuel ${getMeterBar(pixel.fuel, pixel.fuelMax)} ${Math.max(0, pixel.fuel)}/${pixel.fuelMax} | Collapsing core`,
        desc: "A hypothetical young object: a compact core grows inside an enormous, luminous gas envelope."
    };

    addBlackHole("quasi_black_hole", "Quasi-Black Hole (Gravastar)", 8, 5, 14000, 50, false,
        "A speculative ultra-compact object with a hard exotic-matter surface instead of a classical event horizon.");
    elements.quasi_black_hole.color = ["#422a63", "#7650a8", "#b889ff"];

    elements.strange_star = {
        name: "Strange Star", color: ["#aaffee", "#72d9ff"], behavior: behaviors.WALL,
        category: "remnants", state: "solid", temp: 900000, density: 80000000,
        spaceGravityMass: 35, spaceGravityReach: 13, glow: true,
        desc: "A hypothetical compact star made partly or entirely of strange quark matter."
    };

    elements.neutronium = {
        name: "Neutronium", color: ["#9ab8c8", "#d4e5ef"], behavior: behaviors.WALL,
        category: "remnants", state: "solid", temp: 500000, density: 100000000,
        glow: true, tempHigh: 1e9, stateHigh: "neutron_star",
        desc: "An illustrative ultra-dense neutron-star material."
    };

    elements.supernova_remnant = {
        name: "Supernova Remnant", color: ["#ff7755", "#bb88ff", "#66ddff"], behavior: behaviors.GAS,
        category: "remnants", state: "gas", temp: 4000, density: 0.4, glow: true,
        reactions: {
            "hydrogen": { elem1: "helium", chance: 0.02 },
            "cosmic_dust": { elem1: "cosmic_dust", chance: 0.03 }
        },
        desc: "Expanding, enriched debris left behind by a stellar explosion."
    };

    elements.planetary_nebula = {
        name: "Planetary Nebula", color: ["#55ddcc", "#aaffee", "#bb88ff"], behavior: behaviors.GAS,
        category: "remnants", state: "gas", temp: 1200, density: 0.3, glow: true,
        reactions: { "hydrogen": { elem1: "helium", chance: 0.01 } },
        desc: "A glowing shell of gas shed by an aging low- or intermediate-mass star."
    };

    elements.asteroid_belt = {
        name: "Asteroid Belt", color: ["#997766", "#bba088", "#776655"], behavior: behaviors.POWDER,
        category: "planets", state: "solid", density: 2200, temp: -100, spaceOrbiting: true,
        desc: "A cluster of small orbiting rocky bodies."
    };

    [
        "quasi_star", "white_hole", "strange_star", "neutronium",
        "supernova_remnant", "planetary_nebula", "asteroid_belt"
    ].forEach(function(id) {
        elements[id].spaceOrbiting = true;
        if (elements[id].spaceGravityMass === undefined) {
            elements[id].spaceGravityMass = id === "quasi_star" ? 20 : 2;
        }
        if (elements[id].spaceGravityReach === undefined) {
            elements[id].spaceGravityReach = id === "quasi_star" ? 18 : 8;
        }
    });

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

    for (const id of Object.keys(elements)) {
        const definition = elements[id];
        if (
            ["stars", "remnants", "blackholes", "planets", "space"].includes(definition.category) &&
            !definition.tool &&
            id !== "stellar_fuel_scanner"
        ) {
            definition.canPlace = true;
        }
    }
})();
