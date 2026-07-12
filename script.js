const scene = new THREE.Scene(); // creates the scene

// for the camera perspective
const camera = new THREE.PerspectiveCamera(45, 850 / 520, 0.1, 1000);
camera.position.z = 3.0;

// makes the pixel size 
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setSize(850, 520);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

// globe container
const container = document.getElementById("globe-container");
if (container) {
    container.appendChild(renderer.domElement);
}
// ALL THE DIFFERENT LIGHTS 
const ambientLight = new THREE.AmbientLight(0x404060, 0.12);
scene.add(ambientLight);

const hemiLight = new THREE.HemisphereLight(0x4488cc, 0x665544, 0.25);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xffcc88, 0.9);
keyLight.position.set(4, 3, 5);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0x88bbff, 0.35);
fillLight.position.set(-4, 1, 3);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0x6699ff, 0.45);
rimLight.position.set(-2, -1, -5);
scene.add(rimLight);

// creates the rotating earth
function processEarthTexture(img) {
    // creates an invisible canvas, so that the image can be edited
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);

    // creates another canvas
    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = img.width;
    bumpCanvas.height = img.height;
    const bumpCtx = bumpCanvas.getContext('2d');

    // creates another canvas
    const specCanvas = document.createElement('canvas');
    specCanvas.width = img.width;
    specCanvas.height = img.height;
    const specCtx = specCanvas.getContext('2d');
    // gets pixel data
    try {
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imageData.data;

        const bumpData = bumpCtx.createImageData(canvas.width, canvas.height);
        const bumpPixels = bumpData.data;

        const specData = specCtx.createImageData(canvas.width, canvas.height);
        const specPixels = specData.data;

        for (let i = 0; i < data.length; i += 4) {
            const r = data[i], g = data[i + 1], b = data[i + 2];
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;

            const sr = Math.min(255, lum * 0.85 + 25);
            const sg = Math.min(255, lum * 0.75 + 18);
            const sb = Math.min(255, lum * 0.55 + 10);
            data[i] = sr * 0.5 + r * 0.5;
            data[i + 1] = sg * 0.5 + g * 0.5;
            data[i + 2] = sb * 0.5 + b * 0.5;

            const bump = lum * 0.6 + 50;
            bumpPixels[i] = bumpPixels[i + 1] = bumpPixels[i + 2] = bump;
            bumpPixels[i + 3] = 255;

            const s = lum < 100 ? 160 : (lum < 170 ? 160 - ((lum - 100) / 70) * 160 : 10);
            specPixels[i] = specPixels[i + 1] = specPixels[i + 2] = s;
            specPixels[i + 3] = 255;
        }

        ctx.putImageData(imageData, 0, 0);
        bumpCtx.putImageData(bumpData, 0, 0);
        specCtx.putImageData(specData, 0, 0);

        return {
            map: new THREE.CanvasTexture(canvas),
            bump: new THREE.CanvasTexture(bumpCanvas),
            specular: new THREE.CanvasTexture(specCanvas),
        };
    } catch (e) {
        console.warn('Canvas pixel access blocked, using raw texture fallback');
        return { map: new THREE.CanvasTexture(canvas), bump: null, specular: null };
    }
}

let globe, cloudMesh, glowMesh, starfield;

function buildGlobe() {
    const texLoader = new THREE.TextureLoader();
    let loaded = 0;
    let earthTex, cloudTex;

    function onReady() {
        const processed = processEarthTexture(earthTex.image);

        const mat = new THREE.MeshPhongMaterial({
            map: processed.map,
            bumpMap: processed.bump,
            bumpScale: 0.004,
            specularMap: processed.specular,
            specular: new THREE.Color(0x111111),
            shininess: 4,
        });
        if (!processed.bump) {
            mat.color.setHex(0xd4b896);
            mat.bumpMap = null;
            mat.specularMap = null;
        }

        globe = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 64), mat);
        scene.add(globe);

        const cloudImg = cloudTex.image;
        const cloudCanvas = document.createElement('canvas');
        cloudCanvas.width = 2048;
        cloudCanvas.height = 1024;
        const cloudCtx = cloudCanvas.getContext('2d');
        cloudCtx.drawImage(cloudImg, 0, 0, 2048, 1024);

        const cloudMat = new THREE.MeshPhongMaterial({
            map: new THREE.CanvasTexture(cloudCanvas),
            transparent: true,
            opacity: 0.35,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
        });
        cloudMesh = new THREE.Mesh(new THREE.SphereGeometry(1.006, 64, 64), cloudMat);
        scene.add(cloudMesh);

        const glowMat = new THREE.ShaderMaterial({
            vertexShader: `
                varying vec3 vNormal;
                varying vec3 vPositionW;
                void main() {
                    vNormal = normalize(normalMatrix * normal);
                    vec4 wp = modelMatrix * vec4(position, 1.0);
                    vPositionW = wp.xyz;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                varying vec3 vNormal;
                varying vec3 vPositionW;
                void main() {
                    vec3 viewDir = normalize(cameraPosition - vPositionW);
                    float rim = 1.0 - max(0.0, dot(viewDir, vNormal));
                    rim = pow(rim, 3.0);
                    gl_FragColor = vec4(0.7, 0.85, 1.0, rim * 0.55);
                }
            `,
            blending: THREE.AdditiveBlending,
            side: THREE.FrontSide,
            transparent: true,
            depthWrite: false,
        });
        glowMesh = new THREE.Mesh(new THREE.SphereGeometry(1.03, 48, 48), glowMat);
        scene.add(glowMesh);

        const starCount = 4000;
        const starGeo = new THREE.BufferGeometry();
        const positions = new Float32Array(starCount * 3);
        for (let i = 0; i < starCount; i++) {
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(2 * Math.random() - 1);
            const r = 30 + Math.random() * 70;
            positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
            positions[i * 3 + 1] = r * Math.cos(phi);
            positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
        }
        starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

        const starMat = new THREE.PointsMaterial({
            color: 0xffffff,
            size: 0.06,
            transparent: true,
            opacity: 0.9,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            sizeAttenuation: true,
        });
        starfield = new THREE.Points(starGeo, starMat);
        scene.add(starfield);
    }

    function onLoad() {
        loaded++;
        if (loaded === 2) onReady();
    }

    earthTex = texLoader.load('assets/globe.jpg', onLoad);
    cloudTex = texLoader.load('assets/clouds.jpg', onLoad);
}

buildGlobe();

const controls = new THREE.OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.enablePan = false;
controls.rotateSpeed = 0.35;
controls.minDistance = 1.5;
controls.maxDistance = 5;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.6;

const MONTH_NAMES = [
    "", "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
];

const EVENTS_FALLBACK = {
    "1939": [
        { "title": "Invasion of Poland", "lat": 52.23, "lon": 21.01, "month": 9, "day": 1, "theater": "European Theater", "description": "Germany invades Poland on September 1st, triggering Britain and France to declare war two days later.", "keyFigures": ["Adolf Hitler", "Edward Rydz-Śmigły"] }
    ],
    "1940": [
        { "title": "Fall of France", "lat": 48.86, "lon": 2.35, "month": 6, "day": 22, "theater": "European Theater", "description": "German forces sweep through the Low Countries and France, forcing a French surrender by June." },
        { "title": "Battle of Britain", "lat": 51.51, "lon": -0.13, "month": 7, "day": 10, "theater": "European Theater", "description": "The Luftwaffe wages an air campaign against Britain; the RAF successfully defends the skies.", "keyFigures": ["Winston Churchill", "Hermann Göring"] }
    ],
    "1941": [
        { "title": "Operation Barbarossa", "lat": 55.76, "lon": 37.62, "month": 6, "day": 22, "theater": "Eastern Front", "description": "Germany launches a massive invasion of the Soviet Union, opening the Eastern Front.", "keyFigures": ["Adolf Hitler", "Joseph Stalin"] },
        { "title": "Attack on Pearl Harbor", "lat": 21.31, "lon": -157.86, "month": 12, "day": 7, "theater": "Pacific Theater", "description": "Japan attacks the US naval base in Hawaii, bringing the United States into the war.", "casualties": "~2,400 killed, over 1,100 wounded", "keyFigures": ["Isoroku Yamamoto", "Franklin D. Roosevelt"] }
    ],
    "1942": [
        { "title": "Battle of Midway", "lat": 28.21, "lon": -177.37, "month": 6, "day": 4, "theater": "Pacific Theater", "description": "A decisive US naval victory in the Pacific cripples Japan's carrier fleet.", "keyFigures": ["Chester Nimitz", "Isoroku Yamamoto"] },
        { "title": "Battle of Stalingrad Begins", "lat": 48.71, "lon": 44.51, "month": 8, "day": 23, "theater": "Eastern Front", "description": "One of the bloodiest battles in history begins, marking a turning point on the Eastern Front.", "casualties": "Nearly 2 million total casualties by the battle's end" }
    ],
    "1943": [
        { "title": "Battle of Kursk", "lat": 51.74, "lon": 36.19, "month": 7, "day": 5, "theater": "Eastern Front", "description": "The largest tank battle in history ends in a Soviet victory over German forces." },
        { "title": "Allied Invasion of Sicily", "lat": 37.60, "lon": 14.02, "month": 7, "day": 9, "theater": "European Theater", "description": "Allied troops land in Sicily, leading to the eventual collapse of Mussolini's government.", "keyFigures": ["George S. Patton", "Bernard Montgomery"] }
    ],
    "1944": [
        { "title": "D-Day Landings", "lat": 49.34, "lon": -0.60, "month": 6, "day": 6, "theater": "European Theater", "description": "Allied forces land on the beaches of Normandy, opening a Western Front in Europe.", "casualties": "~10,000 Allied casualties on the first day", "keyFigures": ["Dwight D. Eisenhower", "Erwin Rommel"] },
        { "title": "Liberation of Paris", "lat": 48.86, "lon": 2.35, "month": 8, "day": 25, "theater": "European Theater", "description": "Paris is freed from German occupation after four years." }
    ],
    "1945": [
        { "title": "Battle of Berlin", "lat": 52.52, "lon": 13.40, "month": 4, "day": 16, "theater": "European Theater", "description": "Soviet forces capture Berlin, leading to Germany's surrender in May.", "keyFigures": ["Georgy Zhukov", "Adolf Hitler"] },
        { "title": "Atomic Bombing of Hiroshima", "lat": 34.39, "lon": 132.46, "month": 8, "day": 6, "theater": "Pacific Theater", "description": "The United States drops an atomic bomb on Hiroshima, followed by Nagasaki days later, leading to Japan's surrender.", "casualties": "Estimated 70,000-140,000 killed by the end of 1945", "keyFigures": ["Harry S. Truman", "Paul Tibbets"] }
    ]
};

let baseEvents = {};
let userEvents = {};
let events = {};

// Builds a unique key for an event based on its location type.
// Country events use the country name; point/area events use lat/lon.
function eventKey(evt) {
    if (evt.locationType === 'country' && evt.country) {
        return evt.title + '|' + evt.country;
    }
    return evt.title + '|' + evt.lat + '|' + evt.lon;
}

function mergeEvents() {
    events = {};
    for (const year in baseEvents) {
        events[year] = baseEvents[year].filter(e => !e._deleted).map(e => ({ ...e }));
    }
    for (const year in userEvents) {
        if (!events[year]) events[year] = [];
        for (const ue of userEvents[year]) {
            if (ue._deleted) continue;
            const key = eventKey(ue);
            const idx = events[year].findIndex(e => eventKey(e) === key);
            if (idx >= 0) {
                events[year][idx] = { ...ue };
            } else {
                events[year].push({ ...ue });
            }
        }
    }
}

function getUniqueTheaters() {
    const set = new Set();
    for (const year in events) {
        for (const evt of events[year]) {
            if (evt.theater) set.add(evt.theater);
        }
    }
    return Array.from(set).sort();
}

function buildTheaterBar() {
    const container = document.querySelector('.theater-btns');
    if (!container) return;
    const theaters = getUniqueTheaters();
    const prevActive = activeTheater;
    container.innerHTML = '<button class="theater-btn all-btn" data-theater="">All Theaters</button>';
    theaters.forEach(t => {
        const btn = document.createElement('button');
        btn.className = 'theater-btn';
        btn.dataset.theater = t;
        btn.textContent = t;
        container.appendChild(btn);
    });
    container.querySelectorAll('.theater-btn').forEach(btn => {
        const t = btn.dataset.theater || null;
        if ((!prevActive && !t) || prevActive === t) btn.classList.add('active');
        btn.addEventListener('click', () => {
            if (placementMode) togglePlacementMode();
            container.querySelectorAll('.theater-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            activeTheater = btn.dataset.theater || null;
            const activeYearEl = document.querySelector('.year.active');
            const year = activeYearEl ? Number(activeYearEl.innerText) : 1939;
            addMarkersForYear(year);
            setDefaultInfoForYear(year);
        });
    });
}

// ============================================
// GEOJSON LOADING & COUNTRY DETECTION
// Loads simplified world country boundaries from a public GeoJSON source.
// Used for country selection (click-to-select) and rendering country highlights.
// ============================================

let worldGeoJSON = null;     // GeoJSON FeatureCollection loaded from CDN
let countryIndex = [];        // Pre-computed bbox + geometry for fast lookups

// Fetches simplified world country boundaries from a public GeoJSON source.
// This data is loaded in the background on page load and cached in memory.
async function loadWorldData() {
    try {
        const resp = await fetch('https://raw.githubusercontent.com/johan/world.geo.json/master/countries.geo.json');
        worldGeoJSON = await resp.json();
        // Pre-compute bounding boxes for fast point-in-polygon rejection
        countryIndex = worldGeoJSON.features.map(f => ({
            name: f.properties.name,
            geometry: f.geometry,
            bbox: computeBBox(f.geometry)
        }));
    } catch (e) {
        console.warn('Could not load world GeoJSON data:', e);
    }
}

// Computes the bounding box [minLon, minLat, maxLon, maxLat] for a GeoJSON geometry.
// Used for fast rejection before expensive point-in-polygon tests.
function computeBBox(geometry) {
    let minLon = Infinity, maxLon = -Infinity;
    let minLat = Infinity, maxLat = -Infinity;
    const coords = geometry.type === 'MultiPolygon'
        ? geometry.coordinates.flat(2)
        : geometry.coordinates.flat(1);
    for (let i = 0; i < coords.length; i += 2) {
        if (coords[i] < minLon) minLon = coords[i];
        if (coords[i] > maxLon) maxLon = coords[i];
        if (coords[i + 1] < minLat) minLat = coords[i + 1];
        if (coords[i + 1] > maxLat) maxLat = coords[i + 1];
    }
    return [minLon, minLat, maxLon, maxLat];
}

// Ray-casting point-in-polygon test for a single ring of coordinates.
// Returns true if [lon, lat] is inside the ring.
function pointInRing(point, ring) {
    const x = point[0], y = point[1];
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const xi = ring[i][0], yi = ring[i][1];
        const xj = ring[j][0], yj = ring[j][1];
        const intersect = ((yi > y) !== (yj > y)) &&
            (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
        if (intersect) inside = !inside;
    }
    return inside;
}

// Tests if a [lon, lat] point is inside a GeoJSON geometry (Polygon or MultiPolygon).
function pointInGeometry(point, geometry) {
    if (geometry.type === 'Polygon') {
        return pointInPolygonCoords(point, geometry.coordinates);
    }
    if (geometry.type === 'MultiPolygon') {
        return geometry.coordinates.some(pc => pointInPolygonCoords(point, pc));
    }
    return false;
}

// Tests if a point is inside a GeoJSON Polygon's coordinate arrays.
// Handles holes: point must be in outer ring but not in any hole.
function pointInPolygonCoords(point, polygonCoords) {
    if (!pointInRing(point, polygonCoords[0])) return false;
    for (let i = 1; i < polygonCoords.length; i++) {
        if (pointInRing(point, polygonCoords[i])) return false;
    }
    return true;
}

// Given [lon, lat], returns the country name at that location or null.
// Uses bounding box pre-checks for performance.
function getCountryAtLonLat(lon, lat) {
    if (!worldGeoJSON) return null;
    const point = [lon, lat];
    for (const country of countryIndex) {
        const [minLon, minLat, maxLon, maxLat] = country.bbox;
        if (lon < minLon || lon > maxLon || lat < minLat || lat > maxLat) continue;
        if (pointInGeometry(point, country.geometry)) {
            return country.name;
        }
    }
    return null;
}

// Finds a GeoJSON feature by country name (case-insensitive).
function getCountryFeature(name) {
    if (!worldGeoJSON || !name) return null;
    return worldGeoJSON.features.find(f =>
        f.properties.name.toLowerCase() === name.toLowerCase()
    ) || null;
}

// Computes an approximate centroid from a country's bounding box.
// Returns { lat, lon } for storage in the event data.
function getCountryCentroid(feature) {
    const bbox = computeBBox(feature.geometry);
    const lon = (bbox[0] + bbox[2]) / 2;
    const lat = (bbox[1] + bbox[3]) / 2;
    return { lat, lon };
}

// Returns a sorted array of all country names from the loaded GeoJSON.
// Used to populate the country search dropdown.
function getAllCountryNames() {
    if (!worldGeoJSON) return [];
    return worldGeoJSON.features
        .map(f => f.properties.name)
        .filter(Boolean)
        .sort();
}

function initFromData(data) {
    baseEvents = data;
    const saved = localStorage.getItem('ww2_user_events');
    if (saved) {
        try { userEvents = JSON.parse(saved); } catch (e) {}
    }
    mergeEvents();
    buildTheaterBar();
    addMarkersForYear(1939);
    setDefaultInfoForYear(1939);
    // Load country boundaries in the background for the Country location type
    loadWorldData();
}

function loadEvents() {
    fetch('data/events.json')
        .then(r => r.json())
        .then(json => initFromData(json))
        .catch(() => initFromData(EVENTS_FALLBACK));
}

function latLonToVector3(lat, lon, radius) {
    const phi = (90 - lat) * (Math.PI / 180);
    const theta = (lon + 180) * (Math.PI / 180);
    const x = -radius * Math.sin(phi) * Math.cos(theta);
    const y = radius * Math.cos(phi);
    const z = radius * Math.sin(phi) * Math.sin(theta);
    return new THREE.Vector3(x, y, z);
}

function pointToLatLon(point) {
    const n = point.clone().normalize();
    const phi = Math.acos(Math.max(-1, Math.min(1, n.y)));
    const sinPhi = Math.sin(phi);
    let theta = 0;
    if (sinPhi > 0.0001) {
        theta = Math.atan2(n.z, -n.x);
    }
    const lat = 90 - phi * (180 / Math.PI);
    const lon = theta * (180 / Math.PI) - 180;
    return { lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 };
}

const markersGroup = new THREE.Group();
scene.add(markersGroup);

const markerGeometry = new THREE.SphereGeometry(0.013, 12, 12);
const markerMaterial = new THREE.MeshBasicMaterial({ color: 0xff3333 });

function createGlowTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,80,80,0.7)');
    gradient.addColorStop(0.3, 'rgba(255,40,40,0.3)');
    gradient.addColorStop(0.6, 'rgba(255,20,20,0.1)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(canvas);
}
const glowTexture = createGlowTexture();
const glowSpriteMat = new THREE.SpriteMaterial({
    map: glowTexture,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
});

let tempPlacementMarker = null;

function clearMarkers() {
    tempPlacementMarker = null;
    while (markersGroup.children.length > 0) {
        markersGroup.remove(markersGroup.children[0]);
    }
}

// ============================================
// RENDERING SYSTEM - supports Point, Area, and Country location types
// ============================================

// Determines an event's location type from its data.
// Handles backward compatibility: events without locationType are inferred
// from the presence of coords (area) or country (country), defaulting to point.
function getEventLocationType(evt) {
    if (evt.locationType) return evt.locationType;
    if (evt.coords && evt.coords.length >= 3) return 'area';
    if (evt.country) return 'country';
    return 'point';
}

function addMarkersForYear(year) {
    filterMarkersByTheater(activeTheater);
}

// Renders an area event as a semi-transparent filled polygon with clean borders.
// Uses fan triangulation to fill the polygon shape on the globe surface.
function renderAreaPolygon(coords, evt) {
    if (!coords || coords.length < 3) return null;
    const group = new THREE.Group();
    // Slightly elevate above the globe surface so the polygon sits cleanly
    const verts = coords.map(c => latLonToVector3(c[0], c[1], 1.008));

    // Fan triangulation: connect each pair of consecutive vertices to the first vertex
    const positions = [];
    for (let i = 1; i < verts.length - 1; i++) {
        const a = verts[0], b = verts[i], c = verts[i + 1];
        positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.computeVertexNormals();

    // Semi-transparent red fill
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color: 0xff4444, transparent: true, opacity: 0.25,
        side: THREE.DoubleSide, depthWrite: false
    }));
    group.userData = evt || {};
    mesh.userData = group.userData;
    group.add(mesh);

    // Clean outline border that closes the polygon
    const outlineMat = new THREE.LineBasicMaterial({
        color: 0xff6666, transparent: true, opacity: 0.8
    });
    const pts = verts.concat(verts[0]);
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), outlineMat));

    return group;
}

// Renders a country event by highlighting the entire country from GeoJSON data.
// Creates semi-transparent filled polygons with clean borders for each part
// of the country (handles MultiPolygon countries like Indonesia, Japan, etc.).
function renderCountryEvent(countryName, evt) {
    const feature = getCountryFeature(countryName);
    if (!feature) {
        // Fallback: render as a point marker if GeoJSON data hasn't loaded yet
        const marker = new THREE.Mesh(markerGeometry, markerMaterial);
        marker.position.copy(latLonToVector3(evt.lat, evt.lon, 1.01));
        marker.userData = evt;
        return marker;
    }

    const group = new THREE.Group();
    // Handle both Polygon and MultiPolygon geometry types
    const polys = feature.geometry.type === 'MultiPolygon'
        ? feature.geometry.coordinates
        : [feature.geometry.coordinates];

    // Render each polygon part of the country
    polys.forEach(polygon => {
        const outerRing = polygon[0];
        // Convert GeoJSON [lon, lat] order to Three.js vertices
        const verts = outerRing.map(c => latLonToVector3(c[1], c[0], 1.006));

        // Triangulate and fill the polygon
        if (verts.length >= 3) {
            const positions = [];
            for (let i = 1; i < verts.length - 1; i++) {
                const a = verts[0], b = verts[i], c = verts[i + 1];
                positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
            }
            const geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
            geo.computeVertexNormals();

            // Semi-transparent blue fill for country highlight
            const fillMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
                color: 0x4488cc, transparent: true, opacity: 0.3,
                side: THREE.DoubleSide, depthWrite: false
            }));
            fillMesh.userData = evt || {};
            group.add(fillMesh);
        }

        // Clean border outline for the country
        const borderMat = new THREE.LineBasicMaterial({
            color: 0x6699cc, transparent: true, opacity: 0.7
        });
        const borderPts = verts.concat(verts[0]);
        group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(borderPts), borderMat));
    });

    group.userData = evt || {};
    return group;
}

const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
let hoveredMarker = null;

// ============================================
// INFO PANEL - displays event details with location type badge
// ============================================

function updateInfoPanel(evt) {
    let dateLine = "";
    if (evt.month) {
        const monthName = MONTH_NAMES[evt.month] || "";
        dateLine = `<p class="info-date">${monthName}${evt.day ? " " + evt.day : ""}</p>`;
    }

    const theaterLine = evt.theater
        ? `<span class="info-theater">${evt.theater}</span>`
        : "";

    const imageLine = evt.image
        ? `<img class="info-image" src="${evt.image}" alt="${evt.title}">`
        : "";

    const casualtiesLine = evt.casualties
        ? `<p class="info-casualties"><strong>Casualties:</strong> ${evt.casualties}</p>`
        : "";

    const countriesLine = (evt.countries && evt.countries.length)
        ? `<p class="info-countries"><strong>Countries involved:</strong> ${evt.countries.join(", ")}</p>`
        : "";

    const figuresLine = (evt.keyFigures && evt.keyFigures.length)
        ? `<p class="info-figures"><strong>Key people:</strong> ${evt.keyFigures.join(", ")}</p>`
        : "";

    const yearEl = document.querySelector('.year.active');
    const year = yearEl ? yearEl.innerText : null;

    // Determine location type and build the appropriate badge and location text
    const locType = getEventLocationType(evt);
    let badgeClass = 'badge-point';
    let badgeText = 'Point';
    let locationText = `Location: ${evt.lat.toFixed(1)}°, ${evt.lon.toFixed(1)}°`;

    if (locType === 'area') {
        badgeClass = 'badge-area';
        badgeText = 'Area';
        const vertexCount = evt.coords ? evt.coords.length : 0;
        locationText = `Area: ${vertexCount} vertices`;
    } else if (locType === 'country') {
        badgeClass = 'badge-country';
        badgeText = 'Country';
        locationText = `Country: ${evt.country || 'Unknown'}`;
    }

    document.getElementById('info-content').innerHTML = `
        <div class="info-header">
            <h2>${evt.title}</h2>
            ${theaterLine}
            <span class="info-location-badge ${badgeClass}">${badgeText}</span>
        </div>
        ${dateLine}
        ${imageLine}
        <p>${evt.description}</p>
        ${countriesLine}
        ${casualtiesLine}
        ${figuresLine}
        <p style="opacity:.7; font-size:14px;">${locationText}</p>
        <div class="info-actions">
            <button class="info-btn edit-btn" data-key="${eventKey(evt)}">Edit</button>
            <button class="info-btn delete-btn" data-key="${eventKey(evt)}">Delete</button>
        </div>
    `;
    const editBtn = document.querySelector('.edit-btn');
    const delBtn = document.querySelector('.delete-btn');
    if (year) {
        editBtn.addEventListener('click', (e) => {
            const targetEvt = findEventByKey(e.target.dataset.key, year);
            if (targetEvt) editEvent(targetEvt, year);
        });
        delBtn.addEventListener('click', (e) => {
            const targetEvt = findEventByKey(e.target.dataset.key, year);
            if (targetEvt) deleteEvent(targetEvt, year);
        });
    }
}

function findEventByKey(key, year) {
    const list = events[year] || [];
    return list.find(e => eventKey(e) === key) || null;
}

function setDefaultInfoForYear(year) {
    const yearEvents = events[year] || [];
    const filtered = activeTheater ? yearEvents.filter(evt => evt.theater === activeTheater) : yearEvents;
    const count = filtered.length;
    const theaterLabel = activeTheater ? ' in ' + activeTheater : '';
    const heading = activeTheater ? `Year: ${year} &mdash; ${activeTheater}` : `Year: ${year}`;
    document.getElementById('info-content').innerHTML = `
        <h2>${heading}</h2>
        <p>Click one of the ${count} marker${count === 1 ? '' : 's'} on the globe to learn what happened${theaterLabel} in ${year}.</p>
    `;
}

// ============================================
// PLACEMENT SYSTEM - supports Point, Area, and Country modes
// ============================================

let placementMode = false;
let pendingLat = null;
let pendingLon = null;
let editTarget = null; // { event, year } when editing existing event
let activeTheater = null; // null = show all

// Current placement type: 'point', 'area', or 'country'
let placementType = 'point';

// Area placement state: click-to-place vertices
let areaVertices = [];          // [{lat, lon}, ...] placed vertex positions
let areaVertexMeshes = [];      // THREE.Mesh objects for each vertex dot
let areaPreviewGroup = null;    // THREE.Group live preview during placement

// Country placement state
let selectedCountry = null;     // currently selected country name string
let countryHighlightMesh = null; // THREE.Group for the highlighted country

// ============================================
// PLACEMENT UI - shows controls in the info panel based on selected location type
// ============================================

// Shows the placement control panel in the info section.
// Displays different controls depending on the selected location type.
function showPlacementUI() {
    const content = document.getElementById('info-content');
    content.innerHTML = `
        <div id="placement-controls" class="placement-panel">
            <div class="placement-row">
                <span class="placement-label">Location Type:</span>
                <span class="radio-group">
                    <input type="radio" name="placementType" value="point" ${placementType === 'point' ? 'checked' : ''}> <span>Point</span>
                    <input type="radio" name="placementType" value="area" ${placementType === 'area' ? 'checked' : ''}> <span>Area</span>
                    <input type="radio" name="placementType" value="country" ${placementType === 'country' ? 'checked' : ''}> <span>Country</span>
                </span>
            </div>
            <div id="placement-type-controls"></div>
            <span class="placement-hint" id="placement-hint"></span>
        </div>
    `;

    // Bind radio button changes to update the placement type
    content.querySelectorAll('input[name="placementType"]').forEach(radio => {
        radio.addEventListener('change', () => {
            placementType = radio.value;
            clearPlacementState();
            updatePlacementTypeControls();
        });
    });

    updatePlacementTypeControls();
}

// Updates the sub-controls shown below the type selector.
// Shows different buttons and hints for each placement type.
function updatePlacementTypeControls() {
    const container = document.getElementById('placement-type-controls');
    const hint = document.getElementById('placement-hint');
    if (!container || !hint) return;

    container.innerHTML = '';

    if (placementType === 'point') {
        hint.textContent = 'Click on the globe to place a marker';
    } else if (placementType === 'area') {
        hint.textContent = 'Click on the globe to place vertices. Double-click or press Finish to complete.';
        container.innerHTML = `
            <div class="placement-row">
                <span class="area-points-count" id="area-count">${areaVertices.length ? areaVertices.length + ' pt' + (areaVertices.length > 1 ? 's' : '') : ''}</span>
                <button class="placement-btn undo-btn" id="undo-vertex-btn" ${areaVertices.length ? '' : 'disabled'}>Undo</button>
                <button class="placement-btn clear-area-btn" id="clear-area-btn" ${areaVertices.length ? '' : 'style="display:none;"'}>Clear</button>
                <button class="placement-btn finish-area-btn" id="finish-area-btn" ${areaVertices.length >= 3 ? '' : 'style="display:none;"'}>Finish Area</button>
            </div>
        `;
        document.getElementById('undo-vertex-btn').addEventListener('click', undoLastVertex);
        document.getElementById('clear-area-btn').addEventListener('click', () => {
            clearPlacementState();
            updatePlacementTypeControls();
        });
        document.getElementById('finish-area-btn').addEventListener('click', finishAreaPlacement);
    } else if (placementType === 'country') {
        hint.textContent = worldGeoJSON
            ? 'Click a country on the globe, or search below'
            : 'Loading country data... Click a country on the globe or wait for data to load';
        container.innerHTML = `
            <div class="placement-row">
                <input type="text" id="country-search-input" class="placement-country-search" placeholder="Search for a country..." autocomplete="off">
                <div class="country-dropdown" id="country-dropdown" style="display:none;"></div>
            </div>
            <div id="country-selected-display" style="font-size:14px; margin-top:6px; color:#88ff88; ${selectedCountry ? '' : 'display:none;'}">
                Selected: <strong id="country-selected-name">${selectedCountry || ''}</strong>
            </div>
        `;
        setupCountrySearch();
    }
}

// Updates the area vertex count display and button visibility
function updateAreaControls() {
    const countEl = document.getElementById('area-count');
    const finishBtn = document.getElementById('finish-area-btn');
    const clearBtn = document.getElementById('clear-area-btn');
    const undoBtn = document.getElementById('undo-vertex-btn');
    if (countEl) countEl.textContent = areaVertices.length ? areaVertices.length + ' pt' + (areaVertices.length > 1 ? 's' : '') : '';
    if (finishBtn) finishBtn.style.display = areaVertices.length >= 3 ? 'inline-block' : 'none';
    if (clearBtn) clearBtn.style.display = areaVertices.length ? 'inline-block' : 'none';
    if (undoBtn) undoBtn.disabled = !areaVertices.length;
}

// Sets up autocomplete filtering for the modal form's country search input.
// Provides a dropdown of matching country names as the user types.
function setupModalCountrySearch(form) {
    const input = form.countrySearch;
    const dropdown = form.querySelector('.country-dropdown');
    const hiddenInput = form.countryValue;
    if (!input || !dropdown) return;

    const allNames = getAllCountryNames();
    if (!allNames.length) return;

    // Show filtered results as the user types
    input.addEventListener('input', () => {
        const query = input.value.trim().toLowerCase();
        if (!query) {
            dropdown.style.display = 'none';
            hiddenInput.value = '';
            return;
        }
        const matches = allNames.filter(n => n.toLowerCase().includes(query)).slice(0, 10);
        if (!matches.length) {
            dropdown.style.display = 'none';
            return;
        }
        dropdown.innerHTML = matches.map(n =>
            `<div class="country-option${n === hiddenInput.value ? ' selected' : ''}" data-name="${n}">${n}</div>`
        ).join('');
        dropdown.style.display = 'block';

        // Bind click on each dropdown option
        dropdown.querySelectorAll('.country-option').forEach(opt => {
            opt.addEventListener('click', () => {
                hiddenInput.value = opt.dataset.name;
                input.value = opt.dataset.name;
                dropdown.style.display = 'none';
            });
        });
    });

    // Hide dropdown when clicking outside
    const hideHandler = (e) => {
        if (!input.contains(e.target) && !dropdown.contains(e.target)) {
            dropdown.style.display = 'none';
        }
    };
    document.addEventListener('click', hideHandler);

    // Pre-fill if a country was already selected
    if (hiddenInput.value) {
        input.value = hiddenInput.value;
    }
}

// Sets up the country search dropdown with filtering and selection
function setupCountrySearch() {
    const input = document.getElementById('country-search-input');
    const dropdown = document.getElementById('country-dropdown');
    if (!input || !dropdown) return;

    const allNames = getAllCountryNames();
    if (!allNames.length) return;

    // Show filtered results as the user types
    input.addEventListener('input', () => {
        const query = input.value.trim().toLowerCase();
        if (!query) {
            dropdown.style.display = 'none';
            return;
        }
        const matches = allNames.filter(n => n.toLowerCase().includes(query)).slice(0, 15);
        if (!matches.length) {
            dropdown.style.display = 'none';
            return;
        }
        dropdown.innerHTML = matches.map(n =>
            `<div class="country-option${n === selectedCountry ? ' selected' : ''}" data-name="${n}">${n}</div>`
        ).join('');
        dropdown.style.display = 'block';

        // Bind click on each dropdown option — highlight country and open the form
        dropdown.querySelectorAll('.country-option').forEach(opt => {
            opt.addEventListener('click', () => {
                selectCountry(opt.dataset.name);
                input.value = opt.dataset.name;
                dropdown.style.display = 'none';
                // Open the event form with the selected country's centroid
                const feature = getCountryFeature(opt.dataset.name);
                const centroid = feature ? getCountryCentroid(feature) : { lat: 0, lon: 0 };
                showEventForm(centroid.lat, centroid.lon, 'country');
            });
        });
    });

    // Hide dropdown when clicking outside
    document.addEventListener('click', (e) => {
        if (!input.contains(e.target) && !dropdown.contains(e.target)) {
            dropdown.style.display = 'none';
        }
    });

    // Pre-fill if a country was already selected
    if (selectedCountry) {
        input.value = selectedCountry;
    }
}

// Selects a country for the country placement mode.
// Highlights the country on the globe and updates the UI.
function selectCountry(name) {
    selectedCountry = name;
    const display = document.getElementById('country-selected-display');
    const nameEl = document.getElementById('country-selected-name');
    if (display) display.style.display = '';
    if (nameEl) nameEl.textContent = name;

    // Remove previous highlight
    if (countryHighlightMesh) {
        markersGroup.remove(countryHighlightMesh);
        countryHighlightMesh = null;
    }

    // Create new country highlight
    const feature = getCountryFeature(name);
    if (feature) {
        const polys = feature.geometry.type === 'MultiPolygon'
            ? feature.geometry.coordinates
            : [feature.geometry.coordinates];

        const group = new THREE.Group();
        polys.forEach(polygon => {
            const outerRing = polygon[0];
            const verts = outerRing.map(c => latLonToVector3(c[1], c[0], 1.006));

            if (verts.length >= 3) {
                const positions = [];
                for (let i = 1; i < verts.length - 1; i++) {
                    const a = verts[0], b = verts[i], c = verts[i + 1];
                    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
                }
                const geo = new THREE.BufferGeometry();
                geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
                geo.computeVertexNormals();
                const fillMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
                    color: 0x4488cc, transparent: true, opacity: 0.35,
                    side: THREE.DoubleSide, depthWrite: false
                }));
                group.add(fillMesh);
            }

            const borderMat = new THREE.LineBasicMaterial({
                color: 0x6699cc, transparent: true, opacity: 0.8
            });
            const borderPts = verts.concat(verts[0]);
            group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(borderPts), borderMat));
        });

        countryHighlightMesh = group;
        markersGroup.add(group);
    }
}

// Clears all placement state: vertices, preview polygon, country highlight
function clearPlacementState() {
    // Clear area vertices
    for (const m of areaVertexMeshes) markersGroup.remove(m);
    areaVertexMeshes = [];
    areaVertices = [];
    if (areaPreviewGroup) {
        markersGroup.remove(areaPreviewGroup);
        areaPreviewGroup = null;
    }
    // Clear country highlight
    if (countryHighlightMesh) {
        markersGroup.remove(countryHighlightMesh);
        countryHighlightMesh = null;
    }
    selectedCountry = null;
}

// Undoes the last placed vertex in area placement mode
function undoLastVertex() {
    if (!areaVertices.length) return;
    areaVertices.pop();
    const mesh = areaVertexMeshes.pop();
    if (mesh) markersGroup.remove(mesh);
    // Rebuild the preview polygon with remaining vertices
    rebuildAreaPreview();
    updateAreaControls();
}

// Rebuilds the live preview polygon from the current area vertices.
// Shows a semi-transparent fill and outline while the user is placing points.
function rebuildAreaPreview() {
    if (areaPreviewGroup) {
        markersGroup.remove(areaPreviewGroup);
        areaPreviewGroup = null;
    }
    if (areaVertices.length < 3) return;

    const coords = areaVertices.map(p => [p.lat, p.lon]);
    const g = new THREE.Group();
    const verts = coords.map(c => latLonToVector3(c[0], c[1], 1.008));

    // Fan triangulation for the preview fill
    const positions = [];
    for (let i = 1; i < verts.length - 1; i++) {
        const a = verts[0], b = verts[i], c = verts[i + 1];
        positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color: 0xff4444, transparent: true, opacity: 0.2,
        side: THREE.DoubleSide, depthWrite: false
    }));
    g.add(mesh);

    // Outline connecting all vertices and closing back to the first
    const pts = verts.concat(verts[0]);
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: 0xff4444, transparent: true, opacity: 0.6 })));

    areaPreviewGroup = g;
    markersGroup.add(g);
}

// Adds a vertex point during area placement mode.
// Creates a visible dot on the globe and stores the coordinates.
function addAreaVertex(lat, lon) {
    const dot = new THREE.Mesh(
        new THREE.SphereGeometry(0.013, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xffff88 })
    );
    dot.position.copy(latLonToVector3(lat, lon, 1.03));
    markersGroup.add(dot);
    areaVertexMeshes.push(dot);
    areaVertices.push({ lat, lon });
    rebuildAreaPreview();
    updateAreaControls();
}

// Finishes area placement and opens the event form
function finishAreaPlacement() {
    if (areaVertices.length < 3) return;
    // Use the centroid of the first vertex as the event's primary lat/lon
    showEventForm(areaVertices[0].lat, areaVertices[0].lon, 'area');
}

function togglePlacementMode() {
    placementMode = !placementMode;
    document.getElementById('add-event-btn').classList.toggle('active', placementMode);
    if (tempPlacementMarker) {
        markersGroup.remove(tempPlacementMarker);
        tempPlacementMarker = null;
    }
    document.getElementById('event-modal').style.display = 'none';
    renderer.domElement.style.cursor = placementMode ? 'crosshair' : 'grab';
    if (placementMode) {
        showPlacementUI();
        controls.autoRotate = false;
        // In placement mode: left click is for placing, right click to rotate
        controls.mouseButtons = {
            LEFT: undefined,
            MIDDLE: THREE.MOUSE.DOLLY,
            RIGHT: THREE.MOUSE.ROTATE
        };
        renderer.domElement.addEventListener('contextmenu', preventCtx);
    } else {
        clearPlacementState();
        setDefaultInfoForYear(Number(document.querySelector('.year.active').innerText));
        controls.autoRotate = true;
        controls.mouseButtons = {
            LEFT: THREE.MOUSE.ROTATE,
            MIDDLE: THREE.MOUSE.DOLLY,
            RIGHT: THREE.MOUSE.PAN
        };
        renderer.domElement.removeEventListener('contextmenu', preventCtx);
        pendingLat = null;
        pendingLon = null;
    }
}

function preventCtx(e) {
    if (placementMode) e.preventDefault();
}

// ============================================
// EVENT FORM - handles adding and editing events with location type
// ============================================

// Shows the event creation/editing modal form.
// Sets up the form based on the selected location type.
function showEventForm(lat, lon, type) {
    const modal = document.getElementById('event-modal');
    const form = document.getElementById('event-form');
    document.querySelector('.modal-card h2').textContent = editTarget ? 'Edit Event' : 'Add New Event';
    form.lat.value = lat;
    form.lon.value = lon;
    const activeYear = document.querySelector('.year.active');
    form.year.value = activeYear ? activeYear.innerText : '1939';
    form.title.value = '';
    form.countries.value = '';
    form.description.value = '';
    form.month.value = '';
    form.day.value = '';
    form.theater.value = '';
    form.casualties.value = '';
    form.keyFigures.value = '';

    // Reset image upload state for new event
    clearImageUpload();

    // Set the location type radio in the form
    const locType = type || placementType || 'point';
    const typeRadio = form.querySelector(`input[name="locationType"][value="${locType}"]`);
    if (typeRadio) typeRadio.checked = true;

    // Show/hide country search and lat/lon fields based on type
    updateFormLocationFields(locType);

    // Pre-fill country search if in country mode
    if (locType === 'country' && selectedCountry) {
        form.countryValue.value = selectedCountry;
        form.countrySearch.value = selectedCountry;
    } else {
        form.countryValue.value = '';
        form.countrySearch.value = '';
    }

    // Set up autocomplete for the modal form's country search input
    setupModalCountrySearch(form);

    modal.style.display = 'flex';
}

// Shows or hides form fields based on the location type.
// Country mode hides lat/lon and shows country search.
// Point/Area modes show lat/lon and hide country search.
function updateFormLocationFields(type) {
    const countryRow = document.querySelector('.country-select-row');
    const latlonRow = document.querySelector('.latlon-row');
    if (countryRow) countryRow.style.display = type === 'country' ? '' : 'none';
    if (latlonRow) latlonRow.style.display = type === 'country' ? 'none' : '';
}

// Fills the event form with existing event data for editing.
// Detects the location type and pre-fills all fields accordingly.
function fillEditForm(evt, year) {
    const modal = document.getElementById('event-modal');
    const form = document.getElementById('event-form');
    document.querySelector('.modal-card h2').textContent = 'Edit Event';
    form.title.value = evt.title || '';
    form.countries.value = (evt.countries || []).join(', ');
    form.description.value = evt.description || '';
    form.year.value = year;
    form.month.value = evt.month || '';
    form.day.value = evt.day || '';
    form.theater.value = evt.theater || '';
    form.casualties.value = evt.casualties || '';
    form.keyFigures.value = (evt.keyFigures || []).join(', ');
    form.lat.value = evt.lat;
    form.lon.value = evt.lon;

    // Pre-fill image if the event has one
    clearImageUpload();
    if (evt.image) {
        currentImageData = evt.image;
        showImagePreview(evt.image);
    }

    // Set location type and show/hide appropriate fields
    const locType = getEventLocationType(evt);
    const typeRadio = form.querySelector(`input[name="locationType"][value="${locType}"]`);
    if (typeRadio) typeRadio.checked = true;
    updateFormLocationFields(locType);

    // Pre-fill country data for country events
    if (locType === 'country' && evt.country) {
        form.countryValue.value = evt.country;
        form.countrySearch.value = evt.country;
    } else {
        form.countryValue.value = '';
        form.countrySearch.value = '';
    }

    // Set up autocomplete for the modal form's country search input
    setupModalCountrySearch(form);

    modal.style.display = 'flex';
}

function closeForm() {
    document.getElementById('event-modal').style.display = 'none';
    editTarget = null;
    clearImageUpload();
}

// ============================================
// THEATER FILTERING - dynamically shows/hides markers by theater
// ============================================

// Filters visible markers on the globe by theater.
// When a theater is active, markers whose .theater property does not match
// are hidden by removing them from the scene temporarily.
// Passing null as the theater shows all markers.
function filterMarkersByTheater(theater) {
    const yearEl = document.querySelector('.year.active');
    const year = yearEl ? Number(yearEl.innerText) : 1939;
    const yearEvents = events[year] || [];

    clearMarkers();
    yearEvents.forEach(evt => {
        if (evt._deleted) return;
        if (theater && evt.theater !== theater) return;

        const type = getEventLocationType(evt);
        let mesh = null;

        if (type === 'area' && evt.coords && evt.coords.length >= 3) {
            mesh = renderAreaPolygon(evt.coords, evt);
        } else if (type === 'country' && evt.country) {
            mesh = renderCountryEvent(evt.country, evt);
        } else {
            mesh = new THREE.Mesh(markerGeometry, markerMaterial);
            mesh.position.copy(latLonToVector3(evt.lat, evt.lon, 1.01));
            mesh.userData = evt;
        }

        if (mesh) {
            if (!mesh.userData) mesh.userData = evt;
            markersGroup.add(mesh);
        }
    });
}

// ============================================
// EVENT SUBMISSION - saves new/edited events with location data
// ============================================

function submitNewEvent(formData) {
    const year = parseInt(formData.year) || parseInt(document.querySelector('.year.active').innerText);
    const locType = formData.locationType || 'point';

    if (!formData.title || !formData.description) {
        return;
    }

    // Build the event object based on location type
    const evt = {
        title: formData.title,
        description: formData.description,
        locationType: locType,
    };

    // Include image data if one was uploaded or pasted
    if (currentImageData) {
        evt.image = currentImageData;
    }

    if (formData.month) evt.month = parseInt(formData.month);
    if (formData.day) evt.day = parseInt(formData.day);
    if (formData.theater) evt.theater = formData.theater;
    if (formData.casualties) evt.casualties = formData.casualties;
    if (formData.countries) {
        evt.countries = formData.countries.split(',').map(s => s.trim()).filter(Boolean);
    }
    if (formData.keyFigures) {
        evt.keyFigures = formData.keyFigures.split(',').map(s => s.trim()).filter(Boolean);
    }

    if (locType === 'point') {
        if (!formData.lat || !formData.lon) return;
        evt.lat = parseFloat(formData.lat);
        evt.lon = parseFloat(formData.lon);
    } else if (locType === 'area') {
        if (areaVertices.length >= 3) {
            // Simplify and store the polygon vertices
            const simplified = simplifyPoints(areaVertices);
            evt.coords = simplified.map(p => [p.lat, p.lon]);
            // Use the centroid or first vertex as primary lat/lon
            evt.lat = parseFloat(formData.lat) || areaVertices[0].lat;
            evt.lon = parseFloat(formData.lon) || areaVertices[0].lon;
        } else if (editTarget && editTarget.event.coords) {
            // Editing: preserve existing coords if no new ones were drawn
            evt.coords = editTarget.event.coords;
            evt.lat = editTarget.event.lat;
            evt.lon = editTarget.event.lon;
        } else {
            // Fallback to lat/lon if no area was drawn
            if (!formData.lat || !formData.lon) return;
            evt.lat = parseFloat(formData.lat);
            evt.lon = parseFloat(formData.lon);
        }
    } else if (locType === 'country') {
        const countryName = formData.countryValue || selectedCountry;
        if (!countryName) return;
        evt.country = countryName;
        // Store the country's centroid as lat/lon for eventKey and display
        const feature = getCountryFeature(countryName);
        if (feature) {
            const centroid = getCountryCentroid(feature);
            evt.lat = centroid.lat;
            evt.lon = centroid.lon;
        } else {
            // Fallback if GeoJSON not loaded
            evt.lat = parseFloat(formData.lat) || 0;
            evt.lon = parseFloat(formData.lon) || 0;
        }
    }

    // Handle editing: update existing event
    if (editTarget) {
        const oldKey = eventKey(editTarget.event);
        const oldYear = editTarget.year;
        const newKey = eventKey(evt);
        const sameKey = oldKey === newKey && oldYear === year;

        if (!sameKey) {
            const oldRemoved = (userEvents[oldYear] || []).filter(e => eventKey(e) !== oldKey);
            if (oldRemoved.length > 0) userEvents[oldYear] = oldRemoved;
            else delete userEvents[oldYear];
        }

        if (!userEvents[year]) userEvents[year] = [];
        const existing = userEvents[year].findIndex(e => eventKey(e) === newKey);
        if (existing >= 0) {
            userEvents[year][existing] = evt;
        } else {
            userEvents[year].push(evt);
        }

        if (!sameKey) {
            const baseYear = baseEvents[oldYear];
            if (baseYear) {
                const baseIdx = baseYear.findIndex(e => eventKey(e) === oldKey);
                if (baseIdx >= 0 && !userEvents[oldYear]) userEvents[oldYear] = [];
                if (baseIdx >= 0) {
                    userEvents[oldYear] = userEvents[oldYear] || [];
                    userEvents[oldYear].push({ title: editTarget.event.title, lat: editTarget.event.lat, lon: editTarget.event.lon, _deleted: true });
                }
            }
        }

        editTarget = null;
    } else {
        // Handle new event creation
        if (!userEvents[year]) userEvents[year] = [];
        userEvents[year].push(evt);
    }

    // Clean up empty year arrays
    for (const y in userEvents) {
        if (userEvents[y].length === 0) delete userEvents[y];
    }

    localStorage.setItem('ww2_user_events', JSON.stringify(userEvents));
    mergeEvents();
    buildTheaterBar();
    addMarkersForYear(parseInt(document.querySelector('.year.active').innerText));
    closeForm();
    if (placementMode) togglePlacementMode();
}

function editEvent(evt, year) {
    editTarget = { event: { ...evt }, year };
    fillEditForm(evt, year);
}

function deleteEvent(evt, year) {
    if (!confirm('Delete "' + evt.title + '"?')) return;
    const key = eventKey(evt);
    const removed = (userEvents[year] || []).filter(e => eventKey(e) !== key);
    userEvents[year] = removed;
    if (userEvents[year].length === 0) delete userEvents[year];

    const baseYear = baseEvents[year];
    if (baseYear && baseYear.some(e => eventKey(e) === key)) {
        if (!userEvents[year]) userEvents[year] = [];
        userEvents[year].push({ title: evt.title, lat: evt.lat, lon: evt.lon, _deleted: true });
    }

    localStorage.setItem('ww2_user_events', JSON.stringify(userEvents));
    mergeEvents();
    buildTheaterBar();
    addMarkersForYear(parseInt(document.querySelector('.year.active').innerText));
    setDefaultInfoForYear(year);
}

// ============================================
// CLICK & MOUSE HANDLERS - handle globe interaction for all 3 placement types
// ============================================

renderer.domElement.addEventListener('click', (e) => {
    const rect = renderer.domElement.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);

    if (placementMode && globe) {
        const intersects = raycaster.intersectObject(globe);
        if (intersects.length > 0) {
            const pos = pointToLatLon(intersects[0].point);

            if (placementType === 'point') {
                // Point mode: place a temp marker and open the form immediately
                pendingLat = pos.lat;
                pendingLon = pos.lon;
                if (tempPlacementMarker) markersGroup.remove(tempPlacementMarker);
                const tempGeo = new THREE.SphereGeometry(0.02, 12, 12);
                const tempMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
                tempPlacementMarker = new THREE.Mesh(tempGeo, tempMat);
                tempPlacementMarker.position.copy(latLonToVector3(pos.lat, pos.lon, 1.03));
                markersGroup.add(tempPlacementMarker);
                showEventForm(pos.lat, pos.lon, 'point');

            } else if (placementType === 'area') {
                // Area mode: add a vertex with each click
                addAreaVertex(pos.lat, pos.lon);

            } else if (placementType === 'country') {
                // Country mode: detect which country was clicked, highlight it, and open the form
                const countryName = getCountryAtLonLat(pos.lon, pos.lat);
                if (countryName) {
                    selectCountry(countryName);
                    // Open the event form with the selected country
                    showEventForm(pos.lat, pos.lon, 'country');
                }
            }
        }
        return;
    }

    // Not in placement mode: check if a marker was clicked to show its info
    const intersects = raycaster.intersectObjects(markersGroup.children, true).filter(d => d.object.isMesh);
    if (intersects.length > 0) {
        const clickedEvt = intersects[0].object.userData;
        if (clickedEvt && clickedEvt.title) {
            openViewerModal(clickedEvt);
        } else {
            updateInfoPanel(intersects[0].object.userData);
        }
    }
});

// Double-click handler: finishes area placement when enough vertices exist
renderer.domElement.addEventListener('dblclick', (e) => {
    if (placementMode && placementType === 'area' && areaVertices.length >= 3) {
        e.preventDefault();
        finishAreaPlacement();
    }
});

// Removes points that are extremely close together.
// Makes the area smoother and smaller.
function simplifyPoints(points, minDistance = 0.5) {

    if (points.length < 3) return points;

    const result = [points[0]];

    for (let i = 1; i < points.length; i++) {

        const prev = result[result.length - 1];

        const dLat = points[i].lat - prev.lat;
        const dLon = points[i].lon - prev.lon;

        const distance = Math.sqrt(dLat*dLat + dLon*dLon);

        if (distance >= minDistance) {
            result.push(points[i]);
        }

    }

    return result;

}

// Mouse move handler: shows cursor feedback and hover effects
renderer.domElement.addEventListener('mousemove', (e) => {
    const rect = renderer.domElement.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);

    if (placementMode) {
        renderer.domElement.style.cursor = 'crosshair';
        hoveredMarker = null;
        return;
    }

    // Hover detection on markers when not in placement mode
    const intersects = raycaster.intersectObjects(markersGroup.children, true).filter(d => d.object.isMesh);
    const hit = intersects.length > 0 ? intersects[0].object : null;
    renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
    hoveredMarker = hit;
});

// ============================================
// TIMELINE & UI EVENT HANDLERS
// ============================================

document.querySelectorAll('.year').forEach(button => {
    button.addEventListener('click', (e) => {
        if (placementMode) togglePlacementMode();
        document.querySelectorAll('.year').forEach(b => b.classList.remove('active'));
        e.target.classList.add('active');
        const selectedYear = Number(e.target.innerText);
        addMarkersForYear(selectedYear);
        setDefaultInfoForYear(selectedYear);
    });
});

// Listen for location type radio changes in the form to show/hide fields
document.querySelectorAll('input[name="locationType"]').forEach(radio => {
    radio.addEventListener('change', () => {
        updateFormLocationFields(radio.value);
    });
});

document.getElementById('event-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target;
    // Get the selected location type from the radio buttons
    const locTypeRadio = form.querySelector('input[name="locationType"]:checked');
    submitNewEvent({
        year: form.year.value,
        title: form.title.value,
        lat: form.lat.value,
        lon: form.lon.value,
        description: form.description.value,
        month: form.month.value,
        day: form.day.value,
        theater: form.theater.value,
        casualties: form.casualties.value,
        countries: form.countries.value,
        keyFigures: form.keyFigures.value,
        locationType: locTypeRadio ? locTypeRadio.value : 'point',
        countryValue: form.countryValue ? form.countryValue.value : '',
        imageData: form.imageData ? form.imageData.value : '',
    });
});

document.getElementById('cancel-event').addEventListener('click', () => { closeForm(); if (placementMode) togglePlacementMode(); });

document.getElementById('add-event-btn').addEventListener('click', togglePlacementMode);

document.getElementById('export-btn').addEventListener('click', () => {
    const merged = {};
    for (const year in baseEvents) {
        merged[year] = [...baseEvents[year]];
    }
    for (const year in userEvents) {
        if (!merged[year]) merged[year] = [];
        merged[year] = merged[year].concat(userEvents[year]);
    }
    const blob = new Blob([JSON.stringify(merged, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'events.json';
    a.click();
    URL.revokeObjectURL(url);
});

// ============================================
// EVENT VIEWER MODAL - displays event details in a styled popup
// ============================================

// Opens the event viewer modal and populates it with event data.
// Called when a marker is clicked outside of placement mode.
function openViewerModal(evt) {
    if (!evt) return;
    const modal = document.getElementById('viewer-modal');
    const locType = getEventLocationType(evt);

    document.getElementById('viewer-title').textContent = evt.title || 'Untitled Event';

    // Build date string
    let dateStr = '';
    if (evt.year || document.querySelector('.year.active')) {
        dateStr = evt.year || document.querySelector('.year.active').innerText;
    }
    if (evt.month) {
        dateStr = (MONTH_NAMES[evt.month] || '') + (evt.day ? ' ' + evt.day + ', ' : ' ') + dateStr;
    }
    document.getElementById('viewer-date').textContent = dateStr;

    // Theater tag
    const theaterEl = document.getElementById('viewer-theater');
    if (evt.theater) {
        theaterEl.textContent = evt.theater;
        theaterEl.style.display = '';
    } else {
        theaterEl.style.display = 'none';
    }

    // Location type badge
    const badgeEl = document.getElementById('viewer-location-badge');
    if (locType === 'area') {
        badgeEl.textContent = 'Area';
        badgeEl.className = 'viewer-location-badge loc-area';
        badgeEl.style.display = '';
    } else if (locType === 'country') {
        badgeEl.textContent = 'Country';
        badgeEl.className = 'viewer-location-badge loc-country';
        badgeEl.style.display = '';
    } else {
        badgeEl.textContent = 'Point';
        badgeEl.className = 'viewer-location-badge loc-point';
        badgeEl.style.display = '';
    }

    // Image / media slot
    const mediaSlot = document.getElementById('viewer-media-slot');
    const viewerImg = document.getElementById('viewer-image');
    if (evt.image) {
        viewerImg.src = evt.image;
        mediaSlot.style.display = '';
    } else {
        mediaSlot.style.display = 'none';
        viewerImg.src = '';
    }

    // Description
    document.getElementById('viewer-description').textContent = evt.description || '';

    // Countries
    const countriesRow = document.getElementById('viewer-countries');
    if (evt.countries && evt.countries.length) {
        document.getElementById('viewer-countries-value').textContent = evt.countries.join(', ');
        countriesRow.style.display = '';
    } else {
        countriesRow.style.display = 'none';
    }

    // Key figures
    const figuresRow = document.getElementById('viewer-figures');
    if (evt.keyFigures && evt.keyFigures.length) {
        document.getElementById('viewer-figures-value').textContent = evt.keyFigures.join(', ');
        figuresRow.style.display = '';
    } else {
        figuresRow.style.display = 'none';
    }

    // Casualties
    const casualtiesRow = document.getElementById('viewer-casualties');
    if (evt.casualties) {
        document.getElementById('viewer-casualties-value').textContent = evt.casualties;
        casualtiesRow.style.display = '';
    } else {
        casualtiesRow.style.display = 'none';
    }

    // Location text
    let locText = '';
    if (locType === 'area' && evt.coords) {
        locText = 'Area: ' + evt.coords.length + ' vertices';
    } else if (locType === 'country' && evt.country) {
        locText = 'Country: ' + evt.country;
    } else if (evt.lat != null && evt.lon != null) {
        locText = evt.lat.toFixed(2) + ', ' + evt.lon.toFixed(2);
    }
    document.getElementById('viewer-location-text').textContent = locText;

    // Wire up Edit/Delete buttons to reuse existing functions
    const yearEl = document.querySelector('.year.active');
    const year = yearEl ? yearEl.innerText : null;
    document.getElementById('viewer-edit-btn').onclick = () => {
        closeViewerModal();
        if (year) editEvent(evt, year);
    };
    document.getElementById('viewer-delete-btn').onclick = () => {
        closeViewerModal();
        if (year) deleteEvent(evt, year);
    };

    // Trigger visual highlight for area/country events on the globe
    if (locType === 'area' || locType === 'country') {
        highlightEventRegion(evt);
    }

    modal.style.display = 'flex';
}

function closeViewerModal() {
    document.getElementById('viewer-modal').style.display = 'none';
}

// Placeholder function to trigger a visual highlight/overlay on a specific
// region of the globe for area or country events. Currently highlights by
// rotating the camera to face the event's centroid.
// TODO: Add animated camera fly-to and temporary region glow effect.
function highlightEventRegion(evt) {
    const locType = getEventLocationType(evt);
    if (!evt.lat || !evt.lon) return;
    // For future implementation: animate camera to face the event
    // and temporarily increase the opacity of the region overlay.
}

// Bind close button and overlay click
document.getElementById('viewer-close').addEventListener('click', closeViewerModal);
document.getElementById('viewer-modal').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeViewerModal();
});

// ============================================
// IMAGE UPLOAD SYSTEM - file explorer, drag-drop, and clipboard paste
// ============================================

let currentImageData = null; // Base64 data URL of the currently staged image

// Initializes the image upload zone: file input, drag-drop, clipboard paste.
// Called once on page load and again each time the event form is opened.
function initImageUpload() {
    const dropZone = document.getElementById('image-drop-zone');
    const fileInput = document.getElementById('image-file-input');
    const preview = document.getElementById('image-preview');
    const placeholder = document.getElementById('image-placeholder');
    const removeBtn = document.getElementById('image-remove-btn');
    const dataInput = document.getElementById('image-data-input');
    if (!dropZone) return;

    // Click to open file explorer
    dropZone.addEventListener('click', (e) => {
        if (e.target === removeBtn || e.target.closest('.image-remove-btn')) return;
        fileInput.click();
    });

    // File input change handler
    fileInput.addEventListener('change', () => {
        if (fileInput.files && fileInput.files[0]) {
            processImageFile(fileInput.files[0]);
        }
    });

    // Drag-and-drop handlers
    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('drag-over');
    });

    dropZone.addEventListener('dragleave', () => {
        dropZone.classList.remove('drag-over');
    });

    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('drag-over');
        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
            processImageFile(e.dataTransfer.files[0]);
        }
    });

    // Clipboard paste handler - global listener
    document.addEventListener('paste', handlePaste);

    // Remove image button
    removeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        clearImageUpload();
    });
}

// Handles the clipboard paste event.
// Checks for image data in the paste clipboard and processes it.
function handlePaste(e) {
    // Only process paste when the event form modal is open
    const modal = document.getElementById('event-modal');
    if (!modal || modal.style.display === 'none') return;

    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;

    for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
            e.preventDefault();
            const blob = items[i].getAsFile();
            processImageFile(blob);
            showPasteToast('Image pasted from clipboard');
            return;
        }
    }
}

// Converts an image File/Blob into a Base64 data URL and updates the preview.
// Uses FileReader for broad browser compatibility.
function processImageFile(file) {
    if (!file || !file.type.startsWith('image/')) return;

    const reader = new FileReader();
    reader.onload = (e) => {
        currentImageData = e.target.result;
        showImagePreview(currentImageData);
    };
    reader.readAsDataURL(file);
}

// Updates the drop zone UI to show the image preview and hide the placeholder.
function showImagePreview(dataUrl) {
    const preview = document.getElementById('image-preview');
    const placeholder = document.getElementById('image-placeholder');
    const removeBtn = document.getElementById('image-remove-btn');
    const dropZone = document.getElementById('image-drop-zone');
    const dataInput = document.getElementById('image-data-input');

    if (preview) {
        preview.src = dataUrl;
        preview.style.display = '';
    }
    if (placeholder) placeholder.style.display = 'none';
    if (removeBtn) removeBtn.style.display = '';
    if (dropZone) dropZone.classList.add('has-image');
    if (dataInput) dataInput.value = dataUrl;
}

// Clears the image upload state and resets the UI.
function clearImageUpload() {
    currentImageData = null;
    const preview = document.getElementById('image-preview');
    const placeholder = document.getElementById('image-placeholder');
    const removeBtn = document.getElementById('image-remove-btn');
    const dropZone = document.getElementById('image-drop-zone');
    const fileInput = document.getElementById('image-file-input');
    const dataInput = document.getElementById('image-data-input');

    if (preview) { preview.style.display = 'none'; preview.src = ''; }
    if (placeholder) placeholder.style.display = '';
    if (removeBtn) removeBtn.style.display = 'none';
    if (dropZone) dropZone.classList.remove('has-image');
    if (fileInput) fileInput.value = '';
    if (dataInput) dataInput.value = '';
}

// Shows a brief toast notification (e.g. "Image pasted from clipboard").
function showPasteToast(message) {
    const existing = document.querySelector('.paste-toast');
    if (existing) existing.remove();
    const toast = document.createElement('div');
    toast.className = 'paste-toast';
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => { if (toast.parentNode) toast.remove(); }, 2200);
}

// Initialize image upload on page load
initImageUpload();
// ============================================

function animate() {
    requestAnimationFrame(animate);
    if (cloudMesh) {
        cloudMesh.rotation.y += 0.0008;
    }
    if (glowMesh) {
        glowMesh.rotation.y += 0.0002;
    }
    const time = Date.now() * 0.003;
    markersGroup.children.forEach((child, i) => {
        // Pulse point markers
        if (child.isMesh && child !== tempPlacementMarker) {
            const base = child === hoveredMarker ? 1.0 : 0.85;
            const pulse = base + Math.sin(time + i * 1.5) * 0.15;
            child.scale.set(pulse, pulse, pulse);
        }
        // Subtle pulsing for area polygon fills and country highlight fills
        if (child.isGroup) {
            child.children.forEach((sub, j) => {
                if (sub.isMesh && sub.material && sub.material.transparent) {
                    const baseOp = sub.material.userData?.baseOpacity || sub.material.opacity;
                    if (!sub.material.userData) sub.material.userData = {};
                    sub.material.userData.baseOpacity = baseOp;
                    sub.material.opacity = baseOp + Math.sin(time + i + j) * 0.03;
                }
            });
        }
    });
    controls.update();
    renderer.render(scene, camera);
}

loadEvents();
animate();
