// For the tests only: `three` is found by the page's import map, which Node doesn't read.
import { registerHooks } from 'node:module';
const three = new URL('../vendor/three/three.module.min.js', import.meta.url).href;
registerHooks({ resolve: (name, context, next) => (name === 'three' ? { url: three, shortCircuit: true } : next(name, context)) });
