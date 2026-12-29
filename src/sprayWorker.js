import { BufferAttribute } from 'three';
import sprayBurst from './sprayBurst.js';

const banks = new Map();
self.onmessage = ({ data }) => {
  const { key, side, eye, second, source } = data;
  if (source) {
    banks.set(side, {
      origin: new BufferAttribute(source.origin, 3),
      launch: new BufferAttribute(source.launch, 4),
    });
  }
  const changes = sprayBurst(banks.get(side), eye, second);
  self.postMessage({ key, changes });
};
