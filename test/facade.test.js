import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import makeFacade from '../src/facade.js';
import { illumination, windows } from '../src/hearth.js';
import windowLight from '../src/windowLight.js';

const scan = () => ({ map: new THREE.Texture(), normalMap: new THREE.Texture() });

function fixture(stories, bays) {
  const materials = { plaster: scan(), wood: scan(), ashlar: scan() };
  const openings = Array.from({ length: stories * bays }, (_, i) => {
    const door = i === stories * bays - 2;
    return {
      door,
      x: ((i % bays + .5) / bays) - .5,
      y: door ? 0 : 1 - ((Math.floor(i / bays) + .68) / stories),
      w: .38 / bays,
      h: (door ? .82 : .42) / stories,
    };
  });
  const facade = makeFacade(new THREE.Texture(), openings, stories, bays, materials);
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
  return { materials, openings, facade, shader };
}

test('視差使用與窗燈、木框相同的開口中心、底緣和寬高', () => {
  for (const [stories, bays] of [[1, 3], [2, 5], [3, 6]]) {
    const { openings, facade, shader } = fixture(stories, bays);
    facade.onBeforeCompile(shader);
    assert.equal(facade.userData.openings, openings);
    const { wallOpenings, wallGrid } = shader.uniforms;
    assert.deepEqual(wallGrid.value.toArray(), [bays, stories]);
    assert.equal(wallOpenings.value.length, 18);
    openings.forEach((bay, i) => {
      assert.deepEqual(wallOpenings.value[i].toArray(), [bay.x + .5, bay.y, bay.w / 2, bay.h]);
    });
  }
});

test('夜間路火能繼續照亮灰泥、木板與牆腳砌石，共用載入的原始掃描圖', () => {
  const { materials, facade, shader } = fixture(2, 5);
  const builder = { batches: [{ material: facade }], mats: {} };
  const lamps = [{ x: 5, y: 12, z: 81 }];
  illumination(new THREE.Scene(), builder, {}, lamps, windowLight());
  facade.onBeforeCompile(shader);
  const { uniforms } = shader;
  assert.equal(facade.normalMap, materials.plaster.normalMap);
  assert.equal(uniforms.lime.value, materials.plaster.map);
  assert.equal(uniforms.wallStone.value, materials.ashlar.map);
  assert.equal(uniforms.wallStoneNormal.value, materials.ashlar.normalMap);
  assert.equal(uniforms.wallWood.value, materials.wood.map);
  assert.equal(uniforms.wallWoodNormal.value, materials.wood.normalMap);
  assert.match(shader.fragmentShader, /normal = normalize\(tbn \* wallN\)/);
  assert.match(shader.fragmentShader, /outgoingLight \+= throughWindows/);
  assert.match(shader.fragmentShader, /outgoingLight \+= fireCast/);
});

test('住宅透光遮罩沿用木扇邊界與中柱寬度，王島立體窗格維持原樣', () => {
  const { facade, openings } = fixture(2, 5);
  openings.forEach((bay) => {
    bay.shutter = .51;
    bay.mullion = true;
  });
  const building = new THREE.InstancedMesh(new THREE.BoxGeometry(), facade, 8);
  for (let i = 0; i < building.count; i += 1) {
    building.setMatrixAt(i, new THREE.Matrix4().makeScale(15, 9, 11).setPosition(i * 18, 15, 0));
  }
  const palacePanes = Array.from({ length: 16 }, (_, i) => new THREE.Matrix4().makeTranslation(i, 49, 14));
  const samples = [];
  const panes = windows(new THREE.Group(), { batches: [building], palacePanes }, {}, {
    add: (matrix) => samples.push(matrix.clone()),
  });
  const { casement } = panes.geometry.attributes;
  assert.equal(casement.count, samples.length);
  assert.ok(samples.some((sample) => sample.elements[13] === 49));
  assert.ok(samples.some((sample) => sample.elements[13] < 49));
  samples.forEach((matrix, i) => {
    const instance = new THREE.Matrix4();
    panes.getMatrixAt(i, instance);
    assert.deepEqual(instance.elements, matrix.elements.map(Math.fround));
    if (matrix.elements[13] === 49) assert.equal(casement.getX(i), 0);
    else {
      assert.equal(casement.getZ(i), Math.fround(.51));
      assert.equal(casement.getW(i), Math.fround(4 / (openings[0].w * 768)));
    }
  });
});
