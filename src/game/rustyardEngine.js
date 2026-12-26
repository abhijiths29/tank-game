import * as THREE from 'three';
import { buildIllustratedMapCanvases } from './illustratedMap';
import { createToonGrassField } from './toonGrass';
import { createWarehouseFactory } from './warehouseMesh';
import { buildTurretForWeapon, getHullById } from './tankCatalog';
import { createPyroluxSystem } from './pyroluxExplosion';
import { loadFbxTank } from './fbxTankLoader';
import { createSphereXLakeMaterial, sampleLakeWaveHeight, LAKE_CONFIG, NIGHT_WATER_CONFIG } from './spherexLakeWater';

/**
 * Mounts the Rustyard Tanks Three.js engine onto the given host element.
 * Returns a cleanup function suitable for React useEffect unmount / StrictMode.
 */
export async function mountRustyardGame(host, signal, callbacks = {}) {
  const report = (progress, stage, detail = '') => {
    if (typeof callbacks.onProgress === 'function') {
      callbacks.onProgress({ progress, stage, detail });
    }
  };
  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));

  report(8, 'Loading 3D mesh buffers', 'nature.json + warehouse.json');
  const [res, whRes] = await Promise.all([
    fetch('./assets/nature.json', { signal }),
    fetch('./assets/warehouse.json', { signal }),
  ]);
  if (!res.ok) throw new Error('Failed to load ./assets/nature.json');
  const NATURE = await res.json();
  const warehouseData = whRes.ok ? await whRes.json() : null;
  if (signal?.aborted) return null;

  // Preload and decode all PNG/JPEG textures during the loading screen so frame 1 is stutter-free.
  const texManifest = [
    ['ntex:all', './assets/ntex-all.png'],
    ['ntex:bark', './assets/ntex-bark.jpg'],
    ['ntex:leaf', './assets/ntex-leaf.png'],
    ['tex:na', './assets/tex-na.jpg'],
    ['tex:nb', './assets/tex-nb.jpg'],
    ['tex:fo', './assets/tex-fo.jpg'],
    ['tex:ca', './assets/tex-ca.jpg'],
    ['mud:color', './assets/mud/color.jpg'],
    ['mud:normal', './assets/mud/normal.jpg'],
    ['mud:roughness', './assets/mud/roughness.jpg'],
  ];
  const preloaded = {};
  const preloadLoader = new THREE.TextureLoader();
  let texDone = 0;
  report(16, 'Loading environment textures', `0 / ${texManifest.length} textures`);
  await Promise.all(
    texManifest.map(([key, url]) =>
      new Promise((resolve) => {
        preloadLoader.load(
          url,
          (tex) => {
            tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
            tex.anisotropy = 4;
            preloaded[key] = tex;
            texDone++;
            const pct = 16 + Math.round((texDone / texManifest.length) * 42);
            report(pct, 'Loading environment textures', `${texDone} / ${texManifest.length} textures`);
            resolve();
          },
          undefined,
          () => {
            texDone++;
            resolve();
          }
        );
      })
    )
  );
  if (signal?.aborted) {
    Object.values(preloaded).forEach((t) => t.dispose?.());
    return null;
  }

  report(64, 'Building terrain & river shaders', 'Generating elevation, roads, and water');
  await nextFrame();
  if (signal?.aborted) {
    Object.values(preloaded).forEach((t) => t.dispose?.());
    return null;
  }

  let _engineReady = false;
  const _listeners = [];
  const _intervals = [];
  const _timeouts = [];
  const _on = (target, type, fn, opts) => {
    target.addEventListener(type, fn, opts);
    _listeners.push(() => target.removeEventListener(type, fn, opts));
  };
  const _interval = (fn, ms) => {
    const id = window.setInterval(fn, ms);
    _intervals.push(id);
    return id;
  };
  const _timeout = (fn, ms) => {
    const id = window.setTimeout(fn, ms);
    _timeouts.push(id);
    return id;
  };
  void _timeout;

const $=id=>document.getElementById(id),V=THREE.Vector3,rnd=(a,b)=>a+Math.random()*(b-a),HALF=450;
// Prefer computer controls whenever the primary device has a precise pointer and hover.
const computerDevice=window.matchMedia('(hover: hover) and (pointer: fine)').matches;
document.body.classList.toggle('computer-controls',computerDevice);
host.replaceChildren();
const R=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});R.shadowMap.enabled=true;R.shadowMap.type=THREE.PCFShadowMap;R.domElement.style.cssText='position:fixed;inset:0;width:100%;height:100%;display:block;';host.prepend(R.domElement);
const _maxAniso=Math.min(4,R.capabilities.getMaxAnisotropy()||1);
const scene=new THREE.Scene();scene.background=new THREE.Color(0xa9c4d4);scene.fog=new THREE.Fog(0xb8ccda,150,520);
const cam=new THREE.PerspectiveCamera(68,1,.5,1400);
const qualityCap=1;
function size(){R.setPixelRatio(Math.min(devicePixelRatio,qualityCap));R.setSize(innerWidth,innerHeight);cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix()}
_on(window,'resize',size);size();
const hemi=new THREE.HemisphereLight(0xe8f4ff,0x4a3c28,.75);scene.add(hemi);
const sun=new THREE.DirectionalLight(0xffe2b0,1.15);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);
Object.assign(sun.shadow.camera,{left:-48,right:48,top:48,bottom:-48,near:1,far:175});
sun.shadow.bias=-0.00025;sun.shadow.normalBias=0.04;sun.shadow.radius=1.5;scene.add(sun,sun.target);

// mud patches: x, z, radius
const MUD=[[0,30,13],[-45,-20,17],[50,10,15],[-20,70,12],[35,-60,18],[-75,45,14]];
const inMud=(x,z)=>MUD.some(([a,b,r])=>Math.hypot(x-a,z-b)<r+1.5*Math.sin(x*.7)*Math.cos(z*.6));
// rice fields: centre x, z, half width, half depth
const RICE=[[55,55,26,20],[-62,42,24,22],[25,-28,20,16]];
const inRice=(x,z)=>RICE.some(([a,b,w,d])=>Math.abs(x-a)<w&&Math.abs(z-b)<d);
// terrain: hills, bumps and an icy mountain range in the north
const step=(a,b,v)=>{const t=Math.max(0,Math.min(1,(v-a)/(b-a)));return t*t*(3-2*t)};
const BUILDINGS=[
  // Classic battlefield houses/buildings
  {x:-72,z:-48,r:10,kind:'house',rot:.18},
  {x:78,z:-58,r:10,kind:'house',rot:1.1},
  {x:-48,z:120,r:10,kind:'house',rot:.7},
  {x:65,z:135,r:10,kind:'house',rot:-1.2},
  {x:-205,z:22,r:10,kind:'house',rot:.45},
  {x:182,z:-82,r:10,kind:'house',rot:-.85},
  // Industrial Warehouse.rbxm compounds (replaces 2 old spots + adds 3 new!)
  {x:-130,z:42,r:11.5,kind:'warehouse',rot:-.35},
  {x:125,z:35,r:11.5,kind:'warehouse',rot:2.2},
  {x:18,z:-92,r:11.5,kind:'warehouse',rot:.12},
  {x:-145,z:168,r:11.5,kind:'warehouse',rot:1.55},
  {x:152,z:155,r:11.5,kind:'warehouse',rot:-1.35},
];
// Build direct dirt spur paths from EVERY building & the Old Church to the nearest point on the main road!
const SPUR_ROADS=[...BUILDINGS,{x:-158,z:-112,r:10}].map(b=>{
  const rx=18*Math.sin(b.z*.035);
  return{x0:rx,z0:b.z,x1:b.x,z1:b.z};
}).filter(s=>Math.abs(s.x1-s.x0)>10);
const distToSpur=(x,z)=>{
  for(const s of SPUR_ROADS){
    const minX=Math.min(s.x0,s.x1),maxX=Math.max(s.x0,s.x1);
    if(x>=minX-3&&x<=maxX+3&&Math.abs(z-s.z0)<3.0)return true;
  }
  return false;
};
// Gently rolling open plains with scattered small hills (not big mountains) and low scenic ridges far to the north.
const SMALL_HILLS=[
  [-55,-15,28,3.6],
  [58,-22,26,3.2],
  [-28,62,32,4.1],
  [102,48,30,3.8],
  [-108,-68,34,4.2],
  [118,-95,30,3.5],
  [-185,18,36,4.5],
  [185,-12,34,4.0],
  [-88,-215,38,4.6],
  [92,-228,36,4.3],
  [-245,-190,40,4.8],
  [240,-185,38,4.2],
  [-210,108,34,3.9],
  [208,96,32,3.7],
  [-12,-240,34,3.8],
  [16,-315,38,4.4],
  [-155,-305,36,4.1],
  [165,-310,36,4.0],
];
const smallHillH=(x,z)=>{let s=0;for(const [hx,hz,r,amp] of SMALL_HILLS){const dx=x-hx,dz=z-hz,d2=dx*dx+dz*dz,rr=r*r;if(d2<rr*2.2)s+=amp*Math.exp(-d2/(rr*0.62))}return s};
const baseTerrainH=(x,z)=>1.45*Math.sin(x*.022)*Math.cos(z*.025)+0.75*Math.sin((x+z)*.038+2)+0.1*Math.sin(x*.35)*Math.sin(z*.38)+smallHillH(x,z)+step(130,260,z)*(7+4.2*Math.sin(x*.04)*Math.cos(z*.045)+1.6*Math.sin(x*.09+z*.07));
// Flatten a broad construction pad beneath every building, blending naturally into the surrounding hillside.
// river bed carved across the south of the map
const riverZ=x=>-125+18*Math.sin(x*.02);
// Keep the river's water surface and channel floor at one consistent elevation.
const RIVER_LEVEL=baseTerrainH(0,riverZ(0))-1.2;
const riverY=x=>RIVER_LEVEL,riverDist=(x,z)=>Math.abs(z-riverZ(x));
const H=(x,z)=>{const h=H0(x,z),d=riverDist(x,z);if(d>=22)return h;const y=riverY(x),bed=y-1.2+1.6*step(6,11,d),k=step(11,22,d);return bed*(1-k)+h*k};
const H0=(x,z)=>{let h=baseTerrainH(x,z);for(const b of BUILDINGS){const d=Math.hypot(x-b.x,z-b.z),blend=1-step(11,22,d);if(blend>0)h=h*(1-blend)+baseTerrainH(b.x,b.z)*blend;}return h};
const road=(x,z)=>Math.abs(x-18*Math.sin(z*.035))<4;
const onDirtRoad=road;
const offroad=(x,z)=>Math.abs(z+55-25*Math.sin(x*.03))<2.5||Math.abs(x-90-20*Math.sin(z*.05))<2.5||Math.abs(x+100-30*Math.sin(z*.025))<2.5||distToSpur(x,z);
const icy=(x,z)=>z>135+8*Math.sin(x*.08)||H(x,z)>8.5;
const tint=(x,z)=>riverDist(x,z)<13?0x6e5f45:inMud(x,z)?(Math.sin(x*1.3)*Math.cos(z*1.1)>0?0x35220f:0x55391f):inRice(x,z)&&!road(x,z)&&!offroad(x,z)?0x3b2a19:icy(x,z)?(H(x,z)>10.5?0xffffff:0xcfe2ee):road(x,z)?0x9c8158:offroad(x,z)?0x7d6342:H(x,z)>5?0x8a8a5c:H(x,z)<-2.2?0x55753c:0x6f9446;
function tex(base,marks,w,h,rep){
  const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');g.fillStyle=base;g.fillRect(0,0,256,256);
  for(let i=0;i<2600;i++){g.fillStyle=marks[i%marks.length];g.fillRect(rnd(0,256),rnd(0,256),rnd(1,w),rnd(2,h))}
  const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rep,rep);t.anisotropy=8;return t
}
const tg=new THREE.PlaneGeometry(HALF*2,HALF*2,300,300);tg.rotateX(-Math.PI/2);
const tp=tg.attributes.position,cols=[],C=new THREE.Color();
for(let i=0;i<tp.count;i++){const x=tp.getX(i),z=tp.getZ(i);tp.setY(i,H(x,z));C.set(tint(x,z)).offsetHSL(0,0,rnd(-.03,.03));cols.push(C.r,C.g,C.b)}
tg.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));tg.computeVertexNormals();
const ground=new THREE.Mesh(tg,new THREE.MeshLambertMaterial({vertexColors:true,map:tex('#8ca85d',['#b3c77a','#678b45','#78964b','#d0bd79','#526f39'],2,4,64)}));ground.receiveShadow=true;
ground.material.onBeforeCompile=sh=>{
  sh.vertexShader='varying vec3 gW;varying float gUp;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ngW=(modelMatrix*vec4(position,1.)).xyz;gUp=normal.y;');
  sh.fragmentShader=`varying vec3 gW;varying float gUp;
  float gh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float gn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(gh(i),gh(i+vec2(1,0)),f.x),mix(gh(i+vec2(0,1)),gh(i+vec2(1,1)),f.x),f.y);}
  `+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
  float big=gn(gW.xz*.035),mid=gn(gW.xz*.19),fine=gn(gW.xz*1.7);
  diffuseColor.rgb*=.78+big*.3+mid*.14+fine*.12;
  diffuseColor.rgb*=mix(vec3(1.),vec3(1.18,1.04,.76),smoothstep(.45,.8,gn(gW.xz*.06+9.)));
  float rock=smoothstep(.07,.22,1.-gUp+(mid-.5)*.05);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.23,.21,.19)*(.7+fine*.5+mid*.3),rock);`);
};scene.add(ground);
// Realistic PBR mud patches (Ground050) draped directly over the terrain at every MUD zone
const mudPatchDisposables=[];
if(preloaded['mud:color']){
  const mudColorTex=preloaded['mud:color'];
  const mudNormalTex=preloaded['mud:normal']||null;
  const mudRoughTex=preloaded['mud:roughness']||null;
  [mudColorTex,mudNormalTex,mudRoughTex].forEach(t=>{if(t){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=_maxAniso}});

  const makeMudAlpha=(seed)=>{
    const s=256,c=document.createElement('canvas');c.width=c.height=s;
    const ctx=c.getContext('2d'),img=ctx.createImageData(s,s),d=img.data;
    for(let y=0;y<s;y++)for(let x=0;x<s;x++){
      const nx=(x/(s-1))*2-1,ny=(y/(s-1))*2-1;
      const dist=Math.hypot(nx,ny);
      const ang=Math.atan2(ny,nx);
      const wobble=0.11*Math.sin(ang*3+seed)+0.06*Math.cos(ang*5-seed*1.7)+0.03*Math.sin(ang*9+seed*0.6);
      const edge=1-step(0.54+wobble,0.92+wobble,dist);
      const v=Math.max(0,Math.min(255,Math.round(edge*255)));
      const i=(y*s+x)*4;d[i]=d[i+1]=d[i+2]=v;d[i+3]=255;
    }
    ctx.putImageData(img,0,0);
    const t=new THREE.CanvasTexture(c);t.needsUpdate=true;return t;
  };

  MUD.forEach(([mx,mz,mr],idx)=>{
    const pad=mr+4.0;
    const seg=28;
    const geo=new THREE.PlaneGeometry(pad*2,pad*2,seg,seg);
    geo.rotateX(-Math.PI/2);
    const pos=geo.attributes.position;
    const uv=geo.attributes.uv;
    for(let i=0;i<pos.count;i++){
      const lx=pos.getX(i),lz=pos.getZ(i);
      pos.setY(i,H(mx+lx,mz+lz)+0.045);
    }
    geo.computeVertexNormals();
    // Separate alpha UV (0..1) while tiling the mud PBR maps smoothly by world size
    geo.setAttribute('uv2',uv.clone());
    const alphaTex=makeMudAlpha(idx*2.17+0.8);
    const mat=new THREE.MeshStandardMaterial({
      map:mudColorTex,
      normalMap:mudNormalTex,
      normalScale:new THREE.Vector2(1.2,1.2),
      roughnessMap:mudRoughTex,
      roughness:0.78,
      metalness:0.08,
      transparent:true,
      depthWrite:false,
      polygonOffset:true,
      polygonOffsetFactor:-1,
      polygonOffsetUnits:-1,
    });
    // Use raw 0..1 UVs for the feathered radial edge mask while tiling PBR mud maps cleanly!
    mat.onBeforeCompile=sh=>{
      sh.uniforms.uMudMask={value:alphaTex};
      sh.vertexShader='varying vec2 vMudMaskUv;\n'+sh.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvMudMaskUv=uv;'
      );
      sh.fragmentShader='uniform sampler2D uMudMask;varying vec2 vMudMaskUv;\n'+sh.fragmentShader.replace(
        '#include <dithering_fragment>',
        'gl_FragColor.a *= texture2D(uMudMask, vMudMaskUv).r;\n#include <dithering_fragment>'
      );
    };
    mat.customProgramCacheKey=()=>'mud-pbr-patch';
    // Repeat PBR textures by patch size (~1 tile per 7m)
    const rep=Math.max(2,Math.round((pad*2)/7));
    const cTex=mudColorTex.clone();cTex.repeat.set(rep,rep);cTex.needsUpdate=true;
    mat.map=cTex;
    if(mudNormalTex){const nTex=mudNormalTex.clone();nTex.repeat.set(rep,rep);nTex.needsUpdate=true;mat.normalMap=nTex;mudPatchDisposables.push(nTex)}
    if(mudRoughTex){const rTex=mudRoughTex.clone();rTex.repeat.set(rep,rep);rTex.needsUpdate=true;mat.roughnessMap=rTex;mudPatchDisposables.push(rTex)}
    mudPatchDisposables.push(geo,mat,alphaTex,cTex);

    const m=new THREE.Mesh(geo,mat);
    m.position.set(mx,0,mz);
    m.receiveShadow=true;
    m.renderOrder=1;
    scene.add(m);
  });
}
// Dynamic weather-aware atmospheric sky dome (horizon -> mid -> zenith + solar scatter glow).
const skyUniforms={
  uHorizon:{value:new THREE.Color(0xff843d)},
  uMid:{value:new THREE.Color(0xc4586a)},
  uZenith:{value:new THREE.Color(0x272452)},
  uSunDir:{value:new THREE.Vector3(.82,.19,.54).normalize()},
  uSunGlowColor:{value:new THREE.Color(0xffa44a)},
  uSunGlowAmt:{value:.85},
};
const sky=new THREE.SphereGeometry(950,32,16);
const domeMat=new THREE.ShaderMaterial({
  uniforms:skyUniforms,
  side:THREE.BackSide,
  depthWrite:false,
  fog:false,
  vertexShader:`varying vec3 vDir;void main(){vDir=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
  fragmentShader:`uniform vec3 uHorizon,uMid,uZenith,uSunDir,uSunGlowColor;uniform float uSunGlowAmt;varying vec3 vDir;
  void main(){
    float h=clamp(vDir.y,0.0,1.0);
    vec3 col=mix(uHorizon,uMid,smoothstep(0.0,0.24,h));
    col=mix(col,uZenith,smoothstep(0.18,0.78,h));
    float sd=max(dot(normalize(vDir),normalize(uSunDir)),0.0);
    col+=uSunGlowColor*(pow(sd,6.0)*0.42+pow(sd,32.0)*0.55)*uSunGlowAmt;
    gl_FragColor=vec4(col,1.0);
  }`,
});
const dome=new THREE.Mesh(sky,domeMat);scene.add(dome);
// Subtle starry night dome (fades in smoothly during NIGHT mode)
const starGeo=new THREE.BufferGeometry(),starPos=new Float32Array(550*3);
for(let i=0;i<550;i++){
  const th=Math.random()*Math.PI*2,ph=Math.acos(0.14+Math.random()*0.86),r=880;
  starPos[i*3]=r*Math.sin(ph)*Math.cos(th);starPos[i*3+1]=r*Math.cos(ph);starPos[i*3+2]=r*Math.sin(ph)*Math.sin(th);
}
starGeo.setAttribute('position',new THREE.BufferAttribute(starPos,3));
const starMat=new THREE.PointsMaterial({color:0xddeaff,size:3.2,sizeAttenuation:false,transparent:true,opacity:0,depthWrite:false,fog:false});
const stars=new THREE.Points(starGeo,starMat);stars.frustumCulled=false;scene.add(stars);
// Natural day cycle: SUNRISE -> DAYTIME (SUNNY / RAIN / FOG / SNOW) -> SUNSET -> NIGHT -> repeat.
const weatherNames=['SUNRISE','SUNNY','RAIN','FOG','SNOW','SUNSET','NIGHT'];
const daytimeWeatherNames=['SUNNY','RAIN','FOG','SNOW'];
let weatherMode='SUNNY',weatherPref='AUTO',dayPhase='DAY',weatherClock=75,weatherBoost=0;
const weatherNow={
  bg:new THREE.Color(0xd27a4d),fog:new THREE.Color(0xcf784d),near:95,far:440,light:1.38,hemi:.58,rain:0,snow:0,
  skyTint:new THREE.Color(0xffb584),cloudOpacity:.78,sunOpacity:1,
  horizon:new THREE.Color(0xff803a),mid:new THREE.Color(0xc4566a),zenith:new THREE.Color(0x26244f),
  sunColor:new THREE.Color(0xff8432),hemiSky:new THREE.Color(0xff9c70),hemiGround:new THREE.Color(0x3e2428),
  sunDiscColor:new THREE.Color(0xffa93e),sunGlowColor:new THREE.Color(0xff5a22),sunGlowAmt:.9,sunGlowScale:1.9,
  sunDir:new THREE.Vector3(.82,.19,.54).normalize(),
};
let weatherTarget={
  ...weatherNow,
  bg:weatherNow.bg.clone(),fog:weatherNow.fog.clone(),skyTint:weatherNow.skyTint.clone(),
  horizon:weatherNow.horizon.clone(),mid:weatherNow.mid.clone(),zenith:weatherNow.zenith.clone(),
  sunColor:weatherNow.sunColor.clone(),hemiSky:weatherNow.hemiSky.clone(),hemiGround:weatherNow.hemiGround.clone(),
  sunDiscColor:weatherNow.sunDiscColor.clone(),sunGlowColor:weatherNow.sunGlowColor.clone(),
  sunDir:weatherNow.sunDir.clone(),
};
// Rain uses tapered-looking short streaks; snow uses soft drifting flakes.
const rainGeo=new THREE.BufferGeometry(),rainPositions=new Float32Array(650*2*3),rainBase=[];
for(let i=0;i<650;i++){const x=rnd(-48,48),y=rnd(2,42),z=rnd(-48,48);rainBase.push([x,y,z]);const n=i*6;rainPositions.set([x,y,z,x-.16,y-.95,z-.06],n)}
rainGeo.setAttribute('position',new THREE.BufferAttribute(rainPositions,3));
const rain=new THREE.LineSegments(rainGeo,new THREE.LineBasicMaterial({color:0xc9e5f2,transparent:true,opacity:0,depthWrite:false,linewidth:1}));rain.frustumCulled=false;scene.add(rain);
const snowGeo=new THREE.BufferGeometry(),snowPositions=new Float32Array(420*3);
for(let i=0;i<420;i++)snowPositions.set([rnd(-48,48),rnd(1,38),rnd(-48,48)],i*3);
snowGeo.setAttribute('position',new THREE.BufferAttribute(snowPositions,3));
const snow=new THREE.Points(snowGeo,new THREE.PointsMaterial({color:0xf4f8ff,size:.23,transparent:true,opacity:0,depthWrite:false,sizeAttenuation:true}));snow.frustumCulled=false;scene.add(snow);
// Thunderstorm lightning: a jagged sky bolt plus a brief local world-light flash.
const lightningMat=new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0,depthWrite:false,fog:false});
const lightningGlow=new THREE.MeshBasicMaterial({color:0x6fa8ff,transparent:true,opacity:0,depthWrite:false,fog:false,blending:THREE.AdditiveBlending});
const lightningBolt=new THREE.Group();lightningBolt.visible=false;scene.add(lightningBolt);
const boltGeo=new THREE.CylinderGeometry(1,1,1,6,1,true),impactGeo=new THREE.SphereGeometry(1,16,8);
// burn marks left where bolts hit
const scorches=Array.from({length:6},()=>{const m=new THREE.Mesh(new THREE.CircleGeometry(3.2,20),new THREE.MeshBasicMaterial({color:0x0c0906,transparent:true,opacity:.7,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4}));m.visible=false;scene.add(m);return m});
let scorchNext=0;
function boltSegment(a,b,r){
  const d=b.clone().sub(a),len=d.length();
  [[r,lightningMat],[r*4,lightningGlow]].forEach(([w,mat])=>{const m=new THREE.Mesh(boltGeo,mat);m.position.copy(a).addScaledVector(d,.5);m.scale.set(w,len,w);m.quaternion.setFromUnitVectors(new V(0,1,0),d.clone().normalize());m.renderOrder=5;lightningBolt.add(m)});
}
const lightningLight=new THREE.PointLight(0xdceeff,0,230,1.35);scene.add(lightningLight);
let lightningWait=2,lightningFlash=0,lightningPeak=0,lightningBurst=0;
function makeLightning(x,z){
  lightningBolt.clear();
  const gy=H(x,z),hit=new V(x,gy,z),top=new V(x+rnd(-14,14),gy+80,z+rnd(-14,14)),steps=18;
  let prev=top;
  for(let i=1;i<=steps;i++){
    const t=i/steps,j=i===steps?0:2.8;
    const next=top.clone().lerp(hit,t).add(new V(rnd(-j,j),rnd(-j,j)*.4,rnd(-j,j)));
    boltSegment(prev,next,.14+(1-t)*.08);
    if(i%4===2){let q=next;for(let k=0;k<4;k++){const n=q.clone().add(new V(rnd(-4,4),-rnd(1,4),rnd(-4,4)));n.y=Math.max(n.y,H(n.x,n.z)+.5);boltSegment(q,n,.06);q=n}}
    prev=next;
  }
  // bright burst and sparks skittering over the ground at the strike point
  const burst=new THREE.Mesh(impactGeo,lightningGlow);burst.position.copy(hit);burst.scale.set(3.5,2,3.5);lightningBolt.add(burst);
  for(let k=0;k<9;k++){const a=k/9*Math.PI*2+rnd(-.3,.3),l=rnd(2.5,6),ex=x+Math.cos(a)*l,ez=z+Math.sin(a)*l;
    const mid=new V((x+ex)/2,H((x+ex)/2,(z+ez)/2)+rnd(.5,2),(z+ez)/2);boltSegment(hit,mid,.07);boltSegment(mid,new V(ex,H(ex,ez)+.1,ez),.04)}
  const mark=scorches[scorchNext++%scorches.length],e=1.5;
  mark.position.set(x,gy+.12,z);mark.quaternion.setFromUnitVectors(new V(0,0,1),new V(H(x-e,z)-H(x+e,z),2*e,H(x,z-e)-H(x,z+e)).normalize());mark.visible=true;
  lightningBolt.visible=true;
  lightningLight.position.set(x,gy+6,z);lightningPeak=1;lightningFlash=.8;lightningBurst=0;
}

// Procedural volumetric-style cloud shell: multi-octave 3D noise creates
// broad cumulus masses, wispy edges and layered internal shading without puff spheres.
const cloudUniforms={uTime:{value:0},uCoverage:{value:.48},uOpacity:{value:.9},uTint:{value:new THREE.Color(0xffffff)},uSunDir:{value:new V(.64,.61,.47).normalize()}};
const cloudShellGeo=new THREE.SphereGeometry(930,28,16);
const cloudShellMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,depthTest:true,side:THREE.BackSide,fog:false,uniforms:cloudUniforms,
 vertexShader:`varying vec3 vDir; void main(){vDir=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
 fragmentShader:`
 precision mediump float; varying vec3 vDir; uniform float uTime,uCoverage,uOpacity; uniform vec3 uTint,uSunDir;
 float hash31(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
 float noise3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.0-2.0*f);return mix(mix(mix(hash31(i),hash31(i+vec3(1,0,0)),f.x),mix(hash31(i+vec3(0,1,0)),hash31(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash31(i+vec3(0,0,1)),hash31(i+vec3(1,0,1)),f.x),mix(hash31(i+vec3(0,1,1)),hash31(i+vec3(1,1,1)),f.x),f.y),f.z);}
 float fbm(vec3 p){float v=0.0,a=.55;for(int i=0;i<3;i++){v+=noise3(p)*a;p=p*2.07+vec3(13.1,7.7,3.4);a*=.48;}return v;}
 void main(){vec3 d=normalize(vDir);
 float horizon=smoothstep(.035,.22,d.y);if(horizon<.002)discard;
 vec3 p=d*vec3(5.4,3.2,5.4)+vec3(uTime*.003,0.0,-uTime*.0018);
 float billow=fbm(p)*.78+noise3(p*2.9+vec3(4.2,1.7,8.1))*.22;
 float threshold=mix(.69,.43,uCoverage);float cloud=smoothstep(threshold-.08,threshold+.11,billow)*horizon;
 float light=dot(normalize(d+vec3(0.0,.13,0.0)),normalize(uSunDir));float shade=mix(.58,1.12,smoothstep(-.2,.75,light));
 vec3 col=mix(vec3(.48,.56,.63),vec3(.98,.99,1.0),shade)*uTint;
 gl_FragColor=vec4(col,cloud*uOpacity*.88);if(gl_FragColor.a<.015)discard;
 }`});
const cloudShell=new THREE.Mesh(cloudShellGeo,cloudShellMat);cloudShell.frustumCulled=false;cloudShell.renderOrder=1;scene.add(cloudShell);
const sunVisual=new THREE.Group();
const sunDisc=new THREE.Mesh(new THREE.SphereGeometry(10,32,24),new THREE.MeshBasicMaterial({color:0xffe6a1,transparent:true,opacity:1,depthWrite:false,depthTest:false,fog:false}));sunVisual.add(sunDisc);
const sunGlow=new THREE.Mesh(new THREE.SphereGeometry(22,32,24),new THREE.MeshBasicMaterial({color:0xffd77a,transparent:true,opacity:.26,depthWrite:false,depthTest:false,fog:false}));sunVisual.add(sunGlow);sunVisual.frustumCulled=false;sunVisual.renderOrder=6;scene.add(sunVisual);
function setWeather(mode){
  weatherMode=mode;
  const settings={
    SUNRISE:{
      bg:0xe6ab8c,fog:0xe3b8a2,near:110,far:470,light:1.22,hemi:.66,rain:0,snow:0,
      skyTint:0xffd4b5,cloudOpacity:.72,sunOpacity:1,
      horizon:0xffb07c,mid:0xe89ca6,zenith:0x4b74b5,
      sunColor:0xffc288,hemiSky:0xffd4be,hemiGround:0x4e3c34,
      sunDiscColor:0xffe0a6,sunGlowColor:0xff9c5e,sunGlowAmt:.72,sunGlowScale:1.65,
      sunDir:[-.80,.22,-.56],
    },
    SUNSET:{
      bg:0xcf7245,fog:0xd47d4e,near:95,far:445,light:1.42,hemi:.56,rain:0,snow:0,
      skyTint:0xffa878,cloudOpacity:.78,sunOpacity:1,
      horizon:0xff7d36,mid:0xc2546a,zenith:0x24224d,
      sunColor:0xff812e,hemiSky:0xff9c70,hemiGround:0x3e2428,
      sunDiscColor:0xffb042,sunGlowColor:0xff5820,sunGlowAmt:.95,sunGlowScale:1.95,
      sunDir:[.82,.19,.54],
    },
    NIGHT:{
      bg:0x11203b,fog:0x132440,near:72,far:360,light:.95,hemi:.62,rain:0,snow:0,
      skyTint:0x365285,cloudOpacity:.38,sunOpacity:1,
      horizon:0x1e355e,mid:0x10203c,zenith:0x060d1e,
      sunColor:0x9ec4ff,hemiSky:0x567ac2,hemiGround:0x1d2638,
      sunDiscColor:0xe6f2ff,sunGlowColor:0x7eb4ff,sunGlowAmt:.72,sunGlowScale:1.65,
      sunDir:[-.45,.58,-.68],
    },
    SUNNY:{
      bg:0x9fc6df,fog:0xb8ccda,near:150,far:520,light:1.18,hemi:.68,rain:0,snow:0,
      skyTint:0xffffff,cloudOpacity:.68,sunOpacity:1,
      horizon:0xe6d8c2,mid:0x8fb4d6,zenith:0x2f5f9e,
      sunColor:0xffe2b0,hemiSky:0xe8f4ff,hemiGround:0x4a3c28,
      sunDiscColor:0xffe6a1,sunGlowColor:0xffd77a,sunGlowAmt:.25,sunGlowScale:1.0,
      sunDir:[.64,.61,.47],
    },
    RAIN:{
      bg:0x657783,fog:0x788993,near:55,far:260,light:.48,hemi:.52,rain:.9,snow:0,
      skyTint:0x66737f,cloudOpacity:1,sunOpacity:.12,
      horizon:0x7d8a92,mid:0x586670,zenith:0x2c3640,
      sunColor:0xb8c8d4,hemiSky:0x8ea0ad,hemiGround:0x2f3530,
      sunDiscColor:0xd4dee4,sunGlowColor:0x9eb0ba,sunGlowAmt:.08,sunGlowScale:.9,
      sunDir:[.64,.61,.47],
    },
    FOG:{
      bg:0x9ca9a5,fog:0xaeb9b2,near:10,far:115,light:.58,hemi:.64,rain:0,snow:0,
      skyTint:0xb8c0b9,cloudOpacity:.9,sunOpacity:.18,
      horizon:0xbec6be,mid:0x9aa6a0,zenith:0x62706d,
      sunColor:0xdce0d5,hemiSky:0xc2ccc5,hemiGround:0x44483f,
      sunDiscColor:0xebeae0,sunGlowColor:0xcfd2c4,sunGlowAmt:.12,sunGlowScale:1.1,
      sunDir:[.64,.55,.47],
    },
    SNOW:{
      bg:0xaabac7,fog:0xc4d0d8,near:48,far:220,light:.66,hemi:.72,rain:0,snow:.92,
      skyTint:0xe0e8ef,cloudOpacity:.96,sunOpacity:.38,
      horizon:0xd8e2e8,mid:0xa8bccb,zenith:0x5c758c,
      sunColor:0xeef4fa,hemiSky:0xdce9f2,hemiGround:0x5b646a,
      sunDiscColor:0xf6f9fc,sunGlowColor:0xcce0ee,sunGlowAmt:.18,sunGlowScale:1.05,
      sunDir:[.64,.52,.47],
    },
  }[mode]||null;
  if(!settings)return;
  weatherTarget={
    ...settings,
    bg:new THREE.Color(settings.bg),
    fog:new THREE.Color(settings.fog),
    skyTint:new THREE.Color(settings.skyTint),
    horizon:new THREE.Color(settings.horizon),
    mid:new THREE.Color(settings.mid),
    zenith:new THREE.Color(settings.zenith),
    sunColor:new THREE.Color(settings.sunColor),
    hemiSky:new THREE.Color(settings.hemiSky),
    hemiGround:new THREE.Color(settings.hemiGround),
    sunDiscColor:new THREE.Color(settings.sunDiscColor),
    sunGlowColor:new THREE.Color(settings.sunGlowColor),
    sunDir:new THREE.Vector3(...settings.sunDir).normalize(),
  };
  $('info').dataset.weather=mode;
}
// Render directly to the antialiased canvas for locked high FPS across laptops & tablets.
// (Multi-pass MSAA bloom/grade offscreen targets are disabled by default to avoid 3x-5x GPU stalls.)
const post=null;
let fxOn=false;
function draw(){
  R.setRenderTarget(null);
  R.render(scene,cam);
}
void fxOn;
function updateWeather(dt){
  if(weatherPref==='AUTO'){
    weatherClock-=dt;
    if(weatherClock<=0){
      if(dayPhase==='SUNRISE'){
        // After sunrise, move into daytime (sunny, rain, fog, or snow).
        dayPhase='DAY';
        const pickDay=Math.random()<0.45?'SUNNY':daytimeWeatherNames[Math.floor(Math.random()*daytimeWeatherNames.length)];
        setWeather(pickDay);
        weatherClock=rnd(85,125);
      }else if(dayPhase==='DAY'){
        // Chance to shift daytime weather once before moving to sunset.
        if(Math.random()<0.35){
          const others=daytimeWeatherNames.filter(n=>n!==weatherMode);
          setWeather(others[Math.floor(Math.random()*others.length)]);
          weatherClock=rnd(60,90);
        }else{
          dayPhase='SUNSET';
          setWeather('SUNSET');
          weatherClock=rnd(70,95);
        }
      }else if(dayPhase==='SUNSET'){
        // After sunset, transition into moonlit NIGHT mode.
        dayPhase='NIGHT';
        setWeather('NIGHT');
        weatherClock=rnd(70,95);
      }else{
        // After night, begin a fresh sunrise.
        dayPhase='SUNRISE';
        setWeather('SUNRISE');
        weatherClock=rnd(55,75);
      }
    }
  }
  const tau=weatherBoost>0?.45:32;
  if(weatherBoost>0)weatherBoost=Math.max(0,weatherBoost-dt);
  const blend=1-Math.exp(-dt/tau);weatherNow.bg.lerp(weatherTarget.bg,blend);weatherNow.fog.lerp(weatherTarget.fog,blend);
  for(const key of ['near','far','light','hemi','rain','snow','cloudOpacity','sunOpacity','sunGlowAmt','sunGlowScale'])weatherNow[key]+=(weatherTarget[key]-weatherNow[key])*blend;
  for(const ck of ['skyTint','horizon','mid','zenith','sunColor','hemiSky','hemiGround','sunDiscColor','sunGlowColor'])weatherNow[ck].lerp(weatherTarget[ck],blend);
  weatherNow.sunDir.lerp(weatherTarget.sunDir,blend).normalize();
  skyUniforms.uHorizon.value.copy(weatherNow.horizon);
  skyUniforms.uMid.value.copy(weatherNow.mid);
  skyUniforms.uZenith.value.copy(weatherNow.zenith);
  skyUniforms.uSunDir.value.copy(weatherNow.sunDir);
  skyUniforms.uSunGlowColor.value.copy(weatherNow.sunGlowColor);
  skyUniforms.uSunGlowAmt.value=weatherNow.sunGlowAmt;
  sun.color.copy(weatherNow.sunColor);
  hemi.color.copy(weatherNow.hemiSky);
  hemi.groundColor.copy(weatherNow.hemiGround);
  sunDisc.material.color.copy(weatherNow.sunDiscColor);
  sunGlow.material.color.copy(weatherNow.sunGlowColor);
  sunGlow.scale.setScalar(weatherNow.sunGlowScale);
  cloudUniforms.uOpacity.value=weatherNow.cloudOpacity;cloudUniforms.uCoverage.value=weatherMode==='NIGHT'?.34:weatherMode==='SUNSET'?.52:weatherMode==='SUNRISE'?.46:weatherMode==='SUNNY'?.42:weatherMode==='RAIN'?1.9:weatherMode==='FOG'?.58:.72;cloudUniforms.uTint.value.copy(weatherNow.skyTint);cloudUniforms.uSunDir.value.copy(weatherNow.sunDir);cloudUniforms.uTime.value=tickTime*.001;sunDisc.material.opacity=weatherNow.sunOpacity;sunGlow.material.opacity=(weatherMode==='NIGHT'?.38:weatherMode==='SUNSET'?.42:weatherMode==='SUNRISE'?.34:.22)*weatherNow.sunOpacity;
  // Fade stars smoothly during NIGHT mode
  const starTarget=weatherMode==='NIGHT'?0.92:weatherMode==='SUNSET'?0.18:0;
  starMat.opacity+=(starTarget-starMat.opacity)*Math.min(1,dt*1.8);
  stars.visible=starMat.opacity>0.01;
  stars.position.copy(cam.position);
  scene.background.copy(weatherNow.bg);scene.fog.color.copy(weatherNow.fog);scene.fog.near=weatherNow.near;scene.fog.far=weatherNow.far;sun.intensity=weatherNow.light;hemi.intensity=weatherNow.hemi;
  if(toonGrass)toonGrass.syncFog(scene.fog,weatherNow.light,weatherNow.sunColor,weatherNow.sunDir);
  if(toonGrassFar)toonGrassFar.syncFog(scene.fog,weatherNow.light,weatherNow.sunColor,weatherNow.sunDir);
  rain.material.opacity=weatherNow.rain;snow.material.opacity=weatherNow.snow;rain.visible=weatherNow.rain>.015;snow.visible=weatherNow.snow>.015;
  if(ac&&rainGain)rainGain.gain.setTargetAtTime(muted?0:weatherNow.rain*.19,ac.currentTime,.45);
  // Lightning only occurs during rain; staggered double flashes mimic a thunderstorm.
  if(weatherMode==='RAIN'&&weatherNow.rain>.25){
    lightningWait-=dt;
    if(lightningWait<=0&&!lightningFlash){const p=me?me.g.position:new V(0,0,0);const f=cam.getWorldDirection(new V()),a=Math.atan2(f.x,f.z)+rnd(-.5,.5),d=rnd(30,65),lx=p.x+Math.sin(a)*d,lz=p.z+Math.cos(a)*d;let sx=lx,sz=lz;const tanks=me&&playing&&!paused?[me,...foes]:[];
      if(tanks.length&&Math.random()<.35){const v=tanks[Math.floor(Math.random()*tanks.length)].g.position;sx=v.x;sz=v.z} // some bolts hit a tank
      makeLightning(sx,sz);tanks.forEach(k=>{if(Math.hypot(k.g.position.x-sx,k.g.position.z-sz)<5)hurt(k,25)});if(ac){const delay=Math.hypot(lx-p.x,lz-p.z)/343;_timeout(()=>{if(!muted)thunderSound(d)},Math.round(delay*1000))}lightningWait=rnd(1.5,4)}
  }else{lightningWait=Math.max(lightningWait,2);lightningFlash=0;lightningBolt.visible=false;lightningLight.intensity=0;$('flash').style.opacity=0}
  if(lightningFlash>0){
    lightningFlash-=dt;const pulse=Math.min(1,Math.max(0,lightningFlash)*3)*(lightningFlash>.45&&lightningFlash<.53?.3:1);
    lightningLight.intensity=pulse*8;$('flash').style.opacity=lightningFlash>.68?.22:0;lightningMat.opacity=pulse;lightningGlow.opacity=pulse*.45;lightningBolt.visible=pulse>.02;
    if(lightningFlash<=0){lightningLight.intensity=0;lightningMat.opacity=0;lightningBolt.visible=false;lightningPeak=0;$('flash').style.opacity=0}
  }

  // Keep the sun aligned with the active weather elevation (low golden-hour sun in SUNSET).
  sunVisual.position.copy(cam.position).addScaledVector(weatherNow.sunDir,285);
  sunVisual.lookAt(cam.position);
  if(me){const p=me.g.position;rain.position.set(p.x,0,p.z);snow.position.set(p.x,0,p.z);
    if(weatherNow.rain>.015){for(let i=0;i<rainBase.length;i++){let b=rainBase[i],y=b[1]-dt*34,x=b[0]-dt*5;if(y<0){b[0]=rnd(-48,48);b[1]=rnd(25,43);b[2]=rnd(-48,48);x=b[0];y=b[1]}else b[1]=y;const n=i*6;rainPositions.set([x,y,b[2],x-.16,y-.95,b[2]-.06],n)}rainGeo.attributes.position.needsUpdate=true}
    if(weatherNow.snow>.015){for(let i=0;i<420;i++){const n=i*3;snowPositions[n]+=(Math.sin(tickTime*.0005+i)*.7)*dt;snowPositions[n+1]-=dt*(1.8+(i%7)*.18);snowPositions[n+2]+=Math.cos(tickTime*.0004+i)*.35*dt;if(snowPositions[n+1]<0){snowPositions[n]=rnd(-48,48);snowPositions[n+1]=rnd(24,40);snowPositions[n+2]=rnd(-48,48)}}snowGeo.attributes.position.needsUpdate=true}
  }
}
let tickTime=0;
setWeather('SUNNY');

// Procedural low-poly forest and battlefield vegetation
const solids=[],dummy=new THREE.Object3D();
const windUniforms=[];
function windMaterial(color,map,amount=.025){const mat=new THREE.MeshStandardMaterial({color,map,roughness:.92,metalness:0});mat.onBeforeCompile=shader=>{shader.uniforms.uWindTime={value:0};windUniforms.push(shader.uniforms);shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nuniform float uWindTime;');shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfloat windWeight=max(position.y,0.0);\nfloat windPhase=uWindTime*1.15+position.y*.7+instanceMatrix[3].x*.035+instanceMatrix[3].z*.021;\ntransformed.x += sin(windPhase)*'+amount.toFixed(3)+'*windWeight;\ntransformed.z += cos(windPhase*.8)*'+(amount*.62).toFixed(3)+'*windWeight;')};return mat;}
// Shared instanced mesh helper for rocks and other repeated environment props.
// Models and textures: Stylized NatureLite (JC)
// NATURE loaded asynchronously from ./assets/nature.json above
const NTEX={all:'./assets/ntex-all.png',bark:'./assets/ntex-bark.jpg',leaf:'./assets/ntex-leaf.png'};
const natureLoader=new THREE.TextureLoader();
const ntex=k=>{const p=preloaded['ntex:'+k];if(p)return p;const t=natureLoader.load(NTEX[k]);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=_maxAniso;return t};
const atlas=ntex('all'),barkTex=ntex('bark'),leafTex=ntex('leaf');
// Keep tree foliage & bark softly filtered with lower anisotropy for lighter GPU sampling.
barkTex.anisotropy=1;leafTex.anisotropy=1;atlas.anisotropy=1;
barkTex.minFilter=leafTex.minFilter=THREE.LinearMipmapLinearFilter;
barkTex.magFilter=leafTex.magFilter=THREE.LinearFilter;
function softenTreeTexture(tex,blurPx){
  const apply=()=>{
    const img=tex.image;if(!img||!img.width||!img.height)return;
    const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
    const ctx=c.getContext('2d');if(!ctx)return;
    ctx.filter=`blur(${blurPx}px)`;
    ctx.drawImage(img,0,0,c.width,c.height);
    tex.image=c;tex.needsUpdate=true;
  };
  if(tex.image&&tex.image.complete)apply();
  else if(tex.image)tex.image.addEventListener('load',apply,{once:true});
}
softenTreeTexture(barkTex,1.2);
softenTreeTexture(leafTex,.7);
function natureGeo(name,k){
  const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer,[p,n,u]=NATURE[name].map(bytes),g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(Float32Array.from(new Int16Array(p),v=>v/20*k),3));
  g.setAttribute('normal',new THREE.BufferAttribute(new Int8Array(n),3,true));
  g.setAttribute('uv',new THREE.BufferAttribute(Float32Array.from(new Int16Array(u),v=>v/4096),2));
  return g;
}
const leafy=(m,cut=.5)=>{m.alphaTest=cut;m.side=THREE.DoubleSide;return m};
// View culling: the world is cut into small tiles, each with its own bounds, so the GPU only
// draws tiles inside the camera view. Tiles beyond their draw distance are switched off too.
const cullTiles=[];
function tiles(list,size){
  const map=new Map();
  for(const o of list){const gx=Math.floor((o.x+HALF)/size),gz=Math.floor((o.z+HALF)/size),key=gx+','+gz;
    if(!map.has(key))map.set(key,{x:(gx+.5)*size-HALF,z:(gz+.5)*size-HALF,half:size/2,items:[]});map.get(key).items.push(o)}
  return [...map.values()];
}
function tileMesh(geo,mat,tile){
  const g=new THREE.BufferGeometry();for(const k in geo.attributes)g.setAttribute(k,geo.attributes[k]);g.setIndex(geo.index); // shares vertex data
  let lo=1e9,hi=-1e9;for(const o of tile.items){const y=H(o.x,o.z);lo=Math.min(lo,y);hi=Math.max(hi,y)}
  g.boundingSphere=new THREE.Sphere(new V(tile.x,(lo+hi)/2+5,tile.z),Math.hypot(tile.half*1.42,(hi-lo)/2)+12);
  const m=new THREE.InstancedMesh(g,mat,tile.items.length);scene.add(m);return m;
}
function inst(geo,color,list,dy,map){
  const material=new THREE.MeshLambertMaterial({color,map});
  for(const tile of tiles(list,75)){
    const m=tileMesh(geo,material,tile);
    tile.items.forEach((o,i)=>{
      dummy.position.set(o.x,H(o.x,o.z)+dy*o.s,o.z);dummy.rotation.set(0,o.x,0);dummy.scale.setScalar(o.s);dummy.updateMatrix();
      m.setMatrixAt(i,dummy.matrix);m.setColorAt(i,C.set(color).offsetHSL(0,0,rnd(-.05,.05)));
    });
    m.castShadow=dy>.4;m.receiveShadow=true;cullTiles.push({x:tile.x,z:tile.z,half:tile.half,far:380,meshes:[m]});
  }
}
function scatter(n,r,solid=true,kind='prop'){const a=[];while(a.length<n){const x=rnd(6-HALF,HALF-6),z=rnd(6-HALF,HALF-6);if(road(x,z)||offroad(x,z)||inRice(x,z)||riverDist(x,z)<15||Math.hypot(x,z)<14||BUILDINGS.some(b=>Math.hypot(x-b.x,z-b.z)<b.r+3))continue;const s=rnd(.7,1.4),o={x,z,s,r:r*s,kind};a.push(o);if(solid)solids.push(o)}return a}
// Trunk-only hitboxes: real barkGeo trunk radius at track/hull height (y=0..0.5) is ~0.22*s (branches/canopy have NO hitbox).
const trees=scatter(2200,0.22,true,'tree'),rocks=scatter(110,1.25,true,'rock'),bushes=scatter(1050,1.15,false,'bush').filter(o=>!inMud(o.x,o.z));
inst(natureGeo('rock',.055),0xffffff,rocks,.6,atlas);
// fallen logs
const logs=scatter(170,0,false).filter(o=>!icy(o.x,o.z));
inst(natureGeo('log',.035),0xffffff,logs,.13,atlas);
// Smooth color-matched tree LODs with zero-pop screen-door dither cross-fade (137m -> 165m)
const TREE_CHUNK=60,TREE_DETAIL=165,TREE_FADE=28,treeLods=[];
const treeLodUniform={uFocus:{value:new V(0,0,0)},uFadeStart:{value:TREE_DETAIL-TREE_FADE},uFadeEnd:{value:TREE_DETAIL}};
const applyTreeFade=(mat,isFar,isLeaf=false)=>{
  const prevCompile=mat.onBeforeCompile;
  mat.onBeforeCompile=(sh,renderer)=>{
    if(prevCompile)prevCompile(sh,renderer);
    sh.uniforms.uFocus=treeLodUniform.uFocus;
    sh.uniforms.uFadeStart=treeLodUniform.uFadeStart;
    sh.uniforms.uFadeEnd=treeLodUniform.uFadeEnd;
    sh.vertexShader='varying vec3 vTreeW;\n'+sh.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvec4 _tw=vec4(transformed,1.0);\n#ifdef USE_INSTANCING\n_tw=instanceMatrix*_tw;\n#endif\nvTreeW=(modelMatrix*_tw).xyz;'
    );
    const fadeExpr=isFar
      ? 'smoothstep(uFadeStart,uFadeEnd,_td)'
      : '1.0-smoothstep(uFadeStart,uFadeEnd,_td)';
    let frag=sh.fragmentShader;
    // Keep canopy normals from inverting on back-facing DoubleSide leaf cards
    // so both sides of a leaf receive consistent outside-sun lighting.
    if(isLeaf){
      frag=frag.replace(
        '#include <normal_fragment_begin>',
        THREE.ShaderChunk.normal_fragment_begin.replace(
          'normal = normal * faceDirection;',
          '// Keep outward spherical canopy normal on both sides of leaf card'
        )
      );
    }
    sh.fragmentShader='uniform vec3 uFocus;uniform float uFadeStart,uFadeEnd;varying vec3 vTreeW;\n'+frag.replace(
      '#include <dithering_fragment>',
      `float _td=length(vTreeW.xz-uFocus.xz);
      float _tf=${fadeExpr};
      float _th=fract(sin(dot(floor(gl_FragCoord.xy),vec2(12.9898,78.233)))*43758.5453);
      if(_tf<_th)discard;
      #include <dithering_fragment>`
    );
  };
  mat.customProgramCacheKey=()=>isFar?'tree-lod-far':(isLeaf?'tree-lod-near-leaf':'tree-lod-near');
  return mat;
};
const barkMat=applyTreeFade(windMaterial(0xffffff,barkTex,.004),false,false);
const leafMat=applyTreeFade(leafy(windMaterial(0x6fa23a,leafTex,.012),.4),false,true);
// Smooth, natural far crown silhouette closely matching the real leafy tree canopy (no blocky 20-tri icosahedron!)
const farTrunk=new THREE.CylinderGeometry(.22,.42,3.8,6);farTrunk.translate(0,1.9,0);
const farCrown=new THREE.SphereGeometry(2.75,10,7);farCrown.scale(1.04,.86,1.04);farCrown.translate(0,5.2,0);
const farBark=applyTreeFade(new THREE.MeshLambertMaterial({color:0x6e5138}),true);
const farLeaf=applyTreeFade(new THREE.MeshLambertMaterial({color:0x66943c}),true);
const barkGeo=natureGeo('bark',.0068),leavesGeo=natureGeo('leaves',.0068);
// Fix inverted/card leaf normals so light wraps naturally around the outside & top of the canopy
// with soft inner shade near the trunk/branches (never glowing from inside the branch!).
(()=>{
  leavesGeo.computeBoundingBox();
  const bb=leavesGeo.boundingBox;
  const cx=(bb.min.x+bb.max.x)*0.5;
  const cy=(bb.min.y+bb.max.y)*0.5;
  const cz=(bb.min.z+bb.max.z)*0.5;
  const rad=Math.max(0.1,Math.hypot(bb.max.x-cx,bb.max.y-cy,bb.max.z-cz)*0.65);
  const pos=leavesGeo.attributes.position;
  const norms=new Float32Array(pos.count*3);
  const vcols=new Float32Array(pos.count*3);
  for(let i=0;i<pos.count;i++){
    const dx=pos.getX(i)-cx;
    const dy=pos.getY(i)-cy;
    const dz=pos.getZ(i)-cz;
    // Outward spherical canopy normal tilted upward so sunlight hits the top & outer crown
    let nx=dx,ny=dy+rad*0.55,nz=dz;
    const nl=Math.hypot(nx,ny,nz)||1;
    norms[i*3]=nx/nl;norms[i*3+1]=ny/nl;norms[i*3+2]=nz/nl;
    // Soft canopy AO: inner leaves near branches are gently shaded, outer/upper leaves are bright
    const distNorm=Math.min(1,Math.hypot(dx,dy,dz)/rad);
    const heightNorm=Math.max(0,Math.min(1,(pos.getY(i)-bb.min.y)/Math.max(0.1,bb.max.y-bb.min.y)));
    const ao=0.58+0.26*distNorm+0.16*heightNorm;
    vcols[i*3]=ao;vcols[i*3+1]=ao;vcols[i*3+2]=ao;
  }
  // Replace Int8Array normal buffer with Float32Array so normalized directions aren't truncated to 0!
  leavesGeo.setAttribute('normal',new THREE.BufferAttribute(norms,3));
  leavesGeo.setAttribute('color',new THREE.BufferAttribute(vcols,3));
  leafMat.vertexColors=true;
})();
for(const tile of tiles(trees,TREE_CHUNK)){
  // Use exact collider scale o.s so visual tree trunk matches hitbox 1:1
  const matrices=tile.items.map(o=>{dummy.position.set(o.x,H(o.x,o.z)-.1,o.z);dummy.rotation.set(0,rnd(0,Math.PI*2),0);dummy.scale.setScalar(o.s);dummy.updateMatrix();return dummy.matrix.clone()});
  const make=(geo,mat)=>{const m=tileMesh(geo,mat,tile);matrices.forEach((t,i)=>m.setMatrixAt(i,t));m.visible=false;return m};
  treeLods.push({x:tile.x,z:tile.z,half:tile.half,near:[make(barkGeo,barkMat),make(leavesGeo,leafMat)],far:[make(farTrunk,farBark),make(farCrown,farLeaf)]});
}
// Toon Grass (Free) CC0 sliding field — ONE single GPU draw call covering the entire ground around the tank,
// with real persistent bending & flattening trails around the player and nearby enemy tanks!
const isMeadowMask=(x,z)=>{
  if(road(x,z)||offroad(x,z)||inRice(x,z)||inMud(x,z)||riverDist(x,z)<13)return 0;
  for(const b of BUILDINGS){const dx=x-b.x,dz=z-b.z;if(dx*dx+dz*dz<(b.r+1.5)*(b.r+1.5))return 0}
  return 1;
};
const toonGrass=createToonGrassField({
  heightFn:H,
  maskFn:isMeadowMask,
  worldHalf:HALF,
  fog:scene.fog,
  // Visibility & layout parameters (near dense ring covering tank + nearby hills)
  radius:86,
  fadeWidth:18,
  spacing:0.62,
  segments:2,
  taper:0.86,
  // Tall, crisp upright spiky blades matching reference look
  bladeHeight:1.35,
  bladeWidth:0.26,
  bladeCurve:0.12,
  faceCamera:0.45,
  density:1.0,
  patchiness:0.0,
  jitter:1.0,
  // Persistent bending trail (~4.5s recovery)
  trailSize:128,
  trailWorldSpan:74,
  recoverySeconds:4.5,
  enableTrail:true,
});
scene.add(toonGrass.mesh);
// Lightweight far-ring grass layer (1-segment clusters, 1 single draw call) so
// distant small hills and slopes stay visibly carpeted in grass out to 175m!
const toonGrassFar=createToonGrassField({
  heightFn:H,
  maskFn:isMeadowMask,
  worldHalf:HALF,
  fog:scene.fog,
  // Start far grass ONLY outside the near interactive bending ring so nothing stays upright under the tank!
  innerRadius:70,
  innerFadeWidth:18,
  radius:175,
  fadeWidth:34,
  spacing:2.2,
  segments:1,
  taper:0.82,
  bladeHeight:1.45,
  bladeWidth:0.72,
  bladeCurve:0.1,
  faceCamera:0.55,
  density:1.0,
  patchiness:0.0,
  jitter:1.0,
  enableTrail:false,
});
scene.add(toonGrassFar.mesh);
const _grassCrushers=[];
let grassVisibilityTimer=0;
function updateGrassVisibility(dt){
  grassVisibilityTimer-=dt;if(grassVisibilityTimer>0)return;grassVisibilityTimer=.18;
  const p=me?me.g.position:cam.position;
  treeLodUniform.uFocus.value.copy(p);
  const reach=scene.fog.far+45; // nothing shows past the fog
  for(const c of treeLods){
    const d=Math.hypot(c.x-p.x,c.z-p.z);
    // Keep both near & far tiles active across the overlap band so GPU dither cross-fade is seamless!
    const showNear=d-c.half<TREE_DETAIL+10;
    const showFar=d+c.half>TREE_DETAIL-TREE_FADE-10&&d<reach;
    c.near.forEach(m=>{if(m.visible!==showNear)m.visible=showNear});
    c.far.forEach(m=>{if(m.visible!==showFar)m.visible=showFar});
  }
  for(const c of cullTiles){const show=Math.hypot(c.x-p.x,c.z-p.z)-c.half<Math.min(c.far,reach);c.meshes.forEach(m=>m.visible=show)}
}
// Separate leafy bushes add visible mid-height vegetation above the meadow grass.
// Three overlapping instanced clumps make each shrub look full without many draw calls.
const bushGeo=natureGeo('bush',.045),bushMat=leafy(windMaterial(0xffffff,atlas,.04));
for(const tile of tiles(bushes,60)){
  const m=tileMesh(bushGeo,bushMat,tile);
  tile.items.forEach((o,i)=>{
    dummy.position.set(o.x,H(o.x,o.z),o.z);dummy.rotation.set(0,rnd(0,Math.PI*2),0);dummy.scale.setScalar(o.s*rnd(.85,1.25));dummy.updateMatrix();
    m.setMatrixAt(i,dummy.matrix);m.setColorAt(i,C.set([0xffffff,0xe4f2c0,0xc8dca8][i%3]));
  });
  m.receiveShadow=true;cullTiles.push({x:tile.x,z:tile.z,half:tile.half,far:230,meshes:[m]});
}
// Realistic miniature red wildflowers: slender stems, small leaves, five curved
// rounded petals and a warm yellow centre. All parts share one instanced draw call.
const flowerPositions=[],flowerColors=[];
function flowerVertex(x,y,z,color){flowerPositions.push(x,y,z);flowerColors.push(color.r,color.g,color.b)}
function flowerTri(a,b,c,col){flowerVertex(...a,col);flowerVertex(...b,col);flowerVertex(...c,col)}
const greenPetal=new THREE.Color(0x527b3d),leafGreen=new THREE.Color(0x638d43);
const redPetals=[0xb51625,0xd51d32,0xe33b45,0xa90f20,0xc91b2b].map(c=>new THREE.Color(c));
const yellowCenter=new THREE.Color(0xf2c34e);
// Stem and two pointed leaves.
flowerTri([0,0,0],[.018,.34,0],[-.018,.34,0],greenPetal);
flowerTri([0,.12,0],[-.16,.19,.015],[-.035,.23,.025],leafGreen);
flowerTri([0,.19,0],[.16,.26,-.015],[.035,.29,.025],leafGreen);
// Five gently rounded petals, each built from a tapered fan of triangles.
for(let p=0;p<5;p++){
  const a=p*Math.PI*2/5,ux=Math.cos(a),uz=Math.sin(a),px=-uz,pz=ux;
  const base=[ux*.025,.355,uz*.025],mid=[ux*.105,.385,uz*.105],tip=[ux*.205,.37,uz*.205];
  const col=redPetals[p];
  for(let q=0;q<4;q++){
    const t0=q/4,t1=(q+1)/4;
    const cx=base[0]*(1-t0)+tip[0]*t0,cz=base[2]*(1-t0)+tip[2]*t0;
    const nx=base[0]*(1-t1)+tip[0]*t1,nz=base[2]*(1-t1)+tip[2]*t1;
    const w0=.018+Math.sin(t0*Math.PI)*.052,w1=.018+Math.sin(t1*Math.PI)*.052;
    const v0=[cx+px*w0,.38+Math.sin(t0*Math.PI)*.018,cz+pz*w0];
    const v1=[cx-px*w0,.38+Math.sin(t0*Math.PI)*.018,cz-pz*w0];
    const v2=[nx+px*w1,.38+Math.sin(t1*Math.PI)*.018,nz+pz*w1];
    const v3=[nx-px*w1,.38+Math.sin(t1*Math.PI)*.018,nz-pz*w1];
    flowerTri(v0,v1,v2,col);flowerTri(v1,v3,v2,col);
  }
}
// Yellow centre disc as a small raised fan.
for(let q=0;q<10;q++){
  const a=q*Math.PI/5,b=(q+1)*Math.PI/5;
  flowerTri([0,.405,0],[Math.cos(a)*.045,.405,Math.sin(a)*.045],[Math.cos(b)*.045,.405,Math.sin(b)*.045],yellowCenter);
}
const flowerGeo=new THREE.BufferGeometry();
flowerGeo.setAttribute('position',new THREE.Float32BufferAttribute(flowerPositions,3));
flowerGeo.setAttribute('color',new THREE.Float32BufferAttribute(flowerColors,3));
flowerGeo.computeVertexNormals();
const flowerMat=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.82,vertexColors:true,side:THREE.DoubleSide});
const flowerRecords=[],flowerMesh=new THREE.InstancedMesh(flowerGeo,flowerMat,bushes.length*5);
flowerMesh.frustumCulled=false;flowerMesh.castShadow=false;flowerMesh.receiveShadow=true;
const flowerDummy=new THREE.Object3D();
const bushFlowerRanges=[];
let flowerIndex=0;
bushes.forEach((b,bi)=>{
  const start=flowerIndex,count=3+(bi%3);
  for(let j=0;j<count;j++){
    const a=rnd(0,Math.PI*2),rad=rnd(.22,.72)*b.s;
    const x=b.x+Math.cos(a)*rad,z=b.z+Math.sin(a)*rad,y=H(b.x,b.z)+rnd(.72,1.45)*b.s;
    flowerDummy.position.set(x,y,z);flowerDummy.scale.setScalar(rnd(.75,1.2));flowerDummy.rotation.set(rnd(-.18,.18),a,0);flowerDummy.updateMatrix();
    flowerMesh.setMatrixAt(flowerIndex,flowerDummy.matrix);
    flowerRecords.push({x,y,z,bush:bi,falling:false,vx:0,vy:0,vz:0,dead:false});flowerIndex++;
  }
  bushFlowerRanges.push({start,count,crushed:false});
});
flowerMesh.count=flowerIndex;flowerMesh.instanceMatrix.needsUpdate=true;scene.add(flowerMesh);
const flowerFallDummy=new THREE.Object3D();
function crushNearbyBushes(x,z){
  for(let bi=0;bi<bushes.length;bi++){
    const b=bushes[bi],range=bushFlowerRanges[bi];if(range.crushed||Math.hypot(x-b.x,z-b.z)>1.9+b.r*.48)continue;
    range.crushed=true;
    for(let j=range.start;j<range.start+range.count;j++){const f=flowerRecords[j];f.falling=true;f.vx=(f.x-x)*.8+rnd(-.7,.7);f.vz=(f.z-z)*.8+rnd(-.7,.7);f.vy=rnd(.8,2.0)}
  }
}
function updateFallenFlowers(dt){
  let changed=false;
  for(let i=0;i<flowerRecords.length;i++){
    const f=flowerRecords[i];if(!f.falling||f.dead)continue;
    f.vy-=7.5*dt;f.x+=f.vx*dt;f.y+=f.vy*dt;f.z+=f.vz*dt;f.vx*=Math.pow(.35,dt);f.vz*=Math.pow(.35,dt);
    const floor=H(f.x,f.z)+.045;
    if(f.y<=floor){f.y=floor;f.falling=false;f.dead=true;f.vx=f.vy=f.vz=0}
    flowerFallDummy.position.set(f.x,f.y,f.z);flowerFallDummy.rotation.set(f.dead?Math.PI/2:0,tickTime*2+i,0);flowerFallDummy.scale.setScalar(f.dead?.85:1);flowerFallDummy.updateMatrix();flowerMesh.setMatrixAt(i,flowerFallDummy.matrix);changed=true;
  }
  if(changed)flowerMesh.instanceMatrix.needsUpdate=true;
}

// tanks
const envMap=(()=>{const es=new THREE.Scene(),g=new THREE.SphereGeometry(10,32,16),a=g.attributes.position,c=[],k=new THREE.Color();
  for(let i=0;i<a.count;i++){const h=a.getY(i)/10;h<0?k.set(0x4d4a36):k.set(0xf2e3c8).lerp(new THREE.Color(0x4a78b0),Math.min(1,h*1.6));c.push(k.r,k.g,k.b)}
  g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));es.add(new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.BackSide})));
  const pm=new THREE.PMREMGenerator(R),t=pm.fromScene(es).texture;pm.dispose();return t})();
const _boxGeoCache=new Map(),_cylGeoCache=new Map(),_worldMatCache=new Map();
let _activeTankMatCache=null;
function _sharedMat(color){
  const cache=_activeTankMatCache||_worldMatCache;
  let m=cache.get(color);
  if(!m){m=new THREE.MeshStandardMaterial({color,roughness:.62,metalness:.38,flatShading:true,envMap,envMapIntensity:.55});if(!_activeTankMatCache)m.userData.shared=true;cache.set(color,m)}
  return m;
}
function mesh(geo,color,x,y,z,p){const m=new THREE.Mesh(geo,_sharedMat(color));m.position.set(x,y,z);m.castShadow=true;p.add(m);return m}
const B=(w,h,d,c,x,y,z,p)=>{const k=`${w.toFixed(4)}:${h.toFixed(4)}:${d.toFixed(4)}`;let g=_boxGeoCache.get(k);if(!g){g=new THREE.BoxGeometry(w,h,d);_boxGeoCache.set(k,g)}return mesh(g,c,x,y,z,p)};

const Cy=(a,b,h,c,x,y,z,p,n=12)=>{const k=`${a.toFixed(4)}:${b.toFixed(4)}:${h.toFixed(4)}:${n}`;let g=_cylGeoCache.get(k);if(!g){g=new THREE.CylinderGeometry(a,b,h,n);_cylGeoCache.set(k,g)}return mesh(g,c,x,y,z,p)};
function addBuilding(x,z,rotation=0,variant=0){
  const g=new THREE.Group();g.position.set(x,H(x,z),z);g.rotation.y=rotation;
  const concrete=variant%2?0x77786c:0x8b8878,trim=0x454941,roof=variant%2?0x454b43:0x596052;
  B(10,.42,9,0x625f52,0,.22,0,g);
  B(.45,3.25,9,concrete,-4.75,2,0,g);B(.45,3.25,9,concrete,4.75,2,0,g);
  B(10,3.25,.45,concrete,0,2,-4.25,g);
  B(10,3.25,.45,concrete,0,2,4.25,g);
  // European-style pitched gable roof: two sloping roof planes, tiled battens and solid gable ends.
  const roofTone=[0x70483b,0x555b60,0x665044,0x76513e][variant%4];
  const roofAngle=Math.atan2(1.9,5),roofLen=Math.sqrt(5*5+1.9*1.9);
  const roofL=mesh(new THREE.BoxGeometry(roofLen,.24,9.65),roofTone,-2.5,4.58,0,g);roofL.rotation.z=roofAngle;
  const roofR=mesh(new THREE.BoxGeometry(roofLen,.24,9.65),roofTone,2.5,4.58,0,g);roofR.rotation.z=-roofAngle;
  // Gable triangles close the roof ends and give the building a recognisable European silhouette.
  for(const endZ of [-4.48,4.48]){
    const gs=new THREE.Shape();gs.moveTo(-5,3.62);gs.lineTo(5,3.62);gs.lineTo(0,5.52);gs.closePath();
    const gm=mesh(new THREE.ShapeGeometry(gs),concrete,0,0,endZ,g);gm.material.side=THREE.DoubleSide;
    B(10,.16,.18,trim,0,3.68,endZ,g);
  }
  // Raised ridge cap and repeated narrow tile courses add visible roof detail.
  B(.22,.22,9.78,trim,0,5.55,0,g);
  for(let row=0;row<7;row++){
    const xx=-4.35+row*1.45,yy=5.28-Math.abs(xx)*.38;
    const leftTile= B(.055,.055,9.45,0x9a7760,xx,yy,-.02,g);leftTile.rotation.z=roofAngle;
    const rightTile=B(.055,.055,9.45,0x9a7760,-xx,yy,-.02,g);rightTile.rotation.z=-roofAngle;
  }
  // Recessed doorway and facade trim.
  B(1.5,2.25,.12,0x252b27,0,1.35,4.49,g);
  B(1.05,1.25,.08,0x536d70,-2.6,2.25,4.5,g);B(1.05,1.25,.08,0x536d70,2.6,2.25,4.5,g);
  B(1.15,.12,.18,0xb18a4d,0,.25,4.58,g);
  // Continuous masonry facade; doors, windows and trim are detailed on the outside.
  // Industrial facade details: lintels, window recesses, corner supports and roof equipment.
  for(const wx of [-2.6,2.6]){B(1.22,.12,.16,trim,wx,2.92,4.58,g);B(.10,1.32,.12,trim,wx-.61,2.25,4.58,g);B(.10,1.32,.12,trim,wx+.61,2.25,4.58,g);}
  for(const cx of [-4.72,4.72])B(.22,3.35,.22,trim,cx,2.02,-4.18,g);
  // Brick chimney emerging through one roof slope, with a stone cap.
  B(.72,1.65,.78,variant%2?0x76594a:0x8a6650,3.15,5.05,-2.35,g);
  B(.98,.16,1.02,0x77766c,3.15,5.91,-2.35,g);
  B(.48,.12,.52,0x343936,3.15,6.03,-2.35,g);
  // Foundation apron and access ramp tie the building to its flattened construction pad.
  B(12,.18,11,0x777263,0,.03,0,g);B(3,.16,2.6,0x777263,0,.02,6.0,g);
  scene.add(g);
  solids.push({x,z,s:1,r:6.2,h:6.0,kind:'house'});
}
const warehouseFactory=warehouseData?createWarehouseFactory(warehouseData):null;
BUILDINGS.forEach((b,i)=>{
  if(b.kind==='warehouse'&&warehouseFactory){
    const wg=warehouseFactory.spawn(b.x,H(b.x,b.z)-0.1,b.z,b.rot,1.0);
    scene.add(wg);
    solids.push({x:b.x,z:b.z,s:1,r:9.6,h:9.6,kind:'warehouse'});
  }else{
    addBuilding(b.x,b.z,b.rot,i);
  }
});
// A ruined European village church: broken stone nave, exposed gables and a damaged bell tower.
function addRuinedChurch(x,z,rotation=0){
  const g=new THREE.Group();g.position.set(x,H(x,z),z);g.rotation.y=rotation;
  const stone=0x77766b,edge=0x55584f,inside=0x343a35;
  B(17,.38,12,0x625f52,0,.18,0,g);
  // Surviving nave walls with large irregular breaches.
  B(17,3.8,.72,stone,0,2,-5.65,g);
  B(.72,3.3,12,stone,-8.15,1.8,0,g);B(.72,2.2,12,stone,8.15,1.2,0,g);
  B(5.2,2.8,.72,stone,-5.9,1.45,5.65,g);B(4.5,2.2,.72,stone,6.0,1.15,5.65,g);
  // Jagged broken wall tops and exposed masonry fragments.
  for(const [x0,y0,z0,w,h,d] of [[-5.7,4.0,-5.65,3.8,.55,.85],[1.8,4.1,-5.65,4.5,.7,.85],[-8.15,3.65,-2.8,.8,.65,3.2],[8.15,2.55,3.5,.8,.6,3.0]]){
    const chunk=B(w,h,d,edge,x0,y0,z0,g);chunk.rotation.z=(x0%2?.09:-.07);
  }
  // Broken roof rafters and a few remaining roof sections.
  for(let i=0;i<5;i++){const r=B(.22,.22,10,0x493f35,-6.5+i*3.1,4.4,-.1,g);r.rotation.z=(i%2?.12:-.1)}
  const roof=B(7,.22,5.8,0x55483e,-4.8,5.1,-.5,g);roof.rotation.z=-.16;
  // Front rose-window arch and empty pointed doorway.
  const arch=B(2.4,3.1,.22,inside,0,1.65,5.25,g);arch.rotation.z=0;
  B(.22,3.8,.28,edge,-1.35,1.9,5.2,g);B(.22,3.8,.28,edge,1.35,1.9,5.2,g);
  // Partially collapsed bell tower at one corner.
  B(4.2,7.8,4.2,stone,-6.2,4.1,-5.1,g);
  B(4.5,.35,4.5,edge,-6.2,8.0,-5.1,g);
  B(1.0,2.3,.28,inside,-6.2,5.0,-2.94,g);B(.25,2.5,.3,edge,-7.55,5.0,-2.9,g);B(.25,2.5,.3,edge,-4.85,5.0,-2.9,g);
  const cap=B(3.4,.28,3.4,0x51483e,-6.2,8.55,-5.1,g);cap.rotation.z=.12;
  // Rubble around the entrance and inside the nave.
  for(let i=0;i<24;i++){const rx=rnd(-7.5,7.5),rz=rnd(-4.8,5.0),rr=rnd(.18,.65);const rock=mesh(new THREE.DodecahedronGeometry(rr,0),i%3?0x77766b:0x5d5c53,rx,.35,rz,g);rock.rotation.set(rnd(-.3,.3),rnd(0,6),rnd(-.3,.3));}
  scene.add(g);solids.push({x,z,s:1,r:9.5,h:8.5,kind:'church'});
}
addRuinedChurch(-158,-112,.28);

// Visible low concrete perimeter boundary wall following terrain around all 4 map edges (3 fast InstancedMesh draw calls!)
(()=>{
  const edge=HALF-1.8;
  const segLen=18;
  const segCount=Math.ceil((edge*2)/segLen);
  const wallH=2.4,wallThick=1.5;
  const wallGeo=new THREE.BoxGeometry(segLen+0.6,wallH+1.2,wallThick);
  const capGeo=new THREE.BoxGeometry(segLen+0.6,0.34,wallThick+0.28);
  const postGeo=new THREE.BoxGeometry(1.9,wallH+1.8,1.9);
  const wallMat=new THREE.MeshStandardMaterial({color:0x7f7d72,roughness:0.9,metalness:0.08});
  const capMat=new THREE.MeshStandardMaterial({color:0xd98a2b,roughness:0.75,metalness:0.12});
  const postMat=new THREE.MeshStandardMaterial({color:0x56554e,roughness:0.88,metalness:0.1});

  const total=segCount*4;
  const wallMesh=new THREE.InstancedMesh(wallGeo,wallMat,total);
  const capMesh=new THREE.InstancedMesh(capGeo,capMat,total);
  const postMesh=new THREE.InstancedMesh(postGeo,postMat,total);
  wallMesh.receiveShadow=capMesh.receiveShadow=postMesh.receiveShadow=true;

  const d=new THREE.Object3D();
  let idx=0;
  for(let side=0;side<4;side++){
    const rotY=side<2?0:Math.PI/2;
    for(let i=0;i<segCount;i++){
      const along=-edge+(i+0.5)*segLen;
      const clampedAlong=Math.max(-edge,Math.min(edge,along));
      const x=side===0?clampedAlong:side===1?clampedAlong:side===2?edge:-edge;
      const z=side===0?edge:side===1?-edge:clampedAlong;
      const y=H(x,z);
      // Main low concrete barrier sunk slightly into ground so no gap shows on slopes
      d.position.set(x,y+wallH*0.5-0.4,z);
      d.rotation.set(0,rotY,0);
      d.scale.set(1,1,1);
      d.updateMatrix();
      wallMesh.setMatrixAt(idx,d.matrix);
      // High-visibility weathered orange-amber top coping rail
      d.position.set(x,y+wallH+0.18,z);
      d.updateMatrix();
      capMesh.setMatrixAt(idx,d.matrix);
      // Sturdy concrete corner/interval pillar between segments
      const px=side===0?Math.max(-edge,-edge+i*segLen):side===1?Math.max(-edge,-edge+i*segLen):side===2?edge:-edge;
      const pz=side===0?edge:side===1?-edge:Math.max(-edge,-edge+i*segLen);
      d.position.set(px,H(px,pz)+(wallH+0.6)*0.5-0.4,pz);
      d.updateMatrix();
      postMesh.setMatrixAt(idx,d.matrix);
      idx++;
    }
  }
  scene.add(wallMesh,capMesh,postMesh);
})();

function side(pts,width,color,p){
  const s=new THREE.Shape(pts.map(a=>new THREE.Vector2(...a)));
  const g=new THREE.ExtrudeGeometry(s,{depth:width,bevelEnabled:true,bevelSize:.08,bevelThickness:.08,bevelSegments:1});
  g.translate(0,0,-width/2);g.rotateY(-Math.PI/2);return mesh(g,color,0,0,0,p)
}
// Player turret: delegates to shared catalog builder (weaponIndex 0 = saved original MK-IV design).
function playerTurret(t,gun,color,weaponIndex=0){
  buildTurretForWeapon(t,gun,color,weaponIndex,{addBox:B,addCyl:Cy,makeMesh:mesh});
}
function tank(color,x,z,isPlayer=false,weaponIndex=0){
  _activeTankMatCache=new Map();
  const g=new THREE.Group(),t=new THREE.Group(),dark=0x22231f,wheels=[];
  side([[-2,.7],[1.6,.7],[2.3,1.15],[1.4,1.5],[-1.9,1.5],[-2.1,1.2]],1.9,color,g);
  const tracks=[];
  for(const s of[-1.3,1.3]){
    // Individual road wheels remain visible; no solid black skirt sits beneath the hull.
    for(let i=-2;i<=2;i++){const w=Cy(.38,.38,.64,0x66695f,s,.45,i*.8,g);w.rotation.z=Math.PI/2;B(.66,.12,.5,0x30342e,0,0,0,w);wheels.push(w)}
    // Individually articulated steel shoes, spaced by distance (not angle) so the
    // tread stays evenly packed around the curved ends instead of looking like rope.
    const trackX=s,trackCenterY=.45,trackRadius=.40,trackHalfLength=1.60,trackLinks=72,links=[];
    // Capsule-shaped path: two straight runs over the road wheels and rounded ends.
    const straight=2*trackHalfLength,arc=Math.PI*trackRadius,pathTotal=2*straight+2*arc;
    const stadiumAt=(d)=>{
      d=((d%pathTotal)+pathTotal)%pathTotal;
      if(d<straight)return {z:-trackHalfLength+d,y:trackCenterY+trackRadius};
      d-=straight;
      if(d<arc){const a=Math.PI/2-d/trackRadius;return {z:trackHalfLength+trackRadius*Math.cos(a),y:trackCenterY+trackRadius*Math.sin(a)}}
      d-=arc;
      if(d<straight)return {z:trackHalfLength-d,y:trackCenterY-trackRadius};
      d-=straight;const a=-Math.PI/2-d/trackRadius;
      return {z:-trackHalfLength+trackRadius*Math.cos(a),y:trackCenterY+trackRadius*Math.sin(a)};
    };
    const pathSamples=720,path=[];
    for(let j=0;j<=pathSamples;j++){
      const d=j/pathSamples*pathTotal,point=stadiumAt(d);path.push({...point,d});
    }
    const sampleTrack=(distance)=>{
      let d=((distance%pathTotal)+pathTotal)%pathTotal,lo=0,hi=path.length-1;
      while(lo+1<hi){const mid=(lo+hi)>>1;if(path[mid].d<d)lo=mid;else hi=mid;}
      const a=path[lo],b=path[hi],f=(d-a.d)/Math.max(.0001,b.d-a.d);
      const angle=a.a+(b.a-a.a)*f,z=a.z+(b.z-a.z)*f,y=a.y+(b.y-a.y)*f;
      const tangent=Math.atan2(-(b.y-a.y),b.z-a.z);
      return {z,y,angle:tangent};
    };
    for(let i=0;i<trackLinks;i++){
      const d=i*pathTotal/trackLinks,p=sampleTrack(d),shade=i%4===0?0x666b60:0x4b5048;
      const shoeLength=pathTotal/trackLinks*.94;
      const link=B(.60,.105,shoeLength,0x343832,trackX,p.y,p.z,g);link.rotation.x=p.angle;
      // Staggered off-road grip cleat pad (alternates left/right chevron lugs instead of plain straight bars)
      const gripSide=i%2===0?-0.13:0.13;
      const grouser=B(.24,.052,shoeLength*.54,0x6e7366,trackX+gripSide,p.y+.072,p.z,g);
      grouser.rotation.x=p.angle;
      grouser.rotation.y=gripSide>0?0.24:-0.24;
      const guide=B(.10,.09,.10,0x2a2f29,trackX-s*.20,p.y-.005,p.z,g);guide.rotation.x=p.angle;
      links.push({link,grouser,guide,d,gripSide});
    }
    tracks.push({links,x:trackX,centerY:trackCenterY,radius:trackRadius,halfLength:trackHalfLength,pathTotal,sampleTrack,phase:0,side:s});
    B(.75,.1,4.3,color,s*.92,1.12,0,g);B(.5,.25,.9,color,s*.92,1.3,-1.2,g);
  }
  Cy(.18,.18,.5,dark,.5,1.4,-2.2,g).rotation.x=Math.PI/2;
  Cy(.8,1.15,.65,color,0,.3,-.1,t,8);Cy(.35,.4,.2,dark,-.4,.7,-.4,t);
  B(.9,.45,.5,color,0,.3,.95,t);
  const gun=t.userData.gun=Cy(.14,.17,2.6,0x3a3c34,0,.32,2.3,t);gun.rotation.x=Math.PI/2;
  Cy(.24,.24,.4,dark,0,1.2,0,gun);
  // Muzzle brake is parented to the elevating barrel, so it always points with the gun.
  const muzzleBrake=Cy(.22,.22,.42,0x353a32,0,1.34,0,gun,10);
  for(const sideSign of [-1,1])B(.045,.13,.28,0x77796c,sideSign*.19,1.36,0,gun);
  B(1.2,.4,.5,color,0,.3,-1.15,t);Cy(.02,.02,1.8,dark,.55,1.4,-.9,t,4);
  // Segmented side armour, fenders, bolts and storage boxes.
  for(const s of [-1,1]){

    B(.42,.42,.72,0x4b5143,s*1.48,1.62,-1.12,g);
    B(.08,.08,.42,0x252923,s*1.73,1.62,-1.12,g);
    const hook=Cy(.055,.055,.32,0x777568,s*1.62,.92,1.78,g,8);hook.rotation.x=Math.PI/2;
  }
  // Rear engine deck, cooling grilles and exhausts.
  B(1.35,.18,1.05,0x343a30,0,1.48,-1.58,g);
  for(let i=0;i<6;i++)B(1.12,.035,.055,0x858573,0,1.59,-1.95+i*.13,g);
  for(const s of [-1,1]){const ex=Cy(.14,.17,.34,0x34352f,s*.67,1.52,-2.05,g,10);ex.rotation.x=Math.PI/2;Cy(.085,.085,.025,0x171a17,s*.67,1.52,-2.23,g,10).rotation.x=Math.PI/2;}
  // Turret roof hatches, commander cupola and periscopes.
  Cy(.42,.46,.12,0x454b3e,0,.69,-.38,t,12);
  Cy(.31,.34,.13,0x626957,0,.79,-.38,t,12);
  B(.48,.07,.08,0x252a23,0,.88,-.38,t);
  const hatch=mesh(new THREE.CylinderGeometry(.28,.28,.07,12),0x555d4b,-.52,.72,-.25,t);hatch.rotation.z=.12;
  for(const a of [-.8,-.25,.3,.85]){const px=Math.cos(a)*.26,pz=-.38+Math.sin(a)*.26;B(.12,.09,.16,0x252b26,px,.9,pz,t);}
  // Reinforced mantlet, barrel collars and muzzle brake.
  const mantlet=Cy(.29,.32,.38,0x41463b,0,.32,1.75,t,12);mantlet.rotation.x=Math.PI/2;
  for(const along of [.62,1.12])Cy(.19,.19,.12,0x62685a,0,along,0,gun,12);
  // Front lamps and lifting eyes.
  for(const sideSign of [-1,1]){
    const eye=Cy(.07,.07,.08,0xb7a66e,sideSign*.72,1.12,2.12,g,8);eye.rotation.x=Math.PI/2;
    const lamp=mesh(new THREE.CylinderGeometry(.12,.12,.08,10),0xc4b77e,sideSign*.58,1.28,2.02,g);lamp.rotation.x=Math.PI/2;
    const rim=Cy(.13,.13,.08,0x282d27,sideSign*.58,1.28,2.08,g,10);rim.rotation.x=Math.PI/2;
  }
  // Extra field-worn armour detail: layered plates, fasteners, vents and scuffed paint.
  // Hull side appliqué plates with visible bolts.
  for(const sideSign of [-1,1]){
    for(let i=0;i<4;i++){
      const z=-1.35+i*.82;
      const plate=B(.10,.48,.68, i%2?0x59604d:0x626653,sideSign*1.72,1.24,z,g);
      plate.rotation.z=sideSign*.035;
      for(const yy of [1.08,1.40]){
        const bolt=Cy(.045,.045,.035,0xaaa18a,sideSign*1.79,yy,z-.25,g,8);
        bolt.rotation.z=Math.PI/2;
      }
    }
    // Rear fuel canister and protective retaining bands.
    const can=mesh(new THREE.CylinderGeometry(.22,.22,.78,12),0x555b49,sideSign*1.52,1.68,-1.92,g);
    can.rotation.x=Math.PI/2;
    for(const z of [-2.18,-1.66]){
      const band=Cy(.235,.235,.055,0x292f28,sideSign*1.52,1.68,z,g,12);
      band.rotation.x=Math.PI/2;
    }
    // Engine deck ventilation slots.
    for(let i=0;i<5;i++){
      const vent=B(.12,.035,.56,0x252a24,sideSign*(.35+i*.17),1.57,-1.72,g);
      vent.rotation.y=.08;
    }
  }
  // Hull top access panels, lifting lugs and exhaust guards.
  for(let i=0;i<3;i++){
    const panel=B(.62,.055,.72,0x555c4b,-.55+i*.55,1.57,-1.35,g);
    panel.rotation.y=(i-1)*.08;
    for(const dx of [-.23,.23])for(const dz of [-.26,.26]){
      Cy(.035,.035,.025,0xb0a58b,-.55+i*.55+dx,1.61,-1.35+dz,g,8);
    }
  }
  for(const sideSign of [-1,1]){
    for(let i=0;i<3;i++){
      const lug=B(.16,.12,.22,0x77796a,sideSign*.92,1.58,1.35-i*.22,g);
      lug.rotation.x=.18;
    }
  }
  // Turret cheek armour, access plates and a ring of small bolts.
  for(const sideSign of [-1,1]){
    const cheek=B(.13,.48,.88,0x626957,sideSign*.79,.42,.18,t);
    cheek.rotation.z=sideSign*.08;
    for(let i=0;i<5;i++){
      const bolt=Cy(.035,.035,.025,0xb2a88f,sideSign*.88,.28+i*.07,.45,t,8);
      bolt.rotation.z=Math.PI/2;
    }
    const stowage=B(.28,.28,.62,0x4c5546,sideSign*.73,.20,-.82,t);
    stowage.rotation.y=sideSign*.08;
  }
  // Irregular worn-paint patches on the turret roof and hull fenders.
  for(let i=0;i<9;i++){
    const px=rnd(-.58,.58),pz=rnd(-.62,.62),worn=B(rnd(.10,.24),.012,rnd(.12,.30),i%2?0x777766:0x3e4639,px,.91,pz,t);
    worn.rotation.y=rnd(-.7,.7);
  }
  // Small welded seams and grab handles on the rear deck.
  for(let i=0;i<4;i++){
    const seam=B(.035,.035,.72,0x8a8977,-.48+i*.32,1.59,-1.95,g);
    seam.rotation.y=.04;
  }
  if(isPlayer)playerTurret(t,gun,color,weaponIndex); // player only with chosen garage turret
  gun.material=gun.material.clone();
  _activeTankMatCache=null;
  // Only large tank parts (hull, turret, gun, fenders, wheels) cast shadows.
  // Skipping shadow casting on 432+ tiny track shoes, bolts, vents, and seams cuts shadow-pass work by ~85%.
  t.position.y=1.5;g.add(t);g.traverse(o=>{if(!o.isMesh)return;o.receiveShadow=true;const p=o.geometry.parameters;const big=p?(Math.max(p.width||0,p.height||0,p.depth||0,p.radiusTop||0,p.radiusBottom||0)>=.7):true;o.castShadow=big});g.position.set(x,H(x,z),z);scene.add(g);
  const result={g,t,wheels,tracks,a:0,aim:0,cool:0,hp:100,dodge:0};
  measureTankHitbox(result);
  return result
}
const up=new V(0,1,0),q=new THREE.Quaternion(),q2=new THREE.Quaternion();
function tankGroundHeight(x,z){
  // Keep the hull referenced to the terrain directly beneath its centre.
  // Using the highest point anywhere under the long track footprint lifts the
  // whole tank above the ground on curved hills, making it look airborne.
  // The chassis is tilted to the local terrain normal in place(), while the
  // track shoes remain close to the ground with a small clearance.
  return H(x,z)+.055;
}
function place(k){
  const p=k.g.position,{x,z}=p;const baseY=tankGroundHeight(x,z);
  const wading=(riverDist(x,z)<10.5&&baseY<RIVER_LEVEL-.15)?Math.max(0,sampleLakeWaveHeight(x,z,performance.now()/1000)*.38):0;
  p.y=baseY+wading;
  q.setFromUnitVectors(up,new V(H(x-1,z)-H(x+1,z),2,H(x,z-1)-H(x,z+1)).normalize());
  const gun=k.t.userData.gun;k.kick=(k.kick||0)*.85;gun.rotation.x=Math.PI/2-(k.el||0);gun.position.z=2.3-k.kick;
  k.g.quaternion.copy(q.multiply(q2.setFromAxisAngle(up,k.a)));
  k.g.rotateX(k.lean||0);
  if(k.roll)k.g.rotateZ(k.roll);
  k.t.rotation.y=k.aim-k.a;
  if(k.fbxTurret)k.fbxTurret.rotation.y=k.aim-k.a;
}
const hitSolid=(x,z,r)=>solids.find(o=>Math.hypot(x-o.x,z-o.z)<r+o.r);
function move(k,target,dt,steerInput=0){
  const p=k.g.position;if(inMud(p.x,p.z)&&!onDirtRoad(p.x,p.z))target*=.4;
  const accelM=k===me?playerAccelMult:1;
  const brakeM=k===me?playerBrakeMult:1;
  const v=k.vel||0;
  const isJeepLean=k===me&&playerHullSpec&&playerHullSpec.isTruck;
  let nv,accel;
  if(isJeepLean){
    // Real 5-speed Jeep gearbox (1st slow launch -> 2nd -> 3rd -> 4th -> 5th fast cruise)
    const jeepMaxSpd=[4.4,8.0,11.8,15.6,19.2];
    const jeepAccel=[8.6,6.7,5.2,4.0,3.1];
    const spd=Math.abs(v);
    let gIdx=k.jeepGear||0;
    k.jeepShift=Math.max(0,(k.jeepShift||0)-dt);
    // Upshift when hitting top of current gear band (with 0.16s clutch-cut shift pause)
    if(target>0&&v>=0){
      if(gIdx<4&&spd>=jeepMaxSpd[gIdx]*0.98){gIdx++;k.jeepShift=0.11;}
      while(gIdx>0&&spd<jeepMaxSpd[gIdx-1]*0.74)gIdx--;
    }else if(target<0&&v<=0){
      gIdx=0;
    }else if(Math.abs(target)<0.1){
      while(gIdx>0&&spd<jeepMaxSpd[gIdx-1]*0.82)gIdx--;
    }
    k.jeepGear=gIdx;
    const grip=icy(p.x,p.z)?.55:1;
    const mudCap=(inMud(p.x,p.z)&&!onDirtRoad(p.x,p.z))?0.48:1;
    const maxAllowed=target>0?jeepMaxSpd[4]*mudCap:target<0?-7.0*mudCap:0;
    const effectiveTarget=target===0?0:Math.sign(target)*Math.min(Math.abs(target),Math.abs(maxAllowed));
    const isHandbrake=!!keys.KeyB;
    let rate;
    if(isHandbrake){
      rate=22;
    }else if(target*v<0){
      rate=26*brakeM;
    }else if(Math.abs(effectiveTarget)<Math.abs(v)){
      rate=target===0?14:18;
    }else{
      // Silky-smooth continuous 5-speed torque curve (no sudden clutch-cut speed stutter!)
      // Launches briskly in 1st, progressively eases smoothly across 2nd -> 3rd -> 4th -> 5th
      const spdFrac=Math.max(0,Math.min(1,spd/jeepMaxSpd[4]));
      const baseAccel=target<0?6.5:(8.4-5.1*Math.pow(spdFrac,0.72));
      const shiftSoft=k.jeepShift>0?0.88:1.0;
      rate=baseAccel*shiftSoft*grip;
    }
    const brakeGoal=isHandbrake?0:effectiveTarget;
    nv=v+Math.max(-rate*dt,Math.min(rate*dt,brakeGoal-v));
    if(target||Math.abs(nv)>.3)nv-=Math.max(-.6,Math.min(.6,H(p.x+Math.sin(k.a),p.z+Math.cos(k.a))-H(p.x,p.z)))*2.4*dt;
    accel=dt?(nv-v)/dt:0;
    // Light, tightly damped Jeep chassis — no nose-diving into the ground or bouncy spring oscillation!
    k.lv=(k.lv||0)+((-accel*.0015-(k.lean||0))*36-(k.lv||0)*14)*dt;
    k.lean=Math.max(-0.02,Math.min(0.02,(k.lean||0)+k.lv*dt));
    if(Math.abs(nv)<0.2&&!target){k.lean*=Math.max(0,1-dt*12);k.lv*=Math.max(0,1-dt*14)}
  }else{
    const rate=target*v<0?28*brakeM:Math.abs(target)<Math.abs(v)?22*brakeM:6.5*accelM,grip=icy(p.x,p.z)?.55:1;
    nv=v+Math.max(-rate*dt,Math.min(rate*dt,target-v))*grip;
    accel=dt?(nv-v)/dt:0;
    if(target||Math.abs(nv)>.3)nv-=Math.max(-.6,Math.min(.6,H(p.x+Math.sin(k.a),p.z+Math.cos(k.a))-H(p.x,p.z)))*3*dt;
    k.lv=(k.lv||0)+((-accel*.009-(k.lean||0))*55-(k.lv||0)*6)*dt;k.lean=(k.lean||0)+k.lv*dt;
  }
  k.vel=nv;const dist=nv*dt;
  if(isJeepLean){
    const fx=Math.sin(k.a),fz=Math.cos(k.a);
    const rx=Math.cos(k.a),rz=-Math.sin(k.a);
    const prevLat=k.latVel||0;
    const isHandbrakeLat=!!keys.KeyB;
    const isDrifting=(Math.abs(nv)>8.5&&Math.abs(k.wheelSteer||0)>0.52)||(isHandbrakeLat&&Math.abs(nv)>3.5&&Math.abs(k.wheelSteer||0)>0.18);
    k.drifting=isDrifting;
    // Visible real-world Jeep body roll (leans outward away from the turn under speed & drift!)
    const targetRoll=Math.max(-0.095,Math.min(0.095,-(k.wheelSteer||0)*Math.abs(nv)*(isDrifting?0.0095:0.0055)));
    k.rollV=(k.rollV||0)+((targetRoll-(k.roll||0))*42-(k.rollV||0)*10)*dt;
    k.roll=Math.max(-0.105,Math.min(0.105,(k.roll||0)+k.rollV*dt));
    // Subtle outside-rear-tire dust puff on hard cornering before full drift
    if(Math.abs(nv)>6.5&&Math.abs(k.wheelSteer||0)>0.38&&!isDrifting&&Math.random()<0.22){
      const side=(k.wheelSteer>0?-0.95:0.95);
      const tx=p.x-fx*1.7+rx*side,tz=p.z-fz*1.7+rz*side;
      puff(new V(tx,H(tx,tz)+0.2,tz),0xbfb59c,rnd(0.24,0.4),rnd(0.25,0.45),new V(0,rnd(0.3,0.8),0),-0.15,'smoke');
    }
    // Target lateral slip builds during fast sharp turns or handbrake drifts, snaps back cleanly under normal grip
    const targetLat=isDrifting?-(k.wheelSteer||0)*Math.min(isHandbrakeLat?9.2:7.5,Math.abs(nv)*(isHandbrakeLat?0.58:0.42)):0;
    const latGrip=isDrifting?(isHandbrakeLat?2.0:2.8):9.5;
    k.latVel=prevLat+(targetLat-prevLat)*Math.min(1,dt*latGrip);
    p.x+=(fx*nv+rx*k.latVel)*dt;
    p.z+=(fz*nv+rz*k.latVel)*dt;
    // Subtle rear-tire drift dust plumes when sliding sideways
    if(isDrifting&&Math.random()<0.45){
      const rearX=p.x-fx*1.75,rearZ=p.z-fz*1.75;
      for(const side of [-0.95,0.95]){
        const tx=rearX+rx*side,tz=rearZ+rz*side;
        puff(new V(tx,H(tx,tz)+0.22,tz),0xbfb59c,rnd(0.32,0.55),rnd(0.35,0.6),new V(rx*k.latVel*0.2,rnd(0.4,1.1),rz*k.latVel*0.2),-0.2,'smoke');
      }
    }
  }else{
    p.x+=Math.sin(k.a)*dist;p.z+=Math.cos(k.a)*dist;
  }
  // Exact tank hull OBB vs solid circle collision (narrow trunk-only trees, rocks, buildings)
  // Uses hullHx/hullHz (strictly hull & tracks, NEVER turret/barrel/branches) and slides along tangents so tanks never stick!
  const hb=k.hitbox||{hx:1.3,hz:2.15,hullHx:1.25,hullHz:2.05,h:2.75,colR:1.65};
  const hx=hb.hullHx||hb.hx,hz=hb.hullHz||hb.hz,broadR=Math.hypot(hx,hz);
  const sinA=Math.sin(k.a),cosA=Math.cos(k.a);
  let hitAny=false,maxDirect=0;
  for(let iter=0;iter<3;iter++){
    let pushed=false;
    for(const so of solids){
      const dx=so.x-p.x,dz=so.z-p.z;
      const maxD=broadR+so.r;
      if(dx*dx+dz*dz>=maxD*maxD)continue;
      // Solid center in tank's local frame (lx=right, lz=forward)
      const lx=dx*cosA-dz*sinA,lz=dx*sinA+dz*cosA;
      const cx=Math.max(-hx,Math.min(hx,lx)),cz=Math.max(-hz,Math.min(hz,lz));
      let ex=lx-cx,ez=lz-cz;
      const dSq=ex*ex+ez*ez;
      if(dSq>=so.r*so.r)continue;
      let pen,nlx,nlz;
      if(dSq>1e-6){
        const d=Math.sqrt(dSq);
        pen=so.r-d;
        // Push tank AWAY from solid center
        nlx=-ex/d;nlz=-ez/d;
      }else{
        // Solid center is inside tank OBB: push out through the nearest face
        const ox=hx-Math.abs(lx),oz=hz-Math.abs(lz);
        if(ox<oz){pen=ox+so.r;nlx=lx>=0?-1:1;nlz=0}
        else{pen=oz+so.r;nlx=0;nlz=lz>=0?-1:1}
      }
      p.x+=(nlx*cosA+nlz*sinA)*pen;
      p.z+=(-nlx*sinA+nlz*cosA)*pen;
      // Track how head-on this contact is (0 = side scrape, 1 = dead-on nose/tail hit)
      const into=(nlz*Math.sign(nv||1))<0?Math.abs(nlz):0;
      if(into>maxDirect)maxDirect=into;
      pushed=true;hitAny=true;
    }
    if(!pushed)break;
  }
  const o=hitAny;
  // Exact hull-to-hull separation matching each tank's real measured size
  const rK=hb.colR;
  const others=(k===me?foes:[me,...foes]).filter(other=>other&&other!==k&&other.hp>0);
  for(const other of others){
    const op=other.g.position,dx=p.x-op.x,dz=p.z-op.z,d=Math.hypot(dx,dz)||.001,min=rK+(other.hitbox?other.hitbox.colR:1.95);
    if(d<min){p.x=op.x+dx/d*min;p.z=op.z+dz/d*min;if(Math.abs(k.vel||0)>.8)tankCrash(Math.min(1,Math.abs(k.vel)/5));k.vel=0;}
  }
  p.x=Math.max(4-HALF,Math.min(HALF-4,p.x));p.z=Math.max(4-HALF,Math.min(HALF-4,p.z));
  k.wheels.forEach(w=>w.rotateY(-dist/.38));
  // Smooth front-wheel left/right steering & rolling motion for Jeep/FBX wheels
  if(k.fbxWheels){
    k.wheelSteer=(k.wheelSteer||0)+(steerInput-(k.wheelSteer||0))*Math.min(1,dt*10);
    for(const wp of k.fbxWheels){
      wp.pivot.rotation.x+=dist/wp.radius;
      if(wp.steerPivot)wp.steerPivot.rotation.y=k.wheelSteer*0.42;
    }
  }
  if(k.fbxTrackUniforms){for(const u of k.fbxTrackUniforms)u.uTrackPhase.value+=dist}
  // Move each steel shoe by equal distance along the closed tread path.
  for(const track of k.tracks||[]){track.phase+=dist;for(const item of track.links){const p=track.sampleTrack(item.d+track.phase);item.link.position.set(track.x,p.y,p.z);item.link.rotation.x=p.angle;item.grouser.position.set(track.x+(item.gripSide||0),p.y+.072,p.z);item.grouser.rotation.x=p.angle;item.guide.position.set(track.x-track.side*.23,p.y-.005,p.z);item.guide.rotation.x=p.angle}}
  if(!o)leaveTracks(k,dist);
  if(o){if(maxDirect>0.35){k.vel*=(1-maxDirect*0.4);if(Math.abs(nv)>.9)tankCrash(Math.min(1,Math.abs(nv)/5))}}return!!o
}


// No permanent tread decals: moving tanks kick up soft, short-lived dust/smoke behind their tracks.
function leaveTracks(k,dist){
  if(Math.abs(dist)<.001)return;
  k.dustDistance=(k.dustDistance||0)+Math.abs(dist);
  if(k.dustDistance<1.35)return;
  k.dustDistance%=1.35;
  const p=k.g.position,sign=Math.sign(dist)||1;
  const backX=-Math.sin(k.a)*sign,backZ=-Math.cos(k.a)*sign;
  const sideX=Math.cos(k.a),sideZ=-Math.sin(k.a);
  for(const side of [-1,1]){
    const x=p.x+backX*2.15+side*sideX*1.05;
    const z=p.z+backZ*2.15+side*sideZ*1.05;
    const pos=new V(x,H(x,z)+.22,z);
    puff(pos,0xaaa18b,rnd(.34,.58),rnd(1.0,1.65),new V(backX*rnd(.25,.8)+rnd(-.18,.18),rnd(.45,.9),backZ*rnd(.25,.8)+rnd(-.18,.18)),-.8,'smoke');
  }
}
function updateTracks(dt){}

// weapons
const W=[
 {n:'Cannon',g:9.8,drag:.025,cool:1,dmg:45,speed:130,c:0xffc45a,s:.28,life:3},
 {n:'Machine gun',g:1.2,drag:.08,spread:.018,cool:.09,dmg:10,speed:105,c:0xfff2a0,s:.09,life:1.5,tracer:true},
 {n:'Missiles',g:.28,drag:.004,cool:1.15,dmg:35,speed:92,c:0xff5a2a,s:.3,life:4.5,blast:6},
 {n:'Railgun',g:0,drag:0,beam:true,cool:2,dmg:100,speed:260,c:0x5ae0ff,s:.2,life:1}];
const isMobileOrIPad=(
  matchMedia('(pointer:coarse)').matches||
  matchMedia('(any-pointer:coarse)').matches||
  /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)||
  (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
);
document.documentElement.classList.toggle('is-touch-device',isMobileOrIPad);
let playerHullId=(callbacks.initialOptions&&callbacks.initialOptions.hullId)||'mk4-olive';
let playerHullSpec=getHullById(playerHullId);
let playerHullColor=(callbacks.initialOptions&&typeof callbacks.initialOptions.hullColor==='number')?callbacks.initialOptions.hullColor:playerHullSpec.color;
let playerMaxHp=playerHullSpec.stats.maxHp,playerSpeedMult=playerHullSpec.stats.speedMult,playerTurnMult=playerHullSpec.stats.turnMult,playerAccelMult=playerHullSpec.stats.accelMult||1,playerBrakeMult=playerHullSpec.stats.brakeMult||1;
let lockedWeapon=playerHullSpec.builtInTurret?(playerHullSpec.defaultWeapon??1):((callbacks.initialOptions&&typeof callbacks.initialOptions.weaponIndex==='number')?callbacks.initialOptions.weaponIndex:0);
let _fbxSwapSeq=0;
function measureTankHitbox(k){
  if(!k||!k.g)return;
  // Measure BOTH:
  // 1) Full hull + turret box (for projectile hits tankAt)
  // 2) Strict hull + tracks box (excluding k.t turret & gun, for exact obstacle/tree collision)
  k.g.updateMatrixWorld(true);
  const inv=new THREE.Matrix4().copy(k.g.matrixWorld).invert();
  const box=new THREE.Box3(),hullBox=new THREE.Box3(),tmp=new THREE.Box3();
  let found=false,foundHull=false;
  k.g.traverse(o=>{
    if(!o.isMesh||!o.geometry)return;
    let cur=o;while(cur){if(!cur.visible)return;cur=cur.parent}
    if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
    const gb=o.geometry.boundingBox;if(!gb)return;
    const gs=new THREE.Vector3();gb.getSize(gs);
    // Ignore tiny aerial antennas/whiskers so they don't bloat the hitbox height
    if(gs.y>1.2&&Math.max(gs.x,gs.z)<0.08)return;
    // Ignore the gun barrel AND all its child meshes (muzzle brake, rails, twin MG barrels)
    let inGun=false,inTurret=false;const gunRoot=k.t?.userData?.gun;
    for(let c=o;c;c=c.parent){if(c===gunRoot)inGun=true;if(c===k.t)inTurret=true}
    if(inGun)return;
    const m=new THREE.Matrix4().multiplyMatrices(inv,o.matrixWorld);
    tmp.copy(gb).applyMatrix4(m);
    if(!found){box.copy(tmp);found=true}else{box.union(tmp)}
    if(!inTurret){if(!foundHull){hullBox.copy(tmp);foundHull=true}else{hullBox.union(tmp)}}
  });
  if(!found){k.hitbox={hx:1.45,hz:2.25,hullHx:1.25,hullHz:2.05,h:2.75,colR:1.75};return}
  const sz=new THREE.Vector3();box.getSize(sz);
  const hx=Math.max(1.0,Math.min(2.4,sz.x*0.5));
  const hz=Math.max(1.5,Math.min(3.1,sz.z*0.5));
  let hullHx=hx,hullHz=hz;
  if(foundHull){
    const hsz=new THREE.Vector3();hullBox.getSize(hsz);
    // Slightly snug inside the outer fenders so grazing past a tree trunk feels natural
    hullHx=Math.max(0.85,Math.min(2.1,hsz.x*0.48));
    hullHz=Math.max(1.35,Math.min(2.85,hsz.z*0.47));
  }
  const h=Math.max(2.1,Math.min(3.6,box.max.y+0.15));
  k.hitbox={hx,hz,hullHx,hullHz,h,colR:Math.max(1.35,Math.min(2.25,Math.max(hullHx,hullHz*0.78)))};
}
function applyPlayerHullVisual(k,hullId){
  const spec=getHullById(hullId);
  if(!k||!spec.fbx)return;
  const seq=++_fbxSwapSeq;
  loadFbxTank(spec.fbx,spec.targetLength,{textureFile:spec.texture,isTruck:spec.isTruck,turretGlb:spec.turretGlb}).then(data=>{
    if(!k||!k.g||seq!==_fbxSwapSeq||k!==me)return;
    // Remove previous procedural hull meshes while keeping k.t + k.t.userData.gun (our custom turret!)
    k.g.children.slice().forEach(c=>{if(c!==k.t)k.g.remove(c)});
    k.g.add(data.model);
    if(data.turretMount){
      k.t.position.set(data.turretMount.x,data.turretMount.y,data.turretMount.z);
    }
    if(data.turretGlbModel){
      // Mount the Viper GLB turret on Technical 4x4 while keeping k.t.userData.gun as hidden muzzle reference
      k.t.children.forEach(c=>{if(c.userData?.viperTurret)k.t.remove(c);else c.visible=false});
      data.turretGlbModel.userData.viperTurret=true;
      k.t.add(data.turretGlbModel);
    }
    k.t.scale.setScalar(spec.turretScale||1);
    k.fbxTurret=null;
    k.fbxWheels=data.wheelPivots||null;
    k.fbxTrackUniforms=data.trackUniforms||null;
    k.fbxTracks=null;
    k.wheels=[];k.tracks=[];
    measureTankHitbox(k);
  }).catch(err=>console.warn('FBX tank load failed:',err));
}
document.body.classList.add('single-turret-match');
let paused=false,heat=0,hot=false,charge=0,railCharging=false,w=lockedWeapon,me,foes=[],shots=[],bits=[],score=0,wave=1,playing=false,down=false,mouseUsed=false,turretControl=(isMobileOrIPad?'mouse':'keyboard');
const MATCH_DURATION=600;
let matchTime=MATCH_DURATION,_lastTimerText='';
let respawnTimer=0,respawning=false,spawnShieldTimer=0,spawnGhostBlink=0;
function updateLives(){const el=$('lives');if(!el)return;el.hidden=true;}
function chooseRespawnPoint(){
  const candidates=[[-330,-300],[300,-300],[-320,300],[320,300],[-180,360],[180,360],[-360,80],[360,-80],[0,390],[0,-390]];
  const safe=candidates.filter(([x,z])=>Math.abs(riverDist(x,z))>28&&!road(x,z)&&!offroad(x,z)&&!inRice(x,z)&&!hitSolid(x,z,7)&&foes.every(f=>Math.hypot(f.g.position.x-x,f.g.position.z-z)>32));
  const pool=safe.length?safe:candidates.filter(([x,z])=>Math.abs(riverDist(x,z))>28&&!hitSolid(x,z,7));
  return pool.length?pool[Math.floor(Math.random()*pool.length)]:[0,0];
}
let missileHold=0,missileWasHeld=false,missileLock=null,missileSalvoDone=false,missileQueue=0,missileQueueTimer=0,missileQueueTarget=null,missileQueueIndex=0,trackingPingTimer=0,trackingSoundTarget=null;
function pick(i){if(lockedWeapon!==null&&i!==lockedWeapon)return;w=i;$('wb').textContent=W[i].n;$('wheel').hidden=true;[...$('wheel').children].forEach((b,j)=>b.className=i===j?'on':'');document.querySelectorAll('#weaponBar [data-weapon]').forEach(b=>b.classList.toggle('selected',Number(b.dataset.weapon)===i));notifyState()}
document.querySelectorAll('#weaponBar [data-weapon]').forEach(b=>b.addEventListener('click',()=>pick(Number(b.dataset.weapon))));
W.forEach((o,i)=>{const b=document.createElement('button');b.textContent=(i+1)+' '+o.n;Object.assign(b.style,[{left:'88px',top:'12px'},{left:'164px',top:'105px'},{left:'88px',top:'198px'},{left:'12px',top:'105px'}][i]);b.onclick=()=>{pick(i);b.blur()};$('wheel').append(b)});pick(lockedWeapon);
$('wb').onclick=()=>{if(lockedWeapon!==null)return;$('wheel').hidden=!$('wheel').hidden;down=false;$('wb').blur()};

let ac,master,noise,eng,engGain,engPulse,engPulseGain,engSub,engSubGain,engSubFilter,engNoiseSource,engNoiseGain,engNoiseFilter,engIntakeGain,engIntakeFilter,lastPos=new V(),muted=false,rainSource=null,rainGain=null,rainFilter=null,waterSource=null,waterGain=null,waterFilter=null,wadeGain=null,wadeFilter=null,crashCooldown=0;
function initAudio(){
  if(ac){
    if(ac.state==='suspended')ac.resume().catch(()=>{});
    return;
  }
  const A=window.AudioContext||window.webkitAudioContext;if(!A)return;
  try{ac=new A()}catch{return}
  if(ac.state==='suspended')ac.resume().catch(()=>{});
  master=ac.createDynamicsCompressor();const out=ac.createGain();out.gain.value=muted?0:.68;master.connect(out);out.connect(ac.destination);master.out=out;
  noise=ac.createBuffer(1,ac.sampleRate*1.5,ac.sampleRate);const d=noise.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
  // Single realistic heavy diesel tank loop: 2 s of uneven cylinder firing strokes with warm exhaust bark.
  // (No extra oscillators or air hiss — just one authentic mechanical engine voice.)
  const sr=ac.sampleRate,buf=ac.createBuffer(1,sr*2,sr),e=buf.getChannelData(0),cyl=[1,.74,.92,.68,.88,.72,.96,.7];
  for(let p=0;p<48;p++){
    const at=Math.floor(p*sr/24),a=cyl[p%cyl.length]*(.92+Math.random()*.16);
    for(let i=0;i<sr*.068;i++){
      const x=i/sr;
      const thump=Math.sin(6.283*76*x)*Math.exp(-x/.015);
      const body=Math.sin(6.283*152*x)*Math.exp(-x/.009)*0.32;
      const knock=(Math.random()*2-1)*Math.exp(-x/.0045)*0.22;
      const clatter=Math.sin(6.283*1040*x)*Math.exp(-x/.0024)*0.06;
      e[(at+i)%e.length]+=a*(thump*.74+body+knock+clatter)*Math.min(1,i/30);
    }
  }
  // Soft warm saturation & normalize for authentic diesel punch without harsh clipping
  let peak=0;
  for(let i=0;i<e.length;i++){e[i]=Math.tanh(e[i]*1.35);if(Math.abs(e[i])>peak)peak=Math.abs(e[i])}
  if(peak>0.01){const s=0.92/peak;for(let i=0;i<e.length;i++)e[i]*=s}

  const src=ac.createBufferSource();src.buffer=buf;src.loop=true;
  const tone=ac.createBiquadFilter();tone.type='lowpass';tone.frequency.value=620;tone.Q.value=0.9;
  engGain=ac.createGain();engGain.gain.value=0;src.connect(tone);tone.connect(engGain);engGain.connect(master);src.start();

  engSub=null;engSubGain=null;engSubFilter=null;
  engNoiseSource=null;engNoiseGain=null;engNoiseFilter=null;

  eng={src,tone,rev:0,rpm:0,gear:0,shift:0,gain:0};
  // Dedicated smooth light inline-4 petrol engine voice strictly for the Jeep (zero diesel buzz/chug!)
  const jeepOsc1=ac.createOscillator();jeepOsc1.type='triangle';jeepOsc1.frequency.value=56;
  const jeepOsc2=ac.createOscillator();jeepOsc2.type='sawtooth';jeepOsc2.frequency.value=112;
  const jeepMix2=ac.createGain();jeepMix2.gain.value=0.18;
  const jeepFilter=ac.createBiquadFilter();jeepFilter.type='lowpass';jeepFilter.frequency.value=240;jeepFilter.Q.value=0.8;
  const jeepGain=ac.createGain();jeepGain.gain.value=0;
  jeepOsc1.connect(jeepFilter);jeepOsc2.connect(jeepMix2);jeepMix2.connect(jeepFilter);
  jeepFilter.connect(jeepGain);jeepGain.connect(master);
  jeepOsc1.start();jeepOsc2.start();
  eng.jeep={osc1:jeepOsc1,osc2:jeepOsc2,filter:jeepFilter,gain:jeepGain,curGain:0};
  // Continuous filtered rain ambience; gain follows weather intensity.
  rainSource=ac.createBufferSource();rainSource.buffer=noise;rainSource.loop=true;rainFilter=ac.createBiquadFilter();rainFilter.type='lowpass';rainFilter.frequency.value=1450;rainGain=ac.createGain();rainGain.gain.value=0;rainSource.connect(rainFilter);rainFilter.connect(rainGain);rainGain.connect(master);rainSource.start();
  // Generate warm smooth brown noise (no harsh white-noise "gas leak" hiss!)
  const brownBuf=ac.createBuffer(1,ac.sampleRate*3,ac.sampleRate),bd=brownBuf.getChannelData(0);
  let lastOut=0;
  for(let i=0;i<bd.length;i++){const white=Math.random()*2-1;lastOut=(lastOut+0.025*white)/1.025;bd[i]=lastOut*3.2}
  // Gentle flowing river ambience: warm brown noise + slow soft lowpass swell (sounds like a calm river, zero hiss!)
  waterSource=ac.createBufferSource();waterSource.buffer=brownBuf;waterSource.loop=true;
  waterFilter=ac.createBiquadFilter();waterFilter.type='lowpass';waterFilter.frequency.value=520;waterFilter.Q.value=0.55;
  const riverLfo=ac.createOscillator(),riverLfoGain=ac.createGain();
  riverLfo.type='sine';riverLfo.frequency.value=0.45;riverLfoGain.gain.value=130;
  riverLfo.connect(riverLfoGain);riverLfoGain.connect(waterFilter.frequency);riverLfo.start();
  waterGain=ac.createGain();waterGain.gain.value=0;
  waterSource.connect(waterFilter);waterFilter.connect(waterGain);
  waterGain.connect(master);waterSource.start();
  // Soft wading slosh using warm brown noise (no hiss!).
  const wadeSrc=ac.createBufferSource();wadeSrc.buffer=brownBuf;wadeSrc.loop=true;wadeFilter=ac.createBiquadFilter();wadeFilter.type='lowpass';wadeFilter.frequency.value=440;wadeFilter.Q.value=0.7;wadeGain=ac.createGain();wadeGain.gain.value=0;wadeSrc.connect(wadeFilter);wadeFilter.connect(wadeGain);wadeGain.connect(master);wadeSrc.start();
}
function waterSplashSound(p,intensity=1){
  if(!ac||muted)return;
  const k=p&&me?1/(1+p.distanceTo(me.g.position)/34):1;
  const vol=Math.min(0.65,0.38*intensity*k);
  if(vol<0.02)return;
  const t=ac.currentTime;
  // Crisp sparkling splash spray
  const src=ac.createBufferSource();src.buffer=noise;
  const bp=ac.createBiquadFilter();bp.type='bandpass';
  bp.frequency.setValueAtTime(2100,t);bp.frequency.exponentialRampToValueAtTime(750,t+0.42);
  bp.Q.value=1.1;
  const g=ac.createGain();g.gain.setValueAtTime(0.001,t);
  g.gain.linearRampToValueAtTime(vol,t+0.025);
  g.gain.exponentialRampToValueAtTime(0.001,t+0.48);
  src.connect(bp);bp.connect(g);g.connect(master);src.start(t);src.stop(t+0.52);
  // Subtle light plunge ripple
  const sub=ac.createOscillator();sub.type='sine';
  sub.frequency.setValueAtTime(160,t);sub.frequency.exponentialRampToValueAtTime(68,t+0.18);
  const sg=ac.createGain();sg.gain.setValueAtTime(vol*0.28,t);sg.gain.exponentialRampToValueAtTime(0.001,t+0.2);
  sub.connect(sg);sg.connect(master);sub.start(t);sub.stop(t+0.22);
}
function env(node,vol,dur){const g=ac.createGain(),t=ac.currentTime;g.gain.setValueAtTime(Math.max(.001,vol),t);g.gain.exponentialRampToValueAtTime(.001,t+dur);node.connect(g);g.connect(master);node.start(t);node.stop(t+dur)}
// noise length, filter Hz, noise volume, tone start Hz, tone end Hz, tone length, tone volume
const SFX=[[.7,900,.9,130,35,.5,.8],[.07,2500,.35,220,90,.05,.2],[.9,1800,.5,90,300,.6,.25],[.25,4000,.25,1800,120,.45,.5],[1.1,600,1,80,25,.9,.9],[.18,1500,.35,200,60,.12,.2],[.3,3000,.6,500,140,.25,.6]];
function sfx(i,p){
  if(!ac)return;
  const k=p&&me?1/(1+p.distanceTo(me.g.position)/28):1;
  if(k<0.04)return;
  const t=ac.currentTime;

  // Keep Railgun (i === 3) 100% untouched as requested!
  if(i===3){
    const [nd,hz,nv,a,b,td,tv]=SFX[i];
    const n=ac.createBufferSource(),f=ac.createBiquadFilter();n.buffer=noise;f.frequency.value=hz;n.connect(f);
    const g=ac.createGain();g.gain.setValueAtTime(nv*k,t);g.gain.exponentialRampToValueAtTime(.001,t+nd);f.connect(g);g.connect(master);n.start(t);n.stop(t+nd);
    const o=ac.createOscillator();o.type='sawtooth';o.frequency.setValueAtTime(a,t);o.frequency.exponentialRampToValueAtTime(b,t+td);env(o,tv*k,td);
    return;
  }

  // 0: Cannon — deep punchy metallic tank breech boom + crisp propellant crack + low sub thump
  if(i===0){
    const crack=ac.createBufferSource(),hp=ac.createBiquadFilter(),cg=ac.createGain();
    crack.buffer=noise;hp.type='bandpass';hp.frequency.setValueAtTime(1600,t);hp.frequency.exponentialRampToValueAtTime(220,t+0.42);hp.Q.value=0.7;
    cg.gain.setValueAtTime(0.88*k,t);cg.gain.exponentialRampToValueAtTime(0.001,t+0.48);
    crack.connect(hp);hp.connect(cg);cg.connect(master);crack.start(t);crack.stop(t+0.52);
    const boom=ac.createOscillator(),bg=ac.createGain();
    boom.type='sine';boom.frequency.setValueAtTime(145,t);boom.frequency.exponentialRampToValueAtTime(34,t+0.36);
    bg.gain.setValueAtTime(0.92*k,t);bg.gain.exponentialRampToValueAtTime(0.001,t+0.4);
    boom.connect(bg);bg.connect(master);boom.start(t);boom.stop(t+0.42);
    return;
  }

  // 1: Machine gun — realistic punchy heavy autocannon/HMG shot synced to each alternating barrel
  if(i===1){
    // Sharp muzzle crack transient
    const crack=ac.createBufferSource(),bp=ac.createBiquadFilter(),cg=ac.createGain();
    crack.buffer=noise;bp.type='bandpass';bp.frequency.setValueAtTime(3400,t);bp.frequency.exponentialRampToValueAtTime(760,t+0.055);bp.Q.value=0.9;
    cg.gain.setValueAtTime(0.62*k,t);cg.gain.exponentialRampToValueAtTime(0.001,t+0.068);
    crack.connect(bp);bp.connect(cg);cg.connect(master);crack.start(t);crack.stop(t+0.075);
    // Low-mid chest punch (real gunpowder thump)
    const punch=ac.createOscillator(),pg=ac.createGain();
    punch.type='sine';punch.frequency.setValueAtTime(175,t);punch.frequency.exponentialRampToValueAtTime(52,t+0.052);
    pg.gain.setValueAtTime(0.46*k,t);pg.gain.exponentialRampToValueAtTime(0.001,t+0.06);
    punch.connect(pg);pg.connect(master);punch.start(t);punch.stop(t+0.065);
    // Brief dry metallic breech echo tail
    const tail=ac.createBufferSource(),lp=ac.createBiquadFilter(),tg=ac.createGain();
    tail.buffer=noise;lp.type='lowpass';lp.frequency.setValueAtTime(980,t);lp.frequency.exponentialRampToValueAtTime(280,t+0.09);
    tg.gain.setValueAtTime(0.24*k,t);tg.gain.exponentialRampToValueAtTime(0.001,t+0.1);
    tail.connect(lp);lp.connect(tg);tg.connect(master);tail.start(t);tail.stop(t+0.11);
    return;
  }

  // 2: Missiles — dramatic rocket motor ignition whoosh + pressurized exhaust hiss
  if(i===2){
    const whoosh=ac.createBufferSource(),bp=ac.createBiquadFilter(),wg=ac.createGain();
    whoosh.buffer=noise;bp.type='bandpass';
    bp.frequency.setValueAtTime(420,t);bp.frequency.exponentialRampToValueAtTime(2600,t+0.18);bp.frequency.exponentialRampToValueAtTime(680,t+0.68);bp.Q.value=0.9;
    wg.gain.setValueAtTime(0.001,t);wg.gain.linearRampToValueAtTime(0.58*k,t+0.04);wg.gain.exponentialRampToValueAtTime(0.001,t+0.72);
    whoosh.connect(bp);bp.connect(wg);wg.connect(master);whoosh.start(t);whoosh.stop(t+0.75);
    const jet=ac.createOscillator(),jg=ac.createGain();
    jet.type='triangle';jet.frequency.setValueAtTime(110,t);jet.frequency.exponentialRampToValueAtTime(240,t+0.28);jet.frequency.exponentialRampToValueAtTime(75,t+0.55);
    jg.gain.setValueAtTime(0.22*k,t);jg.gain.exponentialRampToValueAtTime(0.001,t+0.56);
    jet.connect(jg);jg.connect(master);jet.start(t);jet.stop(t+0.58);
    return;
  }

  // 5: Hit / Armor impact — crisp metallic clang ping + tight impact crunch
  if(i===5){
    const crunch=ac.createBufferSource(),bp=ac.createBiquadFilter(),cg=ac.createGain();
    crunch.buffer=noise;bp.type='bandpass';bp.frequency.setValueAtTime(1150,t);bp.frequency.exponentialRampToValueAtTime(280,t+0.14);bp.Q.value=1.0;
    cg.gain.setValueAtTime(0.46*k,t);cg.gain.exponentialRampToValueAtTime(0.001,t+0.16);
    crunch.connect(bp);bp.connect(cg);cg.connect(master);crunch.start(t);crunch.stop(t+0.18);
    const ping=ac.createOscillator(),pg=ac.createGain();
    ping.type='triangle';ping.frequency.setValueAtTime(920,t);ping.frequency.exponentialRampToValueAtTime(260,t+0.14);
    pg.gain.setValueAtTime(0.26*k,t);pg.gain.exponentialRampToValueAtTime(0.001,t+0.15);
    ping.connect(pg);pg.connect(master);ping.start(t);ping.stop(t+0.16);
    return;
  }

  // Default (4: Explosion / 6: other)
  const [nd,hz,nv,a,b,td,tv]=SFX[i];
  const n=ac.createBufferSource(),f=ac.createBiquadFilter();n.buffer=noise;f.frequency.value=hz;n.connect(f);
  const g=ac.createGain();g.gain.setValueAtTime(nv*k,t);g.gain.exponentialRampToValueAtTime(.001,t+nd);f.connect(g);g.connect(master);n.start(t);n.stop(t+nd);
  const o=ac.createOscillator();o.type='triangle';o.frequency.setValueAtTime(a,t);o.frequency.exponentialRampToValueAtTime(b,t+td);env(o,tv*k,td);
}
function thunderSound(distance=45){
  if(!ac)return;const t=ac.currentTime,far=Math.min(1,distance/110),vol=.62*(1-far*.55);
  const src=ac.createBufferSource();src.buffer=noise;const low=ac.createBiquadFilter();low.type='lowpass';low.frequency.setValueAtTime(190,t);low.frequency.exponentialRampToValueAtTime(65,t+2.8);
  const g=ac.createGain();g.gain.setValueAtTime(.001,t);g.gain.linearRampToValueAtTime(vol,t+.035);g.gain.exponentialRampToValueAtTime(.001,t+3.2+far*1.5);src.connect(low);low.connect(g);g.connect(master);src.start(t);src.stop(t+4.8);
  const sub=ac.createOscillator(),sg=ac.createGain();sub.type='sine';sub.frequency.setValueAtTime(58,t);sub.frequency.exponentialRampToValueAtTime(28,t+2.6);sg.gain.setValueAtTime(.001,t);sg.gain.linearRampToValueAtTime(vol*.55,t+.08);sg.gain.exponentialRampToValueAtTime(.001,t+2.8);sub.connect(sg);sg.connect(master);sub.start(t);sub.stop(t+2.9)
}
function tankCrash(strength=1){
  if(!ac||crashCooldown>0)return;crashCooldown=.42;const t=ac.currentTime;
  const src=ac.createBufferSource();src.buffer=noise;const f=ac.createBiquadFilter();f.type='lowpass';f.frequency.value=420;
  const g=ac.createGain();g.gain.setValueAtTime(.001,t);g.gain.linearRampToValueAtTime(.38*Math.min(1,strength),t+.012);g.gain.exponentialRampToValueAtTime(.001,t+.32);src.connect(f);f.connect(g);g.connect(master);src.start(t);src.stop(t+.34);
  const o=ac.createOscillator(),og=ac.createGain();o.type='triangle';o.frequency.setValueAtTime(95,t);o.frequency.exponentialRampToValueAtTime(38,t+.22);og.gain.setValueAtTime(.22,t);og.gain.exponentialRampToValueAtTime(.001,t+.26);o.connect(og);og.connect(master);o.start(t);o.stop(t+.28)
}
function engine(dt){
  if(!me)return;
  const on=playing&&!paused&&$('full').hidden;
  lastPos.copy(me.g.position);
  if(!ac||!eng)return;
  if(ac.state==='suspended'&&on)ac.resume().catch(()=>{});

  // Strictly button-driven revving:
  // Holding W/S/A/D (or Arrow keys / touch stick) revs & moves through gears.
  // Releasing all drive buttons immediately settles smoothly back to steady idle.
  const kFwd=(keys['KeyW']||keys['ArrowUp']?1:0)-(keys['KeyS']||keys['ArrowDown']?1:0);
  const kTurn=(keys['KeyA']||keys['ArrowLeft']?1:0)-(keys['KeyD']||keys['ArrowRight']?1:0);
  const sL=sticks&&sticks.l?sticks.l:null;
  const sActive=!!(sL&&Math.hypot(sL.dx,sL.dy)>6);
  const driving=on&&(kFwd!==0||kTurn!==0||sActive);

  if(driving){
    // Brisk smooth climb up through the 4-speed gearbox while holding a drive button
    eng.rev=Math.min(1,eng.rev+dt*0.42);
    const x=eng.rev*4;
    if(eng.gear<3&&x>=eng.gear+0.96){eng.gear++;eng.shift=0.18}
    while(eng.gear>0&&x<eng.gear-0.2)eng.gear--;
  }else{
    // Immediately drop back toward idle when buttons are released
    eng.rev=Math.max(0,eng.rev-dt*1.25);
    eng.gear=Math.floor(eng.rev*3.99);
  }
  eng.shift=Math.max(0,eng.shift-dt);

  const inGear=Math.max(0,Math.min(1,eng.rev*4-eng.gear));
  const shifting=driving&&eng.shift>0;
  const targetRpm=driving
    ? (shifting ? 0.30+eng.gear*0.12 : Math.min(1,0.32+eng.gear*0.15+inGear*0.48))
    : 0;
  eng.rpm+=(targetRpm-(eng.rpm||0))*Math.min(1,dt*(driving?7.5:6.0));

  const isJeep=!!(playerHullSpec&&playerHullSpec.isTruck);
  if(isJeep&&me&&eng.jeep){
    // Smooth warm inline-4 petrol Jeep engine synced to the 5-speed gearbox (1->2->3->4->5)
    engGain.gain.value=0;eng.gain=0;
    const jeepSpds=[4.4,8.0,11.8,15.6,19.2];
    const g=me.jeepGear||0;
    const prevBand=g>0?jeepSpds[g-1]:0;
    const curBand=jeepSpds[g];
    const gearPos=Math.max(0,Math.min(1,(Math.abs(me.vel||0)-prevBand)/Math.max(0.5,curBand-prevBand)));
    const jeepShiftCut=(me.jeepShift||0)>0;
    const tgtRpm=driving?(jeepShiftCut?0.26:0.30+gearPos*0.66):0;
    eng.rpm+=(tgtRpm-(eng.rpm||0))*Math.min(1,dt*(driving?7.5:5.5));
    const baseHz=56+eng.rpm*92+g*8;
    const jCutoff=230+eng.rpm*420;
    const jTargetGain=on?(0.075+eng.rpm*0.075)*(jeepShiftCut?0.62:1):0;
    eng.jeep.curGain+=(jTargetGain-eng.jeep.curGain)*Math.min(1,dt*8.0);
    eng.jeep.osc1.frequency.setTargetAtTime(baseHz,ac.currentTime,0.03);
    eng.jeep.osc2.frequency.setTargetAtTime(baseHz*2.01,ac.currentTime,0.03);
    eng.jeep.filter.frequency.setTargetAtTime(jCutoff,ac.currentTime,0.04);
    eng.jeep.gain.gain.value=eng.jeep.curGain;
    return;
  }
  if(eng.jeep){eng.jeep.curGain*=0.85;eng.jeep.gain.gain.value=eng.jeep.curGain;}
  const rate=0.72+eng.rpm*1.45;
  const cutoff=540+eng.rpm*1380;
  const targetGain=on?(0.12+eng.rpm*0.14)*(shifting?0.62:1):0;
  eng.gain=(eng.gain||0)+(targetGain-(eng.gain||0))*Math.min(1,dt*8.5);

  eng.src.playbackRate.value=rate;
  eng.tone.frequency.value=cutoff;
  engGain.gain.value=eng.gain;
}
// Shared particle geometry and a soft procedural smoke texture keep combat effects detailed but inexpensive.
const particleGeo=new THREE.SphereGeometry(1,8,6);
const smokeCanvas=document.createElement('canvas');smokeCanvas.width=smokeCanvas.height=64;
const smokeCtx=smokeCanvas.getContext('2d'),smokeGrad=smokeCtx.createRadialGradient(32,32,2,32,32,31);
smokeGrad.addColorStop(0,'rgba(225,225,215,.48)');smokeGrad.addColorStop(.45,'rgba(115,119,112,.25)');smokeGrad.addColorStop(1,'rgba(65,68,65,0)');
smokeCtx.fillStyle=smokeGrad;smokeCtx.fillRect(0,0,64,64);
const smokeTex=new THREE.CanvasTexture(smokeCanvas);
function puff(p,color,size,life,v=new V(0,.8,0),g=0,kind='spark'){
  let m;
  if(kind==='smoke'){
    m=new THREE.Sprite(new THREE.SpriteMaterial({map:smokeTex,color,transparent:true,opacity:.72,depthWrite:false}));
    m.position.copy(p);m.scale.set(size*2.2,size*2.2,1);
  }else{
    const mat=new THREE.MeshStandardMaterial({color,roughness:.72,metalness:kind==='metal'?.58:.05,emissive:kind==='spark'?color:0x000000,emissiveIntensity:kind==='spark'?.65:0});
    m=new THREE.Mesh(particleGeo,mat);m.position.copy(p);m.scale.set(size*(kind==='spark'?.55:1),size*(kind==='spark'?.55:1),size*(kind==='spark'?.95:1));
    if(kind==='metal')m.rotation.set(rnd(0,6),rnd(0,6),rnd(0,6));
  }
  m.castShadow=false;scene.add(m);bits.push({m,v:v.clone(),life,maxLife:life,g,kind,baseSize:size});
}
// Exact per-tank oriented bounding box (OBB) matching real hull + tracks + turret dimensions
const tankAt=(p,mine)=>(mine?foes:[me]).find(k=>{
  if(!k||k.hp<=0)return false;
  const hb=k.hitbox||{hx:1.75,hz:2.25,h:2.75};
  const dy=p.y-k.g.position.y;
  if(dy<-0.25||dy>hb.h)return false;
  const dx=p.x-k.g.position.x,dz=p.z-k.g.position.z;
  const s=Math.sin(k.a),c=Math.cos(k.a);
  const lx=dx*c-dz*s,lz=dx*s+dz*c;
  return Math.abs(lx)<=hb.hx&&Math.abs(lz)<=hb.hz;
});
function solidAt(p){
  if(p.y<=H(p.x,p.z))return true;
  const o=hitSolid(p.x,p.z,.25);
  if(!o)return false;
  const h=o.h||(o.kind==='tree'?2.8*o.s:2.6*o.s);
  return p.y<H(o.x,o.z)+h;
}
function impact(p,o,mine,k,from){
  boom(p,o.blast?22:k?8:2,.6);sfx(o.blast?4:5,p);
  if(!k){for(let i=0;i<(o.g>0&&o.dmg<10?4:10);i++)puff(p,0x8a7658,rnd(.10,.24),rnd(.35,.8),new V(rnd(-4,4),rnd(2,8),rnd(-4,4)),22,'metal');for(let i=0;i<3;i++)puff(p,0x77776d,rnd(.45,.8),rnd(.55,.9),new V(rnd(-1,1),rnd(1,2.5),rnd(-1,1)),-.4,'smoke')}
  if(o.blast&&mine)foes.filter(f=>f.g.position.distanceTo(p)<o.blast).forEach(f=>hurt(f,o.dmg));
  else if(k){if(!mine)showHit(from);hurt(k,o.dmg)}
}
function fire(k,mine,target=null,fan=0,homing=false){
  if(k.cool>0)return;const isViperJeep=mine&&playerHullSpec&&playerHullSpec.isTruck;const o=mine?W[w]:{g:22,drag:.15,cool:2.2,dmg:9,speed:40,c:0xff3b20,s:.22,life:2.5};k.cool=k.max=isViperJeep?0.075:o.cool;
  // Fire along the barrel's real 3D world-space axis. This respects hull yaw,
  // turret rotation and barrel elevation instead of calculating an unrelated
  // horizontal/ballistic direction from the tank's aim angle.
  k.g.updateMatrixWorld(true);
  const muzzle=k.t.userData.gun;
  // Jeep Viper MG fires from its SINGLE center barrel; tank MG alternates RIGHT (+0.26) / LEFT (-0.26)
  const mgOffsetX=(mine&&w===1&&!isViperJeep)?(k._mgSide=k._mgSide===0.26?-0.26:0.26):0;
  const muzzleY=isViperJeep?1.65:(mine&&w===1)?1.44:1.55;
  const start=muzzle.localToWorld(new V(mgOffsetX,muzzleY,0)).clone();
  const axisPoint=muzzle.localToWorld(new V(mgOffsetX,muzzleY+1.0,0)).clone();
  const barrelDir=axisPoint.sub(start).normalize();
  // Subtle 2% aim assist for all player guns (Cannon, Machine gun, Railgun), NOT Missiles (w===2)
  if(mine&&w!==2&&foes.length){
    const minDot=Math.cos(0.18);
    let bestDir=null,bestDot=minDot;
    for(const f of foes){
      if(!f||f.hp<=0)continue;
      const aimPt=new V(f.g.position.x,f.g.position.y+(f.hitbox?f.hitbox.h*0.5:1.35),f.g.position.z);
      const dist=start.distanceTo(aimPt);
      if(dist>220||dist<1)continue;
      const td=aimPt.sub(start).normalize();
      const d=barrelDir.dot(td);
      if(d>bestDot){bestDot=d;bestDir=td}
    }
    if(bestDir)barrelDir.lerp(bestDir,0.02).normalize();
  }
  const x=start.x,z=start.z;
  sfx(mine?w:0,mine?null:k.g.position);k.kick=o.dmg>10?.55:.12;
  puff(start,0xffc040,o.dmg>10?.9:.4,.07);
  if(o.dmg>10)for(let i=0;i<5;i++)puff(start,0x999999,rnd(.3,.6),rnd(.2,.5),new V(Math.sin(k.aim)*rnd(2,7)+rnd(-1,1),rnd(0,2),Math.cos(k.aim)*rnd(2,7)+rnd(-1,1)));
  if(o.beam){
    const dir=barrelDir.clone(),p=start.clone();let hit,n=0;
    while(n++<150&&!(hit=tankAt(p,mine))&&!solidAt(p))p.addScaledVector(dir,.6);
    const len=p.distanceTo(start),m=new THREE.Mesh(new THREE.BoxGeometry(.14,.14,len),new THREE.MeshStandardMaterial({color:o.c,emissive:o.c,roughness:.4,metalness:.1,flatShading:true}));m.position.copy(start).lerp(p,.5);m.lookAt(p);m.castShadow=false;scene.add(m);
    bits.push({m,v:new V(),life:.35,g:0});impact(p,o,mine,hit,k);return
  }
  const sp=o.spread||0;
  // Arcade-style shell physics: inherit a little hull momentum, then fly with
  // per-weapon gravity and air resistance. The shell always leaves along the
  // actual elevated barrel axis rather than the tank's flat heading.
  const v=barrelDir.clone().add(new V(rnd(-sp,sp)+fan,rnd(-sp,sp),rnd(-sp,sp))).normalize().multiplyScalar(o.speed);
  if(k.vel)v.add(new V(Math.sin(k.a)*k.vel*.38,0,Math.cos(k.a)*k.vel*.38));
  let m,trail;
  if(o.tracer){
    // Real crisp stylized autocannon tracer bullet (clearly visible from tank camera, zero bubbles!)
    const bulletGroup=new THREE.Group();
    const jacket=new THREE.Mesh(
      new THREE.CylinderGeometry(0.065,0.068,0.58,8).rotateX(Math.PI/2),
      new THREE.MeshStandardMaterial({color:0xd89d3a,emissive:0xff9c24,emissiveIntensity:0.65,roughness:0.32,metalness:0.65,flatShading:true})
    );
    const nose=new THREE.Mesh(
      new THREE.ConeGeometry(0.065,0.3,8).rotateX(Math.PI/2),
      new THREE.MeshStandardMaterial({color:0xfff3c4,emissive:0xffc84a,emissiveIntensity:1.35,roughness:0.25,metalness:0.35,flatShading:true})
    );
    nose.position.z=0.44;
    // Flat copper base rim at rear of slug
    const base=new THREE.Mesh(
      new THREE.CylinderGeometry(0.072,0.072,0.06,8).rotateX(Math.PI/2),
      new THREE.MeshStandardMaterial({color:0x6e471c,roughness:0.5,metalness:0.7})
    );
    base.position.z=-0.31;
    bulletGroup.add(jacket,nose,base);
    bulletGroup.position.set(x,start.y,z);
    bulletGroup.lookAt(start.clone().add(v));
    m=bulletGroup;scene.add(m);
    // Razor-sharp elongated glowing tracer streak (no round sphere bubble!)
    const streakGeo=new THREE.BoxGeometry(0.042,0.042,2.2);
    trail=new THREE.Mesh(streakGeo,new THREE.MeshBasicMaterial({color:0xffd86b,transparent:true,opacity:0.68,depthWrite:false}));
    trail.position.copy(start);
    trail.lookAt(start.clone().add(v));
    scene.add(trail);
  }else{
    const geo=new THREE.CylinderGeometry(o.s*.3,o.s,o.s*6,8);geo.rotateX(Math.PI/2);
    m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color:o.c,emissive:o.c,emissiveIntensity:1.8,roughness:.4,metalness:.2,flatShading:true}));m.position.set(x,start.y,z);m.castShadow=true;scene.add(m);
    m.lookAt(start.clone().add(v));
    trail=new THREE.Mesh(new THREE.SphereGeometry(o.s*.55,6,5),new THREE.MeshBasicMaterial({color:o.c,transparent:true,opacity:.32,depthWrite:false}));
    trail.scale.set(1,1,1);trail.position.copy(start);scene.add(trail);
  }
  shots.push({m,trail,o,v,mine,life:o.life,from:k,trailTimer:0,target:homing?target:null,homing:!!homing})
}
function boom(p,n,life=.8){
  // Hot fragments, sparks and expanding smoke instead of falling cubes.
  puff(p,0xff9a38,1.35,.22,new V(0,.35,0),0,'smoke');
  for(let i=0;i<n;i++){
    const a=rnd(0,Math.PI*2),speed=rnd(2.5,12),metal=Math.random()<.32;
    puff(p,metal?0x777d80:(i%3?0xff7928:0xffd06a),metal?rnd(.12,.28):rnd(.07,.17),rnd(.35,life),new V(Math.cos(a)*speed,rnd(2,11),Math.sin(a)*speed),rnd(7,18),metal?'metal':'spark');
  }
  for(let i=0;i<Math.max(3,Math.floor(n/5));i++)puff(p,0x777b76,rnd(.65,1.25),rnd(.65,1.25),new V(rnd(-1.5,1.5),rnd(1.2,3.8),rnd(-1.5,1.5)),-.5,'smoke');
}
function damageNumber(k,d){
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=128;
  const ctx=canvas.getContext('2d');ctx.clearRect(0,0,256,128);
  const color=k===me?'#ff5148':'#ffd45a';
  ctx.font='italic 68px "Russo One",Impact,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.lineWidth=6;ctx.lineJoin='round';ctx.strokeStyle='rgba(12,15,18,.9)';ctx.shadowColor=color;ctx.shadowBlur=14;ctx.strokeText('-'+Math.round(d),128,64);
  ctx.shadowBlur=0;const fade=ctx.createLinearGradient(0,36,0,92);fade.addColorStop(0,'#fff');fade.addColorStop(.75,color);ctx.fillStyle=fade;ctx.fillText('-'+Math.round(d),128,64);
  const tex=new THREE.CanvasTexture(canvas);tex.minFilter=THREE.LinearFilter;
  const mat=new THREE.SpriteMaterial({map:tex,transparent:true,depthTest:false,depthWrite:false});
  const sprite=new THREE.Sprite(mat);sprite.position.copy(k.g.position).add(new V(0,4.8,0));
  sprite.scale.set(3.2,1.6,1);sprite.renderOrder=20;scene.add(sprite);
  bits.push({m:sprite,v:new V(rnd(-.35,.35),1.4,0),life:1.05,maxLife:1.05,g:0,kind:'damage',baseSize:1});
}
const pyrolux=createPyroluxSystem(scene,H);
function hurt(k,d){
  if(k.hp<=0)return;damageNumber(k,d);k.hp-=d;if(k.hp>0)return;
  pyrolux.spawn(k.g.position,k===me?1.25:1.05);
  boom(k.g.position,18);sfx(4,k.g.position);if(k!==me){scene.remove(k.g);foes=foes.filter(f=>f!==k);score+=100}
}
function addBar(f){
  const make=(color,order)=>{const s=new THREE.Sprite(new THREE.SpriteMaterial({color,transparent:true,depthWrite:false,fog:false}));s.position.y=4;s.scale.set(3,.35,1);s.renderOrder=order;f.g.add(s);return s};
  make(0x1a1a1a,1);f.bar=make(0xff4a3a,2)
}
function spawn(){for(let i=0;i<Math.min(wave+1,7);i++){const a=rnd(0,7),f=tank(0x8c3a2e,me.g.position.x>0?-rnd(20,80):rnd(20,80),Math.sin(a)*80);addBar(f);foes.push(f);place(f)}}
// rice plants in rows, plus wet clods and puddles in the mud
(()=>{
  const o=new THREE.Object3D();
  const many=(geo,color,list,rough=.9)=>{const m=new THREE.InstancedMesh(geo,new THREE.MeshStandardMaterial({color,roughness:rough,side:THREE.DoubleSide}),list.length);
    list.forEach(([x,y,z,ry,sx,sy],i)=>{o.position.set(x,y,z);o.rotation.set(0,ry,0);o.scale.set(sx,sy,sx);o.updateMatrix();m.setMatrixAt(i,o.matrix)});m.receiveShadow=true;scene.add(m)};
  // each clump: nine thin, arching leaves
  const pts=[];
  for(let n=0;n<9;n++){const a=n*2.4,c=Math.cos(a),q=Math.sin(a),hi=.75+(n%3)*.18,out=.18+(n%4)*.07,w=.035,
    m=[c*out*.4,hi*.75,q*out*.4],tip=[c*out*1.7,hi,q*out*1.7],l=[-q*w,0,c*w],r=[q*w,0,-c*w],ml=[m[0]+l[0]*.7,m[1],m[2]+l[2]*.7],mr=[m[0]+r[0]*.7,m[1],m[2]+r[2]*.7];
    pts.push(...l,...r,...mr,...l,...mr,...ml,...ml,...mr,...tip)}
  const clump=new THREE.BufferGeometry();clump.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));clump.computeVertexNormals();
  const grain=new THREE.SphereGeometry(.05,5,4);grain.scale(1,2.6,1);grain.translate(.2,.92,.05);
  const rice=[],ripe=[],bunds=[],clear=(x,z)=>!road(x,z)&&!offroad(x,z)&&!inMud(x,z)&&!BUILDINGS.some(h=>Math.hypot(x-h.x,z-h.z)<h.r+2);
  for(const [a,b,w,d] of RICE){
    for(let x=a-w+1;x<a+w-.5;x+=1.2)for(let z=b-d+1;z<b+d-.5;z+=.8){const px=x+rnd(-.1,.1),pz=z+rnd(-.1,.1);
      if(clear(px,pz)){const v=[px,H(px,pz),pz,rnd(0,6.3),rnd(.8,1.15),rnd(.85,1.2)];rice.push(v);if(Math.random()<.45)ripe.push(v)}}
    const edge=(x,z)=>{if(clear(x,z))bunds.push([x,H(x,z),z,rnd(0,6.3),rnd(.7,1),rnd(.3,.45)])};
    for(let x=a-w;x<=a+w;x+=.8){edge(x,b-d);edge(x,b);edge(x,b+d)}
    for(let z=b-d;z<=b+d;z+=.8){edge(a-w,z);edge(a+w,z)}
    // shallow water between the rows, following the ground
    const g=new THREE.PlaneGeometry(w*2,d*2,24,24);g.rotateX(-Math.PI/2);const pos=g.attributes.position;
    for(let i=0;i<pos.count;i++){const x=pos.getX(i)+a,z=pos.getZ(i)+b;pos.setXYZ(i,x,H(x,z)+.09,z)}
    g.computeVertexNormals();scene.add(new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:0x4a4a36,transparent:true,opacity:.45,roughness:.12,metalness:.35,depthWrite:false})));
  }
  many(clump,0x6f9e2f,rice);many(grain,0xcdb45a,ripe);many(new THREE.DodecahedronGeometry(.8),0x5a4127,bunds,1);
  const clods=[],wet=[];
  for(const [a,b,r] of MUD){
    for(let i=0;i<r*r*1.2;i++){const q=rnd(0,6.3),d=Math.sqrt(Math.random())*r,x=a+Math.cos(q)*d,z=b+Math.sin(q)*d;clods.push([x,H(x,z)+.02,z,rnd(0,6.3),rnd(.15,.55),rnd(.08,.25)])}
    for(let i=0;i<9;i++){const q=rnd(0,6.3),d=rnd(0,r*.8),x=a+Math.cos(q)*d,z=b+Math.sin(q)*d;wet.push([x,H(x,z)+.06,z,rnd(0,6.3),rnd(.8,2),.04])}
  }
  many(new THREE.DodecahedronGeometry(1),0x4a3018,clods);
  many(new THREE.SphereGeometry(1,10,6),0x2b1a0b,wet,.15);
})();
// mud sticks to hulls in the mud and wears off afterwards (faster in rain)
const mudColor=new THREE.Color(0x4a2f17);
function dirtTanks(dt){
  if(!me||!playing||paused)return;
  for(const k of[me,...foes]){
    if(!k.rimmed){k.rimmed=true;addRims(k);k._dirtyMats=null}
    const p=k.g.position,muddy=inMud(p.x,p.z),was=k.dirt||0;
    k.dirt=Math.max(0,Math.min(1,was+dt*(muddy?.5:weatherMode==='RAIN'?-.2:-.07)));
    if(Math.abs(k.dirt-was)<.001)continue;
    if(!k._dirtyMats){
      const seen=new Set();const list=[];
      k.g.traverse(m=>{const mat=m.isMesh&&m.material;if(!mat||!mat.color||seen.has(mat)||mat.userData.shared)return;seen.add(mat);if(!mat.userData.clean)mat.userData.clean=mat.color.clone();list.push({mat,factor:m.position.y<1?.9:.7})});
      k._dirtyMats=list;
    }
    for(const item of k._dirtyMats){item.mat.color.copy(item.mat.userData.clean).lerp(mudColor,k.dirt*item.factor)}
  }
}
// river water drawn by a GLSL shader (runs on the graphics card)
// River look ported from REEBOO Labs Godot Water Shader Kit (Clear Pond preset and textures).
const riverUniforms=THREE.UniformsUtils.merge([THREE.UniformsLib.fog,{uTime:{value:0}}]);
(()=>{
  const TEX={na:'./assets/tex-na.jpg',nb:'./assets/tex-nb.jpg',fo:'./assets/tex-fo.jpg',ca:'./assets/tex-ca.jpg'};
  const loader=new THREE.TextureLoader();
  for(const k in TEX){const p=preloaded['tex:'+k];const t=p||loader.load(TEX[k]);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=_maxAniso;riverUniforms[k]={value:t}}
  // Chunkier low-poly faceted grid (matching SphereX website look so triangles sparkle cleanly)
  const pos=[],dep=[],idx=[],N=280,M=10;
  for(let i=0;i<=N;i++){const x=-HALF+i*HALF*2/N,y=riverY(x),z=riverZ(x);
    for(let k=0;k<=M;k++){const wz=z-11+22*k/M;pos.push(x,y,wz);dep.push(y-H(x,wz));
      if(i<N&&k<M){const a=i*(M+1)+k,b=a+M+1;idx.push(a,a+1,b,a+1,b+1,b)}}}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('depth',new THREE.Float32BufferAttribute(dep,1));g.setIndex(idx);
  const rip=Array.from({length:32},()=>new THREE.Vector4(0,0,-9,0)),last=new Map();let slot=0;
  const water=new THREE.Mesh(g,createSphereXLakeMaterial(rip));
  water.frustumCulled=false;water.onBeforeRender=()=>{
    const now=performance.now()/1000;
    riverUniforms.uTime.value=now;
    water.material.uniforms.uTime.value=now;
    water.material.uniforms.uSunDir.value.copy(weatherNow.sunDir);
    water.material.uniforms.uSunColor.value.copy(weatherNow.sunColor);
    water.material.uniforms.uSkyColor.value.copy(weatherNow.bg);
    // Smoothly blend between SphereX Lake (day) and Night (water_night.tres) presets!
    const wu=water.material.uniforms;
    const targetNight=weatherMode==='NIGHT'?1:0;
    const nb=wu._nightBlend=(wu._nightBlend??0)+(targetNight-(wu._nightBlend??0))*0.04;
    wu.uShallowColor.value.copy(LAKE_CONFIG.shallowColor).lerp(NIGHT_WATER_CONFIG.shallowColor,nb);
    wu.uDeepColor.value.copy(LAKE_CONFIG.deepColor).lerp(NIGHT_WATER_CONFIG.deepColor,nb);
    wu.uRimColor.value.copy(LAKE_CONFIG.rimColor).lerp(NIGHT_WATER_CONFIG.rimColor,nb);
    wu.uFoamColor.value.copy(LAKE_CONFIG.foamColor).lerp(NIGHT_WATER_CONFIG.foamColor,nb);
    wu.uCausticColor.value.copy(LAKE_CONFIG.causticColor).lerp(NIGHT_WATER_CONFIG.causticColor,nb);
    wu.uFoamGlow.value=LAKE_CONFIG.foamGlow+(NIGHT_WATER_CONFIG.foamGlow-LAKE_CONFIG.foamGlow)*nb;
    wu.uSpecStrength.value=LAKE_CONFIG.specStrength+(NIGHT_WATER_CONFIG.specStrength-LAKE_CONFIG.specStrength)*nb;
    if(!me)return;
    // Update ambient flowing river audio & tank wading slosh
    if(ac&&waterGain&&wadeGain){
      const mp=me.g.position;
      const rDist=riverDist(mp.x,mp.z);
      const nearAmt=Math.max(0,Math.min(1,1-(rDist-8)/34));
      waterGain.gain.setTargetAtTime(muted||!playing||paused?0:nearAmt*0.065,ac.currentTime,0.22);
      const inWater=rDist<11&&H(mp.x,mp.z)<RIVER_LEVEL-0.15;
      const spd=Math.abs(me.vel||0);
      wadeGain.gain.setTargetAtTime(muted||!playing||paused||!inWater?0:Math.min(0.16,0.025+spd*0.016),ac.currentTime,0.12);
      if(wadeFilter)wadeFilter.frequency.setTargetAtTime(360+spd*48,ac.currentTime,0.12);
    }
    for(const k of [me,...foes]){
      const q=k.g.position;
      if(!k.g.visible||riverDist(q.x,q.z)>11||H(q.x,q.z)>RIVER_LEVEL-.15){last.delete(k);k._inWater=false;continue}
      if(!k._inWater){
        k._inWater=true;
        waterSplashSound(q,k===me?1.0:0.75);
      }
      const l=last.get(k),moved=l?Math.hypot(q.x-l.x,q.z-l.z):9;
      // a ring for every stretch driven, and a faint one now and then while standing
      const driving=moved>1.1;
      if(driving||now-l.t>1.3){rip[slot++%32].set(q.x,q.z,now,driving?1:.4);last.set(k,{x:q.x,z:q.z,t:now})}
    }
  };scene.add(water);
})();
// steel rims, hubs and bolts on every road wheel
function addRims(k){
  const wheels=[];k.g.traverse(m=>{const q=m.geometry&&m.geometry.parameters;if(q&&q.radiusTop===.38&&q.height===.64)wheels.push(m)});
  for(const w of wheels){const y=w.position.x<0?.34:-.34,rim=mesh(new THREE.TorusGeometry(.29,.055,6,16),0xb4b8ad,0,y,0,w);rim.rotation.x=Math.PI/2;
    Cy(.11,.11,.08,0x8d9186,0,y,0,w,8);
    for(let i=0;i<6;i++){const a=i*Math.PI/3;Cy(.035,.035,.08,0xd0d3c8,Math.cos(a)*.19,y,Math.sin(a)*.19,w,5)}}
}
let lobbyTank=null,lobbyAngle=.62;
function ensureLobbyTank(){
  if(lobbyTank)return;
  lobbyTank=tank(playerHullColor,145,95,true,lockedWeapon);
  lobbyTank.a=-.35;
  lobbyTank.aim=-.35;
  place(lobbyTank);
}
function clearLobbyTank(){
  if(!lobbyTank)return;
  scene.remove(lobbyTank.g);
  lobbyTank=null;
}
function notifyState(){
  if(!_engineReady)return;
  if(typeof callbacks.onStateChange==='function'){
    callbacks.onStateChange({
      playing,
      paused,
      muted,
      turretControl,
      weatherMode,
      weatherPref,
      weaponIndex:w,
    });
  }
}
function clearWorldEntities(){
  [me,...foes].forEach(k=>{
    if(!k)return;
    scene.remove(k.g);
    const mats=new Set();
    k.g.traverse(m=>{if(m.isMesh&&m.material&&!m.material.userData?.shared)mats.add(m.material)});
    mats.forEach(mat=>mat.dispose());
  });
  shots.forEach(s=>{scene.remove(s.m);if(s.trail)scene.remove(s.trail);s.m.geometry?.dispose();s.m.material?.dispose();s.trail?.geometry?.dispose();s.trail?.material?.dispose()});
  bits.forEach(b=>{scene.remove(b.m);if(b.m.material&&!b.m.material.userData?.shared)b.m.material.dispose()});
  me=null;foes=[];shots=[];bits=[];
}
function start(){
  initAudio();
  clearLobbyTank();
  matchTime=MATCH_DURATION;_lastTimerText='';
  respawnTimer=0;respawning=false;spawnShieldTimer=0;spawnGhostBlink=0;$('spawnShield').hidden=true;updateLives();
  const mt=$('matchTimer');if(mt){mt.textContent='10:00';mt.classList.remove('urgent');}
  clearWorldEntities();
  if(playerHullSpec.builtInTurret){lockedWeapon=playerHullSpec.defaultWeapon??1;w=lockedWeapon;}
  me=tank(playerHullColor,0,0,true,lockedWeapon);me.hp=playerMaxHp;me.maxHp=playerMaxHp;applyPlayerHullVisual(me,playerHullId);lastPos.copy(me.g.position);if(eng){eng.rev=0;eng.rpm=0;eng.gear=0;eng.shift=0}camYaw=0;manual=false;mouseTarget=null;me.aim=0;me.aimVelocity=0;me.cameraVelocity=0;score=0;wave=1;heat=charge=missileHold=0;railCharging=false;_hudTimer=0;_lastInfoText='';_lastHp=-1;missileWasHeld=missileSalvoDone=false;missileLock=null;missileQueue=0;missileQueueTimer=0;missileQueueTarget=null;missileQueueIndex=0;hot=paused=false;$('pause').hidden=true;
  document.body.classList.remove('in-lobby');
  spawn();playing=true;
  notifyState();
}
function returnToLobby(){
  playing=false;paused=false;down=firing=false;respawning=false;spawnShieldTimer=0;
  clearWorldEntities();
  $('pause').hidden=true;$('settingsPanel').hidden=true;$('controlPanel').hidden=true;
  document.body.classList.remove('map-open');
  $('wheel').hidden=true;$('full').hidden=true;$('spawnShield').hidden=true;$('tmenu').hidden=true;$('sbar').hidden=true;
  document.body.classList.add('in-lobby');
  if(typeof callbacks.onReturnToLobby==='function'){
    callbacks.onReturnToLobby();
    return;
  }
  ensureLobbyTank();
  notifyState();
}
function syncSoundControls(){
  $('snd').innerHTML=muted
    ? '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10v4h4l5 4V6l-5 4H4z"/><path d="m17 9 5 6m0-6-5 6"/></svg>'
    : '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10v4h4l5 4V6l-5 4H4z"/><path d="M17 9a5 5 0 0 1 0 6"/><path d="M19.5 6.5a9 9 0 0 1 0 11"/></svg>';
  $('snd').setAttribute('aria-label',muted?'Unmute sound':'Mute sound');
  $('snd').title=muted?'Unmute sound':'Mute sound';
  $('sndSetting').textContent=muted?'Sound: Off':'Sound: On';
}
function toggleSound(){
  muted=!muted;initAudio();if(master)master.out.gain.value=muted?0:.7;
  if(ac&&rainGain)rainGain.gain.setTargetAtTime(muted?0:weatherNow.rain*.19,ac.currentTime,.45);
  syncSoundControls();
  notifyState();
}
$('snd').onclick=()=>{toggleSound();$('snd').blur()};
$('sndSetting').onclick=()=>{toggleSound();$('sndSetting').blur()};
syncSoundControls();
document.body.classList.remove('in-lobby');
if($('go'))$('go').onclick=()=>{initAudio();start();$('go').blur()};

// input
const keys={},sticks={},mouse=new THREE.Vector2(),ray=new THREE.Raycaster(),el=R.domElement;
_on(window,'keydown',e=>{
  if(!playing||e.target?.tagName==='INPUT'||e.target?.tagName==='TEXTAREA')return;
  if(!ac||ac.state==='suspended')initAudio();
  if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();
  keys[e.code]=true;keys[e.key]=true;
  if(e.code==='Comma'&&e.shiftKey)keys['<']=true;
  if(e.code==='Period'&&e.shiftKey)keys['>']=true;
  if(e.code==='KeyQ'&&!paused&&lockedWeapon===null)$('wheel').hidden=!$('wheel').hidden;
  const n=+e.key;if(n>=1&&n<=4&&lockedWeapon===null)pick(n-1);
});
_on(window,'keyup',e=>{
  keys[e.code]=false;keys[e.key]=false;
  if(e.code==='Comma')keys['<']=false;
  if(e.code==='Period')keys['>']=false;
});
let manual=false,mouseMoved=false,firing=false,camYaw=0,camPitch=.48,zoom=.72,look=null,mouseTarget=null;
el.addEventListener('contextmenu',e=>e.preventDefault());
el.addEventListener('wheel',e=>{e.preventDefault();zoom=Math.max(.5,Math.min(2,zoom+Math.sign(e.deltaY)*.1))},{passive:false});
el.addEventListener('pointermove',e=>{if(!look||look.id!==e.pointerId)return;manual=true;mouseUsed=false;camYaw-=(e.clientX-look.x)*.008;camPitch=Math.max(.2,Math.min(1.35,camPitch+(e.clientY-look.y)*.006));look.x=e.clientX;look.y=e.clientY});
el.addEventListener('lostpointercapture',e=>{if(look&&look.id===e.pointerId)look=null});
el.onpointerdown=e=>{if(!ac||ac.state==='suspended')initAudio();$('wheel').hidden=true;if(e.pointerType==='mouse'&&e.button===0){down=true;return}look={id:e.pointerId,x:e.clientX,y:e.clientY};el.setPointerCapture(e.pointerId)};
_on(window,'pointermove',e=>{if(e.pointerType==='mouse'&&e.target===el&&!look){mouseUsed=true;mouseMoved=true;mouse.set(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2)}});
const release=()=>down=false;_on(window,'pointerup',e=>{if(e.pointerType==='mouse')release()});_on(window,'blur',()=>{release();firing=false;for(const side of ['l','r']){delete sticks[side];const sEl=$('s'+side);const knob=sEl&&sEl.firstChild;if(knob)knob.style.transform=''}});
for(const side of['l','r']){
  const base=$('s'+side);if(!base)continue;const knob=base.firstChild;
  const drag=e=>{const b=base.getBoundingClientRect();let dx=e.clientX-b.left-b.width/2,dy=e.clientY-b.top-b.height/2;const f=Math.min(1,45/(Math.hypot(dx,dy)||1));sticks[side]={dx:dx*f,dy:dy*f};knob.style.transform=`translate(${dx*f}px,${dy*f}px)`};
  base.onpointerdown=e=>{base.setPointerCapture(e.pointerId);drag(e)};
  base.onpointermove=e=>{if(base.hasPointerCapture(e.pointerId))drag(e)};
  base.onlostpointercapture=()=>{delete sticks[side];knob.style.transform=''}
}
$('fire').onpointerdown=e=>{$('fire').setPointerCapture(e.pointerId);firing=true};
$('fire').onlostpointercapture=()=>firing=false;

function setPause(v){
  if(!playing)return;
  paused=v;down=firing=false;$('pause').hidden=!v;
  const lv=$('lives');if(lv)lv.hidden=true;
  $('spawnShield').hidden=v||spawnShieldTimer<=0;
  if(v){$('settingsPanel').hidden=true;$('controlPanel').hidden=true}
}
$('pb').onclick=()=>{setPause(!paused);$('pb').blur()};
$('resume').onclick=()=>setPause(false);
$('restart').onclick=start;
if($('backToLobby'))$('backToLobby').onclick=()=>{returnToLobby();$('backToLobby').blur()};
$('openSettings').onclick=()=>{$('settingsPanel').hidden=false;$('controlPanel').hidden=true};
$('closeSettings').onclick=()=>{$('settingsPanel').hidden=true};
$('openControls').onclick=()=>{$('settingsPanel').hidden=true;$('controlPanel').hidden=false};
$('backControls').onclick=()=>{$('controlPanel').hidden=true;$('settingsPanel').hidden=false};
function setTurretControl(mode){
  turretControl=mode;mouseUsed=false;mouseTarget=null;mouseMoved=false;
  if(me){me.aimVelocity=0;me.cameraVelocity=0}
  $('mouseMode').classList.toggle('active',mode==='mouse');
  $('keyboardMode').classList.toggle('active',mode==='keyboard');
  $('mouseMode').textContent='Mouse control: '+(mode==='mouse'?'ON':'OFF');
  $('keyboardMode').textContent='Keyboard control: '+(mode==='keyboard'?'ON':'OFF');
  notifyState();
}
$('mouseMode').onclick=()=>setTurretControl('mouse');
$('keyboardMode').onclick=()=>setTurretControl('keyboard');
setTurretControl(turretControl);
_on(window,'keydown',e=>{
  if(!playing||e.target?.tagName==='INPUT'||e.target?.tagName==='TEXTAREA')return;
  if(e.code==='Escape'){
    if(!$('controlPanel').hidden){$('controlPanel').hidden=true;$('settingsPanel').hidden=false;return}
    if(!$('settingsPanel').hidden){$('settingsPanel').hidden=true;return}
    setPause(!paused);
  } else if(e.code==='KeyP'&&$('pause').hidden) setPause(true);
});

// Illustrated 3D-relief tactical map built directly from the REAL world terrain, river, roads, trees, and buildings.
const mapAssets=buildIllustratedMapCanvases({
  HALF,
  H,
  riverDist,
  riverY,
  inMud,
  inRice,
  icy,
  road,
  offroad,
  trees,
  rocks,
  buildings:BUILDINGS,
  spurRoads:SPUR_ROADS,
  smallHills:SMALL_HILLS,
  size:768,
});
const {baseCanvas:mapBase,labelCanvas:mapLabeled,size:MAP_RES,toMapX,toMapY,labels:MAP_LABELS}=mapAssets;
const mc=$('map').getContext('2d');
let waypoint=null,navigating=false;
let mapZoom=1,mapPanX=0,mapPanY=0,mapDrag=null,mapDragged=false;

function clampMapPan(){
  const maxOffset=Math.max(0,(MAP_RES-MAP_RES/mapZoom)*0.5);
  mapPanX=Math.max(-maxOffset,Math.min(maxOffset,mapPanX));
  mapPanY=Math.max(-maxOffset,Math.min(maxOffset,mapPanY));
}
function getMapView(){
  const view=MAP_RES/mapZoom;
  const sx=Math.max(0,Math.min(MAP_RES-view,MAP_RES*0.5-view*0.5+mapPanX));
  const sy=Math.max(0,Math.min(MAP_RES-view,MAP_RES*0.5-view*0.5+mapPanY));
  return{sx,sy,view};
}
function canvasToWorld(canvas,clientX,clientY){
  const r=canvas.getBoundingClientRect();
  const nx=(clientX-r.left)/Math.max(1,r.width);
  const ny=(clientY-r.top)/Math.max(1,r.height);
  const {sx,sy,view}=getMapView();
  const mx=sx+nx*view;
  const my=sy+ny*view;
  const wx=HALF-(mx/MAP_RES)*(HALF*2);
  const wz=HALF-(my/MAP_RES)*(HALF*2);
  return{x:Math.max(-HALF,Math.min(HALF,wx)),z:Math.max(-HALF,Math.min(HALF,wz))};
}
function nearestRegion(wx,wz){
  let best=null,bestD=140;
  for(const l of MAP_LABELS){
    const d=Math.hypot(wx-l.x,wz-l.z);
    if(d<bestD){bestD=d;best=l.text}
  }
  return best||'OPEN FIELD';
}
function drawPin(ctx,x,y,scale=1){
  ctx.save();
  ctx.translate(x,y);
  ctx.fillStyle='rgba(0,0,0,.35)';
  ctx.beginPath();ctx.ellipse(0,2,7*scale,3.2*scale,0,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='#f03e32';
  ctx.strokeStyle='#fff7e6';
  ctx.lineWidth=Math.max(1.5,2*scale);
  ctx.beginPath();
  ctx.arc(0,-12*scale,7.5*scale,Math.PI*0.85,Math.PI*0.15,false);
  ctx.lineTo(0,0);
  ctx.closePath();
  ctx.fill();ctx.stroke();
  ctx.fillStyle='#fff';
  ctx.beginPath();ctx.arc(0,-12*scale,2.8*scale,0,Math.PI*2);ctx.fill();
  ctx.restore();
}
function drawPlayer(ctx,x,y,angle,size,showCone=false){
  ctx.save();
  ctx.translate(x,y);
  // Map has +Z (North) up and +X (West) left, matching world angle orientation
  ctx.rotate(-angle);
  if(showCone){
    const cone=ctx.createRadialGradient(0,0,2,0,0,size*0.36);
    cone.addColorStop(0,'rgba(255,244,196,.34)');
    cone.addColorStop(1,'rgba(255,244,196,0)');
    ctx.fillStyle=cone;
    ctx.beginPath();
    ctx.moveTo(0,0);
    ctx.arc(0,0,size*0.36,-Math.PI/2-0.46,-Math.PI/2+0.46);
    ctx.closePath();
    ctx.fill();
  }
  ctx.shadowColor='rgba(0,0,0,.55)';ctx.shadowBlur=4;
  ctx.fillStyle='#fff6d2';ctx.strokeStyle='#1d1a14';ctx.lineWidth=Math.max(1.6,size*0.008);
  ctx.beginPath();
  ctx.moveTo(0,-size*0.032);
  ctx.lineTo(size*0.022,size*0.024);
  ctx.lineTo(0,size*0.012);
  ctx.lineTo(-size*0.022,size*0.024);
  ctx.closePath();
  ctx.fill();ctx.stroke();
  ctx.restore();
}
function minimap(){
  const size=260,cx=size/2,cy=size/2,p=me?me.g.position:{x:0,z:0},range=145;
  const px=toMapX(p.x),py=toMapY(p.z);
  const srcSpan=(range*2/(HALF*2))*MAP_RES;
  mc.clearRect(0,0,size,size);
  mc.save();
  mc.beginPath();
  mc.arc(cx,cy,cx-3,0,Math.PI*2);
  mc.clip();
  // Deep teal background matching the illustrated map water/frame
  mc.fillStyle='#136258';
  mc.fillRect(0,0,size,size);
  mc.drawImage(mapBase,px-srcSpan/2,py-srcSpan/2,srcSpan,srcSpan,0,0,size,size);
  // Subtle compass ring lines
  mc.strokeStyle='rgba(255,248,226,.18)';
  mc.lineWidth=1;
  mc.beginPath();mc.arc(cx,cy,66,0,Math.PI*2);mc.stroke();

  const localX=(wx)=>cx+(px-toMapX(wx))*-(size/srcSpan);
  const localY=(wz)=>cy+(py-toMapY(wz))*-(size/srcSpan);
  // Waypoint route line
  if(waypoint){
    const qx=localX(waypoint.x),qy=localY(waypoint.z);
    if(navigating){
      mc.save();mc.strokeStyle='#ffd454';mc.lineWidth=3;mc.setLineDash([7,5]);
      mc.beginPath();mc.moveTo(cx,cy);mc.lineTo(qx,qy);mc.stroke();mc.restore();
    }
    const dx=qx-cx,dy=qy-cy,dist=Math.hypot(dx,dy),edge=cx-16;
    if(dist>edge){
      const k=edge/dist;
      drawPin(mc,cx+dx*k,cy+dy*k,0.82);
    }else{
      drawPin(mc,qx,qy,0.92);
    }
  }
  // Live enemies
  for(const f of foes){
    if(f.seen>0||f.g.position.distanceTo(p)<70){
      const qx=localX(f.g.position.x),qy=localY(f.g.position.z);
      mc.fillStyle='rgba(240,62,50,.32)';mc.beginPath();mc.arc(qx,qy,10,0,Math.PI*2);mc.fill();
      mc.fillStyle='#ff4c40';mc.strokeStyle='#fff4e0';mc.lineWidth=1.5;
      mc.beginPath();mc.arc(qx,qy,4.6,0,Math.PI*2);mc.fill();mc.stroke();
    }
  }
  drawPlayer(mc,cx,cy,me?me.a:0,size*1.12,true);
  mc.restore();
  // Gold-rimmed vintage compass bezel + crisp N pill
  mc.strokeStyle='rgba(232,212,162,.95)';mc.lineWidth=3;
  mc.beginPath();mc.arc(cx,cy,cx-2,0,Math.PI*2);mc.stroke();
  mc.fillStyle='#241f18';mc.strokeStyle='#e8d4a2';mc.lineWidth=1.5;
  mc.beginPath();mc.roundRect(cx-12,2,24,18,6);mc.fill();mc.stroke();
  mc.fillStyle='#f8e8b8';mc.font='800 12px Barlow Condensed, Inter, sans-serif';mc.textAlign='center';mc.textBaseline='middle';
  mc.fillText('N',cx,11.5);
}
function fullMap(){
  const canvas=$('mapLarge'),c=canvas.getContext('2d'),size=canvas.width;
  const {sx,sy,view}=getMapView();
  const toScreenX=(wx)=>((toMapX(wx)-sx)/view)*size;
  const toScreenY=(wz)=>((toMapY(wz)-sy)/view)*size;

  c.clearRect(0,0,size,size);
  c.fillStyle='#68a8c9';
  c.fillRect(0,0,size,size);
  c.drawImage(mapLabeled,sx,sy,view,view,0,0,size,size);

  // Subtle parchment cartographic grid overlay
  c.save();
  c.strokeStyle='rgba(54,46,32,.14)';
  c.lineWidth=1;
  for(let wx=-400;wx<=400;wx+=100){
    const x=toScreenX(wx);
    c.beginPath();c.moveTo(x,0);c.lineTo(x,size);c.stroke();
  }
  for(let wz=-400;wz<=400;wz+=100){
    const y=toScreenY(wz);
    c.beginPath();c.moveTo(0,y);c.lineTo(size,y);c.stroke();
  }
  c.restore();

  const p=me?me.g.position:{x:0,z:0};
  const px=toScreenX(p.x),py=toScreenY(p.z);

  // Waypoint route & animated pin
  if(waypoint){
    const wx=toScreenX(waypoint.x),wy=toScreenY(waypoint.z);
    c.save();
    c.strokeStyle='#2a2216';c.lineWidth=6;c.setLineDash([12,9]);
    c.beginPath();c.moveTo(px,py);c.lineTo(wx,wy);c.stroke();
    c.strokeStyle='#ffd454';c.lineWidth=3.5;c.setLineDash([12,9]);
    c.beginPath();c.moveTo(px,py);c.lineTo(wx,wy);c.stroke();
    c.restore();
    drawPin(c,wx,wy,1.45);
  }

  // Live enemies
  for(const f of foes){
    if(f.seen>0||f.g.position.distanceTo(p)<95){
      const fx=toScreenX(f.g.position.x),fy=toScreenY(f.g.position.z);
      c.fillStyle='rgba(240,62,50,.28)';c.beginPath();c.arc(fx,fy,13,0,Math.PI*2);c.fill();
      c.fillStyle='#ff4c40';c.strokeStyle='#fff4df';c.lineWidth=2;
      c.beginPath();c.arc(fx,fy,6,0,Math.PI*2);c.fill();c.stroke();
    }
  }

  drawPlayer(c,px,py,me?me.a:0,size*0.72,true);

  // Crisp compass rose badge top-left
  c.save();
  c.translate(42,42);
  c.fillStyle='rgba(28,24,18,.78)';c.strokeStyle='#e8d4a2';c.lineWidth=2;
  c.beginPath();c.arc(0,0,24,0,Math.PI*2);c.fill();c.stroke();
  c.fillStyle='#f8e8b8';c.font='900 13px Barlow Condensed, Inter, sans-serif';c.textAlign='center';c.textBaseline='middle';
  c.fillText('N',0,-12);
  c.fillStyle='#e86f34';
  c.beginPath();c.moveTo(0,-6);c.lineTo(5,6);c.lineTo(0,3);c.lineTo(-5,6);c.closePath();c.fill();
  c.restore();

  if($('mapZoomLabel'))$('mapZoomLabel').textContent=mapZoom.toFixed(1)+'×';
}
function openMap(){
  fullMap();
  $('mapPanel').hidden=false;
  document.body.classList.add('map-open');
  down=false;
  for(const k in sticks)delete sticks[k];
}
function closeMap(){
  $('mapPanel').hidden=true;
  document.body.classList.remove('map-open');
}
$('map').onclick=openMap;
if($('openNavMap'))$('openNavMap').onclick=openMap;
if($('closeMap'))$('closeMap').onclick=closeMap;
if($('closeMap2'))$('closeMap2').onclick=closeMap;
$('mapPanel').onclick=e=>{if(e.target===$('mapPanel'))closeMap()};
if($('cancelNav'))$('cancelNav').onclick=()=>{if(navigating){navigating=false;if(me)me.vel=0}else waypoint=null;fullMap();updateCompass()};
if($('navigate'))$('navigate').onclick=()=>{if(waypoint){navigating=true;closeMap()}};
if($('clearPin'))$('clearPin').onclick=()=>{waypoint=null;navigating=false;fullMap();updateCompass()};

// Interactive pan, zoom, hover coords, and click-to-pin on #mapLarge
const mapLargeEl=$('mapLarge');
mapLargeEl.style.cursor='crosshair';
mapLargeEl.addEventListener('wheel',e=>{
  e.preventDefault();
  const prevZoom=mapZoom;
  mapZoom=Math.max(1,Math.min(4,mapZoom*(e.deltaY<0?1.22:0.82)));
  if(mapZoom!==prevZoom){clampMapPan();fullMap()}
},{passive:false});
mapLargeEl.addEventListener('pointerdown',e=>{
  mapDrag={id:e.pointerId,x:e.clientX,y:e.clientY,panX:mapPanX,panY:mapPanY};
  mapDragged=false;
  try{mapLargeEl.setPointerCapture(e.pointerId)}catch{}
});
mapLargeEl.addEventListener('pointermove',e=>{
  const world=canvasToWorld(mapLargeEl,e.clientX,e.clientY);
  if($('mapCoords')){
    const p=me?me.g.position:{x:0,z:0};
    const dist=Math.round(Math.hypot(world.x-p.x,world.z-p.z));
    $('mapCoords').textContent=`${nearestRegion(world.x,world.z)} · ${dist}m away`;
  }
  if(!mapDrag||mapDrag.id!==e.pointerId)return;
  const dx=e.clientX-mapDrag.x,dy=e.clientY-mapDrag.y;
  if(Math.hypot(dx,dy)>5)mapDragged=true;
  if(mapDragged&&mapZoom>1){
    const r=mapLargeEl.getBoundingClientRect();
    const scale=(MAP_RES/mapZoom)/Math.max(1,r.width);
    mapPanX=mapDrag.panX-dx*scale;
    mapPanY=mapDrag.panY-dy*scale;
    clampMapPan();
    mapLargeEl.style.cursor='grabbing';
    fullMap();
  }
});
const endMapDrag=e=>{
  if(!mapDrag||(e&&mapDrag.id!==e.pointerId))return;
  const wasDrag=mapDragged;
  mapDrag=null;
  mapLargeEl.style.cursor=mapZoom>1?'grab':'crosshair';
  if(!wasDrag&&e&&e.type==='pointerup'){
    waypoint=canvasToWorld(mapLargeEl,e.clientX,e.clientY);
    navigating=false;
    fullMap();
    updateCompass();
  }
};
mapLargeEl.addEventListener('pointerup',endMapDrag);
mapLargeEl.addEventListener('pointercancel',endMapDrag);
if($('mapZoomIn'))$('mapZoomIn').onclick=()=>{mapZoom=Math.min(4,mapZoom*1.3);clampMapPan();fullMap()};
if($('mapZoomOut'))$('mapZoomOut').onclick=()=>{mapZoom=Math.max(1,mapZoom/1.3);clampMapPan();fullMap()};
if($('mapZoomReset'))$('mapZoomReset').onclick=()=>{mapZoom=1;mapPanX=0;mapPanY=0;fullMap()};
const _compassDir=new V();
function updateCompass(){
  const canvas=$('compassTape');
  if(!canvas||!me)return;
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const w=canvas.width,h=canvas.height,cx=w*0.5;
  cam.getWorldDirection(_compassDir);
  // Match minimap convention: +Z = North (0°), -X = East (90°), -Z = South (180°), +X = West (270°)
  const yaw=Math.atan2(_compassDir.x,_compassDir.z);
  const bearing=((-yaw*180/Math.PI)%360+360)%360;

  ctx.clearRect(0,0,w,h);
  // Horizontal dark bar fading out cleanly at both edges (matching reference look)
  const bg=ctx.createLinearGradient(0,0,w,0);
  bg.addColorStop(0,'rgba(14,18,22,0)');
  bg.addColorStop(0.14,'rgba(14,18,22,0.52)');
  bg.addColorStop(0.5,'rgba(14,18,22,0.68)');
  bg.addColorStop(0.86,'rgba(14,18,22,0.52)');
  bg.addColorStop(1,'rgba(14,18,22,0)');
  ctx.fillStyle=bg;
  ctx.fillRect(0,6,w,h-8);

  // Subtle top rule line fading at edges
  const line=ctx.createLinearGradient(0,0,w,0);
  line.addColorStop(0,'rgba(255,255,255,0)');
  line.addColorStop(0.16,'rgba(255,255,255,0.42)');
  line.addColorStop(0.5,'rgba(255,255,255,0.55)');
  line.addColorStop(0.84,'rgba(255,255,255,0.42)');
  line.addColorStop(1,'rgba(255,255,255,0)');
  ctx.strokeStyle=line;
  ctx.lineWidth=1.2;
  ctx.beginPath();ctx.moveTo(0,6.5);ctx.lineTo(w,6.5);ctx.stroke();

  // Scrolling tick marks & labels every 15°, visible span ~160° across the tape
  const pxPerDeg=w/160;
  const labels={0:'N',90:'E',180:'S',270:'W'};
  ctx.textAlign='center';
  ctx.textBaseline='top';
  for(let d=0;d<360;d+=15){
    let delta=d-bearing;
    while(delta>180)delta-=360;
    while(delta<-180)delta+=360;
    const x=cx+delta*pxPerDeg;
    if(x<10||x>w-10)continue;
    const edgeFade=Math.min(1,Math.min(x,(w-x))/(w*0.18));
    const isCard=Object.prototype.hasOwnProperty.call(labels,d);
    const isMajor=d%45===0;
    ctx.globalAlpha=edgeFade*(isCard?1:isMajor?0.9:0.78);
    ctx.strokeStyle='#ffffff';
    ctx.lineWidth=isCard?2:1.2;
    ctx.beginPath();ctx.moveTo(x,6.5);ctx.lineTo(x,isCard?14:12);ctx.stroke();
    ctx.fillStyle=isCard?'#ffffff':'#e8eef2';
    ctx.font=isCard
      ?'900 15px "Barlow Condensed", Impact, sans-serif'
      :'700 11.5px "Barlow Condensed", Inter, sans-serif';
    ctx.shadowColor='rgba(0,0,0,0.85)';
    ctx.shadowBlur=3;
    ctx.fillText(isCard?labels[d]:String(d),x,isCard?16:17);
  }
  ctx.shadowBlur=0;
  ctx.globalAlpha=1;

  // Center white pointer marker (diamond-chevron like reference photo)
  ctx.fillStyle='#ffffff';
  ctx.strokeStyle='rgba(0,0,0,0.75)';
  ctx.lineWidth=1.2;
  ctx.beginPath();
  ctx.moveTo(cx-5,1.5);
  ctx.lineTo(cx+5,1.5);
  ctx.lineTo(cx+5,8.5);
  ctx.lineTo(cx,14);
  ctx.lineTo(cx-5,8.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}
let dmgT;
function showHit(f){
  f.seen=4;sfx(6);const a=Math.atan2(me.g.position.x-f.g.position.x,f.g.position.z-me.g.position.z),d=$('dmg');
  d.style.transform=`rotate(${a+camYaw}rad)`;d.style.opacity=1;clearTimeout(dmgT);dmgT=_timeout(()=>d.style.opacity=0,1200)
}
const diff=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b)),turn=(a,to,s)=>a+Math.max(-s,Math.min(s,diff(to,a)));
function trackingMarker(f){
  if(!f.trackMarker){
    const marker=new THREE.Group();
    const base=new THREE.Mesh(new THREE.TorusGeometry(1.75,.045,8,64),new THREE.MeshBasicMaterial({color:0x8fffd0,transparent:true,opacity:.8,depthTest:false}));
    base.rotation.x=Math.PI/2;base.position.y=4.45;marker.add(base);
    const arc=new THREE.Mesh(new THREE.TorusGeometry(1.75,.095,8,64,Math.PI*2),new THREE.MeshBasicMaterial({color:0xffd36a,transparent:true,opacity:.98,depthTest:false}));
    arc.rotation.x=Math.PI/2;arc.position.y=4.47;marker.add(arc);
    const glow=new THREE.Mesh(new THREE.SphereGeometry(.13,10,8),new THREE.MeshBasicMaterial({color:0xffe6a1,depthTest:false}));glow.position.set(0,4.7,0);marker.add(glow);
    marker.userData.arc=arc;marker.visible=false;marker.renderOrder=20;f.g.add(marker);f.trackMarker=marker;
  }
  return f.trackMarker;
}
function updateTrackingMarker(target,progress,dt){
  for(const f of foes){if(f.trackMarker&&f!==target)f.trackMarker.visible=false;}
  if(!target)return;
  const marker=trackingMarker(target);marker.visible=true;
  const arc=marker.userData.arc,amount=Math.max(.025,Math.min(1,progress));
  const old=marker.userData.progress||0;
  if(Math.abs(amount-old)>.012){arc.geometry.dispose();arc.geometry=new THREE.TorusGeometry(1.75,.095,8,64,Math.PI*2*amount);marker.userData.progress=amount;}
  marker.rotation.y+=dt*1.6;
  const pulse=1+Math.sin(performance.now()*.009)*.045;marker.scale.setScalar(pulse);
}
function trackingPing(){
  if(!ac||muted)return;
  const t=ac.currentTime,o=ac.createOscillator(),g=ac.createGain();
  o.type='sine';o.frequency.setValueAtTime(660,t);o.frequency.exponentialRampToValueAtTime(1120,t+.13);
  g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(.12,t+.018);g.gain.exponentialRampToValueAtTime(.0001,t+.19);
  o.connect(g);g.connect(master);o.start(t);o.stop(t+.2);
}
function findMissileLock(){
  if(!me)return null;
  const p=me.g.position;let best=null,bestScore=Infinity;
  for(const f of foes){
    if(f.hp<=0)continue;
    const dx=f.g.position.x-p.x,dz=f.g.position.z-p.z,dist=Math.hypot(dx,dz);
    if(dist>125||dist<4)continue;
    const bearing=Math.atan2(dx,dz),err=Math.abs(diff(bearing,me.aim));
    if(err>.105)continue;
    const score=err*2+dist/125;
    if(score<bestScore){best=f;bestScore=score}
  }
  return best;
}
function launchMissile(target=null,fan=0,volley=false){
  if(!me||(!volley&&me.cool>0))return;
  if(volley)me.cool=0;
  fire(me,true,target,fan,volley);
  me.cool=me.max=W[2].cool;
}
function smoothAngle(current,target,dt,state,key,response=11,maxSpeed=4.2){
  const error=diff(target,current);
  const desiredVelocity=Math.max(-maxSpeed,Math.min(maxSpeed,error*response));
  const velocity=state[key]||0;
  const nextVelocity=velocity+(desiredVelocity-velocity)*(1-Math.exp(-response*dt));
  const step=(velocity+nextVelocity)*.5*dt;
  if(Math.abs(error)<.002||Math.abs(step)>=Math.abs(error)){
    state[key]=0;
    return current+error;
  }
  state[key]=nextVelocity;
  return current+Math.max(-Math.abs(error),Math.min(Math.abs(error),step));
}
const ARC_SEGS=22;
let _arcHealthInit=false,_lastHpSeg=-1,_lastHpCol='',_lastGaugeSeg=-1,_lastGaugeCol='',_lastGaugeLbl='';
function _buildArcSegments(group,isLeft){
  if(!group)return[];
  const ns='http://www.w3.org/2000/svg';
  const cx=180,cy=146,rIn=126,rOut=138;
  const startDeg=isLeft?144:36;
  const endDeg=isLeft?216:-36;
  const totalSpan=endDeg-startDeg;
  const gap=0.022;
  const rects=[];
  for(let i=0;i<ARC_SEGS;i++){
    const t0=(i/ARC_SEGS)+gap*0.5;
    const t1=((i+1)/ARC_SEGS)-gap*0.5;
    const a0=(startDeg+totalSpan*t0)*Math.PI/180;
    const a1=(startDeg+totalSpan*t1)*Math.PI/180;
    const x1=cx+Math.cos(a0)*rIn,y1=cy+Math.sin(a0)*rIn;
    const x2=cx+Math.cos(a0)*rOut,y2=cy+Math.sin(a0)*rOut;
    const x3=cx+Math.cos(a1)*rOut,y3=cy+Math.sin(a1)*rOut;
    const x4=cx+Math.cos(a1)*rIn,y4=cy+Math.sin(a1)*rIn;
    const poly=document.createElementNS(ns,'polygon');
    poly.setAttribute('points',`${x1.toFixed(1)},${y1.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)} ${x3.toFixed(1)},${y3.toFixed(1)} ${x4.toFixed(1)},${y4.toFixed(1)}`);
    poly.setAttribute('fill','rgba(255,255,255,0.12)');
    poly.setAttribute('stroke','rgba(0,0,0,0.55)');
    poly.setAttribute('stroke-width','0.8');
    group.appendChild(poly);
    rects.push(poly);
  }
  return rects;
}
let _hpArcSegs=[],_gaugeArcSegs=[];
function updateTankArcs(hpPct,hpVal,gaugeVal,gaugeCol,gaugeLabel){
  if(!_arcHealthInit){
    const hg=$('arcHealthGroup'),gg=$('arcGaugeGroup');
    if(!hg||!gg)return;
    _hpArcSegs=_buildArcSegments(hg,true);
    _gaugeArcSegs=_buildArcSegments(gg,false);
    _arcHealthInit=true;
  }
  const hpFilled=Math.round(Math.max(0,Math.min(1,hpPct))*ARC_SEGS);
  const hpCol=hpPct>0.5?'#3be07c':hpPct>0.25?'#f2b33d':'#ef4438';
  if(hpFilled!==_lastHpSeg||hpCol!==_lastHpCol){
    _lastHpSeg=hpFilled;_lastHpCol=hpCol;
    for(let i=0;i<ARC_SEGS;i++){
      const el=_hpArcSegs[i];
      if(i<hpFilled){el.setAttribute('fill',hpCol);el.setAttribute('stroke','rgba(0,0,0,0.65)')}
      else{el.setAttribute('fill','rgba(16,22,26,0.38)');el.setAttribute('stroke','rgba(255,255,255,0.14)')}
    }
    const ht=$('arcHpText');if(ht){ht.textContent=String(Math.round(hpVal));ht.style.color=hpCol;}
  }
  const gFilled=Math.round(Math.max(0,Math.min(1,gaugeVal))*ARC_SEGS);
  if(gFilled!==_lastGaugeSeg||gaugeCol!==_lastGaugeCol){
    _lastGaugeSeg=gFilled;_lastGaugeCol=gaugeCol;
    for(let i=0;i<ARC_SEGS;i++){
      const el=_gaugeArcSegs[i];
      if(i<gFilled){el.setAttribute('fill',gaugeCol);el.setAttribute('stroke','rgba(0,0,0,0.65)')}
      else{el.setAttribute('fill','rgba(16,22,26,0.38)');el.setAttribute('stroke','rgba(255,255,255,0.14)')}
    }
  }
  if(gaugeLabel!==_lastGaugeLbl){
    _lastGaugeLbl=gaugeLabel;
    const gt=$('arcGaugeText');if(gt){gt.textContent=gaugeLabel;gt.style.color=gaugeCol;}
  }
}
function update(dt){
  // 10-minute match countdown timer
  matchTime=Math.max(0,matchTime-dt);
  const secsLeft=Math.ceil(matchTime);
  const mm=String(Math.floor(secsLeft/60)).padStart(2,'0');
  const ss=String(secsLeft%60).padStart(2,'0');
  const timerStr=`${mm}:${ss}`;
  if(timerStr!==_lastTimerText){
    _lastTimerText=timerStr;
    const mt=$('matchTimer');
    if(mt){mt.textContent=timerStr;mt.classList.toggle('urgent',secsLeft<=60);}
  }
  if(matchTime<=0){
    const finalWave=wave,finalScore=score;
    playing=false;paused=false;
    clearWorldEntities();
    document.body.classList.add('in-lobby');
    ensureLobbyTank();
    notifyState();
    if(typeof callbacks.onGameOver==='function')callbacks.onGameOver({wave:finalWave,score:finalScore});
    return;
  }
  if(respawning){respawnTimer-=dt;if(respawnTimer<=0){if(me)scene.remove(me.g);const [sx,sz]=chooseRespawnPoint();me=tank(playerHullColor,sx,sz,true,lockedWeapon);me.hp=playerMaxHp;me.maxHp=playerMaxHp;applyPlayerHullVisual(me,playerHullId);me.aim=0;me.aimVelocity=0;me.cameraVelocity=0;me.vel=0;place(me);respawning=false;spawnShieldTimer=2;spawnGhostBlink=0;$('spawnShield').hidden=false;updateLives();}else{return}}
  if(spawnShieldTimer>0){spawnShieldTimer=Math.max(0,spawnShieldTimer-dt);spawnGhostBlink+=dt;$('spawnShield').textContent=`GHOST SHIELD · ${spawnShieldTimer.toFixed(1)}s`;me.g.visible=Math.floor(spawnGhostBlink*9)%2===0;if(spawnShieldTimer<=0){me.g.visible=true;$('spawnShield').hidden=true;}}
  crashCooldown=Math.max(0,crashCooldown-dt);
  me.cool-=dt;
  let drive=(keys.KeyW||keys.ArrowUp?1:0)-(keys.KeyS||keys.ArrowDown?1:0);
  let steer=(keys.KeyA||keys.ArrowLeft?1:0)-(keys.KeyD||keys.ArrowRight?1:0);
  const L=sticks.l,Rr=sticks.r,p=me.g.position;
  if(navigating&&waypoint){const dx=waypoint.x-p.x,dz=waypoint.z-p.z,dist=Math.hypot(dx,dz);if(dist<4){navigating=false;me.vel=0}else{const desired=Math.atan2(dx,dz);me.a=turn(me.a,desired,2.4*dt);drive=dist>7?1:.45;steer=0}}
  if(L&&Math.hypot(L.dx,L.dy)>10&&!navigating){if(Math.abs(L.dy)>8)drive=-L.dy/45;if(Math.abs(L.dx)>8)steer=-L.dx/45}
  const isJeepDrive=!!(playerHullSpec&&playerHullSpec.isTruck);
  if(isJeepDrive){
    // Real-world Ackermann steering with smooth turn rate (never snaps!) + gentle drift oversteer when turning hard at speed
    me.wheelSteer=(me.wheelSteer||0)+(steer-(me.wheelSteer||0))*Math.min(1,dt*7.5);
    const vNow=me.vel||0;
    const wheelBase=3.9;
    const maxSteerAngle=Math.abs(vNow)>10?0.36:0.44;
    const steerAngle=me.wheelSteer*maxSteerAngle;
    const prevA=me.a;
    let omega=Math.abs(vNow)>0.2?(vNow/wheelBase)*Math.tan(steerAngle):0;
    // Slight controlled tail-out rotation while drifting fast around a sharp corner
    if(me.drifting)omega*=1.18;
    me.yaw=omega;
    me.a+=omega*dt;
    // Keep rear axle planted during normal grip turns; allow tail swing during drifts
    const rearOff=me.drifting?wheelBase*0.26:wheelBase*0.48;
    p.x+=(Math.sin(me.a)-Math.sin(prevA))*rearOff;
    p.z+=(Math.cos(me.a)-Math.cos(prevA))*rearOff;
  }else{
    me.yaw=(me.yaw||0)+(steer*2*playerTurnMult-(me.yaw||0))*Math.min(1,5*dt);me.a+=me.yaw*dt;
  }
  move(me,keys.KeyB?0:drive*11*playerSpeedMult,dt,steer);
  if(Math.abs(me.vel||0)>.65)crushNearbyBushes(p.x,p.z);
  updateFallenFlowers(dt);
  const cursorChanged=mouseMoved;
  const turning=cursorChanged||(Rr&&Math.abs(Rr.dx)>8);mouseMoved=false;
  if(turning)manual=false;
  if(Rr){if(Math.hypot(Rr.dx,Rr.dy)>10){if(Math.abs(Rr.dx)>8)me.aim-=Rr.dx/45*1.8*dt;me.range=40;mouseUsed=false;mouseTarget=null}}
  else if(mouseUsed&&turretControl==='mouse'){
    // Capture the world point under the cursor only when the cursor moves.
    // Keeping this point fixed prevents camera-follow movement from shifting the aim target.
    if(cursorChanged||!mouseTarget){
      ray.setFromCamera(mouse,cam);
      const h=ray.intersectObject(ground)[0];
      mouseTarget=h?h.point.clone():null;
    }
    if(mouseTarget){
      const targetAim=Math.atan2(mouseTarget.x-p.x,mouseTarget.z-p.z);
      me.aim=smoothAngle(me.aim,targetAim,dt,me,'aimVelocity',13,4.8);
      me.range=Math.max(1,Math.hypot(mouseTarget.x-p.x,mouseTarget.z-p.z)-3.6);
    }
  }
  if(turretControl==='keyboard'){
    mouseUsed=false;mouseTarget=null;manual=false;
    const left=keys.Comma;
    const right=keys.Period;
    const direction=(left?1:0)-(right?1:0);
    const targetVelocity=direction*2.15;
    const velocity=me.aimVelocity||0;
    me.aimVelocity=velocity+(targetVelocity-velocity)*(1-Math.exp(-9*dt));
    me.aim+=me.aimVelocity*dt;
  }
  if(manual)me.aim=smoothAngle(me.aim,camYaw,dt,me,'aimVelocity',9,3.8);
  if(!look&&!manual)camYaw=smoothAngle(camYaw,me.aim,dt,me,'cameraVelocity',4.2,2.8);
  const held=down||firing||keys.Space;
  if(w===2){
    const candidate=held?findMissileLock():null;
    if(candidate!==trackingSoundTarget){trackingSoundTarget=candidate;trackingPingTimer=0;if(candidate)trackingPing()}
    if(candidate){trackingPingTimer-=dt;if(trackingPingTimer<=0){trackingPing();trackingPingTimer=.62}}
    updateTrackingMarker(candidate,candidate?missileHold/1.5:0,dt);
    if(held){
      if(candidate&&candidate===missileLock)missileHold+=dt;
      else {missileLock=candidate;missileHold=candidate?dt:0;missileSalvoDone=false}
      if(missileLock&&!missileSalvoDone&&missileHold>=1.5&&me.cool<=0){
        missileSalvoDone=true;missileQueue=3;missileQueueTimer=0;missileQueueTarget=missileLock;missileQueueIndex=0;
      }
    }else{
      if(missileWasHeld&&!missileSalvoDone&&me.cool<=0)launchMissile(missileLock);
      missileHold=0;missileLock=null;missileSalvoDone=false;trackingSoundTarget=null;trackingPingTimer=0;updateTrackingMarker(null,0,dt);
    }
    missileWasHeld=held;
  }else{
    missileHold=0;missileLock=null;missileWasHeld=false;missileSalvoDone=false;trackingSoundTarget=null;trackingPingTimer=0;updateTrackingMarker(null,0,dt);
    if(!(held&&w===1&&!hot))heat=Math.max(0,heat-.28*dt);if(heat<.3)hot=false;
    if(W[w].beam){
      // Press FIRE once -> auto-charges to 100% and fires automatically!
      if(held&&me.cool<=0&&!railCharging)railCharging=true;
      if(railCharging){
        charge+=dt/1.0;
        if(charge>=1){fire(me,true);charge=0;railCharging=false}
      }else if(me.cool>0){
        charge=0;
      }
    }
    else if(held&&me.cool<=0&&!(w===1&&hot)){fire(me,true);if(w===1){heat=Math.min(1,heat+.032);if(heat>=1)hot=true}}
  }
  const gMesh=me.t.userData.gun;
  gMesh.material.emissive.setRGB(heat,heat*heat*.3,0);
  // Glow both twin Machine Gun barrels visibly as heat rises!
  for(const c of gMesh.children){
    if(c.userData&&c.userData.heatBarrel&&c.material){
      if(!c.userData._heatCloned){c.material=c.material.clone();c.userData._heatCloned=true}
      c.material.emissive.setRGB(heat*1.6,heat*heat*.42,0);
    }
  }
  const reload=1-Math.max(0,me.cool)/(me.max||1);
  const [val,col,txt]=w===1?[heat,hot?'#ff412c':'#f4ad2f',hot?'OVERHEAT':'HEAT']:me.cool>0?[reload,'#f2b33d','RELOAD']:W[w].beam?[charge,'#4fd0ff',railCharging?'CHARGE':'READY']:[1,'#f4ad2f','READY'];
  const hpNow=Math.max(0,me.hp);
  updateTankArcs(hpNow/playerMaxHp,hpNow,val,col,txt);
  const gb=$('gb');if(gb){gb.firstChild.style.width=val*100+'%';gb.firstChild.style.background=col;gb.lastChild.textContent=txt;}
  if(missileQueue>0){
    missileQueueTimer-=dt;
    if(missileQueueTimer<=0){
      const offsets=[-.035,0,.035];
      launchMissile(missileQueueTarget,offsets[missileQueueIndex]||0,true);
      missileQueue--;missileQueueIndex++;missileQueueTimer=.28;
    }
  }
  if(w===2){gb.firstChild.style.width=Math.min(100,missileHold/1.5*100)+'%';gb.firstChild.style.background=missileLock?'#ff6655':'#e89a2e';gb.lastChild.textContent=missileQueue>0?('LAUNCHING · '+(3-missileQueue)+'/3'):missileLock?(missileSalvoDone?'3 MISSILES AWAY':'LOCK '+Math.min(1.5,missileHold).toFixed(1)+' / 1.5s'):'HOLD AIM ON ENEMY';}
  place(me);
  for(const f of foes){
    f.cool-=dt;f.dodge-=dt;f.seen=(f.seen||0)-dt;
    const dx=p.x-f.g.position.x,dz=p.z-f.g.position.z,d=Math.hypot(dx,dz),to=Math.atan2(dx,dz);
    f.a=turn(f.a,to+(f.dodge>0?1.7:0),1.5*dt);
    if(move(f,d>5.3?5:0,dt)&&d>5.3)f.dodge=1.5;
    f.aim=turn(f.aim,to,1.3*dt);place(f);
    if(d<35&&Math.abs(diff(to,f.aim))<.1)fire(f,false)
  }
  shots=shots.filter(s=>{
    const p=s.m.position,o=s.o;
    if(s.homing&&s.target&&s.target.hp>0){
      const targetPos=s.target.g.position.clone().add(new V(0,1.15,0)),desired=targetPos.sub(p).normalize();
      const speed=s.v.length(),current=s.v.clone().normalize().lerp(desired,1-Math.exp(-2.8*dt)).normalize();
      s.v.copy(current.multiplyScalar(speed));
    }
    const n=Math.ceil(s.v.length()*dt/.45)||1,h=dt/n;let gone=(s.life-=dt)<0;
    for(let i=0;i<n&&!gone;i++){
      s.v.multiplyScalar(Math.exp(-o.drag*h));s.v.y-=o.g*h;p.addScaledVector(s.v,h);
      const k=tankAt(p,s.mine);
      if(k||solidAt(p)){gone=true;impact(p,o,s.mine,k,s.from)}
    }
    s.m.lookAt(p.x+s.v.x,p.y+s.v.y,p.z+s.v.z);
    s.trail.position.copy(p);
    s.trailTimer-=dt;
    if(s.trailTimer<=0&&!gone&&!o.tracer){s.trailTimer=.045;puff(p,o.c,o.blast?.22:.11,.18,new V(rnd(-.35,.35),rnd(-.2,.25),rnd(-.35,.35)),0,'spark')}
    if(o.blast&&!gone&&Math.random()<.22)puff(p,0x777777,.22,.35,new V(0,.15,0),-.1,'smoke');
    if(gone){scene.remove(s.m);scene.remove(s.trail);if(s.m.isGroup){s.m.traverse(c=>{if(c.isMesh){c.geometry?.dispose();c.material?.dispose()}})}else{s.m.geometry?.dispose();s.m.material?.dispose()}s.trail?.geometry?.dispose();s.trail?.material?.dispose()}
    return!gone
  });
  if(me.hp<=0&&!respawning){
    // Unlimited respawns until the 10-minute match timer ends
    respawning=true;respawnTimer=2;updateLives();
    me.vel=0;scene.remove(me.g);
  }
  else if(!foes.length){wave++;me.hp=Math.min(100,me.hp+40);spawn()}
  // Throttle HUD & minimap canvas repaints to avoid 60 FPS DOM/2D-canvas thrashing.
  _hudTimer-=dt;
  if(_hudTimer<=0){
    _hudTimer=.08;
    const scoreText=String(score);
    if(scoreText!==_lastInfoText){_lastInfoText=scoreText;const sn=$('scoreNum');if(sn)sn.textContent=scoreText;}
    const hp=Math.max(0,me.hp);
    const lifeEl=$('life');
    if(lifeEl&&hp!==_lastHp){
      _lastHp=hp;
      const li=lifeEl.firstChild;const hpPct=Math.max(0,Math.min(100,(hp/playerMaxHp)*100));li.style.width=hpPct+'%';li.style.background=hpPct>50?'#5fbf4a':hpPct>25?'#e0a82e':'#d93a2a';lifeEl.lastChild.textContent='Armor '+Math.round(hp)+'/'+playerMaxHp;
    }
    minimap();
    if(!$('mapPanel').hidden)fullMap();
  }
  updateCompass();
  for(const f of foes){const r=Math.max(.01,f.hp/100);if(f._barR!==r){f._barR=r;f.bar.scale.x=3*r;f.bar.center.x=.5/r}}
}
let _hudTimer=0,_lastInfoText='',_lastHp=-1;
let last=0;
R.setAnimationLoop(t=>{
  const dt=Math.min((t-last)/1000,.05);last=t;
  if(playing&&!paused&&$('full').hidden)update(dt);
  tickTime=t;updateWeather(dt);
  for(const u of windUniforms)u.uWindTime.value=t/1000;
  treeLodUniform.uFocus.value.copy(me?me.g.position:cam.position);
  updateGrassVisibility(dt);
  if(toonGrass){
    _grassCrushers.length=0;
    const focus=me?me.g.position:cam.position;
    if(me&&me.hp>0&&!respawning)_grassCrushers.push({x:me.g.position.x,z:me.g.position.z,a:me.a,hx:me.hitbox?me.hitbox.hx:1.7,hz:me.hitbox?me.hitbox.hz:2.2});
    for(const f of foes){
      if(f.hp>0&&Math.hypot(f.g.position.x-focus.x,f.g.position.z-focus.z)<36){
        _grassCrushers.push({x:f.g.position.x,z:f.g.position.z,a:f.a,hx:f.hitbox?f.hitbox.hx:1.7,hz:f.hitbox?f.hitbox.hz:2.2});
      }
    }
    toonGrass.update(paused?0:dt,t/1000,focus.x,focus.z,_grassCrushers);
    toonGrassFar.update(0,t/1000,focus.x,focus.z);
  }
  dome.position.copy(cam.position);cloudShell.position.copy(cam.position);engine(dt);dirtTanks(dt);
  if(!paused)bits=bits.filter(b=>{
    b.life-=dt;b.v.y-=(b.g??25)*dt;b.m.position.addScaledVector(b.v,dt);
    const f=Math.max(0,b.life/(b.maxLife||b.life||1));
    if(b.kind==='smoke'){b.m.material.opacity=.72*f;b.m.scale.multiplyScalar(1+dt*1.35)}
    else if(b.kind==='damage'){b.m.material.opacity=Math.min(1,f*1.8);b.m.scale.set(3.2*(.9+.1*f),1.6*(.9+.1*f),1)}
    else if(b.kind){b.m.scale.setScalar(Math.max(.015,(b.baseSize||.2)*(.45+.55*f)));if(b.kind==='metal'){b.m.rotation.x+=dt*7;b.m.rotation.z+=dt*9}if(b.m.material.emissiveIntensity!==undefined)b.m.material.emissiveIntensity=.65*f}
    if(b.life<0){scene.remove(b.m);if(b.m.material){if(b.m.material.map)b.m.material.map.dispose();b.m.material.dispose()}}return b.life>0
  });
  if(!me){
    // Live cinematic lobby camera gently orbiting the parked preview tank.
    lobbyAngle+=dt*.11;
    const tx=lobbyTank?lobbyTank.g.position.x:145;
    const tz=lobbyTank?lobbyTank.g.position.z:95;
    const ty=lobbyTank?lobbyTank.g.position.y:H(tx,tz);
    if(lobbyTank){
      lobbyTank.aim=-.35+Math.sin(t*.00035)*.45;
      place(lobbyTank);
    }
    const dist=innerWidth>900?15.5:18;
    const cx=tx+Math.cos(lobbyAngle)*dist;
    const cz=tz+Math.sin(lobbyAngle)*dist;
    const cy=Math.max(ty+5.6+Math.sin(t*.00025)*.8,H(cx,cz)+3);
    cam.position.set(cx,cy,cz);
    // Offset look target slightly left on wide screens so the tank sits nicely in the right-center showcase area.
    const sideOffset=innerWidth>900?-3.2:0;
    const lookX=tx+Math.sin(lobbyAngle)*sideOffset;
    const lookZ=tz-Math.cos(lobbyAngle)*sideOffset;
    cam.lookAt(lookX,ty+1.8,lookZ);
  }else{
    const p=me.g.position,k=cam.aspect<1?1.3:1;
    const D=17*k*zoom,cx=p.x-Math.sin(camYaw)*D*Math.cos(camPitch),cz=p.z-Math.cos(camYaw)*D*Math.cos(camPitch);
    cam.position.set(cx,Math.max(p.y+D*Math.sin(camPitch)+1.2,H(cx,cz)+2),cz);cam.lookAt(p.x,p.y+2.7,p.z);
  }
  // Tree chunks use Three.js camera-frustum culling; off-screen forest chunks are not drawn.
  // Keep the sun target valid in both the menu preview and active gameplay.
  // Uses weatherNow.sunDir so SUNSET casts long dramatic golden-hour shadows.
  const sunFocus=me?me.g.position:new V(145,0,95);
  sun.position.copy(sunFocus).addScaledVector(weatherNow.sunDir,95);
  sun.target.position.copy(sunFocus);
  pyrolux.update(dt,cam);
  draw()
});


(()=>{
let tab='tank',was=false,kmh=0,lx=0,lz=0,lt=0;
const row=(k,v)=>`<p><span>${k}</span><b>${v}</b></p>`,gear=()=>typeof eng==='object'&&eng&&kmh>1?eng.gear+1:'N';
function body(){
  if(!me)return'';
  if(tab==='guns')return W.map((g,i)=>row((i===w?'▶ ':'')+g.n,`${g.dmg} damage, ${g.cool}s reload`)).join('');
  if(tab==='keys')return row('Drive','W A S D')+row('Aim',', and . or mouse')+row('Shoot','Space')+row('Weapons','Q or 1–4')+row('This menu','Tab');
  return row('Armor',Math.max(0,Math.round(me.hp))+' / 100')+row('Speed',Math.round(kmh)+' km/h')+row('Gear',gear())+row('Weapon',W[w].n)+row('Reload',me.cool>0?me.cool.toFixed(1)+' s':'Ready')+row('Heat',Math.round(heat*100)+'%')+row('Wave',wave)+row('Enemies left',foes.length)+row('Score',score);
}
function show(open){
  const m=$('tmenu');if(open===!m.hidden||(open&&!playing))return;
  if(open){was=paused;setPause(true);$('pause').hidden=true;$('tbody').innerHTML=body()}
  else if(!was)setPause(false);else $('pause').hidden=false;
  m.hidden=!open;
}
_on(window,'keydown',e=>{if(e.code==='Tab'&&playing){e.preventDefault();if(!e.repeat)show($('tmenu').hidden)}});
$('topen').onclick=()=>{$('topen').blur();show(true)};
$('tclose').onclick=()=>show(false);
document.querySelectorAll('#tcard [data-t]').forEach(b=>b.onclick=()=>{tab=b.dataset.t;document.querySelectorAll('#tcard [data-t]').forEach(x=>x.classList.toggle('on',x===b));$('tbody').innerHTML=body();b.blur()});
_interval(()=>{
  $('sbar').hidden=true;
  if(!playing||!me){$('tmenu').hidden=true;return}
  if(!$('tmenu').hidden&&!paused)$('tmenu').hidden=true;
  if(paused)return;
  const p=me.g.position,now=performance.now(),dt=(now-lt)/1000;
  kmh=dt<1?Math.hypot(p.x-lx,p.z-lz)/dt*3.6:0;lx=p.x;lz=p.z;lt=now;
},200);
})();


  const setWeatherPreference=(mode)=>{
    weatherPref=mode;
    if(mode==='AUTO'){
      dayPhase='SUNRISE';
      setWeather('SUNRISE');
      weatherClock=rnd(55,75);
      weatherBoost=2.0;
    }else{
      dayPhase=mode==='SUNRISE'?'SUNRISE':mode==='SUNSET'?'SUNSET':mode==='NIGHT'?'NIGHT':'DAY';
      setWeather(mode);
      weatherBoost=2.2;
    }
    notifyState();
  };

  report(82, 'Pre-compiling GPU shaders', 'Warming up shadows & post-processing');
  await nextFrame();
  // Apply initial battle options before compiling & warming up the scene.
  if (callbacks.initialOptions) {
    const opts = callbacks.initialOptions;
    if (typeof opts.weaponIndex === 'number') pick(opts.weaponIndex);
    if (opts.turretControl === 'keyboard' || opts.turretControl === 'mouse') setTurretControl(opts.turretControl);
    if (opts.weather) setWeatherPreference(opts.weather);
    if (opts.muted) { muted = true; syncSoundControls(); }
  }
  // If user requested lobby mode while loading, skip spawning.
  if (signal?.aborted) {
    R.setAnimationLoop(null);
    for (const off of _listeners) off();
    for (const id of _intervals) window.clearInterval(id);
    for (const id of _timeouts) window.clearTimeout(id);
    R.dispose();
    if (R.domElement && R.domElement.parentNode === host) host.removeChild(R.domElement);
    return null;
  }
  clearLobbyTank();
  start();
  size();
  // Force shader compilation and one warm-up render pass behind the loading screen.
  try {
    R.compile(scene, cam);
    draw();
  } catch {
    fxOn = false;
    try { R.setRenderTarget(null); R.render(scene, cam); } catch {}
  }
  report(96, 'Deploying armored units', 'Wave 1 standing by');
  await nextFrame();
  report(100, 'Battlefield ready', 'Launching...');
  await nextFrame();

  _engineReady = true;
  notifyState();

  return {
    startGame: (opts = {}) => {
      if (typeof opts.weaponIndex === 'number') pick(opts.weaponIndex);
      if (opts.turretControl === 'keyboard' || opts.turretControl === 'mouse') setTurretControl(opts.turretControl);
      if (opts.weather) setWeatherPreference(opts.weather);
      start();
    },
    returnToLobby,
    setPaused: (v) => { paused = !!v; if (paused) { down = firing = false; $('pause').hidden = true; } else { $('pause').hidden = true; } notifyState(); },
    applyLoadout: ({ hullId, hullColor, weaponIndex } = {}) => {
      const nextHull = hullId || playerHullId;
      const spec = getHullById(nextHull);
      playerHullId = spec.id;
      playerHullSpec = spec;
      playerHullColor = typeof hullColor === 'number' ? hullColor : spec.color;
      playerMaxHp = spec.stats.maxHp;
      playerSpeedMult = spec.stats.speedMult;
      playerTurnMult = spec.stats.turnMult;
      playerAccelMult = spec.stats.accelMult || 1;
      playerBrakeMult = spec.stats.brakeMult || 1;
      if (spec.builtInTurret) {
        lockedWeapon = spec.defaultWeapon ?? 1;
        pick(lockedWeapon);
      } else if (typeof weaponIndex === 'number') {
        lockedWeapon = weaponIndex;
        pick(lockedWeapon);
      }
      if (me) {
        const px = me.g.position.x, pz = me.g.position.z, pa = me.a, paim = me.aim;
        const hpRatio = Math.max(0.25, Math.min(1, me.hp / Math.max(1, me.maxHp || 100)));
        scene.remove(me.g);
        me = tank(playerHullColor, px, pz, true, lockedWeapon);
        me.a = pa; me.aim = paim;
        me.maxHp = playerMaxHp;
        me.hp = Math.round(playerMaxHp * hpRatio);
        applyPlayerHullVisual(me, playerHullId);
        place(me);
        _lastHp = -1;
      }
      notifyState();
    },
    setWeapon: (i) => pick(i),
    setWeatherPreference,
    setTurretControl,
    toggleSound,
    getWeapons: () => W.map((g, i) => ({
      index: i,
      name: g.n,
      damage: g.dmg,
      cool: g.cool,
      speed: g.speed,
      blast: g.blast || 0,
      beam: !!g.beam,
    })),
    destroy: () => {
      document.body.classList.remove('single-turret-match');
      pyrolux.dispose();
      R.setAnimationLoop(null);
      for (const off of _listeners) off();
      for (const id of _intervals) window.clearInterval(id);
      for (const id of _timeouts) window.clearTimeout(id);
      if (typeof dmgT !== 'undefined' && dmgT) window.clearTimeout(dmgT);
      if (typeof ac !== 'undefined' && ac && typeof ac.close === 'function') {
        ac.close().catch(() => {});
      }
      document.body.classList.remove('in-lobby');
      if (post && typeof post.dispose === 'function') post.dispose();
      toonGrass.dispose();
      toonGrassFar.dispose();
      mudPatchDisposables.forEach((d) => d.dispose?.());
      if (warehouseFactory) warehouseFactory.dispose();
      Object.values(preloaded).forEach((t) => t.dispose?.());
      _boxGeoCache.forEach((g) => g.dispose());
      _cylGeoCache.forEach((g) => g.dispose());
      _worldMatCache.forEach((m) => m.dispose());
      R.dispose();
      if (R.domElement && R.domElement.parentNode === host) {
        host.removeChild(R.domElement);
      }
    },
  };
}
