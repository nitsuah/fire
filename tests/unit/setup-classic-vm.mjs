// Many tests evaluate page scripts in a vm context. The scripts are ES modules
// with temporary window bridges (#568), so strip both before evaluating.
import vm from 'node:vm';
import { asClassic } from './load-classic-scripts.mjs';

const convert = (code) =>
    typeof code === 'string' && /^export /m.test(code) ? asClassic(code) : code;

for (const name of ['runInContext', 'runInNewContext', 'runInThisContext']) {
    const run = vm[name];
    vm[name] = (code, ...rest) => run(convert(code), ...rest);
}
