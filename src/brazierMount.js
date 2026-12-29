import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { nearFixtures } from './brazier.js';

const tau = Math.PI * 2;

function turned(profile) {
  return new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 40);
}

// 灰槽周圍的厚翻邊、三支曲腿、腳座嵌釘與雙耳分鑄，整組維持一個批次。
function trivet() {
  const parts = [
    turned([[.197, .005], [.22, .005], [.229, .012], [.231, .028], [.228, .034],
      [.235, .04], [.235, .055], [.232, .065], [.191, .091], [.177, .093], [.161, .079]]),
    turned([[.089, .126], [.11, .126], [.116, .134], [.116, .145], [.11, .151],
      [.101, .153], [.101, .165], [.096, .169], [.08, .169]]),
    turned([[.079, .204], [.101, .204], [.112, .211], [.112, .222], [.104, .229],
      [.107, .235], [.141, .253], [.142, .266], [.143, .272], [.108, .279]]),
    turned([[.295, .414], [.314, .419], [.319, .426], [.319, .437], [.313, .441],
      [.311, .445], [.32, .448], [.323, .453], [.322, .458], [.332, .462],
      [.338, .476], [.333, .492], [.318, .5], [.3, .499], [.29, .489], [.283, .46]]),
  ];
  function strap(path, radius, turn) {
    const curve = new THREE.CatmullRomCurve3(path.map(([r, h]) => new THREE.Vector3(0, h, r)));
    parts.push(new THREE.TubeGeometry(curve, 14, radius, 7).rotateY(turn));
  }
  function boss(width, height, depth, radius, y, turn) {
    parts.push(new THREE.SphereGeometry(1, 10, 6).scale(width, height, depth)
      .translate(0, y, radius).rotateY(turn));
  }
  for (let i = 0; i < 3; i += 1) {
    const turn = i * tau / 3;
    strap([[.163, .068], [.19, .102], [.174, .152],
      [.165, .21], [.19, .279], [.26, .367]], .016, turn);
    boss(.04, .021, .032, .175, .091, turn);
    boss(.036, .055, .023, .259, .372, turn);
    boss(.014, .014, .014, .28, .373, turn);
    boss(.012, .009, .012, .203, .075, turn + tau / 6);
  }
  for (const turn of [0, Math.PI]) {
    strap([[.279, .378], [.361, .4], [.392, .491],
      [.371, .537], [.333, .536], [.311, .486]], .012, turn);
    boss(.029, .025, .033, .284, .382, turn);
  }
  return mergeGeometries(parts);
}

function railCrown() {
  const parts = [
    turned([[.404, -.089], [.458, -.088], [.465, -.08], [.465, -.054],
      [.47, -.041], [.47, -.031], [.465, -.026], [.465, .014],
      [.47, .02], [.468, .038], [.457, .044], [.419, .044],
      [.41, .038], [.396, .012], [.382, .006], [.374, -.004]]),
    turned([[.207, -.357], [.231, -.354], [.237, -.341], [.237, -.326],
      [.229, -.317], [.177, -.314]]),
  ];
  for (let i = 0; i < 12; i += 1) {
    const turn = tau * (i + .5) / 12;
    parts.push(new THREE.SphereGeometry(.017, 8, 5).translate(0, -.001, .46).rotateY(turn));
    // 從石帽上緣到承盤底部的斜撐。
    if (i % 3 === 0) {
      const curve = new THREE.CatmullRomCurve3([[0, -.345, .199], [0, -.298, .278],
        [0, -.222, .315], [0, -.147, .389], [0, -.078, .43]].map((p) => new THREE.Vector3(...p)));
      parts.push(new THREE.TubeGeometry(curve, 10, .019, 7).rotateY(turn));
    }
  }
  return mergeGeometries(parts);
}

// 沿用既有金屬紋理和附近火焰的照光。燻黑沿碗內壁向上，凸出的圓唇仍露出磨亮的底銅。
export function heatPatina(bronze) {
  const finish = bronze.clone();
  finish.name = '火盤熟銅';
  finish.customProgramCacheKey = () => bronze.customProgramCacheKey() + '/fire-bronze';
  finish.onBeforeCompile = (shader, renderer) => {
    bronze.onBeforeCompile.call(bronze, shader, renderer);
    if (!shader.uniforms.substrate) return;
    const vary = 'varying vec3 castPosition;\n';
    shader.vertexShader = vary + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ncastPosition=position;');
    shader.fragmentShader = vary + shader.fragmentShader
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        float castingRadius=length(castPosition.xz);
        float wallY=castPosition.y;
        float rimHeight=wallY+.008*pores;
        float rubbed=1.-smoothstep(.001,.011,abs(rimHeight-.489));
        float turnedEdge=1.-smoothstep(.0002,.004,abs(rimHeight-.445));
        float soot=smoothstep(.392,.469,wallY+pores*.03)
          *(1.-smoothstep(.285,.322,castingRadius+.031*pores));
        if(wallY<.047 && castingRadius>.35){
          soot=smoothstep(-.004,.034,wallY+.01*pores)
            *(1.-smoothstep(.4,.446,castingRadius+.022*pores));
        }
        float saltCrust=.48*erosion*(1.-smoothstep(.09,.296,wallY))
          +.29*turnedEdge;
        diffuseColor.rgb *= vec3(.87,.84,.82)*(1.-.37*turnedEdge+.18*rubbed);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.036,.092,.073),saltCrust);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.025,.019,.014),soot);
      `)
      .replace('#include <lights_physical_fragment>', `
        roughnessFactor=clamp(roughnessFactor+.04+.49*soot-.18*rubbed,.26,.967);
        metalnessFactor*=1.-.85*soot;
        #include <lights_physical_fragment>
      `);
  };
  return finish;
}

export function mounts(root, lamps, material) {
  const small = [];
  const rail = [];
  for (const lamp of lamps) {
    const { x, y, z, holder } = lamp;
    if (holder) {
      const side = Math.abs(x) > 24 && y > 50;
      const bearing = y < 6 ? Math.atan2(z, -x) : Number(!side) * Math.PI / 2;
      const matrix = new THREE.Matrix4().makeRotationY(bearing + .21 * Math.sin(x * 6.14 + z * 1.65))
        .scale(new THREE.Vector3(holder, holder, holder)).setPosition(x, y - .449 * holder, z);
      small.push({ lamp, matrix });
    } else if (lamp.size === .88 && Math.abs(y - 13.832) < .01) {
      rail.push({ lamp, matrix: new THREE.Matrix4().makeTranslation(x, y, z) });
    }
  }
  const fine = nearFixtures(root, trivet(), material, small, '火盆曲腳與銅耳', 27);
  const cap = nearFixtures(root, railCrown(), material, rail, '橋燈承盤', 27);
  return (eye) => {
    fine(eye);
    cap(eye);
  };
}
