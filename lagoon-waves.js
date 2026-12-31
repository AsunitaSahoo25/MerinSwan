import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js";

const canvas = document.getElementById("lagoon-wave-canvas");
const contactSection = document.getElementById("contact");
const stage = canvas?.parentElement;

if (canvas && stage && contactSection) {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const COLOR_DARK = new THREE.Color("#2879AD");
  const COLOR_PRIMARY = new THREE.Color("#55A9DE");
  const COLOR_LIGHT = new THREE.Color("#A9D8F2");

  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(44, 1, 0.1, 100);
  camera.position.set(0, 3.2, 9.6);
  camera.lookAt(0, -1.0, 0);

  let geometry = null;
  let material = null;
  let points = null;
  let cols = 0;
  let rows = 0;
  let baseCoords = null;

  function buildWavePoints(isMobile) {
    if (points) {
      scene.remove(points);
      geometry.dispose();
    }

    cols = isMobile ? 44 : 64;
    rows = isMobile ? 24 : 34;
    const count = cols * rows;

    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const alphas = new Float32Array(count);
    baseCoords = new Float32Array(count * 2);

    const width = 22.0;
    const depth = 11.0;
    const tmpColor = new THREE.Color();

    let idx = 0;
    for (let r = 0; r < rows; r++) {
      const nz = r / (rows - 1); // 0 (back) -> 1 (front)
      const z = (nz - 0.54) * depth;

      for (let c = 0; c < cols; c++) {
        const nx = c / (cols - 1); // 0 (left) -> 1 (right)
        const x = (nx - 0.5) * width;

        baseCoords[idx * 2] = x;
        baseCoords[idx * 2 + 1] = z;

        positions[idx * 3] = x;
        positions[idx * 3 + 1] = 0;
        positions[idx * 3 + 2] = z;

        // Blend dark blue in deeper/foreground bands, primary in mid, light blue on crests
        const band = 0.5 + 0.5 * Math.sin(nx * Math.PI * 1.4 + nz * 2.2);
        if (nz < 0.35) {
          tmpColor.copy(COLOR_LIGHT).lerp(COLOR_PRIMARY, nz / 0.35);
        } else if (band < 0.5) {
          tmpColor.copy(COLOR_DARK).lerp(COLOR_PRIMARY, band * 2);
        } else {
          tmpColor.copy(COLOR_PRIMARY).lerp(COLOR_LIGHT, (band - 0.5) * 2);
        }

        colors[idx * 3] = tmpColor.r;
        colors[idx * 3 + 1] = tmpColor.g;
        colors[idx * 3 + 2] = tmpColor.b;

        // Gentle vertical fade at far back/front so dots span clearly end-to-end
        const zFade = Math.sin(nz * Math.PI);
        const edgeFade = 0.45 + 0.55 * Math.pow(zFade, 0.6);

        sizes[idx] = (isMobile ? 2.4 : 2.8) + (1 - nz * 0.25) * 1.4;
        alphas[idx] = (0.58 + 0.38 * edgeFade) * (0.65 + 0.35 * nz);

        idx++;
      }
    }

    geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute("aAlpha", new THREE.BufferAttribute(alphas, 1));

    if (!material) {
      material = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        },
        vertexShader: `
          attribute float aSize;
          attribute float aAlpha;
          attribute vec3 aColor;
          uniform float uPixelRatio;
          varying float vAlpha;
          varying vec3 vColor;

          void main() {
            vAlpha = aAlpha;
            vColor = aColor;
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = aSize * uPixelRatio * (11.5 / -mvPosition.z);
            gl_Position = projectionMatrix * mvPosition;
          }
        `,
        fragmentShader: `
          varying float vAlpha;
          varying vec3 vColor;

          void main() {
            float d = length(gl_PointCoord - vec2(0.5));
            float circle = smoothstep(0.5, 0.28, d);
            if (circle <= 0.01) discard;
            gl_FragColor = vec4(vColor, circle * vAlpha);
          }
        `,
      });
    }

    points = new THREE.Points(geometry, material);
    scene.add(points);
  }

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const wavePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1.35);
  const hitPoint = new THREE.Vector3();
  const pointerTarget = new THREE.Vector2(0, 0);
  const pointerCurrent = new THREE.Vector2(0, 0);
  let pointerActive = false;
  let pointerStrength = 0;

  contactSection.addEventListener("pointermove", (e) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    pointerNdc.set(nx, ny);

    raycaster.setFromCamera(pointerNdc, camera);
    if (raycaster.ray.intersectPlane(wavePlane, hitPoint)) {
      pointerTarget.set(
        Math.max(-16.0, Math.min(16.0, hitPoint.x)),
        Math.max(-6.5, Math.min(6.5, hitPoint.z))
      );
      pointerActive = true;
    }
  });

  contactSection.addEventListener("pointerleave", () => {
    pointerActive = false;
  });

  function updateWaves(time) {
    if (!geometry || !baseCoords) return;

    pointerCurrent.lerp(pointerTarget, 0.08);
    const targetStrength = pointerActive ? 1 : 0;
    pointerStrength += (targetStrength - pointerStrength) * 0.07;

    const posAttr = geometry.getAttribute("position");
    const arr = posAttr.array;
    const count = cols * rows;
    const hasPointer = pointerStrength > 0.005;
    const px = pointerCurrent.x;
    const pz = pointerCurrent.y;

    for (let i = 0; i < count; i++) {
      const bx = baseCoords[i * 2];
      const bz = baseCoords[i * 2 + 1];

      const wave1 = Math.sin(bx * 0.62 + time * 0.55) * 0.34;
      const wave2 = Math.cos(bz * 0.85 - time * 0.42) * 0.25;
      const wave3 = Math.sin(bx * 0.75 + bz * 0.6 + time * 0.7) * 0.12;

      let x = bx;
      let y = wave1 + wave2 + wave3 - 1.35;
      let z = bz;

      if (hasPointer) {
        const dx = bx - px;
        const dz = bz - pz;
        const distSq = dx * dx + dz * dz;
        if (distSq < 9.0) {
          const dist = Math.sqrt(distSq);
          const falloff = Math.exp(-distSq / 2.6) * pointerStrength;
          const ripple = Math.cos(dist * 2.8 - time * 3.2) * 0.36 + 0.28;
          y += ripple * falloff;

          if (dist > 0.001) {
            const push = (0.28 * falloff) / (dist + 0.6);
            x += (dx / dist) * push;
            z += (dz / dist) * push;
          }
        }
      }

      arr[i * 3] = x;
      arr[i * 3 + 1] = y;
      arr[i * 3 + 2] = z;
    }

    posAttr.needsUpdate = true;
  }

  function resize() {
    const rect = stage.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();

    if (material) material.uniforms.uPixelRatio.value = dpr;

    const shouldMobile = w < 640;
    if (!points || (shouldMobile && cols !== 44) || (!shouldMobile && cols !== 64)) {
      buildWavePoints(shouldMobile);
    }
  }

  resize();
  updateWaves(0);
  renderer.render(scene, camera);

  let rafId = null;
  let isVisible = false;
  const startTime = performance.now();

  function tick(now) {
    if (!isVisible || reduceMotion.matches) {
      rafId = null;
      return;
    }
    const elapsed = (now - startTime) * 0.001;
    updateWaves(elapsed);
    renderer.render(scene, camera);
    rafId = requestAnimationFrame(tick);
  }

  function startLoop() {
    if (!rafId && isVisible && !reduceMotion.matches) {
      rafId = requestAnimationFrame(tick);
    }
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  if ("ResizeObserver" in window) {
    const ro = new ResizeObserver(() => {
      resize();
      if (!rafId) renderer.render(scene, camera);
    });
    ro.observe(stage);
  } else {
    window.addEventListener("resize", resize);
  }

  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(
      (entries) => {
        isVisible = entries.some((entry) => entry.isIntersecting);
        if (isVisible) startLoop();
        else stopLoop();
      },
      { rootMargin: "120px" }
    );
    io.observe(contactSection);
  } else {
    isVisible = true;
    startLoop();
  }

  reduceMotion.addEventListener("change", () => {
    if (reduceMotion.matches) {
      stopLoop();
      updateWaves(0);
      renderer.render(scene, camera);
    } else if (isVisible) {
      startLoop();
    }
  });
}
