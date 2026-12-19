import "./src/index";
import * as sim from "./src/sim/game";
import * as store from "./src/core/store";
import * as host from "./src/host";
import * as bridge from "./src/st/bridge";
import { getWorld } from "./src/core/world";
window.test = { sim, store, host, bridge, getWorld };
