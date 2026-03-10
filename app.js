/**
 * HDD Bore Planner Pro — Main Application
 * =========================================
 */

let chartRenderer = null;
let currentResult = null;

// Initialize on load
document.addEventListener('DOMContentLoaded', () => {
    chartRenderer = new BoreChartRenderer('boreProfileCanvas');

    // Add input event listeners for real-time validation
    document.querySelectorAll('.param-field input[type="number"], .param-field select').forEach(el => {
        el.addEventListener('change', validateInput);
    });

    // Initialize auto-center toggle state
    toggleAutoCenter();
});

/**
 * Toggle auto-center obstacle on/off
 */
function toggleAutoCenter() {
    const checked = document.getElementById('autoCenter').checked;
    const offsetField = document.getElementById('obstacleOffsetField');
    if (checked) {
        offsetField.style.display = 'none';
    } else {
        offsetField.style.display = '';
    }
}

/**
 * Collect all input parameters
 */
function getParams() {
    const autoCenter = document.getElementById('autoCenter').checked;
    return {
        rodLength: parseFloat(document.getElementById('rodLength').value) || 3,
        rodDiameter: parseFloat(document.getElementById('rodDiameter').value) || 60,
        obstacleType: document.getElementById('obstacleType').value,
        obstacleWidth: parseFloat(document.getElementById('obstacleWidth').value) || 20,
        minDepthUnder: parseFloat(document.getElementById('minDepthUnder').value) || 3,
        obstacleDepth: parseFloat(document.getElementById('obstacleDepth').value),
        entryAngle: parseFloat(document.getElementById('entryAngle').value) || 12,
        exitAngle: parseFloat(document.getElementById('exitAngle').value) || 10,
        entryOffset: parseFloat(document.getElementById('entryOffset').value) || 10,
        exitOffset: parseFloat(document.getElementById('exitOffset').value) || 10,
        maxPitchChange: parseFloat(document.getElementById('maxPitchChange').value) || 3,
        bendRadius: parseFloat(document.getElementById('bendRadius').value) || 40,
        productDiameter: parseFloat(document.getElementById('productDiameter').value) || 110,
        soilType: document.getElementById('soilType').value,
        entryElevation: parseFloat(document.getElementById('entryElevation').value) || 0,
        exitElevation: parseFloat(document.getElementById('exitElevation').value) || 0,
        autoCenter: autoCenter,
        obstacleOffset: autoCenter ? 0 : (parseFloat(document.getElementById('obstacleOffset').value) || 10)
    };
}

/**
 * Validate inputs
 */
function validateInput() {
    const el = this || event.target;
    const val = parseFloat(el.value);
    const min = parseFloat(el.min);
    const max = parseFloat(el.max);

    if (el.type === 'number') {
        el.style.borderColor = '';
        if (isNaN(val) || val < min || val > max) {
            el.style.borderColor = '#ef4444';
        }
    }
}

/**
 * Main calculation trigger
 */
function calculateBore() {
    const params = getParams();

    // Validate critical params
    if (params.obstacleWidth <= 0 || params.rodLength <= 0) {
        alert('Please enter valid positive values for obstacle width and rod length.');
        return;
    }

    if (params.entryAngle <= 0 || params.exitAngle <= 0) {
        alert('Entry and exit angles must be positive.');
        return;
    }

    if (isNaN(params.obstacleDepth)) {
        alert('Please enter a valid obstacle depth (positive = below ground, negative = above ground).');
        return;
    }

    // Run the bore engine
    const engine = new BoreEngine(params);
    const result = engine.design();
    currentResult = result;

    // Display results
    displaySummary(result.summary);
    displayRodTable(result.rods);
    displayNotes(result.notes);

    // Show results section FIRST so canvas container gets real dimensions
    const resultsSection = document.getElementById('resultsSection');
    resultsSection.style.display = 'block';

    // Force layout reflow before measuring canvas
    void resultsSection.offsetHeight;

    // Render chart — setData() has built-in retry logic for late layout
    chartRenderer.setData(result);

    // Scroll to results
    setTimeout(() => {
        resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 150);
}

/**
 * Display summary cards
 */
function displaySummary(summary) {
    document.getElementById('totalLength').textContent = summary.totalBoreLength.toFixed(1);
    document.getElementById('horizontalSpan').textContent = summary.horizontalSpan.toFixed(1);
    document.getElementById('maxDepth').textContent = summary.maxDepth.toFixed(2);
    document.getElementById('totalRods').textContent = summary.totalRods;
    document.getElementById('minCover').textContent = summary.minCover.toFixed(2);
    document.getElementById('entryAngleResult').textContent =
        summary.entryAngleActual.toFixed(1) + ' / ' + summary.exitAngleActual.toFixed(1);
}

/**
 * Display rod-by-rod table
 */
function displayRodTable(rods) {
    const tbody = document.getElementById('rodTableBody');
    tbody.innerHTML = '';

    rods.forEach(r => {
        const zoneClass = r.zone.toLowerCase();
        const tr = document.createElement('tr');
        tr.className = `zone-${zoneClass}`;

        tr.innerHTML = `
            <td><strong>${r.rod}</strong></td>
            <td>${r.pitchDegSigned >= 0 ? '+' : ''}${r.pitchDegSigned.toFixed(2)}°</td>
            <td>${r.pitch >= 0 ? '+' : ''}${r.pitch.toFixed(2)}</td>
            <td>${r.rodLength.toFixed(1)}</td>
            <td>${r.horizAdvance.toFixed(3)}</td>
            <td>${r.vertChange >= 0 ? '+' : ''}${r.vertChange.toFixed(3)}</td>
            <td>${r.cumHoriz.toFixed(2)}</td>
            <td>${r.depth.toFixed(3)}</td>
            <td>${r.cumBoreLength.toFixed(1)}</td>
            <td><span class="zone-badge ${zoneClass}">${r.zone}</span></td>
        `;
        tbody.appendChild(tr);
    });
}

/**
 * Display design notes and warnings
 */
function displayNotes(notes) {
    const container = document.getElementById('designNotes');
    container.innerHTML = '';

    const iconMap = {
        success: 'fa-check-circle',
        info: 'fa-info-circle',
        warning: 'fa-exclamation-triangle',
        error: 'fa-times-circle'
    };

    notes.forEach(note => {
        const div = document.createElement('div');
        div.className = `note-item ${note.type}`;
        div.innerHTML = `<i class="fas ${iconMap[note.type] || 'fa-info-circle'}"></i><span>${note.text}</span>`;
        container.appendChild(div);
    });

    // Add general notes
    const generalNotes = [
        { type: 'info', text: 'Positive pitch = downward (drilling into ground). Negative pitch = upward (exiting ground).' },
        { type: 'info', text: 'Obstacle depth: positive = below ground (river bed, trench). Negative = above ground (bridge, overpass).' },
        { type: 'warning', text: 'This tool is for planning purposes only. Always verify the bore plan with a licensed engineer and perform site-specific geotechnical assessments.' }
    ];

    generalNotes.forEach(note => {
        const div = document.createElement('div');
        div.className = `note-item ${note.type}`;
        div.innerHTML = `<i class="fas ${iconMap[note.type]}"></i><span>${note.text}</span>`;
        container.appendChild(div);
    });
}

/**
 * Chart view toggle
 */
function setChartView(mode) {
    document.getElementById('btnProfile').classList.toggle('active', mode === 'profile');
    document.getElementById('btnPitch').classList.toggle('active', mode === 'pitch');
    if (chartRenderer) {
        chartRenderer.setView(mode);
    }
}

/**
 * Toggle panel collapse
 */
function togglePanel(panelId) {
    const panel = document.getElementById(panelId);
    panel.classList.toggle('collapsed');
}

/**
 * Export CSV
 */
function exportCSV() {
    if (!currentResult) return;

    const headers = ['Rod #', 'Pitch (°)', 'Pitch (%)', 'Rod Length (m)', 'Horiz Advance (m)',
        'Vert Change (m)', 'Cum Horizontal (m)', 'Depth (m)', 'Ground Level (m)', 'Cover (m)',
        'Cum Bore Length (m)', 'Zone'];

    let csv = headers.join(',') + '\n';

    currentResult.rods.forEach(r => {
        csv += [
            r.rod, r.pitchDegSigned.toFixed(2), r.pitch.toFixed(2), r.rodLength.toFixed(1),
            r.horizAdvance.toFixed(3), r.vertChange.toFixed(3), r.cumHoriz.toFixed(2),
            r.depth.toFixed(3), r.groundLevel.toFixed(3), r.cover.toFixed(3),
            r.cumBoreLength.toFixed(1), r.zone
        ].join(',') + '\n';
    });

    // Add summary
    csv += '\n\nBORE SUMMARY\n';
    csv += `Total Bore Length (m),${currentResult.summary.totalBoreLength.toFixed(1)}\n`;
    csv += `Horizontal Span (m),${currentResult.summary.horizontalSpan.toFixed(1)}\n`;
    csv += `Max Depth (m),${currentResult.summary.maxDepth.toFixed(2)}\n`;
    csv += `Total Rods,${currentResult.summary.totalRods}\n`;
    csv += `Min Cover Under Obstacle (m),${currentResult.summary.minCover.toFixed(2)}\n`;
    csv += `Entry Angle (°),${currentResult.summary.entryAngleActual.toFixed(1)}\n`;
    csv += `Exit Angle (°),${currentResult.summary.exitAngleActual.toFixed(1)}\n`;
    csv += `Obstacle Depth (m),${currentResult.summary.obstacleDepth}\n`;
    csv += `Level Rods,${currentResult.summary.levelRodCount}\n`;

    downloadFile('bore-plan.csv', csv, 'text/csv');
}

/**
 * Print / PDF export
 */
function exportPDF() {
    if (!currentResult) {
        alert('Please design a bore plan first.');
        return;
    }
    window.print();
}

/**
 * Reset all inputs and results
 */
function resetAll() {
    document.getElementById('rodLength').value = 3;
    document.getElementById('rodDiameter').value = 60;
    document.getElementById('obstacleType').value = 'road';
    document.getElementById('obstacleWidth').value = 20;
    document.getElementById('minDepthUnder').value = 3;
    document.getElementById('obstacleDepth').value = 2;
    document.getElementById('entryAngle').value = 12;
    document.getElementById('exitAngle').value = 10;
    document.getElementById('entryOffset').value = 10;
    document.getElementById('exitOffset').value = 10;
    document.getElementById('maxPitchChange').value = 3;
    document.getElementById('bendRadius').value = 40;
    document.getElementById('productDiameter').value = 110;
    document.getElementById('soilType').value = 'sand';
    document.getElementById('entryElevation').value = 0;
    document.getElementById('exitElevation').value = 0;
    document.getElementById('autoCenter').checked = true;
    document.getElementById('obstacleOffset').value = 10;
    toggleAutoCenter();

    // Hide results
    document.getElementById('resultsSection').style.display = 'none';
    currentResult = null;

    // Remove input error styles
    document.querySelectorAll('.param-field input').forEach(el => {
        el.style.borderColor = '';
    });

    window.scrollTo({ top: 0, behavior: 'smooth' });
}

/**
 * Utility: Download a file
 */
function downloadFile(filename, content, type) {
    const blob = new Blob([content], { type: type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}
