import {
  ACESFilmicToneMapping, Box3, Color, DirectionalLight, PlaneGeometry, ShadowMaterial, PMREMGenerator, VSMShadowMap, HemisphereLight,
  MathUtils, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Texture, Vector3,
  WebGLRenderer, type Object3D,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { sides, type ModelVariant, type SectionId } from './product';
import { createFabricAtlas } from './fabric';
import type { Designs } from './configuration';
import type { ArtworkImages } from './artwork';

const initialDirection = new Vector3(0.72, 0.16, 1.35).normalize();

function disposeModel(root: Object3D) {
  const geometries = new Set<Mesh['geometry']>();
  const materials = new Set<MeshStandardMaterial>();
  const textures = new Set<Texture>();
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    geometries.add(node.geometry);
    for (const material of [node.material].flat()) {
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value instanceof Texture) textures.add(value);
      }
    }
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
  const images = new Set<ImageBitmap>();
  textures.forEach((texture) => {
    if (texture.image instanceof ImageBitmap) images.add(texture.image);
    texture.dispose();
  });
  images.forEach((image) => image.close());
}

export function createViewer(host: HTMLDivElement, variant: ModelVariant) {
  const renderer = new WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.80;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = VSMShadowMap;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  host.append(renderer.domElement);

  const scene = new Scene();
  const camera = new PerspectiveCamera(35, 1, 0.01, 150);
  camera.position.copy(initialDirection).multiplyScalar(6);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.minPolarAngle = 0.1;
  controls.maxPolarAngle = Math.PI * 0.70;

  const generator = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = generator.fromScene(room, 0.04);
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.8;
  room.dispose();
  generator.dispose();
  const sky = new HemisphereLight('#fffaf2', '#99938d', 0.65);
  const key = new DirectionalLight('#ffefd7', 2.7);
  key.position.set(4, 7, 5);
  const fill = new DirectionalLight('#e4ebff', 0.65);
  fill.position.set(-5, 4, -3);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 5, bottom: -4, near: 0.1, far: 20 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(512, 512);
  key.shadow.radius = 16;
  key.shadow.bias = -0.0004;
  const floor = new Mesh(new PlaneGeometry(22, 22), new ShadowMaterial({ opacity: 0.12 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.012;
  floor.receiveShadow = true;
  scene.add(sky, key, fill, floor);

  const request = new AbortController();
  let model: Object3D | undefined;
  let fabric: ReturnType<typeof createFabricAtlas> | undefined;
  let liveDesign: { designs: Designs; images: ArtworkImages } | undefined;
  let loading = true;
  let radius = 2;
  let disposed = false;


  function render() {
    renderer.render(scene, camera);
  }

  function reset() {
    const vertical = MathUtils.degToRad(camera.fov / 2);
    const horizontal = Math.atan(Math.tan(vertical) * camera.aspect);
    const distance = radius / Math.sin(Math.min(vertical, horizontal)) * 0.92;
    controls.minDistance = radius * 0.75;
    controls.maxDistance = Math.max(radius * 8, distance * 1.6);
    camera.position.copy(controls.target).addScaledVector(initialDirection, distance);
    controls.update();
    render();
  }

  function resize() {
    if (!host.clientWidth || !host.clientHeight) return;
    camera.aspect = host.clientWidth / host.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(host.clientWidth, host.clientHeight, false);
    if (loading) reset();
    else render();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(host);
  controls.addEventListener('change', render);
  resize();

  function focus(section: SectionId) {
    const side = sides.find(({ id }) => section.startsWith(id + '-'));
    const [x, z] = side?.direction ?? [0, 1];
    const elevation = section === 'lining' ? -0.6 : section.endsWith('-roof') ? 0.62 : 0.14;
    const distance = Math.max(camera.position.distanceTo(controls.target), radius * 2.6);
    camera.position.copy(controls.target).add(new Vector3(x, elevation, z).setLength(distance));
    controls.update();
  }

  function updateDesign(designs: Designs, images: ArtworkImages) {
    if (!fabric) return;
    liveDesign = { designs, images };
    fabric.paint(designs, images);
    render();
  }

  function capturePreviews(designs: Designs, images: ArtworkImages) {
    if (disposed || !fabric) throw new Error('Wait for the 3D preview to finish loading.');
    const width = 1200;
    const height = 760;
    const exportCamera = camera.clone();
    exportCamera.aspect = width / height;
    exportCamera.updateProjectionMatrix();
    const distance = radius / Math.sin(MathUtils.degToRad(exportCamera.fov / 2)) * 1.04;
    const pixelRatio = renderer.getPixelRatio();
    const previousBackground = scene.background;

    try {
      scene.background = new Color('#eeeae8');
      renderer.setPixelRatio(1);
      renderer.setSize(width, height, false);
      fabric.paint(designs, images);

      return [initialDirection, new Vector3(-1, 0.57, -1.28)].map((direction) => {
        exportCamera.position.copy(controls.target)
          .addScaledVector(direction.clone().normalize(), distance);
        exportCamera.lookAt(controls.target);
        renderer.render(scene, exportCamera);
        return renderer.domElement.toDataURL('image/jpeg', 0.93);
      });
    } finally {
      scene.background = previousBackground;
      renderer.setPixelRatio(pixelRatio);
      if (liveDesign) fabric.paint(liveDesign.designs, liveDesign.images);
      resize();
    }
  }

  async function load() {
    const assetUrl = new URL(
      import.meta.env.BASE_URL + 'models/' + encodeURIComponent(variant.file),
      document.baseURI,
    );
    const response = await fetch(assetUrl, { signal: request.signal });
    if (!response.ok) throw new Error(`Model request failed (${response.status})`);
    const { scene: root } = await new GLTFLoader().parseAsync(await response.arrayBuffer(), '');
    if (disposed) {
      disposeModel(root);
      return;
    }
    model = root;
    const bounds = new Box3().setFromObject(root);
    const size = bounds.getSize(new Vector3());
    const longestSide = Math.max(size.x, size.y, size.z);
    if (!Number.isFinite(longestSide) || longestSide <= 0) throw new Error('Empty tent model');
    const center = bounds.getCenter(new Vector3());
    const scale = 3.6 / longestSide;
    root.scale.multiplyScalar(scale);
    root.position.multiplyScalar(scale);
    root.position.sub(new Vector3(center.x, bounds.min.y, center.z).multiplyScalar(scale));
    root.updateMatrixWorld(true);
    radius = size.length() * scale / 2;
    controls.target.set(0, size.y * scale / 2, 0);
    root.traverse(node => { if (node instanceof Mesh) node.castShadow = true; });
    scene.add(root);

    fabric = createFabricAtlas(root);
    loading = false;
    reset();
    return fabric.outlines;
  }

  return {
    load,
    reset,
    focus,
    updateDesign,
    capturePreviews,
    zoom(factor: number) {
      const offset = camera.position.clone().sub(controls.target);
      const distance = MathUtils.clamp(offset.length() * factor, controls.minDistance, controls.maxDistance);
      camera.position.copy(controls.target).add(offset.setLength(distance));
      controls.update();
      render();
    },
    dispose() {
      disposed = true;
      request.abort();
      observer.disconnect();
      controls.dispose();
      if (model) disposeModel(model);
      floor.geometry.dispose();
      floor.material.dispose();
      key.shadow.dispose();
      environment.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
