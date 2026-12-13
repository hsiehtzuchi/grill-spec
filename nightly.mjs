import {buildFrontend,publishFrontend,checkJavaScript} from './src/frontend.mjs';
import {nightly} from './src/nightly-adapter.mjs';
const frontend=await buildFrontend(nightly);
checkJavaScript(frontend.files,frontend.route);
console.log('Grill Spec',frontend.files.size,frontend.hash);
console.log(publishFrontend(frontend));
