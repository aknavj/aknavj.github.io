const triangles = [
    { id: 'A', points: [[100, 80], [200, 80], [130, 180]] },
    { id: 'B', points: [[180, 130], [260, 190], [210, 220]] },
    { id: 'C', points: [[390, 130], [500, 120], [460, 240]] },
    { id: 'D', points: [[490, 220], [590, 210], [550, 290]] }
];

function bounds(items) {
    const points = items.flatMap(item => item.points);
    return {
        minX: Math.min(...points.map(point => point[0])),
        minY: Math.min(...points.map(point => point[1])),
        maxY: Math.max(...points.map(point => point[1]))
    };
}

const leaves = [
    { id: 'left', triangles: triangles.slice(0, 2) },
    { id: 'right', triangles: triangles.slice(2) }
];
leaves.forEach(leaf => { leaf.bounds = bounds(leaf.triangles); });
const rootBounds = bounds(triangles);

function intersectTriangle(triangle, height) {
    const crossings = [];
    triangle.points.forEach((start, index) => {
        const end = triangle.points[(index + 1) % 3];
        if (height < Math.min(start[1], end[1]) || height > Math.max(start[1], end[1])) return;
        if (start[1] === end[1]) {
            crossings.push(Math.min(start[0], end[0]));
        } else {
            crossings.push(start[0] + (height - start[1]) * (end[0] - start[0]) / (end[1] - start[1]));
        }
    });
    return crossings.length ? Math.min(...crossings) : Infinity;
}

export function getTraceState(steps) {
    const result = {
        boxTests: 0,
        triangleTests: 0,
        hit: null,
        nodes: { root: 'skipped', left: 'skipped', right: 'skipped' },
        tested: []
    };
    for (const step of steps) {
        if (step.kind === 'box') {
            result.boxTests++;
            result.nodes[step.id] = step.state;
        } else {
            result.triangleTests++;
            result.tested.push(step.id);
            if (step.state === 'hit') result.hit = { id: step.id, x: step.x };
        }
    }
    return result;
}

export function traceRay(height, useBVH = true) {
    if (!Number.isFinite(height)) throw new TypeError('Ray height must be finite.');
    const steps = [];
    let closest = Infinity;

    function testBox(id, box) {
        const misses = height < box.minY || height > box.maxY;
        const reason = misses ? 'miss' : box.minX > closest ? 'beyond-hit' : 'intersects';
        const state = reason === 'intersects' ? 'accepted' : 'rejected';
        steps.push({ kind: 'box', id, state, reason, minX: box.minX, closest });
        return state === 'accepted';
    }

    function testTriangle(triangle) {
        const x = intersectTriangle(triangle, height);
        const state = !Number.isFinite(x) ? 'miss' : x < closest ? 'hit' : 'farther';
        steps.push({ kind: 'triangle', id: triangle.id, state, x });
        if (state === 'hit') closest = x;
    }

    if (!useBVH) {
        triangles.forEach(testTriangle);
    } else if (testBox('root', rootBounds)) {
        // All rays travel right, so the left leaf is always visited first.
        leaves.forEach(leaf => {
            if (testBox(leaf.id, leaf.bounds)) leaf.triangles.forEach(testTriangle);
        });
    }
    return { ...getTraceState(steps), steps };
}

function describeStep(step) {
    if (step.kind === 'box') {
        const name = { root: 'Root box', left: 'Left leaf (A, B)', right: 'Right leaf (C, D)' }[step.id];
        if (step.reason === 'miss') return `${name}: ray misses the box; skip its triangles.`;
        if (step.reason === 'beyond-hit') {
            return `${name}: begins at x = ${step.minX}, beyond the closest hit at ` +
                `x = ${step.closest.toFixed(1)}; skip its triangles.`;
        }
        return `${name}: intersects the current ray interval; visit its contents.`;
    }
    if (step.state === 'miss') return `Triangle ${step.id}: ray misses.`;
    return `Triangle ${step.id}: hit at x = ${step.x.toFixed(1)}; ` +
        (step.state === 'hit' ? 'new closest hit.' : 'not closer than the existing hit.');
}

if (typeof document !== 'undefined') {
    const demo = document.getElementById('pt-bvh-demo');
    if (demo) {
        const height = demo.querySelector('#pt-ray-height');
        const useBVH = demo.querySelector('#pt-use-bvh');
        const output = demo.querySelector('#pt-ray-height-value');
        const status = demo.querySelector('.pt-bvh-status');
        const ray = demo.querySelector('.pt-bvh-ray');
        const beyond = demo.querySelector('.pt-bvh-beyond');
        const hit = demo.querySelector('.pt-bvh-hit');
        const stepButton = demo.querySelector('#pt-bvh-step');
        const finishButton = demo.querySelector('#pt-bvh-finish');
        const stepList = demo.querySelector('.pt-bvh-steps');
        const comparison = demo.querySelector('.pt-bvh-comparison');
        const presets = demo.querySelectorAll('[data-ray-height]');
        let trace;
        let visibleSteps;

        function render() {
            const y = Number(height.value);
            const shown = trace.steps.slice(0, visibleSteps);
            const result = getTraceState(shown);
            const complete = visibleSteps === trace.steps.length;
            const current = complete ? null : shown.at(-1);
            const end = result.hit ? result.hit.x : 650;
            output.value = String(y);
            ray.setAttribute('y1', y);
            ray.setAttribute('y2', y);
            ray.setAttribute('x2', end);
            beyond.setAttribute('y1', y);
            beyond.setAttribute('y2', y);
            beyond.setAttribute('x1', end);
            hit.setAttribute('cx', end);
            hit.setAttribute('cy', y);
            hit.style.display = result.hit ? '' : 'none';
            demo.querySelectorAll('[data-node]').forEach(box => {
                box.dataset.state = result.nodes[box.dataset.node];
                box.dataset.current = String(current?.kind === 'box' && current.id === box.dataset.node);
            });
            demo.querySelectorAll('[data-triangle]').forEach(triangle => {
                const id = triangle.dataset.triangle;
                triangle.dataset.state = result.hit?.id === id ? 'hit' :
                    result.tested.includes(id) ? 'tested' : 'skipped';
                triangle.dataset.current = String(current?.kind === 'triangle' && current.id === id);
            });
            status.textContent = `${useBVH.checked ? 'BVH' : 'All triangles'}, ` +
                `${complete ? 'complete' : `step ${visibleSteps} of ${trace.steps.length}`}: ` +
                `${result.boxTests} box tests, ` +
                `${result.triangleTests} triangle tests. ` +
                (result.hit ? `Closest hit${complete ? '' : ' so far'}: ${result.hit.id}.` :
                    complete ? 'No triangle hit.' : 'No triangle hit yet.');
            stepList.replaceChildren(...shown.map(step => {
                const item = document.createElement('li');
                item.textContent = describeStep(step);
                return item;
            }));
            stepList.hidden = shown.length === 0;
            stepButton.textContent = complete ? 'Step through tests' : 'Next test';
            finishButton.disabled = complete;
        }

        function update() {
            const y = Number(height.value);
            trace = traceRay(y, useBVH.checked);
            visibleSteps = trace.steps.length;
            const bvh = useBVH.checked ? trace : traceRay(y);
            const brute = useBVH.checked ? traceRay(y, false) : trace;
            comparison.textContent = `Complete query at this height: BVH uses ${bvh.triangleTests} triangle ` +
                `tests + ${bvh.boxTests} box tests; exhaustive search uses ${brute.triangleTests} triangle tests.`;
            presets.forEach(button => {
                button.setAttribute('aria-pressed', String(Number(button.dataset.rayHeight) === y));
            });
            render();
        }

        height.addEventListener('input', update);
        useBVH.addEventListener('change', update);
        presets.forEach(button => {
            button.addEventListener('click', () => {
                height.value = button.dataset.rayHeight;
                update();
            });
        });
        stepButton.addEventListener('click', () => {
            visibleSteps = visibleSteps === trace.steps.length ? 0 : visibleSteps + 1;
            render();
        });
        finishButton.addEventListener('click', () => {
            visibleSteps = trace.steps.length;
            render();
        });
        update();
        demo.querySelector('.pt-bvh-controls').hidden = false;
        comparison.hidden = false;
    }
}
