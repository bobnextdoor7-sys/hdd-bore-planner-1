/**
 * HDD Bore Planning Engine v3
 * ============================
 * 
 * DESIGN STRATEGY (inside-out from obstacle):
 * 
 * The bore must be at targetDepth when passing under the obstacle.
 * 
 * 1. Calculate how much horizontal distance the DESCENT needs (entry rods + transition).
 * 2. Calculate how much horizontal distance the ASCENT needs (transition + exit rods).
 * 3. If the entry offset is too short to fit the full descent, automatically extend it.
 * 4. Level rods fill the gap under the obstacle at 0% pitch.
 * 5. The obstacle position is respected — entry/exit offsets may be adjusted with warnings.
 *
 * Pitch % = tan(angle) × 100.  Positive = downward, Negative = upward.
 * Obstacle depth: positive = below ground, negative = above ground.
 */

class BoreEngine {

    constructor(params) {
        this.rodLength = params.rodLength;
        this.rodDiameter = params.rodDiameter;
        this.obstacleType = params.obstacleType;
        this.obstacleWidth = params.obstacleWidth;
        this.minDepthUnder = params.minDepthUnder;
        this.obstacleDepth = params.obstacleDepth;
        this.entryAngle = params.entryAngle;
        this.exitAngle = params.exitAngle;
        this.entryOffset = params.entryOffset;
        this.exitOffset = params.exitOffset;
        this.maxPitchChange = params.maxPitchChange;
        this.bendRadius = params.bendRadius;
        this.productDiameter = params.productDiameter;
        this.soilType = params.soilType;
        this.entryElevation = params.entryElevation;
        this.exitElevation = params.exitElevation;
        this.autoCenter = params.autoCenter;
        this.obstacleOffset = params.obstacleOffset;
    }

    degToPitch(deg) { return Math.tan(deg * Math.PI / 180) * 100; }
    pitchToDeg(pitch) { return Math.atan(pitch / 100) * 180 / Math.PI; }

    rodAdvance(pitchPercent) {
        const angleRad = Math.atan(pitchPercent / 100);
        return {
            horiz: this.rodLength * Math.cos(angleRad),
            vert: this.rodLength * Math.sin(angleRad)
        };
    }

    getEffectiveMaxPitchChange() {
        const maxAngleChangeRad = this.rodLength / this.bendRadius;
        const maxAngleChangeDeg = maxAngleChangeRad * 180 / Math.PI;
        return Math.min(this.maxPitchChange, maxAngleChangeDeg * 1.745);
    }

    generateTransition(startPitch, endPitch, deltaPitch) {
        const pitches = [];
        let current = startPitch;
        const direction = endPitch > startPitch ? 1 : -1;
        if (Math.abs(endPitch - startPitch) < 0.001) return [];
        while (true) {
            const next = current + direction * deltaPitch;
            if (direction > 0 && next >= endPitch) { pitches.push(endPitch); break; }
            else if (direction < 0 && next <= endPitch) { pitches.push(endPitch); break; }
            else { pitches.push(next); current = next; }
        }
        return pitches;
    }

    simulateRods(pitches) {
        let totalHoriz = 0, totalDepth = 0;
        pitches.forEach(p => {
            const adv = this.rodAdvance(p);
            totalHoriz += adv.horiz;
            totalDepth += adv.vert;
        });
        return { totalHoriz, totalDepth };
    }

    buildGroundProfile(obstacleStart, obstacleEnd, totalHorizSpan) {
        const depth = this.obstacleDepth;
        const rampLen = Math.min(2, this.obstacleWidth * 0.15);
        const endX = Math.max(totalHorizSpan * 1.1, obstacleEnd + rampLen + 1);

        // Elevation: entry is at y=0, exit ground is at y = entryElevation - exitElevation
        // positive elevDiff means exit is lower → ground slopes down → y increases
        const elevDiff = this.entryElevation - this.exitElevation;

        // Helper: base ground level (linear slope) at a given x
        const baseY = (x) => (endX > 0) ? (elevDiff * x / endX) : 0;

        const points = [];
        points.push({ x: 0, y: baseY(0) }); // entry ground = 0

        // Before obstacle ramp
        const rampStartX = obstacleStart - rampLen;
        if (rampStartX > 0.1) {
            points.push({ x: rampStartX, y: baseY(rampStartX) });
        }

        // Obstacle edges: ground level at obstacle = base slope + obstacle depth
        points.push({ x: obstacleStart, y: baseY(obstacleStart) + depth });
        points.push({ x: obstacleEnd, y: baseY(obstacleEnd) + depth });

        // After obstacle ramp
        const rampEndX = obstacleEnd + rampLen;
        if (rampEndX < endX) {
            points.push({ x: rampEndX, y: baseY(rampEndX) });
        }

        // End of profile
        points.push({ x: endX, y: baseY(endX) });

        return points;
    }

    getGroundY(groundProfile, x) {
        for (let i = 0; i < groundProfile.length - 1; i++) {
            const p1 = groundProfile[i], p2 = groundProfile[i + 1];
            if (x >= p1.x && x <= p2.x) {
                if (p2.x === p1.x) return p1.y;
                const t = (x - p1.x) / (p2.x - p1.x);
                return p1.y + t * (p2.y - p1.y);
            }
        }
        return 0;
    }

    design() {
        const notes = [];
        const maxDeltaPitch = this.getEffectiveMaxPitchChange();

        const obstacleBase = Math.max(this.obstacleDepth, 0);
        const targetDepth = obstacleBase + this.minDepthUnder;

        const entryPitch = this.degToPitch(this.entryAngle);
        const exitPitch = -this.degToPitch(this.exitAngle);
        const elevDiff = this.entryElevation - this.exitElevation;

        // ===== Transition curves =====
        const descendPitches = this.generateTransition(entryPitch, 0, maxDeltaPitch);
        const descendSim = this.simulateRods(descendPitches);

        const ascendPitches = this.generateTransition(0, exitPitch, maxDeltaPitch);
        const ascendSim = this.simulateRods(ascendPitches);

        // ===== Entry side: how many rods at constant pitch + transition =====
        const depthFromEntry = targetDepth - descendSim.totalDepth;
        let entryRodCount = 0;
        if (depthFromEntry > 0) {
            const advEntry = this.rodAdvance(entryPitch);
            entryRodCount = Math.ceil(depthFromEntry / advEntry.vert);
        }
        const entryHoriz = entryRodCount * this.rodAdvance(entryPitch).horiz;
        const entryPhaseHoriz = entryHoriz + descendSim.totalHoriz; // total horiz needed for entry side

        // ===== Exit side =====
        const exitSideTargetDepth = targetDepth - elevDiff;
        const depthFromExit = exitSideTargetDepth - Math.abs(ascendSim.totalDepth);
        let exitRodCount = 0;
        if (depthFromExit > 0) {
            const advExit = this.rodAdvance(exitPitch);
            exitRodCount = Math.ceil(depthFromExit / Math.abs(advExit.vert));
        }
        const exitHoriz = exitRodCount * this.rodAdvance(exitPitch).horiz;
        const exitPhaseHoriz = ascendSim.totalHoriz + exitHoriz;

        // ===== Obstacle positioning =====
        // The entry phase must complete BEFORE the obstacle starts.
        // So: obstacleStart >= entryPhaseHoriz
        // If user's offset is too small, we expand it.

        let actualEntryOffset, actualExitOffset;

        if (this.autoCenter) {
            actualEntryOffset = Math.max(this.entryOffset, entryPhaseHoriz);
            actualExitOffset = Math.max(this.exitOffset, exitPhaseHoriz);

            if (actualEntryOffset > this.entryOffset) {
                notes.push({ type: 'warning', text: `Entry offset auto-increased from ${this.entryOffset}m to ${actualEntryOffset.toFixed(1)}m to fit descent before obstacle.` });
            }
            if (actualExitOffset > this.exitOffset) {
                notes.push({ type: 'warning', text: `Exit offset auto-increased from ${this.exitOffset}m to ${actualExitOffset.toFixed(1)}m to fit ascent after obstacle.` });
            }
        } else {
            // Manual offset
            actualEntryOffset = Math.max(this.obstacleOffset, entryPhaseHoriz);
            actualExitOffset = Math.max(this.exitOffset, exitPhaseHoriz);

            if (actualEntryOffset > this.obstacleOffset) {
                notes.push({ type: 'warning', text: `Obstacle offset auto-increased from ${this.obstacleOffset}m to ${actualEntryOffset.toFixed(1)}m to fit descent.` });
            }
        }

        const obstacleStart = actualEntryOffset;
        const obstacleEnd = obstacleStart + this.obstacleWidth;
        const totalHorizSpan = obstacleEnd + actualExitOffset;

        // ===== Level section =====
        // Level rods fill from end of descent to start of ascent, covering the obstacle.
        // The descent ends at entryPhaseHoriz. The obstacle starts at obstacleStart.
        // Gap before obstacle = obstacleStart - entryPhaseHoriz (extra level rods before obstacle if offset is larger)
        // Obstacle zone level = obstacleWidth
        // Gap after obstacle = actualExitOffset - exitPhaseHoriz
        const levelHoriz = totalHorizSpan - entryPhaseHoriz - exitPhaseHoriz;
        let levelRodCount = 0;
        if (levelHoriz > 0) {
            levelRodCount = Math.max(0, Math.round(levelHoriz / this.rodLength));
        }

        // Build ground profile
        const groundProfile = this.buildGroundProfile(obstacleStart, obstacleEnd, totalHorizSpan);

        // ===== BUILD ROD-BY-ROD =====
        let allRods = [];
        let currentDepth = 0, cumHoriz = 0, cumBoreLength = 0, rodNum = 0;

        const addRod = (pitch, zone) => {
            rodNum++;
            const adv = this.rodAdvance(pitch);
            cumHoriz += adv.horiz;
            currentDepth += adv.vert;
            cumBoreLength += this.rodLength;
            const groundY = this.getGroundY(groundProfile, cumHoriz);
            const cover = currentDepth - groundY;

            allRods.push({
                rod: rodNum,
                pitch: Math.round(pitch * 100) / 100,
                pitchDeg: Math.round(this.pitchToDeg(Math.abs(pitch)) * 100) / 100,
                pitchDegSigned: pitch >= 0
                    ? Math.round(this.pitchToDeg(pitch) * 100) / 100
                    : -Math.round(this.pitchToDeg(Math.abs(pitch)) * 100) / 100,
                rodLength: this.rodLength,
                horizAdvance: Math.round(adv.horiz * 1000) / 1000,
                vertChange: Math.round(adv.vert * 1000) / 1000,
                cumHoriz: Math.round(cumHoriz * 1000) / 1000,
                depth: Math.round(currentDepth * 1000) / 1000,
                cumBoreLength: Math.round(cumBoreLength * 1000) / 1000,
                groundLevel: Math.round(groundY * 1000) / 1000,
                cover: Math.round(cover * 1000) / 1000,
                zone: zone
            });
        };

        for (let i = 0; i < entryRodCount; i++) addRod(entryPitch, 'Descend');
        descendPitches.forEach(p => addRod(p, 'Descend'));
        for (let i = 0; i < levelRodCount; i++) addRod(0, 'Level');
        ascendPitches.forEach(p => addRod(p, 'Ascend'));
        for (let i = 0; i < exitRodCount; i++) addRod(exitPitch, 'Ascend');

        // Safety: ensure bore returns to surface
        let safetyCounter = 0;
        while (currentDepth > 0.05 && safetyCounter < 100) {
            addRod(exitPitch, 'Ascend');
            safetyCounter++;
        }

        // Re-label: first rod = Entry, last rod = Exit
        if (allRods.length > 0) {
            allRods[0].zone = 'Entry';
        }
        if (allRods.length > 1) {
            allRods[allRods.length - 1].zone = 'Exit';
        }

        // ===== RESULTS =====
        const maxDepthVal = Math.max(...allRods.map(r => r.depth));

        // Min cover specifically under obstacle
        const obstacleRods = allRods.filter(r =>
            r.cumHoriz >= obstacleStart && r.cumHoriz <= obstacleEnd
        );
        let actualMinCover = Infinity;
        if (obstacleRods.length > 0) {
            actualMinCover = Math.min(...obstacleRods.map(r => r.cover));
        } else {
            // No rods directly under obstacle — estimate
            actualMinCover = targetDepth - obstacleBase;
        }
        if (actualMinCover === Infinity) actualMinCover = 0;

        const profile = [{ x: 0, y: 0, rod: 0 }];
        allRods.forEach(r => profile.push({ x: r.cumHoriz, y: r.depth, rod: r.rod }));

        // Notes
        if (actualMinCover >= this.minDepthUnder) {
            notes.push({ type: 'success', text: `Min cover under obstacle: ${actualMinCover.toFixed(2)}m ≥ required ${this.minDepthUnder}m ✓` });
        } else {
            notes.push({ type: 'error', text: `Cover under obstacle: ${actualMinCover.toFixed(2)}m < required ${this.minDepthUnder}m! Increase angles or offsets.` });
        }

        if (this.obstacleDepth > 0) {
            notes.push({ type: 'info', text: `Obstacle: ${this.obstacleDepth.toFixed(1)}m below ground (river bed/trench). Target bore depth: ${targetDepth.toFixed(1)}m.` });
        } else if (this.obstacleDepth < 0) {
            notes.push({ type: 'info', text: `Obstacle: ${Math.abs(this.obstacleDepth).toFixed(1)}m above ground (bridge/overpass). Target bore depth: ${targetDepth.toFixed(1)}m.` });
        } else {
            notes.push({ type: 'info', text: `Obstacle at ground level. Target bore depth: ${targetDepth.toFixed(1)}m.` });
        }

        notes.push({ type: 'info', text: `Pitch change: ${maxDeltaPitch.toFixed(2)}%/rod (bend radius: ${this.bendRadius}m)` });
        notes.push({ type: 'info', text: `Entry: ${entryPitch.toFixed(1)}% (${this.entryAngle}°) → Level 0% → Exit: ${Math.abs(exitPitch).toFixed(1)}% (${this.exitAngle}°)` });
        notes.push({ type: 'info', text: `Product: Ø${this.productDiameter}mm | Rod: Ø${this.rodDiameter}mm × ${this.rodLength}m | Soil: ${this.soilType}` });

        if (levelRodCount > 0) {
            notes.push({ type: 'success', text: `Straight/level section: ${levelRodCount} rod(s) = ${(levelRodCount * this.rodLength).toFixed(1)}m at 0% pitch.` });
        }
        if (this.entryElevation !== this.exitElevation) {
            notes.push({ type: 'info', text: `Elevation diff: ${elevDiff.toFixed(2)}m` });
        }

        const summary = {
            totalBoreLength: cumBoreLength,
            horizontalSpan: cumHoriz,
            maxDepth: maxDepthVal,
            totalRods: rodNum,
            minCover: actualMinCover,
            entryAngleActual: this.entryAngle,
            exitAngleActual: this.exitAngle,
            targetDepth,
            obstacleStart, obstacleEnd,
            obstacleDepth: this.obstacleDepth,
            entryElevation: this.entryElevation,
            exitElevation: this.exitElevation,
            levelRodCount,
            actualEntryOffset: actualEntryOffset,
            actualExitOffset: actualExitOffset
        };

        return { summary, rods: allRods, profile, groundProfile, notes };
    }
}

window.BoreEngine = BoreEngine;
