import { repair } from './solver.js';

self.addEventListener('message', ({ data }) => {
  try {
    self.postMessage({ result: repair(data) });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
});
