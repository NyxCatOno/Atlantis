import landUse from './landUse.js';
import { foliageAtlas, tradeRoads, weatherSlip, wind } from './texturePixels.js';

self.onmessage = ({ data: { crown, slip, seed } }) => {
  const normals = wind();
  const foliage = foliageAtlas(crown);
  const roads = tradeRoads(landUse);
  const clay = weatherSlip(slip, seed).data;
  self.postMessage({ wind: normals, foliage, roads, slip: clay }, [
    normals.buffer, foliage.data.buffer, roads.buffer, clay.buffer,
  ]);
};
