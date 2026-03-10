/**
 * HDD Bore Profile Chart Renderer
 * =================================
 * Renders the bore profile and pitch chart using HTML5 Canvas.
 * Ground profile includes obstacle as part of the terrain.
 * 
 * Bulletproof rendering strategy:
 * 1. Canvas CSS fills parent at 100% width/height
 * 2. _measure() reads parent's getBoundingClientRect for real pixel sizes
 * 3. setData() uses multiple retry attempts (rAF + timeouts) to handle
 *    cases where the results section was just made visible
 * 4. ResizeObserver re-renders on container size changes
 */

class BoreChartRenderer {
    constructor(canvasId) {
        this.canvas = document.getElementById(canvasId);
        if (!this.canvas) {
            console.error('BoreChartRenderer: canvas not found:', canvasId);
            return;
        }
        this.ctx = this.canvas.getContext('2d');
        this.data = null;
        this.viewMode = 'profile';
        this.padding = { top: 40, right: 40, bottom: 50, left: 65 };
        this.width = 0;
        this.height = 0;
        this._retryTimer = null;

        // ResizeObserver for reliable container size changes
        if (typeof ResizeObserver !== 'undefined') {
            this._resizeObserver = new ResizeObserver(() => {
                if (this.data && this._measure()) {
                    this.render();
                }
            });
            const parent = this.canvas.parentElement;
            if (parent) this._resizeObserver.observe(parent);
        }

        // Fallback: window resize
        window.addEventListener('resize', () => {
            if (this.data && this._measure()) {
                this.render();
            }
        });
    }

    /**
     * Measure the canvas container and configure canvas buffer + display size.
     * Returns true if container has real (>0) dimensions.
     */
    _measure() {
        const parent = this.canvas.parentElement;
        if (!parent) return false;

        // Use getBoundingClientRect for the most accurate reading
        const rect = parent.getBoundingClientRect();
        let w = Math.floor(rect.width);
        let h = Math.floor(rect.height);

        // If still zero, try clientWidth/offsetWidth
        if (w <= 0) w = parent.clientWidth || parent.offsetWidth || 0;
        if (h <= 0) h = parent.clientHeight || parent.offsetHeight || 0;

        if (w <= 0 || h <= 0) return false;

        this.width = w;
        this.height = h;

        const dpr = window.devicePixelRatio || 1;
        this.canvas.width = w * dpr;
        this.canvas.height = h * dpr;
        // Don't set style.width/height — CSS handles display sizing (100% of parent)
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        return true;
    }

    /** Backward compatibility — app.js may call this */
    setupHiDPI() {
        this._measure();
    }

    /**
     * Accept new data and render with retry logic.
     * The results section may have just been toggled to display:block,
     * so layout may not be ready immediately.
     */
    setData(result) {
        this.data = result;

        // Clear any pending retry chain
        if (this._retryTimer) {
            clearTimeout(this._retryTimer);
            this._retryTimer = null;
        }

        this._attemptRender(0);
    }

    /**
     * Try to measure and render. If container has zero size, schedule retries.
     * Retry at: 0ms (immediate), then 16ms (rAF), 50ms, 100ms, 200ms, 500ms
     */
    _attemptRender(attempt) {
        const maxAttempts = 6;
        const delays = [0, 16, 50, 100, 200, 500];

        if (this._measure()) {
            this.render();
            return; // Success!
        }

        if (attempt < maxAttempts) {
            const delay = delays[attempt] || 500;
            this._retryTimer = setTimeout(() => {
                this._attemptRender(attempt + 1);
            }, delay);
        } else {
            // Last resort: force fallback dimensions and render anyway
            console.warn('BoreChartRenderer: using fallback dimensions 800x400');
            this.width = 800;
            this.height = 400;
            const dpr = window.devicePixelRatio || 1;
            this.canvas.width = 800 * dpr;
            this.canvas.height = 400 * dpr;
            this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            this.render();
        }
    }

    setView(mode) {
        this.viewMode = mode;
        if (this.data) {
            this._measure();
            this.render();
        }
    }

    render() {
        if (!this.data) return;
        if (this.width <= 0 || this.height <= 0) return;
        if (this.viewMode === 'profile') {
            this.renderProfile();
        } else {
            this.renderPitchChart();
        }
    }

    // ==================== BORE PROFILE VIEW ====================
    renderProfile() {
        const ctx = this.ctx;
        const { profile, summary, rods, groundProfile } = this.data;
        const p = this.padding;

        ctx.clearRect(0, 0, this.width, this.height);

        if (!profile || profile.length < 2 || !groundProfile || groundProfile.length < 2) return;

        const allXValues = [
            ...profile.map(pt => pt.x),
            ...groundProfile.map(gp => gp.x)
        ];
        const allYValues = [
            ...profile.map(pt => pt.y),
            ...groundProfile.map(gp => gp.y)
        ];

        const xMin = 0;
        const xMax = Math.max(...allXValues) * 1.02 || 1;

        let yMinData = Math.min(0, ...allYValues);
        let yMaxData = Math.max(0, ...allYValues);
        const yRange = yMaxData - yMinData || 1;
        const yMin = yMinData - yRange * 0.08;
        const yMax = yMaxData + yRange * 0.15;

        const plotW = this.width - p.left - p.right;
        const plotH = this.height - p.top - p.bottom;

        if (plotW <= 0 || plotH <= 0) return;

        const scaleX = (val) => p.left + (val - xMin) / (xMax - xMin) * plotW;
        const scaleY = (val) => p.top + (val - yMin) / (yMax - yMin) * plotH;

        // ---- Grid ----
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 0.5;
        ctx.font = '11px Inter, sans-serif';
        ctx.fillStyle = '#94a3b8';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';

        const ySteps = this.niceSteps(yMin, yMax, 6);
        ySteps.forEach(val => {
            const y = scaleY(val);
            ctx.beginPath();
            ctx.moveTo(p.left, y);
            ctx.lineTo(this.width - p.right, y);
            ctx.stroke();
            ctx.fillText(val.toFixed(1) + 'm', p.left - 8, y);
        });

        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const xSteps = this.niceSteps(xMin, xMax, 8);
        xSteps.forEach(val => {
            const x = scaleX(val);
            ctx.beginPath();
            ctx.moveTo(x, p.top);
            ctx.lineTo(x, this.height - p.bottom);
            ctx.stroke();
            ctx.fillText(val.toFixed(0) + 'm', x, this.height - p.bottom + 6);
        });

        // ---- Axis Labels ----
        ctx.fillStyle = '#64748b';
        ctx.font = '12px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Horizontal Distance (m)', this.width / 2, this.height - 8);

        ctx.save();
        ctx.translate(14, this.height / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.fillText('Depth (m)', 0, 0);
        ctx.restore();

        // ---- Ground Profile ----
        ctx.beginPath();
        ctx.moveTo(scaleX(groundProfile[0].x), scaleY(yMin));
        groundProfile.forEach(gp => {
            ctx.lineTo(scaleX(gp.x), scaleY(gp.y));
        });
        ctx.lineTo(scaleX(groundProfile[groundProfile.length - 1].x), scaleY(yMin));
        ctx.closePath();

        const groundGrad = ctx.createLinearGradient(0, scaleY(yMin), 0, scaleY(0));
        groundGrad.addColorStop(0, 'rgba(101,163,13,0.06)');
        groundGrad.addColorStop(1, 'rgba(101,163,13,0.02)');
        ctx.fillStyle = groundGrad;
        ctx.fill();

        // Draw ground line
        ctx.strokeStyle = '#65a30d';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([]);
        ctx.beginPath();
        groundProfile.forEach((gp, i) => {
            const sx = scaleX(gp.x);
            const sy = scaleY(gp.y);
            if (i === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
        });
        ctx.stroke();

        // ---- Obstacle Zone Highlight ----
        const obsX1 = scaleX(summary.obstacleStart);
        const obsX2 = scaleX(summary.obstacleEnd);
        const obsDepth = summary.obstacleDepth;

        if (obsDepth > 0) {
            const obsY0 = scaleY(0);
            const obsYD = scaleY(obsDepth);
            ctx.fillStyle = 'rgba(59, 130, 246, 0.10)';
            ctx.fillRect(obsX1, obsY0, obsX2 - obsX1, obsYD - obsY0);
            ctx.strokeStyle = 'rgba(59, 130, 246, 0.4)';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([4, 4]);
            ctx.strokeRect(obsX1, obsY0, obsX2 - obsX1, obsYD - obsY0);
            ctx.setLineDash([]);
        } else if (obsDepth < 0) {
            const obsY0 = scaleY(0);
            const obsYU = scaleY(obsDepth);
            ctx.fillStyle = 'rgba(239, 68, 68, 0.10)';
            ctx.fillRect(obsX1, obsYU, obsX2 - obsX1, obsY0 - obsYU);
            ctx.strokeStyle = 'rgba(239, 68, 68, 0.4)';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([4, 4]);
            ctx.strokeRect(obsX1, obsYU, obsX2 - obsX1, obsY0 - obsYU);
            ctx.setLineDash([]);
        } else {
            ctx.strokeStyle = 'rgba(239, 68, 68, 0.4)';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(obsX1, scaleY(yMin));
            ctx.lineTo(obsX1, scaleY(yMax));
            ctx.moveTo(obsX2, scaleY(yMin));
            ctx.lineTo(obsX2, scaleY(yMax));
            ctx.stroke();
            ctx.setLineDash([]);
        }

        // Obstacle label
        ctx.fillStyle = obsDepth >= 0 ? '#2563eb' : '#dc2626';
        ctx.font = 'bold 11px Inter, sans-serif';
        ctx.textAlign = 'center';
        const labelY = obsDepth !== 0
            ? scaleY(obsDepth / 2)
            : scaleY(0) - 14;
        ctx.fillText(this.getObstacleLabel(), (obsX1 + obsX2) / 2, labelY);

        if (obsDepth !== 0) {
            ctx.font = '10px JetBrains Mono, monospace';
            ctx.fillStyle = '#64748b';
            const depthLabel = obsDepth > 0
                ? `${obsDepth.toFixed(1)}m deep`
                : `${Math.abs(obsDepth).toFixed(1)}m above`;
            ctx.fillText(depthLabel, (obsX1 + obsX2) / 2, labelY + 14);
        }

        // ---- Min Cover Line ----
        const obstacleBase = Math.max(obsDepth, 0);
        const coverLineY = obstacleBase + summary.minCover;
        const coverScreenY = scaleY(coverLineY);
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(obsX1, coverScreenY);
        ctx.lineTo(obsX2, coverScreenY);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.font = '9px Inter, sans-serif';
        ctx.fillStyle = '#d97706';
        ctx.textAlign = 'left';
        ctx.fillText(`Min cover: ${summary.minCover.toFixed(1)}m`, obsX2 + 4, coverScreenY + 3);

        // ---- Bore Path ----
        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 3;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.setLineDash([]);
        ctx.beginPath();
        profile.forEach((pt, i) => {
            const sx = scaleX(pt.x);
            const sy = scaleY(pt.y);
            if (i === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
        });
        ctx.stroke();

        // ---- Rod Points ----
        profile.forEach((pt, i) => {
            if (i === 0) return;
            ctx.fillStyle = '#2563eb';
            ctx.beginPath();
            ctx.arc(scaleX(pt.x), scaleY(pt.y), 3, 0, Math.PI * 2);
            ctx.fill();
        });

        // ---- Entry / Exit markers ----
        this.drawMarker(ctx, scaleX(profile[0].x), scaleY(profile[0].y), '#2563eb', 'ENTRY');
        const exitPt = profile[profile.length - 1];
        this.drawMarker(ctx, scaleX(exitPt.x), scaleY(exitPt.y), '#8b5cf6', 'EXIT');

        // ---- Deepest point ----
        const deepestRod = rods.reduce((max, r) => r.depth > max.depth ? r : max, rods[0]);
        const deepPt = profile.find(pp => pp.rod === deepestRod.rod);
        if (deepPt) {
            const dx = scaleX(deepPt.x);
            const dy = scaleY(deepPt.y);
            ctx.fillStyle = '#ea580c';
            ctx.beginPath();
            ctx.arc(dx, dy, 5, 0, Math.PI * 2);
            ctx.fill();
            ctx.font = 'bold 10px Inter, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(`Max: ${deepestRod.depth.toFixed(2)}m`, dx, dy + 16);
        }

        // ---- Title ----
        ctx.fillStyle = '#1e293b';
        ctx.font = 'bold 13px Inter, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('Bore Profile — Cross Section', p.left, p.top - 14);
    }

    // ==================== PITCH CHART VIEW ====================
    renderPitchChart() {
        const ctx = this.ctx;
        const { rods } = this.data;
        const p = this.padding;

        ctx.clearRect(0, 0, this.width, this.height);

        if (!rods || rods.length === 0) return;

        const plotW = this.width - p.left - p.right;
        const plotH = this.height - p.top - p.bottom;

        if (plotW <= 0 || plotH <= 0) return;

        const pitchValues = rods.map(r => r.pitch);
        const xMax = rods.length + 1;
        const yMinVal = Math.min(0, ...pitchValues);
        const yMaxVal = Math.max(0, ...pitchValues);
        const yPad = (yMaxVal - yMinVal) * 0.15 || 1;
        const yMin = yMinVal - yPad;
        const yMax = yMaxVal + yPad;

        const scaleX = (val) => p.left + (val / xMax) * plotW;
        const scaleY = (val) => p.top + plotH - ((val - yMin) / (yMax - yMin)) * plotH;

        // Grid
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 0.5;
        ctx.font = '11px Inter, sans-serif';
        ctx.fillStyle = '#94a3b8';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';

        this.niceSteps(yMin, yMax, 8).forEach(val => {
            const y = scaleY(val);
            ctx.beginPath();
            ctx.moveTo(p.left, y);
            ctx.lineTo(this.width - p.right, y);
            ctx.stroke();
            ctx.fillText(val.toFixed(1) + '%', p.left - 8, y);
        });

        // Zero line
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1;
        const zeroY = scaleY(0);
        ctx.beginPath();
        ctx.moveTo(p.left, zeroY);
        ctx.lineTo(this.width - p.right, zeroY);
        ctx.stroke();

        // Bars
        const barWidth = Math.max(4, (plotW / xMax) * 0.6);
        const zoneColors = {
            Entry: '#2563eb', Descend: '#f59e0b', Level: '#10b981',
            Ascend: '#8b5cf6', Exit: '#ec4899'
        };

        rods.forEach((r, i) => {
            const x = scaleX(i + 1);
            const y = scaleY(r.pitch);
            ctx.fillStyle = zoneColors[r.zone] || '#64748b';
            if (r.pitch >= 0) {
                ctx.fillRect(x - barWidth / 2, zeroY, barWidth, y - zeroY);
            } else {
                ctx.fillRect(x - barWidth / 2, y, barWidth, zeroY - y);
            }
        });

        // X-axis labels
        ctx.fillStyle = '#94a3b8';
        ctx.font = '10px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const labelEvery = Math.max(1, Math.floor(rods.length / 20));
        rods.forEach((r, i) => {
            if ((i + 1) % labelEvery === 0 || i === 0 || i === rods.length - 1) {
                ctx.fillText(r.rod, scaleX(i + 1), this.height - p.bottom + 6);
            }
        });

        ctx.fillStyle = '#64748b';
        ctx.font = '12px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Rod Number', this.width / 2, this.height - 8);

        ctx.save();
        ctx.translate(14, this.height / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.fillText('Pitch (%)', 0, 0);
        ctx.restore();

        ctx.fillStyle = '#1e293b';
        ctx.font = 'bold 13px Inter, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('Rod Pitch Chart — Pitch % per Rod', p.left, p.top - 14);
    }

    // ==================== HELPERS ====================
    drawMarker(ctx, x, y, color, label) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'white';
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = color;
        ctx.font = 'bold 10px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(label, x, y - 12);
    }

    getObstacleLabel() {
        const typeEl = document.getElementById('obstacleType');
        if (typeEl) return typeEl.options[typeEl.selectedIndex].text;
        return 'Obstacle';
    }

    niceSteps(min, max, targetCount) {
        const range = max - min;
        if (range === 0) return [min];
        const rough = range / targetCount;
        const mag = Math.pow(10, Math.floor(Math.log10(rough)));
        const res = rough / mag;
        let nice;
        if (res <= 1.5) nice = 1;
        else if (res <= 3) nice = 2;
        else if (res <= 7) nice = 5;
        else nice = 10;
        const step = nice * mag;
        const steps = [];
        let val = Math.ceil(min / step) * step;
        while (val <= max) {
            steps.push(Math.round(val * 1000) / 1000);
            val += step;
        }
        return steps;
    }
}

window.BoreChartRenderer = BoreChartRenderer;
