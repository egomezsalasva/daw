import { FX_TYPES } from "./types.js";
import { fxChainApi } from "./chain.js";
import { fxUiApi } from "./ui.js";

export { FX_TYPES };

export const fxApi = Object.assign({}, fxChainApi, fxUiApi);
