// Compatibility facade. The shared engine owns the historical scientific profile.
import {nativeEngine} from './scripts/multiuser/native-runtime.mjs';
const {build,groupBroader}=await nativeEngine();
export {build,groupBroader};
