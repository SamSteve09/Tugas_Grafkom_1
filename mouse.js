function scalem(sx, sy, sz) {
    var m = [
        [sx, 0,  0,  0],
        [0,  sy, 0,  0],
        [0,  0,  sz, 0],
        [0,  0,  0,  1]
    ];
    m.type = 'mat4';
    return m;
}
    // Wheel angle (no rotation for flat wheel)
    const wheelAngle = 0;
    const rad = 0;
    const cosA = 1;
    const sinA = 0;
"use strict";

let gl;
let program;

let points = [];
let indices = [];
let colors = [];
let normals = [];

let rotX = 0;
let rotY = 0;
let isDragging = false;
let lastX = 0;
let lastY = 0;

// Transformation state
let scaleFactor = 1.0;
let reflectX = false;
let reflectY = false;
let reflectZ = false;
let translateVec = [0, 0, -2.5];

// Transformation functions
function setScale(factor) {
    scaleFactor = factor;
}
function toggleReflect(axis) {
    if (axis === 'x') reflectX = !reflectX;
    if (axis === 'y') reflectY = !reflectY;
    if (axis === 'z') reflectZ = !reflectZ;
}
function setTranslate(x, y, z) {
    translateVec = [x, y, z - 2.5]; // always keep -2.5 offset for camera
}

// Mouse body geometry
function generateMouseBody(latBands = 60, longBands = 60) {
    const radiusX = 0.5;  // width
    const radiusY = 0.8;  // length
    const radiusZ = 0.4;  // height

    // Ellipsoid body
    for (let lat = 0; lat <= latBands; lat++) {
        const theta = (lat * Math.PI) / latBands / 2; // half sphere only
        const sinTheta = Math.sin(theta);
        const cosTheta = Math.cos(theta);

        let color = vec4(0.1, 0.1, 0.1, 1.0); // black

        for (let lon = 0; lon <= longBands; lon++) {
            const phi = (lon * 2 * Math.PI) / longBands;
            const sinPhi = Math.sin(phi);
            const cosPhi = Math.cos(phi);

            const x = radiusX * cosPhi * sinTheta;
            const y = radiusY * sinPhi * sinTheta;
            const z = radiusZ * cosTheta;

            let shrink = 0.985;

            let rRatio = Math.sqrt(
                (x * x) / (radiusX * radiusX) +
                (y * y) / (radiusY * radiusY)
            );

            // grey lining
            if (rRatio > 0.95 && rRatio < 0.99) {
                color = vec4(0.3, 0.3, 0.3, 1.0); 
                shrink = 0.98;
            }

            // shrink for depth effect
            const px = x * shrink;
            const py = y * shrink;
            const pz = z * shrink;

            points.push(vec4(px, py, pz, 1.0));
            colors.push(color);

            // normal
            const nx = (cosPhi * sinTheta) / radiusX;
            const ny = (sinPhi * sinTheta) / radiusY;
            const nz = cosTheta / radiusZ;
            const normal = normalize(vec3(nx, ny, nz));
            normals.push(vec4(normal[0], normal[1], normal[2], 0.0));
        }
    }

    // Torus for scroll wheel
    const wheelCenterX = 0.0;
    const wheelCenterY = radiusY * 0.55; // top of mouse
    const wheelCenterZ = radiusZ * 0.70; // slightly above the mouse body
    const R = 0.06;  // distance to torus center
    const r = 0.02;  // torus tube thickness
    const wheelSegments = 32;
    const wheelRings = 16;
    const wheelStartIdx = points.length;

    for (let i = 0; i <= wheelSegments; i++) {
        const u = (i / wheelSegments) * 2 * Math.PI;
        for (let j = 0; j <= wheelRings; j++) {
            const v = (j / wheelRings) * 2 * Math.PI;

            let y = (R + r * Math.cos(v)) * Math.cos(u);
            let z = (R + r * Math.cos(v)) * Math.sin(u);
            let x = r * Math.sin(v);

            x += wheelCenterX;
            y += wheelCenterY;
            z += wheelCenterZ;

            points.push(vec4(x, y, z, 1.0));
            colors.push(vec4(0.3, 0.3, 0.3, 1.0)); // grey

            // Torus normal
            let ny = Math.cos(v) * Math.cos(u);
            let nz = Math.cos(v) * Math.sin(u);
            let nx = Math.sin(v);
            let normal = normalize(vec3(nx, ny, nz));
            normals.push(vec4(normal[0], normal[1], normal[2], 0.0));
        }
    }

    // Torus buffer index
    for (let i = 0; i < wheelSegments; i++) {
        for (let j = 0; j < wheelRings; j++) {
            let first = wheelStartIdx + i * (wheelRings + 1) + j;
            let second = first + wheelRings + 1;

            indices.push(first, second, first + 1);
            indices.push(second, second + 1, first + 1);
        }
    }

    // Bottom bevel (transition between ellipsoid and disk)
    const bottomShrinkOuter = 0.985;
    const bottomShrinkInner = 0.95;
    const zOuter = 0.0;            
    const zInner = -0.02;
    const bevelSegments = 60;
    const bevelStartIdx = points.length;

    for (let i = 0; i <= bevelSegments; i++) {
        const angle = (i / bevelSegments) * 2 * Math.PI;

        const xOuter = radiusX * bottomShrinkOuter * Math.cos(angle);
        const yOuter = radiusY * bottomShrinkOuter * Math.sin(angle);

        const xInner = radiusX * bottomShrinkInner * Math.cos(angle);
        const yInner = radiusY * bottomShrinkInner * Math.sin(angle);

        // outer ring (body edge)
        points.push(vec4(xOuter, yOuter, zOuter, 1.0));
        colors.push(vec4(0.1, 0.1, 0.1, 1.0));
        normals.push(vec4(0.0, 0.0, -1.0, 0.0));

        // inner ring (closer to bottom disk)
        points.push(vec4(xInner, yInner, zInner, 1.0));
        colors.push(vec4(0.1, 0.1, 0.1, 1.0));
        normals.push(vec4(0.0, 0.0, -1.0, 0.0));

        // quad strip
        if (i > 0) {
            let base = bevelStartIdx + (i - 1) * 2;
            indices.push(base, base + 1, base + 2);
            indices.push(base + 1, base + 3, base + 2);
        }
    }

    // Bottom disk
    const bottomCenter = points.length;
    points.push(vec4(0.0, 0.0, zInner, 1.0));
    colors.push(vec4(0.1, 0.1, 0.1, 1.0));
    normals.push(vec4(0.0, 0.0, -1.0, 0.0));

    for (let i = 0; i <= bevelSegments; i++) {
        const angle = (i / bevelSegments) * 2 * Math.PI;
        const x = radiusX * bottomShrinkInner * Math.cos(angle);
        const y = radiusY * bottomShrinkInner * Math.sin(angle);

        points.push(vec4(x, y, zInner, 1.0));
        colors.push(vec4(0.1, 0.1, 0.1, 1.0));
        normals.push(vec4(0.0, 0.0, -1.0, 0.0));

        if (i > 0) {
            indices.push(bottomCenter, bottomCenter + i, bottomCenter + i + 1);
        }
    }

    // Generate triangle indices
    for (let lat = 0; lat < latBands; lat++) {
        for (let lon = 0; lon < longBands; lon++) {
            let first = lat * (longBands + 1) + lon;
            let second = first + longBands + 1;

            indices.push(first, second, first + 1);
            indices.push(second, second + 1, first + 1);
        }
    }
}

function init() {
    const canvas = document.getElementById("gl-canvas");

    gl = canvas.getContext("webgl");
    if (!gl) {
        alert("WebGL not available");
        return;
    }

    // Resize canvas to fit window
    function resizeCanvas() {
        // Set canvas size to match parent container or window
        canvas.width = window.innerWidth * 0.6; // 60% of window width for side-by-side layout
        canvas.height = window.innerHeight * 0.8; // 80% of window height
        gl.viewport(0, 0, canvas.width, canvas.height);
    }
    window.addEventListener('resize', resizeCanvas);
    resizeCanvas();

    generateMouseBody();

    gl.clearColor(1.0, 1.0, 1.0, 1.0);
    gl.enable(gl.DEPTH_TEST);

    program = initShaders(gl, "vertex-shader", "fragment-shader");
    gl.useProgram(program);

    // Lighting setup
    let lightPos = vec3(1.0, 1.0, 1.0);
    gl.uniform3fv(gl.getUniformLocation(program, "lightPosition"), flatten(lightPos));
    gl.uniform3fv(gl.getUniformLocation(program, "ambientProduct"), flatten(vec3(0.2, 0.2, 0.2)));
    gl.uniform3fv(gl.getUniformLocation(program, "diffuseProduct"), flatten(vec3(0.7, 0.7, 0.7)));
    gl.uniform3fv(gl.getUniformLocation(program, "specularProduct"), flatten(vec3(1.0, 1.0, 1.0)));
    gl.uniform1f(gl.getUniformLocation(program, "shininess"), 50.0);

    // Position buffer
    let vBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, flatten(points), gl.STATIC_DRAW);

    let vPosition = gl.getAttribLocation(program, "vPosition");
    gl.vertexAttribPointer(vPosition, 4, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(vPosition);

    // Color buffer
    let cBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, flatten(colors), gl.STATIC_DRAW);

    let vColor = gl.getAttribLocation(program, "vColor");
    gl.vertexAttribPointer(vColor, 4, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(vColor);

    // Index buffer
    let iBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, iBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);

    // Normal buffer
    let nBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, nBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, flatten(normals), gl.STATIC_DRAW);

    let vNormal = gl.getAttribLocation(program, "vNormal");
    gl.vertexAttribPointer(vNormal, 4, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(vNormal);

    // Mouse drag event listeners for rotation
    canvas.addEventListener('mousedown', function(e) {
        isDragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
    });
    canvas.addEventListener('mouseup', function() {
        isDragging = false;
    });
    canvas.addEventListener('mousemove', function(e) {
        if (isDragging) {
            let dx = e.clientX - lastX;
            let dy = e.clientY - lastY;
            rotY += dx * 0.5;
            rotX += dy * 0.5;
            lastX = e.clientX;
            lastY = e.clientY;
            // Only apply rotation, do not change translation (translation is controlled by sliders)
        }
    });

    render();
}

function render() {
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Apply user-controlled rotation
    let modelView = mat4();
    // Apply user-controlled rotation
    modelView = mult(modelView, rotate(rotX, [1, 0, 0]));
    modelView = mult(modelView, rotate(rotY, [0, 1, 0]));
    // Apply translation from slider (default is [0,0,-2.5])
    modelView = mult(translate(translateVec[0], translateVec[1], translateVec[2]), modelView);
    // Apply scaling and reflection after translation/rotation
    modelView = mult(modelView, scalem(scaleFactor, scaleFactor, scaleFactor));
    let reflectMat = mat4();
    if (reflectX) reflectMat = mult(reflectMat, scalem(-1, 1, 1));
    if (reflectY) reflectMat = mult(reflectMat, scalem(1, -1, 1));
    if (reflectZ) reflectMat = mult(reflectMat, scalem(1, 1, -1));
    modelView = mult(modelView, reflectMat);

    // Update aspect ratio for projection matrix
    let aspect = gl.canvas.width / gl.canvas.height;
    let projection = perspective(45, aspect, 0.1, 10.0);

    gl.uniformMatrix4fv(gl.getUniformLocation(program, "modelViewMatrix"), false, flatten(modelView));
    gl.uniformMatrix4fv(gl.getUniformLocation(program, "projectionMatrix"), false, flatten(projection));

    gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
    requestAnimationFrame(render);
}

window.onload = init;
