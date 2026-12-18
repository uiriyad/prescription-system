import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/600.css";
import "@fontsource/dm-sans/700.css";
import "@fontsource/hind-siliguri/400.css";
import "@fontsource/hind-siliguri/600.css";
import "./styles.css";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { Ctx } from "./lib/context";
import { openKv } from "./lib/kv";
import { Store } from "./lib/store";
import { SyncEngine } from "./lib/sync";

const store = new Store(await openKv());
await store.load();
const sync = new SyncEngine(store);
createRoot(document.getElementById("root")!).render(<Ctx.Provider value={{ store, sync }}><App /></Ctx.Provider>);
