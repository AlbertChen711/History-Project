// 1. Setup Scene, Camera, and Renderer
const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(
    45,             
    850 / 520,      
    0.1,            
    1000            
);
camera.position.z = 3.0; // Pulled back slightly so it doesn't clip

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setSize(850, 520);

// Double-check that the element exists before appending
const container = document.getElementById("globe-container");
if (container) {
    container.appendChild(renderer.domElement);
} else {
    console.error("Could not find #globe-container in the HTML!");
}

// 2. Add Lighting
const ambientLight = new THREE.AmbientLight(0xffffff, 0.6); 
scene.add(ambientLight);

const directionalLight = new THREE.DirectionalLight(0xfff5e6, 1.0); 
directionalLight.position.set(5, 3, 5);
scene.add(directionalLight);

// 3. Create a Wireframe Globe (Guaranteed to render without texture errors)
// 3. Create the Globe Mesh with a Vintage Map Texture
const geometry = new THREE.SphereGeometry(1, 64, 64); // Increased segments to 64 for a smoother sphere

const textureLoader = new THREE.TextureLoader();

// This is a publicly available, high-res antique world map texture
const vintageMapUrl = 'https://raw.githubusercontent.com/turban/webgl-earth/master/images/antique-hd.jpg';

const worldTexture = textureLoader.load(
    vintageMapUrl,
    // Success callback
    () => { console.log("Texture loaded successfully!"); },
    // Progress callback (undefined)
    undefined,
    // Error callback
    (err) => { console.error("An error occurred loading the texture:", err); }
); 

const material = new THREE.MeshStandardMaterial({
    map: worldTexture,    // Wraps the image texture around the globe
    roughness: 0.9,       // Keeps it looking like flat, matte paper rather than shiny plastic
    metalness: 0.1        // Low metalness prevents harsh glares
});

const globe = new THREE.Mesh(geometry, material);
scene.add(globe);

// 4. Animation Loop
function animate() {
    requestAnimationFrame(animate);
    globe.rotation.y += 0.003; // Slowly spinning
    renderer.render(scene, camera);
}
animate();

// 5. Timeline Click Event Listeners
document.querySelectorAll('.year').forEach(button => {
    button.addEventListener('click', (e) => {
        const selectedYear = e.target.innerText;
        document.getElementById('info').innerHTML = `
            <h2>Year: ${selectedYear}</h2>
            <p>You selected ${selectedYear}. This is where we will map out the WW2 battles for this year.</p>
        `;
    });
});