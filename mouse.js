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

// ===== Generate half ellipsoid (mouse body) =====
function generateMouseBody(latBands = 30, longBands = 30) {
    const radiusX = 0.5;  // width
    const radiusY = 0.8;  // length
    const radiusZ = 0.4;  // height

    for (let lat = 0; lat <= latBands; lat++) {
        const theta = (lat * Math.PI) / latBands / 2; // half sphere only
        const sinTheta = Math.sin(theta);
        const cosTheta = Math.cos(theta);

        let color = vec4(0.0, 0.0, 0.0, 1.0); // black

        for (let lon = 0; lon <= longBands; lon++) {
            const phi = (lon * 2 * Math.PI) / longBands;
            const sinPhi = Math.sin(phi);
            const cosPhi = Math.cos(phi);

            const x = radiusX * cosPhi * sinTheta;
            const y = radiusY * sinPhi * sinTheta;
            const z = radiusZ * cosTheta;

            points.push(vec4(x, y, z, 1.0));
            colors.push(color);
        }
    }

    // Mouse wheel: small ellipsoid above the body
    const wheelRadiusX = 0.03; // width of wheel
    const wheelRadiusZ = 0.02; // depth of wheel
    const wheelRadiusY = 0.10; // height of wheel
    const wheelCenterX = 0.0;
    const wheelCenterY = radiusY * 0.8; // top of mouse
    const wheelCenterZ = radiusZ * 0.6; // slightly above the mouse body
    const wheelBands = 16;
    const wheelSegments = 24;
    let wheelStartIdx = points.length;
    for (let lat = 0; lat <= wheelBands; lat++) {
        const theta = (lat * Math.PI) / wheelBands;
        const sinTheta = Math.sin(theta);
        const cosTheta = Math.cos(theta);
        for (let lon = 0; lon <= wheelSegments; lon++) {
            const phi = (lon * 2 * Math.PI) / wheelSegments;
            const sinPhi = Math.sin(phi);
            const cosPhi = Math.cos(phi);
            // Wheel is centered at top of mouse, flat, no rotation
            let x = wheelRadiusX * cosPhi * sinTheta;
            let y = wheelRadiusY * cosTheta;
            let z = wheelRadiusZ * sinPhi * sinTheta;
            x = wheelCenterX + x;
            y = wheelCenterY + y;
            z = wheelCenterZ + z;
            points.push(vec4(x, y, z, 1.0));
            colors.push(vec4(0.3, 0.3, 0.3, 1.0)); // gray wheel
        }
    }

    // Wheel indices
    for (let lat = 0; lat < wheelBands; lat++) {
        for (let lon = 0; lon < wheelSegments; lon++) {
            let first = wheelStartIdx + lat * (wheelSegments + 1) + lon;
            let second = first + wheelSegments + 1;
            indices.push(first, second, first + 1);
            indices.push(second, second + 1, first + 1);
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
