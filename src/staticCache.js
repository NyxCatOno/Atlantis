// 只有正式建置會注入依原始碼計算的版本，開發伺服器的熱更新不共用快取。
const sourceVersion = typeof __ATLANTIS_STATIC_VERSION__ === 'string'
  ? __ATLANTIS_STATIC_VERSION__ : '';
const store = 'snapshots';
const types = [Uint8Array, Uint8ClampedArray, Uint32Array, Float32Array];
const magic = 0x41544c37;

// 所有大型陣列依四位元組對齊，將小量街區描述和二進位區段放在同一筆交易。
// 不保存 Three.js 物件、GPU 資源、動畫或可見性狀態。
export function packCity(city, version) {
  const fields = [];
  let size = 0;
  const description = JSON.stringify({ version, city }, (name, value) => {
    if (!ArrayBuffer.isView(value)) return value;
    const type = types.indexOf(value.constructor);
    if (type < 0) throw new Error('Unsupported city array');
    fields.push(value);
    const offset = size;
    size += Math.ceil(value.byteLength / 4) * 4;
    return { type, offset, length: value.length };
  });
  const header = new TextEncoder().encode(description);
  const start = 12 + Math.ceil(header.length / 4) * 4;
  const buffer = new ArrayBuffer(start + size);
  new Uint32Array(buffer, 0, 3).set([magic, header.length, buffer.byteLength]);
  new Uint8Array(buffer, 12, header.length).set(header);
  let next = start;
  for (const value of fields) {
    new value.constructor(buffer, next, value.length).set(value);
    next += Math.ceil(value.byteLength / 4) * 4;
  }
  return buffer;
}

export function unpackCity(buffer, version) {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < 12) return null;
  const [tag, size, total] = new Uint32Array(buffer, 0, 3);
  if (tag !== magic || total !== buffer.byteLength || size > 2 ** 21) return null;
  const start = 12 + Math.ceil(size / 4) * 4;
  let next = start;
  try {
    const header = new TextDecoder().decode(new Uint8Array(buffer, 12, size));
    const record = JSON.parse(header, (name, value) => {
      if (!value || typeof value !== 'object' || !Object.hasOwn(value, 'offset')) return value;
      const { type, offset, length } = value;
      if (offset !== next - start || !Number.isInteger(type) || !Number.isInteger(length)) {
        throw new Error('Invalid city array');
      }
      const data = new types[type](buffer, next, length);
      next += Math.ceil(data.byteLength / 4) * 4;
      return data;
    });
    return next === total && record.version === version ? record.city : null;
  } catch {
    return null;
  }
}

// 只掃描描述欄位。屋頂編號會傳給 roofForms，院落和樹幹座標會進入碰撞索引。
const labels = new Set(['外城里坊', '外城露臺', '外城柱廊', '外城樹冠', '運河林蔭', '山麓森林']);

function validRecord(record) {
  if (!record) return false;
  const { court, roof, label, far, forest, count, matrices, colors } = record;
  if (court !== undefined) {
    return Array.isArray(court) && court.length === 3 && Number.isFinite(court[0])
      && Number.isFinite(court[1]) && [-1, 0, 1].includes(court[2]);
  }
  if (!labels.has(label) || typeof far !== 'boolean' || forest !== (label === '山麓森林')) return false;
  if (label === '外城里坊') {
    if (!Array.isArray(roof) || roof.length !== 3) return false;
    const [sector, start, slot] = roof;
    if (!Number.isInteger(sector) || sector < 0 || sector >= 20
      || ![1750, 2810, 4310].includes(start) || ![0, 1, 2].includes(slot)) return false;
  } else if (roof !== undefined) return false;
  return matrices instanceof Float32Array && colors instanceof Float32Array
    && matrices.length % 16 === 0 && matrices.length / 16 === colors.length / 3
    && Number.isInteger(count) && count > 0 && count <= matrices.length / 16;
}

// 驗證尺寸與實例數，避免把截斷或舊格式的紀錄傳給 WebGL。
function complete(city) {
  if (!city?.maps || !city.grid || !city.suburbs) return false;
  const { wind, foliage, roads, slip } = city.maps;
  const { parameters, attributes, index } = city.grid;
  const { records, streets, shade, trunks, random, wind: breeze, leaf } = city.suburbs;
  if (![city.grid.seed, random, breeze, leaf].every((seed) => Number.isInteger(seed)
    && seed >= 0 && seed <= 0xffffffff)) return false;
  if (!(wind instanceof Uint8Array) || wind.length !== 512 * 512 * 4
    || !(roads instanceof Uint8Array) || roads.length !== 4096 * 256 * 4
    || !(slip instanceof Uint8ClampedArray) || slip.length !== 1536 * 2048 * 4
    || !(foliage?.data instanceof Uint8Array) || foliage.width !== 1024 || foliage.height !== 640
    || foliage.data.length !== foliage.width * foliage.height * 4
    || !(streets instanceof Uint8Array) || streets.length !== 2048 * 2048 * 4
    || !(shade instanceof Uint8Array) || shade.length !== 2048 * 2048
    || !(index instanceof Uint32Array) || !index.length || index.length % 3
    || parameters?.thetaSegments !== 976 || parameters.phiSegments !== 192
    || parameters.innerRadius !== 1755 || parameters.outerRadius !== 14300
    || !Array.isArray(trunks) || !Array.isArray(records) || !records.length) return false;
  const size = (parameters.thetaSegments + 1) * (parameters.phiSegments + 1);
  const layout = { position: 3, uv: 2, normal: 3, color: 3, habitat: 1, hollow: 1 };
  return attributes && Object.keys(attributes).length === Object.keys(layout).length
    && Object.entries(layout).every(([name, n]) => attributes[name]?.itemSize === n
      && attributes[name].array instanceof Float32Array && attributes[name].array.length === size * n)
    && trunks.every((tree) => Number.isFinite(tree?.x) && Number.isFinite(tree.z)
      && Number.isFinite(tree.radius) && tree.radius > 0)
    && records.every(validRecord);
}

// 拒絕存取、被其他分頁阻擋、逾時及超出配額都不影響進場。
// 寫入與移除舊版在同一筆交易內，失敗時不會留下半座城市。
function access(factory, version, timeout, buffer) {
  return new Promise((resolve) => {
    let db;
    let operation;
    let done = false;
    const finish = (result = null) => {
      done = true;
      clearTimeout(timer);
      db?.close();
      resolve(result);
    };
    const cancel = () => {
      if (done) return;
      try {
        operation?.abort();
      } catch {
        // 交易可能已經在結束。
      }
      finish();
    };
    const timer = setTimeout(cancel, timeout);
    try {
      const request = factory.open('atlantis-static', 1);
      request.onerror = cancel;
      request.onblocked = cancel;
      request.onupgradeneeded = () => {
        try {
          if (done) request.transaction.abort();
          else request.result.createObjectStore(store);
        } catch {
          cancel();
        }
      };
      request.onsuccess = () => {
        db = request.result;
        if (done) {
          db.close();
          return;
        }
        db.onversionchange = cancel;
        try {
          operation = db.transaction(store, buffer ? 'readwrite' : 'readonly');
          operation.onabort = cancel;
          operation.onerror = cancel;
          const table = operation.objectStore(store);
          if (buffer) table.clear();
          const result = buffer ? table.put(buffer, version) : table.get(version);
          operation.oncomplete = () => finish({ data: result.result });
        } catch {
          cancel();
        }
      };
    } catch {
      cancel();
    }
  });
}

export default function staticCache(version = sourceVersion, timeout = 650) {
  let factory;
  try {
    if (version && !import.meta.env?.DEV) factory = globalThis.indexedDB;
  } catch {
    // 部分瀏覽器僅讀取 indexedDB 就會拋出 SecurityError。
  }
  if (!factory) return null;
  const pending = access(factory, version, timeout);
  const cache = {
    async read() {
      const record = await pending;
      if (!record) return null;
      const city = unpackCity(record.data, version);
      // 放掉已完成 Promise 持有的整個原始資料區。
      record.data = null;
      if (complete(city)) {
        cache.saved = city;
        globalThis.performance?.mark?.('atlantis:city-hit');
        return city;
      }
      cache.draft = {};
      return null;
    },
    async save() {
      const { draft } = cache;
      cache.saved = null;
      cache.draft = null;
      if (!complete(draft)) return false;
      try {
        const bytes = packCity(draft, version);
        const result = await access(factory, version, 5000, bytes);
        if (result) globalThis.performance?.mark?.('atlantis:city-saved');
        return Boolean(result);
      } catch {
        return false;
      }
    },
  };
  return cache;
}
